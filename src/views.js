// SPDX-FileCopyrightText: Malte Janduda
// SPDX-License-Identifier: Apache-2.0

// The plugin's views: the parts of a shoot's page and of the Gardener
// home that the host's widgets cannot draw. Each draws into its frame's
// root with Thatch's theme, reads the cluster only through the window
// (api), and redraws when the host gives it the object anew.

import { CSS, h, useStyles } from './styles.js';
import {
  constraintOf, CONSTRAINTS, createdBy, fromNow, health, isHibernated, lastOperation, maintenanceWindow,
  rotationState, schedules, stateOf, versionInfo, versionsOf, workersOf, workersSummary, ERROR_CODES,
} from './gardener.js';

export { CSS };

const G = '/apis/core.gardener.cloud/v1beta1';
const enc = encodeURIComponent;
const arr = (v) => (Array.isArray(v) ? v : []);

// ---------------------------------------------------------- reading --

// profiles caches CloudProfiles by kind/namespace/name for a few minutes:
// they are large (most of a megabyte) and change seldom.
const profiles = new Map();
export function profileOf(api, shoot) {
  const ref = profileRef(shoot);
  if (!ref) return Promise.resolve(null);
  const key = `${ref.kind}/${ref.namespace}/${ref.name}`;
  const have = profiles.get(key);
  if (have && Date.now() - have.at < 300000) return have.p;
  const path = ref.kind === 'NamespacedCloudProfile' ? `${G}/namespaces/${enc(ref.namespace)}/namespacedcloudprofiles/${enc(ref.name)}` : `${G}/cloudprofiles/${enc(ref.name)}`;
  const p = api.json(path).then((x) => (ref.kind === 'NamespacedCloudProfile' && x && x.status && x.status.cloudProfileSpec ? { ...x, spec: x.status.cloudProfileSpec } : x)).catch(() => null);
  profiles.set(key, { at: Date.now(), p });
  return p;
}

// profileRef is the CloudProfile a shoot names: { kind, name, namespace }.
export function profileRef(shoot) {
  const s = (shoot && shoot.spec) || {};
  if (s.cloudProfile && s.cloudProfile.name) return { kind: s.cloudProfile.kind || 'CloudProfile', name: s.cloudProfile.name, namespace: shoot.metadata.namespace };
  if (s.cloudProfileName) return { kind: 'CloudProfile', name: s.cloudProfileName, namespace: '' };
  return null;
}

// nsOf is the namespace a dashboard view is for ('' for all).
const nsOf = (props) => (props && (props.ns ?? props.namespace ?? (props.context && props.context.ns))) || '';

async function shootsOf(api, ns) {
  const r = await api.json(ns ? `${G}/namespaces/${enc(ns)}/shoots` : `${G}/shoots`);
  return arr(r && r.items);
}

const goShoot = (api, s, tab) => api.navigate({ group: 'core.gardener.cloud', kind: 'Shoot', namespace: s.metadata.namespace, name: s.metadata.name, ...(tab ? { tab } : {}) }).catch(() => {});

// ---------------------------------------------------------- pieces --

const dot = (tone, title) => h('span.g-dot', { class: tone, title });
const chip = (text, tone = '', title) => h('span.g-chip', { class: tone, title }, text);
const fact = (label, ...value) => h('div.g-fact', h('dt', label), h('dd', ...value));
const bar = (pct, tone = '') => h('div.g-bar', { class: tone }, h('i', { style: { width: `${Math.max(0, Math.min(100, pct))}%` } }));
const empty = (text) => h('div.g-empty', text);
const fmtTime = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const fmtDay = (t) => new Date(t).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
const fmtDate = (s) => (s ? new Date(s).toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' }) : '');

// mount draws a view with draw(state) and redraws on update; tick
// redraws every so often, for times that count.
function mount(root, draw, { tick = 0 } = {}) {
  useStyles();
  const box = h('div.g');
  root.append(box);
  let last = null;
  const redraw = (props) => {
    last = props || last;
    let next;
    try {
      next = draw(last);
    } catch (e) {
      // A view never stays blank: it says what it could not draw.
      next = h('div.g-empty', `This view cannot be drawn: ${(e && e.message) || e}`);
    }
    box.replaceChildren(...(Array.isArray(next) ? next : [next]).filter(Boolean));
  };
  const t = tick ? setInterval(() => redraw(), tick) : null;
  return { redraw, dispose: () => t && clearInterval(t) };
}

// ---------------------------------------------------------- facts --

const PROVIDER_WORD = { aws: 'AWS', azure: 'Azure', gcp: 'Google Cloud', openstack: 'OpenStack', alicloud: 'Alibaba Cloud', 'local': 'local' };

// zoneWords is zones short: eu-west-1a, eu-west-1b → "eu-west-1a/b".
export function zoneWords(zones) {
  const zs = [...zones].sort();
  const stem = zs[0].slice(0, -1);
  return zs.length > 1 && zs.every((z) => z.length === zs[0].length && z.startsWith(stem)) ? stem + zs.map((z) => z.slice(-1)).join('/') : zs.join(', ');
}

export function facts(root, props, api) {
  let profile = null;
  let shoot = props.object;
  const open = { busy: '', err: '', done: '' };
  const m = mount(root, () => {
    const s = shoot.spec || {};
    const st = shoot.status || {};
    const v = versionInfo(shoot, profile);
    const ws = workersSummary(shoot);
    const ext = arr(st.advertisedAddresses).find((a) => a.name === 'external') || arr(st.advertisedAddresses)[0];
    const zones = [...new Set(workersOf(shoot).flatMap((w) => arr(w.zones)))];
    const versionNodes = [h('span.g-mono', s.kubernetes && s.kubernetes.version)];
    if (v && v.classification && v.classification !== 'supported') versionNodes.push(' ', chip(v.classification, v.classification === 'deprecated' ? 'warn' : '', v.expires ? `until ${fmtDate(v.expires)}` : ''));
    if (v && v.best) versionNodes.push(' ', chip(`↑ ${v.best}`, 'wait', `An update is available: ${v.updates.map((u) => u.version).join(', ')}`));
    return [h('dl.g-facts',
      fact('Infrastructure', `${PROVIDER_WORD[s.provider && s.provider.type] || (s.provider && s.provider.type) || '—'}`, h('span.g-muted', ` · ${s.region || ''}`)),
      fact('Kubernetes', ...versionNodes),
      fact('Purpose', s.purpose || '—'),
      fact('Workers', ws.pools ? `${ws.pools} ${ws.pools === 1 ? 'pool' : 'pools'} · ${ws.min === ws.max ? ws.min : `${ws.min}–${ws.max}`} nodes` : 'workerless'),
      fact('Zones', zones.length ? h('span.g-mono', { title: zones.join(', ') }, zoneWords(zones)) : '—'),
      fact('Seed', h('span.g-mono', st.seedName || s.seedName || 'not yet')),
      fact('Cloud profile', h('span.g-mono', (profileRef(shoot) || {}).name || '—')),
      fact('Credentials', h('span.g-mono', s.credentialsBindingName || s.secretBindingName || '—')),
      fact('Networking', `${(s.networking && s.networking.type) || '—'}`, h('span.g-muted', s.networking && s.networking.nodes ? ` · ${s.networking.nodes}` : '')),
      fact('Created', fromNow(new Date(shoot.metadata.creationTimestamp).getTime()), createdBy(shoot) ? h('span.g-muted', { title: createdBy(shoot) }, ` by ${createdBy(shoot).replace(/@.*$/, '')}`) : null),
      ext ? fact('API server', h('span.g-mono.g-ellipsis', { title: ext.url, style: { display: 'block' } }, ext.url.replace(/^https:\/\//, ''))) : null,
      st.gardener ? fact('Gardener', h('span.g-mono', st.gardener.version || '—')) : null,
    ), h('div.g-section', ...openButtons(api, shoot, open, () => m.redraw()))];
  });
  m.redraw(props);
  profileOf(api, shoot).then((p) => { profile = p; m.redraw(); });
  return { update(p) { shoot = p.object; m.redraw(p); }, dispose: m.dispose };
}

// ---------------------------------------------------------- health --

export function healthView(root, props) {
  let shoot = props.object;
  const m = mount(root, () => {
    const asleep = isHibernated(shoot);
    const tiles = h('div.g-list', health(shoot).map((c) => h('div.g-li', { title: c.message || c.reason || '' },
      dot(asleep ? 'off' : c.tone),
      h('div.g-grow', h('div.g-small', h('b', c.name)), c.status === 'False' || (c.status && c.status !== 'True') ? h('div.g-small.g-muted', c.message || c.reason || '') : null),
      h('span.g-small.g-muted', asleep ? 'hibernated' : c.status === null ? 'not reported yet' : c.status === 'True' ? (c.since ? `healthy for ${fromNow(new Date(c.since).getTime()).replace(' ago', '')}` : 'healthy') : String(c.status).toLowerCase()))));
    const cons = arr(shoot.status && shoot.status.constraints).filter((c) => c.type !== 'UsesUnifiedHTTPProxyPort');
    const list = cons.length ? h('div.g-list', cons.map((c) => {
      const words = CONSTRAINTS[c.type] || { name: c.type };
      const ok = c.status === 'True';
      return h('div.g-li', { title: c.message || '' },
        dot(ok ? 'good' : c.status === 'False' ? 'warn' : 'off'),
        h('div.g-grow', h('div.g-small', h('b', words.name)), !ok ? h('div.g-small.g-muted', `${words.bad || ''} ${c.message || ''}`) : h('div.g-tiny.g-muted.g-ellipsis', c.message || c.reason || '')),
        chip(ok ? 'yes' : c.status === 'False' ? 'no' : c.status.toLowerCase(), ok ? 'good' : c.status === 'False' ? 'warn' : ''));
    })) : null;
    return [tiles, list ? h('div.g-section', h('div.g-label', 'Constraints'), list) : null];
  });
  m.redraw(props);
  return { update(p) { shoot = p.object; m.redraw(p); }, dispose: m.dispose };
}

// ---------------------------------------------------------- operation --

export function operation(root, props) {
  let shoot = props.object;
  const m = mount(root, () => {
    const op = lastOperation(shoot);
    const st = stateOf(shoot);
    if (!op) return empty('Gardener has not begun with it yet.');
    const errs = arr(shoot.status && shoot.status.lastErrors);
    const lm = shoot.status && shoot.status.lastMaintenance;
    return [
      h('div.g-op',
        h('div.g-op-head', h('span.g-op-big', op.progress === null ? '—' : `${op.progress}%`), h('b', `${op.type} ${op.state.toLowerCase()}`), h('span.g-muted.g-small', op.at ? fromNow(new Date(op.at).getTime()) : '')),
        bar(op.progress ?? 0, op.state === 'Succeeded' ? 'good' : op.tone),
        op.description ? h('div.g-small.g-muted', op.description) : null),
      ...errs.map((e) => h('div.g-err',
        h('div.g-row', dot('bad'), h('b.g-small', e.taskID ? `Task ${e.taskID}` : 'Error'), ...arr(e.codes).map((c) => chip(c, 'bad', ERROR_CODES[c] ? ERROR_CODES[c].words : ''))),
        arr(e.codes).some((c) => ERROR_CODES[c] && ERROR_CODES[c].yours) ? h('div.g-small', `This needs you: ${arr(e.codes).map((c) => ERROR_CODES[c] && ERROR_CODES[c].words).filter(Boolean).join('; ')}.`) : null,
        h('pre', e.description || ''),
        e.lastUpdateTime ? h('div.g-tiny.g-muted', `since ${fromNow(new Date(e.lastUpdateTime).getTime())}`) : null)),
      st.key === 'error' && op.state === 'Failed' ? h('div.g-note', h('b', 'Failed for good. '), 'Gardener does not try again by itself: fix the cause, then Retry.') : null,
      lm ? h('div.g-note', h('b', `Last maintenance ${String(lm.state || '').toLowerCase()}`), lm.triggeredTime ? ` · ${fromNow(new Date(lm.triggeredTime).getTime())}` : '', lm.description ? h('div.g-small', { style: { marginTop: '4px' } }, lm.description) : null, lm.failureReason ? h('div.g-small', lm.failureReason) : null) : null,
    ];
  });
  m.redraw(props);
  return { update(p) { shoot = p.object; m.redraw(p); }, dispose: m.dispose };
}

// ---------------------------------------------------------- workers --

export function workers(root, props, api) {
  let shoot = props.object;
  let profile = null;
  const m = mount(root, () => {
    const ws = workersOf(shoot);
    if (!ws.length) return empty('A workerless shoot: it has a control plane only.');
    const types = new Map(arr(profile && profile.spec && profile.spec.machineTypes).map((t) => [t.name, t]));
    const images = new Map(arr(profile && profile.spec && profile.spec.machineImages).map((i) => [i.name, i]));
    const top = Math.max(...ws.map((w) => Number(w.maximum) || 0), 1);
    return h('div.g-cards', ws.map((w) => {
      const t = types.get(w.machine && w.machine.type);
      const img = w.machine && w.machine.image;
      const iv = img && images.get(img.name);
      const newer = iv && img.version ? arr(iv.versions).filter((x) => x.classification === 'supported' && cmp(x.version, img.version) > 0).map((x) => x.version) : [];
      const min = Number(w.minimum) || 0;
      const max = Number(w.maximum) || 0;
      return h('div.g-card',
        h('div.g-card-head', h('span.g-h', w.name), h('span.g-row', { style: { marginLeft: 'auto' } }, chip(w.machine && w.machine.architecture || 'amd64', 'mono'), w.updateStrategy && w.updateStrategy !== 'AutoRollingUpdate' ? chip(w.updateStrategy) : null)),
        h('div.g-scale',
          h('div.g-spread', h('span.g-small', h('b.g-num', min === max ? `${min}` : `${min}–${max}`), h('span.g-muted', ' nodes')), h('span.g-tiny.g-muted', `surge ${w.maxSurge ?? 1} · unavailable ${w.maxUnavailable ?? 0}`)),
          h('div.g-scale-track', h('div.g-scale-range', { style: { left: `${(min / top) * 100}%`, width: `${Math.max(2, ((max - min) / top) * 100)}%` } }), h('div.g-scale-min', { style: { left: `${(min / top) * 100}%` } }))),
        h('dl.g-kv',
          h('dt', 'Machine'), h('dd', h('span.g-mono', w.machine && w.machine.type), t ? h('span.g-muted', ` · ${t.cpu} CPU · ${t.memory}${Number(t.gpu) ? ` · ${t.gpu} GPU` : ''}`) : null),
          h('dt', 'Image'), h('dd', h('span.g-mono', img ? `${img.name} ${img.version || ''}` : 'default'), newer.length ? h('span', ' ', chip(`↑ ${newer.sort(cmp).pop()}`, 'wait', 'A newer supported version')) : null),
          h('dt', 'Zones'), h('dd', h('span.g-row', arr(w.zones).map((z) => chip(z, 'mono')))),
          h('dt', 'Volume'), h('dd', w.volume ? `${w.volume.size || ''} ${w.volume.type || ''}` : '—'),
          w.cri ? [h('dt', 'Runtime'), h('dd', w.cri.name)] : null,
          w.kubernetes && w.kubernetes.version ? [h('dt', 'Kubernetes'), h('dd', h('span.g-mono', w.kubernetes.version))] : null,
          arr(w.taints).length ? [h('dt', 'Taints'), h('dd', h('span.g-row', arr(w.taints).map((x) => chip(`${x.key}${x.value ? '=' + x.value : ''}:${x.effect}`, 'mono'))))] : null,
          w.labels && Object.keys(w.labels).length ? [h('dt', 'Labels'), h('dd', h('span.g-row', Object.entries(w.labels).map(([k, v]) => chip(`${k}=${v}`, 'mono'))))] : null,
        ));
    }));
  });
  m.redraw(props);
  profileOf(api, shoot).then((p) => { profile = p; m.redraw(); });
  return { update(p) { shoot = p.object; m.redraw(p); }, dispose: m.dispose };
}

function cmp(a, b) {
  const x = String(a).split(/[.-]/).map((n) => parseInt(n, 10) || 0);
  const y = String(b).split(/[.-]/).map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  return 0;
}

// ---------------------------------------------------------- maintenance --

const ROTATION_WORDS = {
  certificateAuthorities: 'Certificate authorities', serviceAccountKey: 'Service account key', etcdEncryptionKey: 'etcd encryption key',
  observability: 'Observability passwords', sshKeypair: 'SSH key pair',
};

export function maintenance(root, props) {
  let shoot = props.object;
  const m = mount(root, () => {
    const now = Date.now();
    const mw = maintenanceWindow(shoot, now);
    const sp = shoot.spec || {};
    const au = (sp.maintenance && sp.maintenance.autoUpdate) || {};
    const scheds = schedules(shoot, now);
    const yes = (b, text) => h('span.g-check', h('span', { class: b ? 'yes' : 'no' }, b ? '✓' : '–'), text);
    const win = h('div.g-card',
      h('div.g-spread', h('span.g-label', 'Maintenance window'), mw && mw.inside ? chip('now', 'wait') : null),
      mw ? h('div', h('div', { style: { fontSize: '18px', fontWeight: 600 } }, mw.words),
        h('div.g-small.g-muted', mw.inside ? `Running, ends ${fromNow(mw.next.end, now)}` : `Next ${fromNow(mw.next.start, now)}: ${fmtDay(mw.next.start)}, ${fmtTime(mw.next.start)}–${fmtTime(mw.next.end)} your time`)) : empty('No window: Gardener chooses one.'),
      h('div.g-row', { style: { gap: '16px' } }, yes(au.kubernetesVersion !== false, 'Kubernetes patch updates'), yes(au.machineImageVersion !== false, 'Machine image updates')),
      sp.maintenance && sp.maintenance.confineSpecUpdateRollout ? h('div.g-note', h('b', 'Spec changes wait for the window. '), 'confineSpecUpdateRollout holds back every change of its spec until then.') : null);
    const hib = h('div.g-card',
      h('div.g-spread', h('span.g-label', 'Hibernation'), chip(isHibernated(shoot) ? 'hibernated' : 'awake', isHibernated(shoot) ? 'sleep' : 'good')),
      scheds.length ? h('div.g-list', scheds.map((s) => h('div.g-li',
        h('div.g-grow', h('div.g-small', h('b', s.words)), h('div.g-tiny.g-muted.g-mono', `${s.start || '—'} → ${s.end || '—'}`)),
        h('div.g-small.g-muted', { style: { textAlign: 'right' } },
          s.nextStart ? h('div', 'sleeps ', h('b', { style: { color: 'var(--text)' } }, fromNow(s.nextStart, now))) : null,
          s.nextEnd ? h('div', 'wakes ', h('b', { style: { color: 'var(--text)' } }, fromNow(s.nextEnd, now))) : null))))
        : h('div.g-small.g-muted', 'No schedule: it hibernates only when someone asks.'),
      constraintOf(shoot, 'HibernationPossible') && constraintOf(shoot, 'HibernationPossible').status === 'False' ? h('div.g-note', h('b', 'It cannot hibernate now. '), constraintOf(shoot, 'HibernationPossible').message || '') : null);
    const rs = rotationState(shoot);
    const rot = h('div.g-card', { style: { gridColumn: '1 / -1' } },
      h('span.g-label', 'Credentials rotation'),
      h('div.g-tablebox', h('table.g-table',
        h('thead', h('tr', h('th', 'Credential'), h('th', 'Phase'), h('th', 'Last begun'), h('th', 'Last completed'))),
        h('tbody', Object.entries(rs).map(([k, r]) => h('tr',
          h('td', ROTATION_WORDS[k]),
          h('td', r.phase ? chip(r.phase, r.phase === 'Completed' ? 'good' : r.phase === 'Prepared' ? 'warn' : 'wait') : (r.completed ? chip('Completed', 'good') : h('span.g-muted', '—')), r.pendingWorkers.length ? h('span.g-tiny.g-muted', ` waits for ${r.pendingWorkers.join(', ')}`) : null),
          h('td.g-small', r.initiated ? fromNow(new Date(r.initiated).getTime(), now) : h('span.g-muted', 'never')),
          h('td.g-small', r.completed ? fromNow(new Date(r.completed).getTime(), now) : h('span.g-muted', '—'))))))),
      rs.certificateAuthorities.phase === 'Prepared' || rs.serviceAccountKey.phase === 'Prepared'
        ? h('div.g-note', h('b', 'A rotation waits to be completed. '), 'New and old credentials are both valid until you complete it: get new kubeconfigs, then Rotate credentials → complete.') : null);
    return h('div.g-grid2', win, hib, rot);
  }, { tick: 30000 });
  m.redraw(props);
  return { update(p) { shoot = p.object; m.redraw(p); }, dispose: m.dispose };
}

// ---------------------------------------------------------- extensions --

const ADDONS = { kubernetesDashboard: 'Kubernetes dashboard', nginxIngress: 'NGINX ingress' };

export function extensions(root, props) {
  let shoot = props.object;
  const m = mount(root, () => {
    const sp = shoot.spec || {};
    const own = arr(sp.extensions);
    const fromLabels = Object.keys((shoot.metadata && shoot.metadata.labels) || {})
      .map((k) => /^extensions\.extensions\.gardener\.cloud\/(.+)$/.exec(k)).filter(Boolean).map((x) => x[1]);
    const auto = fromLabels.filter((x) => !own.some((e) => e.type === x));
    const addons = Object.entries(sp.addons || {}).filter(([, v]) => v && v.enabled);
    const sc = sp.systemComponents || {};
    const kinds = Object.keys((shoot.metadata && shoot.metadata.labels) || {}).map((k) => /^(networking|operatingsystemconfig|provider|containerruntime)\.extensions\.gardener\.cloud\/(.+)$/.exec(k)).filter(Boolean);
    return [
      h('div.g-section', h('div.g-label', 'Extensions it asks for'),
        own.length ? h('div.g-list', own.map((e) => h('div.g-li',
          dot(e.disabled ? 'off' : 'good'),
          h('div.g-grow', h('div.g-mono', e.type), e.providerConfig ? h('div.g-tiny.g-muted.g-ellipsis', `${e.providerConfig.kind || 'config'}: ${JSON.stringify(e.providerConfig).slice(0, 140)}`) : null),
          e.disabled ? chip('disabled') : chip('enabled', 'good')))) : empty('None in its spec.')),
      auto.length ? h('div.g-section', h('div.g-label', 'Enabled for it by Gardener'), h('div.g-row', auto.map((x) => chip(x, 'mono')))) : null,
      kinds.length ? h('div.g-section', h('div.g-label', 'Extensions that run it'), h('div.g-row', kinds.map((x) => chip(`${x[1]}: ${x[2]}`, 'mono')))) : null,
      h('div.g-grid2',
        h('div.g-section', h('div.g-label', 'Add-ons'), addons.length ? h('div.g-row', addons.map(([k]) => chip(ADDONS[k] || k, 'good'))) : h('div.g-small.g-muted', 'None.')),
        h('div.g-section', h('div.g-label', 'System components'), h('dl.g-kv',
          h('dt', 'CoreDNS autoscaling'), h('dd', (sc.coreDNS && sc.coreDNS.autoscaling && sc.coreDNS.autoscaling.mode) || 'horizontal'),
          h('dt', 'Node-local DNS'), h('dd', sc.nodeLocalDNS && sc.nodeLocalDNS.enabled ? 'on' : 'off')))),
    ];
  });
  m.redraw(props);
  return { update(p) { shoot = p.object; m.redraw(p); }, dispose: m.dispose };
}

// ---------------------------------------------------------- networking --

export function networking(root, props) {
  let shoot = props.object;
  const m = mount(root, () => {
    const sp = shoot.spec || {};
    const st = shoot.status || {};
    const n = sp.networking || {};
    const dns = sp.dns || {};
    const infra = (sp.provider && sp.provider.infrastructureConfig) || {};
    const zones = arr(infra.networks && infra.networks.zones);
    return [
      h('div.g-grid2',
        h('div.g-card', h('span.g-label', 'Cluster networks'), h('dl.g-kv',
          h('dt', 'Type'), h('dd', n.type || '—'),
          h('dt', 'IP families'), h('dd', arr(n.ipFamilies).join(', ') || 'IPv4'),
          h('dt', 'Nodes'), h('dd.g-mono', n.nodes || arr(st.networking && st.networking.nodes).join(', ') || '—'),
          h('dt', 'Pods'), h('dd.g-mono', n.pods || arr(st.networking && st.networking.pods).join(', ') || 'default'),
          h('dt', 'Services'), h('dd.g-mono', n.services || arr(st.networking && st.networking.services).join(', ') || 'default'),
          arr(st.networking && st.networking.egressCIDRs).length ? [h('dt', 'Egress'), h('dd.g-mono', arr(st.networking.egressCIDRs).join(', '))] : null)),
        h('div.g-card', h('span.g-label', 'DNS'), h('dl.g-kv',
          h('dt', 'Domain'), h('dd.g-mono', dns.domain || 'the default domain'),
          arr(dns.providers).length ? [h('dt', 'Providers'), h('dd', arr(dns.providers).map((p) => `${p.type || '?'}${p.primary ? ' (primary)' : ''}`).join(', '))] : null))),
      arr(st.advertisedAddresses).length ? h('div.g-section', h('div.g-label', 'Addresses'), h('div.g-tablebox', h('table.g-table',
        h('tbody', arr(st.advertisedAddresses).map((a) => h('tr', h('td.g-small.g-muted', a.name), h('td.g-mono', a.url))))))) : null,
      zones.length ? h('div.g-section', h('div.g-label', 'Infrastructure zones'), h('div.g-tablebox', h('table.g-table',
        h('thead', h('tr', h('th', 'Zone'), h('th', 'Workers'), h('th', 'Public'), h('th', 'Internal'))),
        h('tbody', zones.map((z) => h('tr', h('td.g-mono', z.name), h('td.g-mono', z.workers || z.worker || '—'), h('td.g-mono', z.public || '—'), h('td.g-mono', z.internal || '—'))))))) : null,
    ];
  });
  m.redraw(props);
  return { update(p) { shoot = p.object; m.redraw(p); }, dispose: m.dispose };
}

// ---------------------------------------------------------- access --

// access gets a kubeconfig of the shoot from Gardener: the subresource
// viewerkubeconfig (read-only) or adminkubeconfig, made for a few
// minutes. Thatch has no command yet that takes a kubeconfig from a
// plugin as a context; until then it is shown, to copy, and never kept.
// openLinked asks Thatch to add the shoot as a linked context: Thatch
// keeps only the recipe (a POST of a viewer or admin kubeconfig request
// through the garden's context) and makes the kubeconfig when it needs it.
export function openLinked(api, shoot, role) {
  const kind = role === 'admin' ? 'AdminKubeconfigRequest' : 'ViewerKubeconfigRequest';
  return api.addLinkedContext({
    name: shoot.metadata.name,
    badge: role,
    request: {
      method: 'POST',
      path: `${G}/namespaces/${enc(shoot.metadata.namespace)}/shoots/${enc(shoot.metadata.name)}/${role}kubeconfig`,
      body: { apiVersion: 'authentication.gardener.cloud/v1alpha1', kind, spec: { expirationSeconds: 600 } },
    },
    kubeconfigPath: '.status.kubeconfig',
    expiresPath: '.status.expirationTimestamp',
  });
}

// openButtons: "Open in Thatch" as a viewer or as an admin, and what came of it.
function openButtons(api, shoot, state, redraw) {
  const asleep = isHibernated(shoot);
  const go = async (role) => {
    state.busy = role; state.err = ''; state.done = ''; redraw();
    try {
      const r = await openLinked(api, shoot, role);
      state.done = r && r.added ? `Added as ${r.name}.` : r && r.existed ? `${r.name} is there already.` : '';
    } catch (e) {
      state.err = e.message;
    }
    state.busy = ''; redraw();
  };
  return [
    h('div.g-row',
      h('button.g-btn.primary', { disabled: !!state.busy || asleep, onclick: () => go('viewer'), title: 'Read-only: Gardener\'s viewer kubeconfig' }, state.busy === 'viewer' ? 'Opening…' : 'Open in Thatch (viewer)'),
      h('button.g-btn', { disabled: !!state.busy || asleep, onclick: () => go('admin'), title: 'Cluster admin: Gardener\'s admin kubeconfig' }, state.busy === 'admin' ? 'Opening…' : 'Open in Thatch (admin)')),
    asleep ? h('div.g-small.g-muted', 'It is hibernated: its API server answers once it wakes up.') : null,
    state.done ? h('div.g-small.g-muted', state.done) : null,
    state.err ? h('div.g-err', h('div.g-small', state.err)) : null,
  ];
}

export function access(root, props, api) {
  let shoot = props.object;
  let got = null; // { kind, text, server, expires }
  let busy = '';
  let err = '';
  let note = '';
  let shown = false;
  const open = { busy: '', err: '', done: '' };
  const fetchConfig = async (kind) => {
    busy = kind; err = ''; note = ''; got = null; shown = false; m.redraw();
    try {
      const r = await api.json(`${G}/namespaces/${enc(shoot.metadata.namespace)}/shoots/${enc(shoot.metadata.name)}/${kind}`, {
        method: 'POST',
        body: { apiVersion: 'authentication.gardener.cloud/v1alpha1', kind: kind === 'adminkubeconfig' ? 'AdminKubeconfigRequest' : 'ViewerKubeconfigRequest', spec: { expirationSeconds: 600 } },
      });
      const text = atob((r && r.status && r.status.kubeconfig) || '');
      const server = (/server:\s*(\S+)/.exec(text) || [])[1] || '';
      got = { kind, text, server, expires: r && r.status && r.status.expirationTimestamp };
    } catch (e) {
      err = e.message;
    }
    busy = '';
    m.redraw();
  };
  const copy = async () => {
    try {
      await api.clipboard.writeText(got.text);
      note = 'Copied.';
      err = '';
    } catch (e) {
      err = `It could not be copied: ${e.message}. Show it and copy it by hand.`;
    }
    m.redraw();
  };
  const m = mount(root, () => [
    h('div.g-card',
      h('div.g-h', 'Open in Thatch'),
      h('div.g-small.g-muted', 'As a context of its own, under this garden on the start page. Thatch keeps only how to ask Gardener for a kubeconfig (valid for 10 minutes, asked again when it ends), never the kubeconfig itself.'),
      ...openButtons(api, shoot, open, () => m.redraw())),
    h('div.g-card',
      h('div.g-h', 'Kubeconfig'),
      h('div.g-small.g-muted', 'For kubectl and other tools: Gardener makes it for your user, valid for 10 minutes. Nothing of it is kept by Thatch.'),
      h('div.g-row',
        h('button.g-btn', { disabled: !!busy, onclick: () => fetchConfig('viewerkubeconfig') }, busy === 'viewerkubeconfig' ? 'Getting…' : 'Viewer (read-only)'),
        h('button.g-btn', { disabled: !!busy, onclick: () => fetchConfig('adminkubeconfig') }, busy === 'adminkubeconfig' ? 'Getting…' : 'Admin')),
      err ? h('div.g-err', h('div.g-small', err)) : null,
      got ? h('div.g-section',
        h('div.g-row', chip(got.kind === 'adminkubeconfig' ? 'admin' : 'viewer', got.kind === 'adminkubeconfig' ? 'warn' : 'good'), h('span.g-mono.g-small', got.server), got.expires ? h('span.g-small.g-muted', `expires ${fromNow(new Date(got.expires).getTime())}`) : null),
        h('div.g-row', h('button.g-btn', { onclick: copy }, 'Copy'), h('button.g-btn', { onclick: () => { shown = !shown; m.redraw(); } }, shown ? 'Hide' : 'Show'), h('button.g-btn', { onclick: () => { got = null; shown = false; note = ''; m.redraw(); } }, 'Forget'), note ? h('span.g-small.g-muted', note) : null),
        shown ? h('pre.g-secret', got.text) : null) : null),
  ]);
  m.redraw(props);
  return { update(p) { shoot = p.object; m.redraw(p); }, dispose: () => { got = null; m.dispose(); } };
}

// ---------------------------------------------------------- home --

// versions: the project's shoots' Kubernetes versions against their
// CloudProfiles: which expire, which can be updated.
export function versions(root, props, api) {
  let shoots = null;
  let err = '';
  const byProfile = new Map();
  let alive = true;
  const m = mount(root, () => {
    if (err) return empty(err);
    if (!shoots) return h('div.g-small.g-muted', 'Reading…');
    if (!shoots.length) return empty('No shoots here.');
    const rows = shoots.map((s) => {
      const ref = profileRef(s);
      const p = ref ? byProfile.get(`${ref.kind}/${ref.name}`) : null;
      return { s, v: versionInfo(s, p || null) };
    }).filter((x) => x.v).sort((a, b) => (a.v.expiresInDays ?? 1e9) - (b.v.expiresInDays ?? 1e9) || a.s.metadata.name.localeCompare(b.s.metadata.name));
    return h('div.g-tablebox', h('table.g-table',
      h('thead', h('tr', h('th', 'Shoot'), h('th', 'Version'), h('th', 'Expires'), h('th', 'Update'))),
      h('tbody', rows.map(({ s, v }) => h('tr.clickable', { onclick: () => goShoot(api, s) },
        h('td.g-mono', s.metadata.name),
        h('td', h('span.g-mono', v.current), v.classification && v.classification !== 'supported' ? h('span', ' ', chip(v.classification, v.classification === 'deprecated' ? 'warn' : '')) : null),
        h('td.g-small', v.expires ? h('span', { class: v.expiresInDays < 30 ? '' : 'g-muted', style: v.expiresInDays < 30 ? { color: 'var(--danger)' } : null }, `${fmtDate(v.expires)} · ${v.expiresInDays < 0 ? 'expired' : `${v.expiresInDays}d`}`) : h('span.g-muted', '—')),
        h('td', v.best ? chip(`↑ ${v.best}`, 'wait', v.updates.map((u) => `${u.version} (${u.kind}, ${u.classification})`).join('\n')) : h('span.g-small.g-muted', 'newest')))))));
  });
  const load = async () => {
    try {
      shoots = await shootsOf(api, nsOf(props));
      err = '';
      const refs = new Map();
      for (const s of shoots) { const r = profileRef(s); if (r) refs.set(`${r.kind}/${r.name}`, s); }
      m.redraw();
      await Promise.all([...refs].map(async ([k, s]) => { byProfile.set(k, await profileOf(api, s)); }));
    } catch (e) {
      err = e.status === 403 ? 'You may not list the shoots here.' : e.message;
    }
    if (alive) m.redraw();
  };
  m.redraw(props);
  load();
  const t = setInterval(load, 60000);
  return { update(p) { props = p; load(); }, dispose: () => { alive = false; clearInterval(t); m.dispose(); } };
}

// upcoming: what happens to the project's shoots in the next days: their
// maintenance windows, and their scheduled hibernations and wake-ups.
export function upcoming(root, props, api) {
  let shoots = null;
  let err = '';
  let alive = true;
  const m = mount(root, () => {
    if (err) return empty(err);
    if (!shoots) return h('div.g-small.g-muted', 'Reading…');
    const now = Date.now();
    const until = now + 3 * 86400000;
    const evs = [];
    for (const s of shoots) {
      const mw = maintenanceWindow(s, now);
      if (mw) {
        for (let t = mw.next.start, i = 0; t < until && i < 3; t += 86400000, i++) evs.push({ t, s, what: 'maintenance', tone: 'wait', text: `maintenance until ${fmtTime(t + (mw.next.end - mw.next.start))}`, now: mw.inside && i === 0 });
      }
      for (const sc of schedules(s, now)) {
        if (sc.nextStart && sc.nextStart < until) evs.push({ t: sc.nextStart, s, what: 'sleep', tone: 'sleep', text: 'hibernates' });
        if (sc.nextEnd && sc.nextEnd < until) evs.push({ t: sc.nextEnd, s, what: 'wake', tone: 'good', text: 'wakes up' });
      }
    }
    evs.sort((a, b) => a.t - b.t || a.s.metadata.name.localeCompare(b.s.metadata.name));
    if (!evs.length) return empty('Nothing scheduled in the next three days.');
    // Shoots that share a time and what happens are one line.
    const groups = [];
    for (const e of evs) {
      const g = groups[groups.length - 1];
      if (g && g.t === e.t && g.what === e.what && g.text === e.text) g.shoots.push(e.s);
      else groups.push({ ...e, shoots: [e.s] });
    }
    const out = [];
    let day = '';
    for (const g of groups.slice(0, 10)) {
      const d = new Date(g.t).toDateString() === new Date(now).toDateString() ? 'Today'
        : new Date(g.t).toDateString() === new Date(now + 86400000).toDateString() ? 'Tomorrow' : fmtDay(g.t);
      if (d !== day) { day = d; out.push(h('div.g-day', d)); }
      const names = g.shoots.slice(0, 2).map((s, i) => h('span', i ? ', ' : '', h('a.g-mono.g-small.g-link', { onclick: (ev) => { ev.stopPropagation(); goShoot(api, s); } }, s.metadata.name)));
      if (g.shoots.length > 2) names.push(h('span.g-small.g-muted', ` and ${g.shoots.length - 2} more`));
      out.push(h('div.g-when-t', g.now ? 'now' : fmtTime(g.t)),
        h('div.g-li', { style: { padding: '4px 0' }, title: g.shoots.map((s) => s.metadata.name).join('\n') }, dot(g.tone), h('span', ...names), h('span.g-small.g-muted', { style: { whiteSpace: 'nowrap' } }, g.text)));
    }
    if (groups.length > 10) out.push(h('div'), h('div.g-small.g-muted', `and ${groups.length - 10} more in the next three days`));
    return h('div.g-when', out);
  }, { tick: 60000 });
  const load = async () => {
    try { shoots = await shootsOf(api, nsOf(props)); err = ''; } catch (e) { err = e.status === 403 ? 'You may not list the shoots here.' : e.message; }
    if (alive) m.redraw();
  };
  m.redraw(props);
  load();
  const t = setInterval(load, 60000);
  return { update(p) { props = p; load(); }, dispose: () => { alive = false; clearInterval(t); m.dispose(); } };
}

// ---------------------------------------------------------- projects --

const ROLE_TONE = { owner: 'warn', admin: 'wait', uam: '', viewer: '', serviceaccountmanager: '' };

// members: a project's members and their roles. Service accounts are
// members too: system:serviceaccount:<namespace>:<name>.
export function members(root, props) {
  let project = props.object;
  const m = mount(root, () => {
    const ms = arr(project.spec && project.spec.members);
    if (!ms.length) return empty('It has no members.');
    const roles = (x) => [...new Set([x.role, ...arr(x.roles)].filter(Boolean))];
    const kindOf = (x) => (x.kind === 'ServiceAccount' || /^system:serviceaccount:/.test(x.name) ? 'service account' : x.kind === 'Group' ? 'group' : 'user');
    const sorted = [...ms].sort((a, b) => kindOf(a).localeCompare(kindOf(b)) || String(a.name).localeCompare(String(b.name)));
    return [
      h('div.g-row', chip(`${ms.filter((x) => kindOf(x) === 'user').length} users`), chip(`${ms.filter((x) => kindOf(x) === 'service account').length} service accounts`), ms.some((x) => kindOf(x) === 'group') ? chip(`${ms.filter((x) => kindOf(x) === 'group').length} groups`) : null),
      h('div.g-tablebox', h('table.g-table',
        h('thead', h('tr', h('th', 'Member'), h('th', 'Kind'), h('th', 'Roles'))),
        h('tbody', sorted.map((x) => h('tr',
          h('td.g-mono', String(x.name).replace(/^system:serviceaccount:/, '')),
          h('td.g-small.g-muted', kindOf(x)),
          h('td', h('span.g-row', roles(x).map((r) => chip(r, ROLE_TONE[r] ?? '')))))))))];
  });
  m.redraw(props);
  return { update(p) { project = p.object; m.redraw(p); }, dispose: m.dispose };
}

// ---------------------------------------------------------- cloud profiles --

export function profileView(root, props) {
  let profile = props.object;
  const m = mount(root, () => {
    const vs = versionsOf(profile);
    const imgs = arr(profile.spec && profile.spec.machineImages);
    const regions = arr(profile.spec && profile.spec.regions);
    const minors = new Map();
    for (const v of vs) { const k = v.version.split('.').slice(0, 2).join('.'); if (!minors.has(k)) minors.set(k, []); minors.get(k).push(v); }
    return [
      h('div.g-row', chip(`${(profile.spec && profile.spec.type) || '?'}`, 'mono'), chip(`${regions.length} regions`), chip(`${arr(profile.spec && profile.spec.machineTypes).length} machine types`), chip(`${imgs.length} machine images`)),
      h('div.g-section', h('div.g-label', 'Kubernetes versions'), h('div.g-tablebox', h('table.g-table',
        h('thead', h('tr', h('th', 'Minor'), h('th', 'Versions'), h('th', 'Until'))),
        h('tbody', [...minors].map(([minor, list]) => h('tr',
          h('td.g-mono', minor),
          h('td', h('span.g-row', list.map((v) => chip(v.version, v.expired ? '' : v.classification === 'supported' ? 'good' : v.classification === 'preview' ? 'wait' : 'warn', v.classification)))),
          h('td.g-small.g-muted', list[0].expires ? fmtDate(list[0].expires) : '—'))))))),
      h('div.g-section', h('div.g-label', 'Machine images'), h('div.g-list', imgs.map((i) => {
        const sup = arr(i.versions).filter((v) => v.classification === 'supported').map((v) => v.version).sort(cmp);
        return h('div.g-li', h('span.g-mono', i.name), h('span.g-grow'), h('span.g-small.g-muted', `${arr(i.versions).length} versions`), sup.length ? chip(`supported ${sup.pop()}`, 'good') : null);
      }))),
    ];
  });
  m.redraw(props);
  return { update(p) { profile = p.object; m.redraw(p); }, dispose: m.dispose };
}
