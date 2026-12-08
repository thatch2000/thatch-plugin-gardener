// SPDX-FileCopyrightText: Malte Janduda
// SPDX-License-Identifier: Apache-2.0

// Synthetic objects: the project demo, its shoots alpha and beta, and a
// CloudProfile of its own. Nothing here is from a real garden.

export const NOW = Date.parse('2026-03-02T10:00:00Z'); // a Monday

const day = 86400000;
const iso = (t) => new Date(t).toISOString();

export const profile = {
  apiVersion: 'core.gardener.cloud/v1beta1',
  kind: 'CloudProfile',
  metadata: { name: 'demo-aws' },
  spec: {
    type: 'aws',
    kubernetes: {
      versions: [
        { version: '1.33.4', classification: 'deprecated', expirationDate: iso(NOW + 20 * day) },
        { version: '1.33.7', classification: 'supported' },
        { version: '1.34.2', classification: 'supported' },
        { version: '1.35.0', classification: 'preview' },
      ],
    },
    machineImages: [{ name: 'gardenlinux', versions: [{ version: '1.0.0', architectures: ['amd64', 'arm64'] }] }],
    machineTypes: [
      { name: 'm.large', cpu: '2', memory: '8Gi', architecture: 'amd64', usable: true },
      { name: 'm.xlarge', cpu: '4', memory: '16Gi', architecture: 'amd64', usable: true },
      { name: 'a.large', cpu: '2', memory: '8Gi', architecture: 'arm64', usable: true },
    ],
    volumeTypes: [{ name: 'gp3', class: 'standard', usable: true }],
    regions: [{ name: 'region-1', zones: [{ name: 'region-1a' }, { name: 'region-1b' }] }],
  },
};

const conditions = (status = 'True', since = NOW - day) => ['APIServerAvailable', 'ControlPlaneHealthy', 'ObservabilityComponentsHealthy', 'EveryNodeReady', 'SystemComponentsHealthy']
  .map((type) => ({ type, status, lastTransitionTime: iso(since), message: status === 'True' ? 'fine' : `${type} is not fine` }));

export function shoot(name, { version = '1.33.4', state = 'Succeeded', type = 'Reconcile', hibernated = false, condition = 'True', constraints = [], schedules = null, errors = [] } = {}) {
  return {
    apiVersion: 'core.gardener.cloud/v1beta1',
    kind: 'Shoot',
    metadata: {
      name, namespace: 'garden-demo', uid: `uid-${name}`, creationTimestamp: iso(NOW - 30 * day),
      annotations: { 'gardener.cloud/created-by': 'someone@example.com' },
      labels: { 'shoot.gardener.cloud/status': condition === 'True' ? 'healthy' : 'unhealthy' },
    },
    spec: {
      cloudProfile: { kind: 'CloudProfile', name: 'demo-aws' },
      region: 'region-1',
      credentialsBindingName: 'demo-aws',
      purpose: 'development',
      kubernetes: { version },
      networking: { type: 'calico', nodes: '10.250.0.0/16' },
      provider: {
        type: 'aws',
        workers: [
          { name: 'pool-a', minimum: 1, maximum: 3, machine: { type: 'm.large', image: { name: 'gardenlinux', version: '1.0.0' } }, zones: ['region-1a', 'region-1b'] },
          { name: 'pool-b', minimum: 2, maximum: 2, machine: { type: 'm.xlarge' }, zones: ['region-1a'] },
        ],
      },
      maintenance: { timeWindow: { begin: '220000+0000', end: '230000+0000' }, autoUpdate: { kubernetesVersion: true, machineImageVersion: true } },
      hibernation: { enabled: hibernated, ...(schedules ? { schedules } : {}) },
    },
    status: {
      hibernated,
      seedName: 'seed-1',
      conditions: conditions(condition),
      constraints,
      lastOperation: { type, state, progress: state === 'Succeeded' ? 100 : 40, description: `${type} ${state}`, lastUpdateTime: iso(NOW - 3600000) },
      lastErrors: errors,
      credentials: { rotation: {} },
    },
  };
}

export const alpha = shoot('alpha');
export const beta = shoot('beta', { version: '1.34.2', state: 'Failed', errors: [{ description: 'the quota is exhausted', codes: ['ERR_INFRA_QUOTA_EXCEEDED'] }] });
