// SPDX-FileCopyrightText: Malte Janduda
// SPDX-License-Identifier: Apache-2.0

// The Gardener plugin's code, which Thatch runs in a frame of its own:
// no network, the cluster only through Thatch, and only as far as the
// manifest's permissions, which the person granted, allow.
//
// values.*   the shoot list's columns that need more than a path
// views.*    the parts of a shoot's page, the home's and a project's
//            that the host's widgets cannot draw (views.js)
// steps.*    the forms of the actions (their ask steps' schemaFrom)

import { createdBy, health, isHibernated, lastOperation, schedules, stateOf, versionInfo, workersSummary } from './gardener.js';
import { basicsForm, deleteForm, infraForm, kubernetesForm, maintenanceForm, profileKey, rotateForm, scheduleForm, updateForm, windowForm, workersForm } from './forms.js';
import * as V from './views.js';

const G = '/apis/core.gardener.cloud/v1beta1';
const SEC = '/apis/security.gardener.cloud/v1alpha1';
const enc = encodeURIComponent;
const arr = (v) => (Array.isArray(v) ? v : []);
const TABLE = 'application/json;as=Table;g=meta.k8s.io;v=v1,application/json';

// ---------------------------------------------------------- values --

export const values = {
  // state: what the shoot is doing, in a few words.
  state: (s) => { const st = stateOf(s); return { text: st.label, title: st.text, tone: st.tone }; },
  // provider: "aws · eu-central-1".
  provider: (s) => `${(s.spec && s.spec.provider && s.spec.provider.type) || '?'} · ${(s.spec && s.spec.region) || '?'}`,
  // version: the Kubernetes version, ↑ with the update its CloudProfile
  // offers.
  version: async (s, ctx, api = globalThis.thatch) => {
    const p = api ? await V.profileOf(api, s) : null;
    const v = versionInfo(s, p);
    if (!v) return '';
    const exp = v.expiresInDays !== null && v.expiresInDays < 30 ? ` · expires ${v.expiresInDays < 0 ? 'now' : `in ${v.expiresInDays}d`}` : '';
    return {
      text: `${v.current}${v.best ? `  ↑ ${v.best}` : ''}${exp}`,
      title: v.best ? `Update available: ${v.updates.map((u) => `${u.version} (${u.kind}, ${u.classification})`).join(', ')}` : `${v.current} is the newest its CloudProfile allows${v.classification ? ` (${v.classification})` : ''}`,
    };
  },
  // workers: "1–3 · m.large".
  workers: (s) => {
    const w = workersSummary(s);
    if (!w.pools) return { text: 'workerless', title: 'no worker pool' };
    const range = w.min === w.max ? `${w.min}` : `${w.min}–${w.max}`;
    const types = w.types.length > 1 ? `${w.types[0]} +${w.types.length - 1}` : w.types[0] || '';
    return { text: `${range} · ${types}`, title: `${w.pools} worker ${w.pools === 1 ? 'pool' : 'pools'}: ${w.types.join(', ')}` };
  },
  // hibernation: awake, hibernated, and its schedule.
  hibernation: (s) => {
    const sc = schedules(s);
    const now = isHibernated(s) ? 'hibernated' : 'awake';
    const next = sc.map((x) => (isHibernated(s) ? x.nextEnd : x.nextStart)).filter(Boolean).sort()[0];
    const title = sc.map((x) => x.words).join('\n') || 'no hibernation schedule';
    if (next) return { text: `${isHibernated(s) ? 'wakes' : 'sleeps'} {at}`, at: new Date(next).toISOString(), title };
    return { text: isHibernated(s) ? 'until woken' : sc.length ? 'scheduled' : '—', title };
  },
  // operation: the last operation and its progress.
  operation: (s) => {
    const op = lastOperation(s);
    if (!op) return '—';
    return { text: op.state === 'Succeeded' ? `${op.type} · {at}` : `${op.type} ${op.state.toLowerCase()}${op.progress !== null ? ` ${op.progress}%` : ''}`, at: op.at || undefined, title: op.description };
  },
  // health: its conditions, short.
  health: (s) => {
    if (isHibernated(s)) return { text: '—', title: 'Its conditions are not checked while it sleeps.' };
    const hs = health(s);
    const bad = hs.filter((x) => x.status === 'False');
    const odd = hs.filter((x) => x.status && x.status !== 'True' && x.status !== 'False');
    const none = hs.filter((x) => !x.status);
    if (bad.length) return { text: `${bad.map((x) => x.short).join(' ')} failing`, title: bad.map((x) => `${x.name}: ${x.message}`).join('\n'), tone: 'bad' };
    if (odd.length) return { text: `${odd.map((x) => x.short).join(' ')} ${odd[0].status.toLowerCase()}`, title: odd.map((x) => `${x.name}: ${x.message}`).join('\n'), tone: 'warn' };
    if (none.length === hs.length) return { text: '—', title: 'not reported yet' };
    return { text: 'all healthy', title: hs.map((x) => `${x.short} ${x.name}: ${x.message || x.status}`).join('\n'), tone: 'good' };
  },
  // createdBy: who made it, short (the part of an address before @).
  createdBy: (s) => { const c = createdBy(s); return c ? { text: c.replace(/@.*$/, ''), title: c } : '—'; },
};

// ---------------------------------------------------------- views --

export const views = {
  facts: V.facts,
  health: V.healthView,
  operation: V.operation,
  workers: V.workers,
  maintenance: V.maintenance,
  extensions: V.extensions,
  networking: V.networking,
  access: V.access,
  versions: V.versions,
  upcoming: V.upcoming,
  members: V.members,
  profile: V.profileView,
};

// ---------------------------------------------------------- reading --

// tableRows lists a kind as a Table: [{ name, cells, namespace }], small
// where the objects are large (CloudProfiles are most of a megabyte).
async function tableRows(api, path) {
  const t = await api.json(path, { accept: TABLE });
  if (t && t.kind === 'Table') {
    const cols = arr(t.columnDefinitions).map((c) => c.name.toLowerCase());
    return arr(t.rows).map((r) => ({ name: r.object && r.object.metadata ? r.object.metadata.name : r.cells[0], namespace: r.object && r.object.metadata ? r.object.metadata.namespace : '', cell: (n) => r.cells[cols.indexOf(n)] }));
  }
  return arr(t && t.items).map((o) => ({ name: o.metadata.name, namespace: o.metadata.namespace, cell: (n) => (n === 'provider' || n === 'type' ? o.spec && o.spec.type : undefined), object: o }));
}

// profilesOf are the CloudProfiles and the namespace's NamespacedCloudProfiles:
// [{ name, kind, type }].
async function profilesOf(api, ns) {
  const [cps, ncps] = await Promise.all([
    tableRows(api, `${G}/cloudprofiles`).catch(() => []),
    ns ? api.json(`${G}/namespaces/${enc(ns)}/namespacedcloudprofiles`).then((x) => arr(x && x.items), () => []) : [],
  ]);
  return [
    ...cps.map((r) => ({ name: r.name, kind: 'CloudProfile', type: r.cell('provider') || r.cell('type') || '' })),
    ...ncps.map((o) => ({ name: o.metadata.name, kind: 'NamespacedCloudProfile', type: (o.status && o.status.cloudProfileSpec && o.status.cloudProfileSpec.type) || '', namespace: ns, parent: o.spec && o.spec.parent && o.spec.parent.name })),
  ];
}

// chosenProfile reads the profile an answer names, with its kind.
async function chosenProfile(api, ns, key) {
  const all = await profilesOf(api, ns);
  const ref = all.find((p) => profileKey(p) === key) || null;
  if (!ref) return { ref: null, profile: null };
  const fake = { metadata: { namespace: ns }, spec: { cloudProfile: { kind: ref.kind, name: ref.name } } };
  const profile = await V.profileOf(api, fake).catch(() => null);
  return { ref: { ...ref, type: ref.type || (profile && profile.spec && profile.spec.type) || '' }, profile };
}

// bindingsOf are a namespace's credentials: CredentialsBindings and
// SecretBindings, never a Secret.
async function bindingsOf(api, ns) {
  const [cbs, sbs] = await Promise.all([
    api.json(`${SEC}/namespaces/${enc(ns)}/credentialsbindings`).then((x) => arr(x && x.items), () => []),
    api.json(`${G}/namespaces/${enc(ns)}/secretbindings`).then((x) => arr(x && x.items), () => []),
  ]);
  return [
    ...cbs.map((b) => ({ name: b.metadata.name, kind: 'CredentialsBinding', provider: b.provider && b.provider.type, ref: b.credentialsRef ? `${b.credentialsRef.kind} ${b.credentialsRef.namespace}/${b.credentialsRef.name}` : '' })),
    ...sbs.map((b) => ({ name: b.metadata.name, kind: 'SecretBinding', provider: b.provider && b.provider.type, ref: b.secretRef ? `Secret ${b.secretRef.namespace || ns}/${b.secretRef.name}` : '' })),
  ];
}

const shootsIn = (api, ns) => api.json(`${G}/namespaces/${enc(ns)}/shoots`).then((x) => arr(x && x.items), () => []);

// tz is the person's time zone and its offset now, in minutes.
const tz = () => {
  let zone = 'UTC';
  try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { zone = 'UTC'; }
  return { zone, offset: -new Date().getTimezoneOffset() };
};

// ---------------------------------------------------------- steps --

const nsOf = (ctx) => (ctx.answers && ctx.answers.namespace) || ctx.ns || (ctx.object && ctx.object.metadata && ctx.object.metadata.namespace) || '';

export const steps = {
  // Create a cluster: project and name, purpose and CloudProfile.
  async shootBasics(ctx, api) {
    const ns = nsOf(ctx);
    const [projects, profiles, shoots] = await Promise.all([
      api.json(`${G}/projects`).then((x) => arr(x && x.items).filter((p) => p.spec && p.spec.namespace).map((p) => ({ name: p.metadata.name, namespace: p.spec.namespace })), () => []),
      profilesOf(api, ns),
      ns ? shootsIn(api, ns) : [],
    ]);
    // the profile most of the project's shoots use comes first
    const count = new Map();
    for (const s of shoots) { const r = V.profileRef(s); if (r) count.set(r.name, (count.get(r.name) || 0) + 1); }
    const top = [...count].sort((a, b) => b[1] - a[1])[0];
    for (const p of profiles) p.used = !!top && p.name === top[0];
    profiles.sort((a, b) => (b.used - a.used) || a.name.localeCompare(b.name));
    return basicsForm({ projects, ns, profiles, taken: shoots.map((s) => s.metadata.name) });
  },
  // Create a cluster: credentials, region, zones, networking.
  async shootInfrastructure(ctx, api) {
    const ns = nsOf(ctx);
    const { ref, profile } = await chosenProfile(api, ns, ctx.answers.cloudProfile);
    const [bindings, shoots, regs] = await Promise.all([
      bindingsOf(api, ns),
      shootsIn(api, ns),
      api.json(`${G}/controllerregistrations`).then((x) => arr(x && x.items), () => []),
    ]);
    const networks = [...new Set(regs.flatMap((r) => arr(r.spec && r.spec.resources)).filter((r) => r.kind === 'Network').map((r) => r.type))].sort();
    const regions = new Map();
    for (const s of shoots) if (s.spec && s.spec.region && s.spec.provider && ref && s.spec.provider.type === ref.type) regions.set(s.spec.region, (regions.get(s.spec.region) || 0) + 1);
    const usualRegion = ([...regions].sort((a, b) => b[1] - a[1])[0] || [])[0] || '';
    return infraForm({ profile, type: ref ? ref.type : '', bindings, networks, usualRegion });
  },
  // Create a cluster: Kubernetes and the nodes' machine image.
  async shootKubernetes(ctx, api) {
    const { profile } = await chosenProfile(api, nsOf(ctx), ctx.answers.cloudProfile);
    return kubernetesForm({ profile });
  },
  // Create a cluster: the maintenance window and a hibernation schedule.
  shootMaintenance(ctx) {
    const t = tz();
    return maintenanceForm({ answers: ctx.answers || {}, tz: t.zone, offset: t.offset });
  },
  // Create a cluster: the first worker pool, and what is made of all the
  // answers.
  async shootWorkers(ctx, api) {
    const ns = nsOf(ctx);
    const [{ ref, profile }, bindings] = await Promise.all([chosenProfile(api, ns, ctx.answers.cloudProfile), bindingsOf(api, ns)]);
    return workersForm({ answers: ctx.answers || {}, profile, profileRef: ref, bindings });
  },
  // A shoot's maintenance window.
  maintenanceWindow(ctx) {
    return windowForm({ object: ctx.object, offset: tz().offset });
  },
  // Update Kubernetes: the versions its CloudProfile allows.
  async kubernetesUpdate(ctx, api) {
    const profile = await V.profileOf(api, ctx.object);
    return updateForm({ object: ctx.object, profile });
  },
  // Rotate credentials: the rotations that fit now.
  rotation(ctx) {
    return rotateForm({ object: ctx.object });
  },
  // Delete: the name, typed.
  confirmDeletion(ctx) {
    return deleteForm({ object: ctx.object });
  },
  // Hibernation schedule.
  hibernationSchedule(ctx) {
    return scheduleForm({ object: ctx.object, tz: tz().zone });
  },
};
