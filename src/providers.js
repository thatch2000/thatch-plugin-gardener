// SPDX-FileCopyrightText: Malte Janduda
// SPDX-License-Identifier: Apache-2.0

// The provider-specific parts of a new shoot, as the Gardener dashboard
// makes them by default: its infrastructureConfig and controlPlaneConfig
// for the provider extensions Gardener ships (aws, azure, gcp,
// openstack, alicloud). The networks are the dashboard's defaults, from
// one node CIDR. A provider not known here gets none: the server's dry
// run says what it needs.

// cidrParts reads an IPv4 CIDR: { a, b, bits } of a.b.0.0/bits; null for
// one that is not of that shape.
export function cidrParts(cidr) {
  const m = /^(\d{1,3})\.(\d{1,3})\.0\.0\/(\d{1,2})$/.exec(String(cidr || ''));
  if (!m) return null;
  const [a, b, bits] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (a > 255 || b > 255 || bits < 8 || bits > 16) return null;
  return { a, b, bits };
}

// zoneNets are the dashboard's networks of a zone i in a /16: workers a
// /19, public and internal a /20 each, 64 addresses of the third octet
// apart.
export function zoneNets(nodes, i) {
  const c = cidrParts(nodes) || { a: 10, b: 180 };
  const base = i * 64;
  return {
    workers: `${c.a}.${c.b}.${base}.0/19`,
    public: `${c.a}.${c.b}.${base + 32}.0/20`,
    internal: `${c.a}.${c.b}.${base + 48}.0/20`,
  };
}

const api = (type) => `${type}.provider.extensions.gardener.cloud/v1alpha1`;

// infrastructureConfig is a new shoot's infrastructure for a provider:
// type, its nodes' CIDR, the zones chosen, and its CloudProfile (for an
// OpenStack's floating pool).
export function infrastructureConfig({ type, nodes = '10.250.0.0/16', zones = [], profile = null, region = '' }) {
  switch (type) {
    case 'aws':
      return {
        apiVersion: api('aws'), kind: 'InfrastructureConfig',
        networks: { vpc: { cidr: nodes }, zones: zones.map((name, i) => ({ name, ...zoneNets(nodes, i) })) },
      };
    case 'alicloud':
      return {
        apiVersion: api('alicloud'), kind: 'InfrastructureConfig',
        networks: { vpc: { cidr: nodes }, zones: zones.map((name, i) => ({ name, workers: zoneNets(nodes, i).workers })) },
      };
    case 'azure':
      return {
        apiVersion: api('azure'), kind: 'InfrastructureConfig',
        networks: { vnet: { cidr: nodes }, workers: nodes },
        zoned: zones.length > 0,
      };
    case 'gcp':
      return { apiVersion: api('gcp'), kind: 'InfrastructureConfig', networks: { workers: nodes } };
    case 'openstack': {
      const pool = floatingPool(profile, region);
      return { apiVersion: api('openstack'), kind: 'InfrastructureConfig', ...(pool ? { floatingPoolName: pool } : {}), networks: { workers: nodes } };
    }
    default:
      return null;
  }
}

// controlPlaneConfig is a new shoot's control plane config for a provider.
export function controlPlaneConfig({ type, zones = [], profile = null, region = '' }) {
  switch (type) {
    case 'aws':
    case 'azure':
    case 'alicloud':
      return { apiVersion: api(type), kind: 'ControlPlaneConfig' };
    case 'gcp':
      return { apiVersion: api('gcp'), kind: 'ControlPlaneConfig', ...(zones[0] ? { zone: zones[0] } : {}) };
    case 'openstack': {
      const lb = loadBalancerProvider(profile, region);
      return { apiVersion: api('openstack'), kind: 'ControlPlaneConfig', ...(lb ? { loadBalancerProvider: lb } : {}) };
    }
    default:
      return null;
  }
}

const constraints = (profile) => (profile && profile.spec && profile.spec.providerConfig && profile.spec.providerConfig.constraints) || {};

// floatingPool is an OpenStack CloudProfile's floating pool for a region:
// its own, else one for all regions. A name with * is a pattern, which
// the extension resolves; the first without one is preferred.
export function floatingPool(profile, region) {
  const pools = (constraints(profile).floatingPools || []).filter((p) => !p.region || p.region === region);
  const own = pools.filter((p) => p.region === region);
  const pick = (own.length ? own : pools);
  const plain = pick.find((p) => !String(p.name).includes('*'));
  return (plain || pick[0] || {}).name || '';
}

export function loadBalancerProvider(profile, region) {
  const lbs = (constraints(profile).loadBalancerProviders || []).filter((p) => !p.region || p.region === region);
  return (lbs.find((p) => p.region === region) || lbs[0] || {}).name || '';
}

// KNOWN are the providers this plugin makes configs for.
export const KNOWN = ['aws', 'azure', 'gcp', 'openstack', 'alicloud'];
