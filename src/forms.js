// SPDX-FileCopyrightText: Malte Janduda
// SPDX-License-Identifier: Apache-2.0

// The forms of the plugin's actions (their ask steps' schemaFrom), as
// JSON Schemas that Thatch draws. Each is a pure function of what main.js
// read: the shoot, its CloudProfile, the project's bindings. Values that
// templates cannot make (a provider's infrastructure, a maintenance
// window in Gardener's notation, hibernation schedules) are computed here
// as hidden fields of the last form, from the answers before.

import { compareVersions, formatWindowTime, maintenanceWindow, parseVersion, parseWindowTime, rotationState, rotationsNow, versionInfo, versionsOf } from './gardener.js';
import { controlPlaneConfig, infrastructureConfig, KNOWN } from './providers.js';

export const NAME = '^[a-z0-9]([-a-z0-9]*[a-z0-9])?$';
const NAME_WORDS = 'lower case letters, digits and -';
const PURPOSES = ['evaluation', 'development', 'testing', 'production'];
const DAY_WORDS = ['Monday to Friday', 'Every day'];
const HOURS = Array.from({ length: 24 }, (_, h) => String(h).padStart(2, '0'));
const arr = (v) => (Array.isArray(v) ? v : []);

// offsets are UTC offsets in Gardener's notation, "+0100".
export const OFFSETS = (() => {
  const out = [];
  for (let m = -12 * 60; m <= 14 * 60; m += 30) out.push(formatWindowTime(0, 0, m).slice(6));
  return out;
})();

// offsetOf is a time zone's offset now, in Gardener's notation.
export function offsetOf(minutes) {
  const r = Math.round(minutes / 30) * 30;
  return formatWindowTime(0, 0, r).slice(6);
}

// ---------------------------------------------------------- create --

// profileKey is how a profile is chosen in the form: a CloudProfile by
// its name, a NamespacedCloudProfile as "name (project)".
export const profileKey = (p) => (p.kind === 'NamespacedCloudProfile' ? `${p.name} (project)` : p.name);

// suggestName is a name not taken: alpha, beta, … then cluster-N.
export function suggestName(taken = [], max = 21) {
  const words = ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta', 'eta', 'theta'];
  const t = new Set(taken);
  const w = words.find((x) => !t.has(x) && x.length <= max);
  if (w) return w;
  for (let i = 1; i < 1000; i++) if (!t.has(`cluster-${i}`)) return `cluster-${i}`;
  return '';
}

// basicsForm: which project, what name, its purpose and CloudProfile.
// projects: [{ name, namespace }]; profiles: [{ name, kind, type }];
// taken: the project's shoots' names.
export function basicsForm({ projects = [], ns = '', profiles = [], taken = [] }) {
  const nss = [...new Set([...projects.map((p) => p.namespace), ns].filter(Boolean))].sort();
  const project = (projects.find((p) => p.namespace === ns) || {}).name || (/^garden-(.+)$/.exec(ns) || [])[1] || '';
  const max = Math.max(1, 21 - project.length);
  const keys = profiles.map(profileKey);
  const usual = profiles.find((p) => p.used) || profiles[0];
  return {
    type: 'object',
    description: 'A shoot is a Kubernetes cluster that Gardener runs: its control plane in a seed, its nodes in your infrastructure account.',
    required: ['namespace', 'name', 'purpose', 'cloudProfile'],
    properties: {
      namespace: {
        type: 'string', title: 'Project', enum: nss, default: ns || nss[0] || '', 'x-mono': true,
        description: 'A project is a namespace garden-<project>, with its members, credentials and shoots.',
      },
      name: {
        type: 'string', title: 'Name', pattern: NAME, maxLength: max, 'x-mono': true, 'x-patternWords': `${NAME_WORDS}; at most ${max} with the project's name`,
        default: suggestName(taken, max), description: `The project's name and the shoot's together have at most 21 characters: ${max} are left in ${project || 'this project'}.`,
      },
      purpose: {
        type: 'string', title: 'Purpose', enum: PURPOSES, enumLabels: ['Evaluation: try something out', 'Development', 'Testing', 'Production: updated and hibernated with more care'], default: 'evaluation',
        description: 'evaluation and development get no SLA; production shoots are hibernated and updated with more care.',
      },
      cloudProfile: {
        type: 'string', title: 'Cloud profile', enum: keys, default: usual ? profileKey(usual) : keys[0] || '', 'x-mono': true,
        description: profiles.length ? `Which infrastructure, and what it offers: ${[...new Set(profiles.map((p) => p.type))].sort().map((t) => `${profiles.filter((p) => p.type === t).length} for ${t}`).join(', ')}.` : 'You may read no CloudProfile.',
      },
    },
  };
}

// bindingsFor are a project's credentials of a provider: CredentialsBindings
// and SecretBindings, [{ name, kind, provider, ref }], those for the
// provider type, CredentialsBindings first.
export function bindingsFor(bindings, type) {
  return bindings.filter((b) => !type || b.provider === type)
    .sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'CredentialsBinding' ? -1 : 1));
}

// regionsOf are a CloudProfile's regions: [{ name, zones }].
export const regionsOf = (profile) => arr(profile && profile.spec && profile.spec.regions).map((r) => ({ name: r.name, zones: arr(r.zones).map((z) => z.name), unavailable: arr(r.zones).flatMap((z) => arr(z.unavailableMachineTypes)) }));

// infraForm: credentials, region, zones and networking. usual: the region
// most of the project's shoots are in.
export function infraForm({ profile, type, bindings = [], networks = [], usualRegion = '' }) {
  const creds = bindingsFor(bindings, type);
  const regions = regionsOf(profile);
  const region = regions.find((r) => r.name === usualRegion) || regions.find((r) => /^eu-|europe/.test(r.name)) || regions[0] || { name: '', zones: [] };
  const nets = networks.length ? networks : ['calico', 'cilium'];
  return {
    type: 'object',
    description: KNOWN.includes(type) ? `The ${type} infrastructure of the cloud profile ${profile && profile.metadata.name}.`
      : `Thatch makes no infrastructure config for ${type}: the server's dry run says what it needs.`,
    required: ['credentials', 'region', 'networkingType', 'nodes'],
    properties: {
      credentials: {
        type: 'string', title: 'Credentials', enum: creds.map((b) => b.name), default: (creds[0] || {}).name || '', 'x-mono': true,
        description: creds.length ? `The ${type} account it runs in: one of the project's ${creds.length} ${creds.length === 1 ? 'binding' : 'bindings'} for ${type}. Thatch shows no secret's value.`
          : `The project has no credentials for ${type}: add a CredentialsBinding first.`,
      },
      region: {
        type: 'string', title: 'Region', enum: regions.map((r) => r.name), default: region.name, 'x-mono': true,
      },
      zones: {
        type: 'string', title: 'Zones', default: region.zones.slice(0, 1).join(', '), 'x-mono': true,
        description: region.zones.length ? `Its nodes' zones, with commas. ${region.name}: ${region.zones.join(', ')}. In another region, name its zones.` : 'This region has no zones in the profile: leave it empty.',
      },
      networkingType: {
        type: 'string', title: 'Networking', enum: nets, default: nets.includes('calico') ? 'calico' : nets[0], description: 'The network extension of its pods.',
      },
      nodes: {
        type: 'string', title: 'Nodes CIDR', default: '10.250.0.0/16', pattern: '^\\d{1,3}\\.\\d{1,3}\\.0\\.0/(1[0-6]|[89])$', 'x-mono': true,
        'x-patternWords': 'an IPv4 network a.b.0.0/16 (or larger)', description: 'Its nodes\' network; the infrastructure\'s networks are made from it.',
      },
    },
  };
}

const CLASS_WORD = { supported: 'supported', preview: 'preview', deprecated: 'deprecated' };

// versionLabel: "1.34.2 · supported" or "1.33.4 · deprecated, until 2026-03-22".
export const versionLabel = (v) => `${v.version} · ${CLASS_WORD[v.classification] || v.classification || 'supported'}${v.expires ? `, until ${String(v.expires).slice(0, 10)}` : ''}`;

// kubernetesForm: the version, and the machine image of the nodes.
export function kubernetesForm({ profile, now = Date.now() }) {
  const vs = versionsOf(profile, now).filter((v) => !v.expired);
  const best = vs.find((v) => v.classification === 'supported') || vs[0];
  const archs = machineArchs(profile);
  const images = imagesOf(profile, 'amd64');
  const image = images.find((i) => i.name === 'gardenlinux') || images[0];
  return {
    type: 'object',
    description: 'Gardener updates a patch version by itself in the maintenance window when auto-update is on; a minor version only when you update it, one at a time.',
    required: ['kubernetesVersion', 'architecture', 'imageName'],
    properties: {
      kubernetesVersion: {
        type: 'string', title: 'Kubernetes', enum: vs.map((v) => v.version), enumLabels: vs.map(versionLabel), default: best ? best.version : '', 'x-mono': true, 'x-section': 'Kubernetes',
        description: vs.length ? 'Supported versions are for production; preview ones are new, deprecated ones expire.' : 'The profile has no Kubernetes version.',
      },
      autoUpdateKubernetes: { type: 'boolean', default: true, description: 'Auto-update: newer Kubernetes patch versions, each night in its window', 'x-section': 'Kubernetes' },
      architecture: { type: 'string', title: 'Architecture', enum: archs, default: archs.includes('amd64') ? 'amd64' : archs[0], 'x-section': 'Nodes' },
      imageName: {
        type: 'string', title: 'Machine image', enum: images.map((i) => i.name), default: image ? image.name : '', 'x-section': 'Nodes', 'x-mono': true,
        description: image ? `Its latest supported version is taken: ${images.map((i) => `${i.name} ${i.latest}`).join(', ')}.` : '',
      },
      autoUpdateImage: { type: 'boolean', default: true, description: 'Auto-update: newer machine images, each night in its window', 'x-section': 'Nodes' },
    },
  };
}

// machineArchs are the architectures of a profile's machine types.
export function machineArchs(profile) {
  const s = new Set(arr(profile && profile.spec && profile.spec.machineTypes).map((t) => t.architecture || (t.capabilities && arr(t.capabilities.architecture)[0]) || 'amd64'));
  return [...s].sort();
}

// imagesOf are a profile's machine images for an architecture, with their
// latest supported (else not preview) version.
export function imagesOf(profile, arch) {
  return arr(profile && profile.spec && profile.spec.machineImages).map((m) => {
    const vs = arr(m.versions).filter((v) => !v.architectures || arr(v.architectures).includes(arch))
      .filter((v) => !(v.expirationDate && new Date(v.expirationDate).getTime() < Date.now()))
      .sort((a, b) => compareVersions(b.version, a.version));
    const latest = vs.find((v) => v.classification === 'supported') || vs.find((v) => v.classification !== 'preview') || vs[0];
    return { name: m.name, latest: latest ? latest.version : '' };
  }).filter((m) => m.latest);
}

// maintenanceForm: its maintenance window and, optionally, a schedule to
// hibernate it. tz: the person's time zone; offset: its offset now (min).
export function maintenanceForm({ answers = {}, tz = 'UTC', offset = 0 }) {
  const evalish = answers.purpose === 'evaluation';
  // the dashboard spreads windows over the night; so does this, by name
  const h = (String(answers.name || '').split('').reduce((s, c) => s + c.charCodeAt(0), 0) % 6) + 22;
  return {
    type: 'object',
    description: 'In its maintenance window Gardener updates what auto-update allows, rotates what is due and rolls out spec changes that wait for it.',
    required: ['windowStart', 'windowOffset'],
    properties: {
      windowStart: { type: 'string', title: 'Window begins (hour)', enum: HOURS, default: HOURS[h % 24], 'x-section': 'Maintenance window', description: 'It lasts an hour.' },
      windowOffset: { type: 'string', title: 'UTC offset', enum: OFFSETS, default: offsetOf(offset), 'x-mono': true, 'x-section': 'Maintenance window', description: `Yours now (${tz}): ${offsetOf(offset)}.` },
      hibernate: {
        type: 'boolean', default: evalish, 'x-section': 'Hibernation',
        description: 'Sleep on a schedule: scaled down at night, it costs little',
      },
      hibernateDays: { type: 'string', title: 'Days', enum: ['1-5', '*'], enumLabels: DAY_WORDS, default: '1-5', 'x-section': 'Hibernation' },
      sleepHour: { type: 'string', title: 'Hibernates at (hour)', enum: HOURS, default: '19', 'x-section': 'Hibernation' },
      wakeHour: { type: 'string', title: 'Wakes up at (hour)', enum: HOURS, default: '07', 'x-section': 'Hibernation', description: 'Leave it as is to wake up on the days chosen.' },
      location: { type: 'string', title: 'Time zone', default: tz, 'x-mono': true, 'x-section': 'Hibernation', description: 'An IANA time zone: Europe/Berlin.' },
    },
  };
}

// machineTypesFor are a profile's usable machine types of an architecture
// in a region, smallest first.
export function machineTypesFor(profile, { arch = 'amd64', region = '' } = {}) {
  const r = regionsOf(profile).find((x) => x.name === region);
  const off = new Set(r ? r.unavailable : []);
  const mem = (s) => {
    const m = /^([\d.]+)\s*([KMGT]i?)?/.exec(String(s || ''));
    if (!m) return 0;
    const u = { Ki: 1 / 1048576, Mi: 1 / 1024, Gi: 1, Ti: 1024, K: 1e3 / 1073741824, M: 1e6 / 1073741824, G: 1e9 / 1073741824, T: 1e12 / 1073741824 }[m[2]] ?? 1 / 1073741824;
    return Number(m[1]) * u;
  };
  return arr(profile && profile.spec && profile.spec.machineTypes)
    .filter((t) => t.usable !== false && !off.has(t.name))
    .filter((t) => (t.architecture || (t.capabilities && arr(t.capabilities.architecture)[0]) || 'amd64') === arch)
    .map((t) => ({ name: t.name, cpu: Number(t.cpu) || 0, memGi: mem(t.memory), gpu: Number(t.gpu) || 0 }))
    .sort((a, b) => a.cpu - b.cpu || a.memGi - b.memGi || a.name.localeCompare(b.name));
}

// machineLabel: "m.large · 2 CPU · 8 GiB".
export const machineLabel = (t) => `${t.name} · ${t.cpu} CPU · ${Math.round(t.memGi * 10) / 10} GiB${t.gpu ? ` · ${t.gpu} GPU` : ''}`;

// defaultMachine is a small, common machine: the smallest with at least 2
// CPUs and 8 GiB and no GPU, preferring a general purpose family.
export function defaultMachine(types) {
  const fit = types.filter((t) => t.cpu >= 2 && t.memGi >= 7.5 && !t.gpu);
  const general = fit.find((t) => /^(m\d|n\d-standard|Standard_D|e\d-standard|ecs\.g|g_c|m\d[a-z]*\.)/i.test(t.name));
  return (general || fit[0] || types[0] || { name: '' }).name;
}

// workersForm: the first worker pool, and the values made from all the
// answers before (hidden): the profile's kind and name, the provider, the
// credentials' field, the infrastructure and control plane configs, the
// maintenance window and the hibernation schedules.
export function workersForm({ answers = {}, profile, profileRef, bindings = [] }) {
  const type = profileRef ? profileRef.type : '';
  const types = machineTypesFor(profile, { arch: answers.architecture || 'amd64', region: answers.region });
  const zones = String(answers.zones || '').split(/[\s,]+/).filter(Boolean);
  const volumes = arr(profile && profile.spec && profile.spec.volumeTypes).filter((v) => v.usable !== false).map((v) => v.name);
  const words = types.slice(0, 400).map((t) => t.name);
  const binding = bindings.find((b) => b.name === answers.credentials);
  const infra = infrastructureConfig({ type, nodes: answers.nodes, zones, profile, region: answers.region });
  const cp = controlPlaneConfig({ type, zones, profile, region: answers.region });
  const off = answers.windowOffset || '+0000';
  const start = Number(answers.windowStart || 22);
  const begin = `${String(start).padStart(2, '0')}0000${off}`;
  const end = `${String((start + 1) % 24).padStart(2, '0')}0000${off}`;
  const schedules = answers.hibernate === true || answers.hibernate === 'true'
    ? [{ start: `00 ${Number(answers.sleepHour || 19)} * * ${answers.hibernateDays || '1-5'}`, end: `00 ${Number(answers.wakeHour || 7)} * * ${answers.hibernateDays || '1-5'}`, location: answers.location || 'UTC' }]
    : null;
  const hidden = (v) => ({ type: 'string', default: v, 'x-hidden': true });
  return {
    type: 'object',
    description: `Its first worker pool, in ${zones.join(', ') || 'the region'}; more can be added later. Gardener's cluster autoscaler keeps it between its minimum and maximum.`,
    required: ['poolName', 'machineType', 'minimum', 'maximum'],
    properties: {
      poolName: { type: 'string', title: 'Pool name', default: 'worker-1', pattern: NAME, maxLength: 15, 'x-mono': true, 'x-patternWords': `${NAME_WORDS}, at most 15` },
      machineType: {
        type: 'string', title: 'Machine type', enum: words, enumLabels: types.slice(0, 400).map(machineLabel), default: defaultMachine(types), 'x-mono': true,
        description: types.length ? `${types.length} types for ${answers.architecture || 'amd64'} in ${answers.region}, smallest first.` : 'The profile has no machine type for this architecture and region.',
      },
      minimum: { type: 'integer', title: 'Minimum', default: 1, minimum: 0, maximum: 1000 },
      maximum: { type: 'integer', title: 'Maximum', default: 2, minimum: 1, maximum: 1000 },
      maxSurge: { type: 'integer', title: 'Max surge', default: 1, minimum: 0, description: 'Extra nodes while it rolls out.' },
      volumeType: { type: 'string', title: 'Volume type', enum: volumes, default: volumes[0] || '', 'x-mono': true },
      volumeSize: { type: 'string', title: 'Volume size', default: '50Gi', pattern: '^\\d+Gi$', 'x-mono': true, 'x-patternWords': 'a size in Gi: 50Gi' },
      cloudProfileKind: hidden(profileRef ? profileRef.kind : 'CloudProfile'),
      cloudProfileName: hidden(profileRef ? profileRef.name : ''),
      providerType: hidden(type),
      credentialsBindingName: hidden(binding && binding.kind === 'CredentialsBinding' ? binding.name : ''),
      secretBindingName: hidden(binding && binding.kind === 'SecretBinding' ? binding.name : ''),
      infrastructureConfig: hidden(infra ? JSON.stringify(infra) : ''),
      controlPlaneConfig: hidden(cp ? JSON.stringify(cp) : ''),
      maintenanceBegin: hidden(begin),
      maintenanceEnd: hidden(end),
      hibernationSchedules: hidden(schedules ? JSON.stringify(schedules) : ''),
      maintenanceWords: hidden(`${begin.slice(0, 2)}:00–${end.slice(0, 2)}:00 UTC${off}`),
      hibernationWords: hidden(schedules ? `${schedules[0].start.split(' ')[4] === '*' ? 'every day' : 'Monday to Friday'}, it sleeps at ${String(answers.sleepHour || 19).padStart(2, '0')}:00 and wakes up at ${String(answers.wakeHour || 7).padStart(2, '0')}:00 (${schedules[0].location})` : 'none: it hibernates only when asked'),
    },
  };
}

// ---------------------------------------------------------- shoot actions --

// windowForm: a shoot's maintenance window and auto-update, as they are.
export function windowForm({ object, offset = 0 }) {
  const tw = object && object.spec && object.spec.maintenance && object.spec.maintenance.timeWindow;
  const b = parseWindowTime(tw && tw.begin);
  const e = parseWindowTime(tw && tw.end);
  const au = (object && object.spec && object.spec.maintenance && object.spec.maintenance.autoUpdate) || {};
  const len = b && e ? (((e.h - b.h) % 24) + 24) % 24 || 1 : 1;
  const mw = maintenanceWindow(object);
  return {
    type: 'object',
    description: mw ? `Now ${mw.words}. Windows begin on the hour here.` : 'It has no maintenance window yet.',
    required: ['begin', 'end', 'offset'],
    properties: {
      begin: { type: 'string', title: 'Begins (hour)', enum: HOURS, default: b ? String(b.h).padStart(2, '0') : '22', 'x-section': 'Window' },
      end: { type: 'string', title: 'Ends (hour)', enum: HOURS, default: e ? String(e.h).padStart(2, '0') : String(((b ? b.h : 22) + len) % 24).padStart(2, '0'), 'x-section': 'Window', description: 'Between 30 minutes and 6 hours after it begins, Gardener says.' },
      offset: { type: 'string', title: 'UTC offset', enum: OFFSETS, default: b ? formatWindowTime(0, 0, b.offset).slice(6) : offsetOf(offset), 'x-mono': true, 'x-section': 'Window' },
      kubernetesVersion: { type: 'boolean', default: au.kubernetesVersion !== false, description: 'Auto-update: newer Kubernetes patch versions', 'x-section': 'Auto-update' },
      machineImageVersion: { type: 'boolean', default: au.machineImageVersion !== false, description: 'Auto-update: newer machine images', 'x-section': 'Auto-update' },
    },
  };
}

// updateForm: the versions a shoot can go to, from its CloudProfile.
export function updateForm({ object, profile, now = Date.now() }) {
  const v = versionInfo(object, profile, now);
  const ups = v ? v.updates : [];
  const confined = !!(object && object.spec && object.spec.maintenance && object.spec.maintenance.confineSpecUpdateRollout);
  const props = {
    version: {
      type: 'string', title: 'Version', enum: ups.map((u) => u.version), enumLabels: ups.map((u) => `${versionLabel(u)} · ${u.kind === 'patch' ? 'a patch' : 'the next minor'}`), default: v && v.best ? v.best : (ups[0] || {}).version || '', 'x-mono': true,
      description: ups.length ? `From ${v.current}${v.expires ? `, which expires on ${v.expires.slice(0, 10)}` : ''}. A later patch, or the next minor version: none can be skipped.` : `${v ? v.current : 'Its version'} is the newest its CloudProfile allows.`,
    },
  };
  if (!confined) {
    props.confine = {
      type: 'boolean', default: false,
      description: 'Not now: roll it out in its next window (confineSpecUpdateRollout, which then holds back all its spec changes until their window)',
    };
  }
  return {
    type: 'object',
    description: confined ? 'Its spec changes wait for its maintenance window (confineSpecUpdateRollout): the update is rolled out then.'
      : 'The control plane is updated first, then the worker pools, node by node. A minor version cannot be undone.',
    required: ['version'],
    properties: props,
  };
}

// rotateForm: the credentials rotations that fit the shoot now.
export function rotateForm({ object }) {
  const fits = rotationsNow(object);
  const st = rotationState(object);
  const waiting = ['certificateAuthorities', 'serviceAccountKey'].flatMap((f) => (st[f].phase === 'WaitingForWorkersRollout' ? st[f].pendingWorkers : []));
  const ops = fits.map((r) => r.op);
  const labels = fits.map((r) => r.title);
  if (waiting.length) {
    ops.unshift(`rotate-rollout-workers=${[...new Set(waiting)].join(',')}`);
    labels.unshift(`Roll out the pools ${[...new Set(waiting)].join(', ')}, which the rotation waits for`);
  }
  return {
    type: 'object',
    description: `The rotations that fit it now; each sets gardener.cloud/operation.${waiting.length ? ` Its rotation waits for the pools ${waiting.join(', ')} to be rolled out: rotate-rollout-workers does that.` : ''}`,
    required: ['operation'],
    properties: {
      operation: { type: 'string', title: 'Rotation', enum: ops, enumLabels: labels, default: ops[0] || '', 'x-wide': true },
    },
  };
}

// deleteForm: the shoot's name, typed, as the dashboard asks for it.
export function deleteForm({ object }) {
  const name = (object && object.metadata && object.metadata.name) || '';
  return {
    type: 'object',
    description: `Type the shoot's name, ${name}, to delete it.`,
    required: ['confirm'],
    properties: {
      confirm: {
        type: 'string', title: 'Name', pattern: `^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'x-mono': true,
        'x-patternWords': `the shoot's name, ${name}`, 'x-placeholder': name,
      },
    },
  };
}

// scheduleForm: a hibernation schedule, which replaces those it has.
export function scheduleForm({ object, tz = 'UTC' }) {
  const s = arr(object && object.spec && object.spec.hibernation && object.spec.hibernation.schedules)[0] || {};
  const part = (expr) => String(expr || '').trim().split(/\s+/);
  const st = part(s.start);
  const en = part(s.end);
  const days = st[4] || en[4] || '1-5';
  return {
    type: 'object',
    description: 'It hibernates and wakes up at these times. This replaces the schedules it has; a manual wake-up holds until the next scheduled hibernation.',
    required: ['days', 'sleep', 'wake', 'location'],
    properties: {
      days: { type: 'string', title: 'Days', enum: [...new Set(['1-5', '*', days])], enumLabels: [...new Set(['1-5', '*', days])].map((d) => ({ '1-5': 'Monday to Friday', '*': 'Every day' })[d] || `Cron days ${d}`), default: days },
      sleep: { type: 'string', title: 'Hibernates at (hour)', enum: HOURS, default: /^\d+$/.test(st[1] || '') ? String(st[1]).padStart(2, '0') : '19' },
      wake: { type: 'string', title: 'Wakes up at (hour)', enum: HOURS, default: /^\d+$/.test(en[1] || '') ? String(en[1]).padStart(2, '0') : '07' },
      location: { type: 'string', title: 'Time zone', default: s.location || tz, 'x-mono': true, description: 'An IANA time zone: Europe/Berlin.' },
    },
  };
}

export { parseVersion };
