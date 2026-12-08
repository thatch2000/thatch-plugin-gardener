// SPDX-FileCopyrightText: Malte Janduda
// SPDX-License-Identifier: Apache-2.0

// What a shoot's fields mean, as Gardener's API (core.gardener.cloud/
// v1beta1) and its dashboard mean them: its state, its health from its
// conditions, its last operation, its Kubernetes version against its
// CloudProfile, its workers, its maintenance window and hibernation
// schedules. Pure functions of objects, with no DOM and no requests:
// the plugin's views, values and forms use them, and the tests.

const isObj = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const arr = (v) => (Array.isArray(v) ? v : []);

// ---------------------------------------------------------- conditions --

// HEALTH are a shoot's health conditions, in the dashboard's order, with
// its short names.
export const HEALTH = [
  { type: 'APIServerAvailable', short: 'API', name: 'API server' },
  { type: 'ControlPlaneHealthy', short: 'CP', name: 'Control plane' },
  { type: 'ObservabilityComponentsHealthy', short: 'OC', name: 'Observability' },
  { type: 'EveryNodeReady', short: 'N', name: 'Nodes' },
  { type: 'SystemComponentsHealthy', short: 'SC', name: 'System components' },
];

// CONSTRAINTS are what status.constraints say, in words: whether a True
// is good, and what a False means.
export const CONSTRAINTS = {
  HibernationPossible: { name: 'Hibernation possible', bad: 'It cannot be hibernated: a webhook in the cluster would stop its control plane from coming back.' },
  MaintenancePreconditionsSatisfied: { name: 'Maintenance preconditions', bad: 'Its maintenance cannot run: a webhook in the cluster would block it. Kubernetes and image updates wait.' },
  CACertificateValiditiesAcceptable: { name: 'CA certificates', bad: 'A certificate authority expires soon: rotate the CA.' },
  CRDsWithProblematicConversionWebhooks: { name: 'CRD conversion webhooks', bad: 'CRDs with conversion webhooks and several stored versions can break its reconciliation.' },
  ManualInPlaceWorkersUpdated: { name: 'In-place worker updates', bad: 'Worker pools wait for a manual in-place update.' },
  ManagedResourcesHonored: { name: 'Managed resources honored', bad: 'Some of its control plane\'s managed resources are ignored.' },
  AutomaticCredentialsRotationPossible: { name: 'Automatic credentials rotation', bad: 'The automatic rotation of its etcd encryption key cannot run in the next maintenance.' },
  UsesUnifiedHTTPProxyPort: { name: 'Unified HTTP proxy port', bad: 'It does not use the unified HTTP proxy port yet.' },
  PreservedFailedMachinesAbsent: { name: 'No preserved failed machines', bad: 'Failed machines are preserved for analysis.' },
};

export const conditionOf = (o, type) => arr(o && o.status && o.status.conditions).find((c) => c && c.type === type) || null;
export const constraintOf = (o, type) => arr(o && o.status && o.status.constraints).find((c) => c && c.type === type) || null;

// toneOfStatus is a condition's tone: True good, False bad, Progressing
// wait, anything else (Unknown) warn; none when it is not there.
export function toneOfStatus(s) {
  if (s === 'True') return 'good';
  if (s === 'False') return 'bad';
  if (s === 'Progressing') return 'wait';
  if (s === undefined || s === null) return 'off';
  return 'warn';
}

// health is a shoot's health conditions, each { type, short, name, status,
// tone, reason, message, since }; a hibernated shoot's are 'off'.
export function health(shoot) {
  const asleep = isHibernated(shoot);
  return HEALTH.map((h) => {
    const c = conditionOf(shoot, h.type);
    return {
      ...h,
      status: c ? c.status : null,
      tone: asleep ? 'off' : toneOfStatus(c && c.status),
      reason: (c && c.reason) || '',
      message: (c && c.message) || '',
      since: (c && c.lastTransitionTime) || null,
      codes: arr(c && c.codes),
    };
  });
}

// ---------------------------------------------------------- state --

export const isHibernated = (s) => !!(s && s.status && s.status.hibernated);
export const wantsHibernation = (s) => !!(s && s.spec && s.spec.hibernation && s.spec.hibernation.enabled);
const lastOp = (s) => (s && s.status && s.status.lastOperation) || null;
const lastErrors = (s) => arr(s && s.status && s.status.lastErrors);

// ERROR_CODES are Gardener's error codes in words, and whether the person
// can do something about them (their credentials, quota, configuration).
export const ERROR_CODES = {
  ERR_INFRA_UNAUTHENTICATED: { words: 'the infrastructure does not accept its credentials', yours: true },
  ERR_INFRA_UNAUTHORIZED: { words: 'its credentials may not do this on the infrastructure', yours: true },
  ERR_INFRA_QUOTA_EXCEEDED: { words: 'an infrastructure quota is exceeded', yours: true },
  ERR_INFRA_RATE_LIMITS_EXCEEDED: { words: 'the infrastructure\'s rate limits are exceeded', yours: false },
  ERR_INFRA_DEPENDENCIES: { words: 'objects on the infrastructure depend on what is to be deleted', yours: true },
  ERR_RETRYABLE_INFRA_DEPENDENCIES: { words: 'objects on the infrastructure depend on it; it is retried', yours: false },
  ERR_INFRA_RESOURCES_DEPLETED: { words: 'the infrastructure has no more of a resource (machines of the type, in the zone)', yours: true },
  ERR_CLEANUP_CLUSTER_RESOURCES: { words: 'resources in the cluster are stuck in deletion', yours: true },
  ERR_CONFIGURATION_PROBLEM: { words: 'its configuration is wrong', yours: true },
  ERR_RETRYABLE_CONFIGURATION_PROBLEM: { words: 'its configuration is wrong; it is retried', yours: true },
  ERR_PROBLEMATIC_WEBHOOK: { words: 'a webhook in the cluster gets in the way', yours: true },
};

// stateOf is a shoot's state, as tiles and lists show it: { key, tone,
// label, text }. key is one of healthy, progressing, error, hibernated,
// deleting, unknown; the dashboard's status label
// (shoot.gardener.cloud/status) agrees with it on the first three.
export function stateOf(shoot) {
  const op = lastOp(shoot);
  const errs = lastErrors(shoot);
  const st = (shoot && shoot.status) || {};
  const deleting = !!(shoot && shoot.metadata && shoot.metadata.deletionTimestamp);
  const failed = op && (op.state === 'Failed' || op.state === 'Error');
  const busy = op && (op.state === 'Processing' || op.state === 'Pending');
  const pct = op && Number.isFinite(op.progress) ? ` ${op.progress}%` : '';
  if (deleting) {
    if (failed) return { key: 'error', tone: 'bad', label: 'deletion failed', text: errorText(shoot) || op.description || '' };
    return { key: 'deleting', tone: 'wait', label: `deleting${pct}`, text: (op && op.description) || 'Being deleted.' };
  }
  if (failed || (errs.length && op && op.state !== 'Succeeded')) {
    return { key: 'error', tone: 'bad', label: `${opWord(op)} ${op && op.state === 'Failed' ? 'failed' : 'error'}`, text: errorText(shoot) || (op && op.description) || '' };
  }
  if (!st.lastOperation && !st.conditions) return { key: 'progressing', tone: 'wait', label: 'new', text: 'Gardener has not taken it up yet.' };
  if (busy) {
    const word = op.type === 'Create' ? 'creating' : op.type === 'Delete' ? 'deleting'
      : wantsHibernation(shoot) && !isHibernated(shoot) ? 'hibernating'
        : !wantsHibernation(shoot) && isHibernated(shoot) ? 'waking up' : 'reconciling';
    return { key: 'progressing', tone: 'wait', label: `${word}${pct}`, text: op.description || '' };
  }
  if (isHibernated(shoot)) {
    if (!wantsHibernation(shoot)) return { key: 'progressing', tone: 'wait', label: 'waking up', text: 'It was asked to wake up.' };
    return { key: 'hibernated', tone: 'sleep', label: 'hibernated', text: 'Its control plane and nodes are scaled down; it costs little and does nothing until it wakes up.' };
  }
  if (wantsHibernation(shoot)) return { key: 'progressing', tone: 'wait', label: 'hibernating', text: 'It was asked to hibernate.' };
  const hs = health(shoot);
  const bad = hs.filter((h) => h.status === 'False');
  const prog = hs.filter((h) => h.status === 'Progressing');
  const unk = hs.filter((h) => h.status === 'Unknown');
  if (bad.length) return { key: 'error', tone: 'bad', label: 'unhealthy', text: bad.map((h) => `${h.name}: ${h.message || h.reason}`).join(' · ') };
  if (prog.length) return { key: 'progressing', tone: 'wait', label: 'progressing', text: prog.map((h) => `${h.name}: ${h.message || h.reason}`).join(' · ') };
  if (unk.length) return { key: 'unknown', tone: 'warn', label: 'unknown', text: unk.map((h) => `${h.name}: ${h.message || h.reason}`).join(' · ') };
  return { key: 'healthy', tone: 'good', label: 'healthy', text: 'Its control plane, nodes and system components are all healthy.' };
}

const opWord = (op) => ((op && op.type) || 'operation').toLowerCase();

// errorText is a shoot's last errors in words: each its codes' words and
// its description's first line.
export function errorText(shoot) {
  return lastErrors(shoot).map((e) => {
    const words = arr(e.codes).map((c) => (ERROR_CODES[c] ? ERROR_CODES[c].words : c)).join('; ');
    const first = String(e.description || '').split('\n')[0];
    return words ? `${words}: ${first}` : first;
  }).filter(Boolean).join(' · ');
}

// lastOperation is the last operation in words: { type, state, progress,
// text, tone, at, description }.
export function lastOperation(shoot) {
  const op = lastOp(shoot);
  if (!op) return null;
  const tone = op.state === 'Succeeded' ? 'good' : op.state === 'Failed' ? 'bad' : op.state === 'Error' ? 'bad'
    : op.state === 'Aborted' ? 'warn' : 'wait';
  const pct = Number.isFinite(op.progress) && op.state !== 'Succeeded' ? ` · ${op.progress}%` : '';
  return { type: op.type || '', state: op.state || '', progress: Number.isFinite(op.progress) ? op.progress : null,
    text: `${op.type || 'Operation'} ${String(op.state || '').toLowerCase()}${pct}`, tone, at: op.lastUpdateTime || null, description: op.description || '' };
}

// attention are the reasons a shoot needs a person: [{ tone, title, text,
// action }], the most severe first. profile: its CloudProfile, or null.
export function attention(shoot, profile, now = Date.now()) {
  const out = [];
  const op = lastOp(shoot);
  if (op && (op.state === 'Failed' || op.state === 'Error')) {
    out.push({ tone: 'bad', title: `${op.type || 'Operation'} ${op.state === 'Failed' ? 'failed' : 'has errors'}`, text: errorText(shoot) || op.description || '', action: op.state === 'Failed' ? 'retry' : '' });
  }
  if (!isHibernated(shoot)) {
    for (const h of health(shoot)) {
      if (h.status === 'False') out.push({ tone: 'bad', title: `${h.name} unhealthy`, text: h.message || h.reason });
      else if (h.status === 'Unknown') out.push({ tone: 'warn', title: `${h.name} unknown`, text: h.message || h.reason });
    }
  }
  for (const c of arr(shoot && shoot.status && shoot.status.constraints)) {
    if (c.status === 'False' && CONSTRAINTS[c.type] && c.type !== 'UsesUnifiedHTTPProxyPort') {
      out.push({ tone: 'warn', title: CONSTRAINTS[c.type].name, text: `${CONSTRAINTS[c.type].bad}${c.message ? ` ${c.message}` : ''}` });
    }
  }
  const v = versionInfo(shoot, profile, now);
  if (v && v.expires && v.expiresInDays !== null && v.expiresInDays < 60) {
    const when = v.expiresInDays < 0 ? `expired ${-v.expiresInDays} days ago` : `expires in ${v.expiresInDays} days`;
    const auto = shoot.spec.maintenance && shoot.spec.maintenance.autoUpdate && shoot.spec.maintenance.autoUpdate.kubernetesVersion;
    out.push({ tone: v.expiresInDays < 14 ? 'bad' : 'warn', title: `Kubernetes ${v.current} ${when}`,
      text: `Its CloudProfile ends ${v.current} on ${v.expires.slice(0, 10)}.${v.updates.length ? ` Update to ${v.best}.` : ''}${auto ? ' Auto-update is on: its maintenance updates it.' : ' Then its maintenance updates it, whether auto-update is on or not.'}`,
      action: v.updates.length ? 'update-kubernetes' : '' });
  }
  const order = { bad: 0, warn: 1, wait: 2 };
  return out.sort((a, b) => (order[a.tone] ?? 3) - (order[b.tone] ?? 3));
}

// ---------------------------------------------------------- versions --

// parseVersion reads "1.36.5" as [1, 36, 5]; null when it is none.
export function parseVersion(v) {
  const m = /^v?(\d+)\.(\d+)(?:\.(\d+))?/.exec(String(v || ''));
  return m ? [Number(m[1]), Number(m[2]), Number(m[3] || 0)] : null;
}

export function compareVersions(a, b) {
  const x = parseVersion(a);
  const y = parseVersion(b);
  if (!x || !y) return 0;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}

const DAY = 86400000;

// versionsOf are a CloudProfile's Kubernetes versions: [{ version,
// classification, expires, expired }], newest first.
export function versionsOf(profile, now = Date.now()) {
  const vs = arr(profile && profile.spec && profile.spec.kubernetes && profile.spec.kubernetes.versions);
  return vs.map((v) => {
    const expires = v.expirationDate || null;
    const cls = v.classification || (v.lifecycle && v.lifecycle.length ? lifecycleNow(v.lifecycle, now) : 'supported');
    return { version: v.version, classification: cls, expires, expired: !!(expires && new Date(expires).getTime() <= now) || cls === 'expired' };
  }).filter((v) => parseVersion(v.version)).sort((a, b) => compareVersions(b.version, a.version));
}

// lifecycleNow is the classification a version's lifecycle (newer
// CloudProfiles: [{ classification, startTime }]) gives now.
function lifecycleNow(lifecycle, now) {
  let cur = 'supported';
  for (const l of [...lifecycle].sort((a, b) => new Date(a.startTime || 0) - new Date(b.startTime || 0))) {
    if (!l.startTime || new Date(l.startTime).getTime() <= now) cur = l.classification;
  }
  return cur;
}

// versionInfo is a shoot's Kubernetes version as its CloudProfile sees
// it: { current, classification, expires, expiresInDays, updates: [{
// version, classification, expires, kind: 'patch' | 'minor' }], patch,
// minor, best }. Gardener updates a patch to any later one of its minor,
// and a minor only to the next minor's versions (none skipped); an
// expired version is no target.
export function versionInfo(shoot, profile, now = Date.now()) {
  const current = shoot && shoot.spec && shoot.spec.kubernetes && shoot.spec.kubernetes.version;
  const cur = parseVersion(current);
  if (!cur) return null;
  const all = versionsOf(profile, now);
  const mine = all.find((v) => v.version === current);
  const updates = all.filter((v) => !v.expired && compareVersions(v.version, current) > 0).filter((v) => {
    const p = parseVersion(v.version);
    return p[0] === cur[0] && (p[1] === cur[1] || p[1] === cur[1] + 1);
  }).map((v) => ({ ...v, kind: parseVersion(v.version)[1] === cur[1] ? 'patch' : 'minor' }));
  const pick = (list) => list.find((v) => v.classification === 'supported') || list.find((v) => v.classification !== 'preview') || list[0] || null;
  const patch = pick(updates.filter((u) => u.kind === 'patch'));
  const minor = pick(updates.filter((u) => u.kind === 'minor'));
  const expires = mine ? mine.expires : null;
  return {
    current,
    classification: mine ? mine.classification : (profile ? 'unknown' : ''),
    expires,
    expiresInDays: expires ? Math.floor((new Date(expires).getTime() - now) / DAY) : null,
    updates,
    patch: patch ? patch.version : null,
    minor: minor ? minor.version : null,
    best: patch ? patch.version : minor ? minor.version : null,
  };
}

// ---------------------------------------------------------- workers --

export const workersOf = (shoot) => arr(shoot && shoot.spec && shoot.spec.provider && shoot.spec.provider.workers);

// workersSummary is a shoot's workers in a few words: "2 pools · 1–3 ·
// m.large, m.xlarge"; a workerless shoot says so.
export function workersSummary(shoot) {
  const ws = workersOf(shoot);
  if (!ws.length) return { text: 'workerless', min: 0, max: 0, types: [] };
  const min = ws.reduce((s, w) => s + (Number(w.minimum) || 0), 0);
  const max = ws.reduce((s, w) => s + (Number(w.maximum) || 0), 0);
  const types = [...new Set(ws.map((w) => w.machine && w.machine.type).filter(Boolean))];
  const range = min === max ? `${min}` : `${min}–${max}`;
  return { text: `${range} · ${types.join(', ')}`, min, max, types, pools: ws.length };
}

// ---------------------------------------------------------- maintenance --

// parseWindowTime reads Gardener's maintenance time "030000+0100": { h, m,
// s, offset } with offset in minutes east of UTC.
export function parseWindowTime(t) {
  const m = /^(\d{2})(\d{2})(\d{2})([+-])(\d{2})(\d{2})$/.exec(String(t || ''));
  if (!m) return null;
  const off = (Number(m[5]) * 60 + Number(m[6])) * (m[4] === '-' ? -1 : 1);
  return { h: Number(m[1]), m: Number(m[2]), s: Number(m[3]), offset: off };
}

// formatWindowTime makes Gardener's time of h:m at an offset.
export function formatWindowTime(h, m, offset) {
  const p = (n) => String(n).padStart(2, '0');
  const o = Math.abs(offset);
  return `${p(h)}${p(m)}00${offset < 0 ? '-' : '+'}${p(Math.floor(o / 60))}${p(o % 60)}`;
}

const utcOffsetWords = (min) => (min === 0 ? 'UTC' : `UTC${min > 0 ? '+' : '−'}${Math.floor(Math.abs(min) / 60)}${Math.abs(min) % 60 ? `:${String(Math.abs(min) % 60).padStart(2, '0')}` : ''}`);

// maintenanceWindow is a shoot's window: { begin, end, words, next: {
// start, end } (ms), inside } for now.
export function maintenanceWindow(shoot, now = Date.now()) {
  const tw = shoot && shoot.spec && shoot.spec.maintenance && shoot.spec.maintenance.timeWindow;
  const b = parseWindowTime(tw && tw.begin);
  const e = parseWindowTime(tw && tw.end);
  if (!b || !e) return null;
  // seconds of the UTC day each is at
  const bs = ((b.h * 3600 + b.m * 60 + b.s - b.offset * 60) % 86400 + 86400) % 86400;
  let len = ((e.h * 3600 + e.m * 60 + e.s - e.offset * 60) % 86400 + 86400) % 86400 - bs;
  if (len <= 0) len += 86400;
  const day = Math.floor(now / DAY) * DAY;
  let start = day + bs * 1000;
  // the window that is running or the next
  if (start + len * 1000 <= now) start += DAY;
  if (start - DAY + len * 1000 > now) start -= DAY;
  const p = (n) => String(n).padStart(2, '0');
  return {
    begin: tw.begin, end: tw.end,
    words: `${p(b.h)}:${p(b.m)}–${p(e.h)}:${p(e.m)} ${utcOffsetWords(b.offset)}`,
    next: { start, end: start + len * 1000 },
    inside: start <= now && now < start + len * 1000,
  };
}

// ---------------------------------------------------------- cron --

// tzOffset is a time zone's offset from UTC at an instant, in minutes
// (Intl's; UTC when the zone is not known).
export function tzOffset(tz, at) {
  try {
    const f = new Intl.DateTimeFormat('en-US', { timeZone: tz || 'UTC', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const parts = Object.fromEntries(f.formatToParts(new Date(at)).map((x) => [x.type, x.value]));
    const asUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour) % 24, Number(parts.minute), Number(parts.second));
    return Math.round((asUtc - Math.floor(at / 1000) * 1000) / 60000);
  } catch {
    return 0;
  }
}

// cronField reads one field of a cron expression into the set of its
// values between lo and hi: *, n, a-b, a,b, */s, a-b/s; day names too.
export function cronField(f, lo, hi, names = []) {
  const out = new Set();
  const num = (x) => {
    const i = names.indexOf(String(x).toLowerCase());
    return i >= 0 ? i + lo : Number(x);
  };
  for (const part of String(f).split(',')) {
    const [range, stepS] = part.split('/');
    const step = stepS ? Number(stepS) : 1;
    let a;
    let b;
    if (range === '*' || range === '?') { a = lo; b = hi; } else if (range.includes('-')) { [a, b] = range.split('-').map(num); } else { a = num(range); b = stepS ? hi : a; }
    if (![a, b, step].every(Number.isFinite) || step < 1) return null;
    for (let v = a; v <= b; v += step) if (v >= lo && v <= hi) out.add(v);
  }
  return out;
}

const DOW = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

// nextCron is the next time (ms) after `after` that a five-field cron
// expression fires in a time zone; null when it cannot be read or does
// not fire within two weeks.
export function nextCron(expr, tz, after = Date.now()) {
  const f = String(expr || '').trim().split(/\s+/);
  if (f.length !== 5) return null;
  const min = cronField(f[0], 0, 59);
  const hour = cronField(f[1], 0, 23);
  const dom = cronField(f[2], 1, 31);
  const mon = cronField(f[3], 1, 12, MON);
  const dowRaw = cronField(f[4].replace(/\b7\b/g, '0'), 0, 6, DOW);
  if (!min || !hour || !dom || !mon || !dowRaw) return null;
  const domAny = f[2] === '*' || f[2] === '?';
  const dowAny = f[4] === '*' || f[4] === '?';
  let best = null;
  // walk the zone's calendar days, from yesterday on
  for (let d = -1; d < 15 && best === null; d++) {
    const local = new Date(after + tzOffset(tz, after) * 60000 + d * DAY);
    const y = local.getUTCFullYear();
    const mo = local.getUTCMonth() + 1;
    const da = local.getUTCDate();
    const wd = local.getUTCDay();
    if (!mon.has(mo)) continue;
    const dayOk = domAny && dowAny ? true : domAny ? dowRaw.has(wd) : dowAny ? dom.has(da) : dom.has(da) || dowRaw.has(wd);
    if (!dayOk) continue;
    for (const h of [...hour].sort((a, b) => a - b)) {
      for (const m of [...min].sort((a, b) => a - b)) {
        const wall = Date.UTC(y, mo - 1, da, h, m);
        const t = wall - tzOffset(tz, wall - tzOffset(tz, wall) * 60000) * 60000;
        if (t > after && (best === null || t < best)) best = t;
      }
    }
  }
  return best;
}

// schedules are a shoot's hibernation schedules: [{ start, end, location,
// nextStart, nextEnd }], times in ms or null.
export function schedules(shoot, now = Date.now()) {
  const h = (shoot && shoot.spec && shoot.spec.hibernation) || {};
  return arr(h.schedules).map((s) => ({
    start: s.start || '', end: s.end || '', location: s.location || 'UTC',
    nextStart: s.start ? nextCron(s.start, s.location || 'UTC', now) : null,
    nextEnd: s.end ? nextCron(s.end, s.location || 'UTC', now) : null,
    words: cronWords(s),
  }));
}

// cronWords says a schedule in words, for the common shapes: "Mon–Fri:
// sleeps 18:00, wakes 08:00 (Europe/Berlin)".
export function cronWords(s) {
  const part = (expr) => {
    const f = String(expr || '').trim().split(/\s+/);
    if (f.length !== 5) return null;
    const p = (n) => String(n).padStart(2, '0');
    const time = /^\d+$/.test(f[0]) && /^\d+$/.test(f[1]) ? `${p(f[1])}:${p(f[0])}` : `${f[1]}:${f[0]}`;
    return { time, days: daysWords(f[4]) };
  };
  const a = part(s.start);
  const b = part(s.end);
  const days = (a && a.days) || (b && b.days) || '';
  const bits = [];
  if (a) bits.push(`sleeps ${a.time}`);
  if (b) bits.push(`wakes ${b.time}`);
  return `${days ? `${days}: ` : ''}${bits.join(', ')}${s.location ? ` (${s.location})` : ''}`;
}

const DAY_WORD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function daysWords(f) {
  if (f === '*' || f === '?') return 'Every day';
  const set = cronField(f.replace(/\b7\b/g, '0'), 0, 6, DOW);
  if (!set) return f;
  const ds = [...set].sort();
  if (ds.join() === '1,2,3,4,5') return 'Mon–Fri';
  if (ds.join() === '0,6') return 'Weekends';
  if (ds.length === 7) return 'Every day';
  return ds.map((d) => DAY_WORD[d]).join(', ');
}

// ---------------------------------------------------------- credentials --

// ROTATIONS are the credentials rotations Gardener documents
// (docs/usage/shoot-operations/shoot_credentials_rotation.md), as values
// of the annotation gardener.cloud/operation, and when each fits: of a
// status.credentials.rotation.<field>.phase.
export const ROTATIONS = [
  { op: 'rotate-credentials-start', title: 'Start rotating all credentials', field: 'certificateAuthorities', start: true, rolls: true,
    text: 'Starts rotating the certificate authorities, the service account signing key, the etcd encryption key, the observability passwords and the SSH key pair. New and old are both valid until you complete it; the worker nodes are rolled out.' },
  { op: 'rotate-credentials-start-without-workers-rollout', title: 'Start rotating all credentials, without rolling out the workers', field: 'certificateAuthorities', start: true,
    text: 'As above, but the worker pools are not rolled out now: the rotation waits for their rollout (rotate-rollout-workers) before it can be completed.' },
  { op: 'rotate-credentials-complete', title: 'Complete rotating all credentials', field: 'certificateAuthorities', complete: true,
    text: 'Invalidates the old certificate authorities, service account signing key and etcd encryption key. Clients that still use the old ones stop working: get new kubeconfigs first.' },
  { op: 'rotate-ca-start', title: 'Start rotating the certificate authorities', field: 'certificateAuthorities', start: true, rolls: true,
    text: 'New CAs are made and trusted beside the old ones; the worker nodes are rolled out. Download new kubeconfigs before you complete it.' },
  { op: 'rotate-ca-start-without-workers-rollout', title: 'Start rotating the CAs, without rolling out the workers', field: 'certificateAuthorities', start: true,
    text: 'As above, but the worker pools are rolled out later, with rotate-rollout-workers.' },
  { op: 'rotate-ca-complete', title: 'Complete rotating the certificate authorities', field: 'certificateAuthorities', complete: true,
    text: 'The old CAs are no longer trusted: kubeconfigs made before the rotation began stop working.' },
  { op: 'rotate-serviceaccount-key-start', title: 'Start rotating the service account signing key', field: 'serviceAccountKey', start: true, rolls: true,
    text: 'A new signing key signs new service account tokens; tokens of the old key stay valid until you complete it.' },
  { op: 'rotate-serviceaccount-key-start-without-workers-rollout', title: 'Start rotating the service account key, without rolling out the workers', field: 'serviceAccountKey', start: true,
    text: 'As above, without rolling out the worker pools now.' },
  { op: 'rotate-serviceaccount-key-complete', title: 'Complete rotating the service account signing key', field: 'serviceAccountKey', complete: true,
    text: 'Tokens signed by the old key stop working: make sure workloads outside the cluster have new ones.' },
  { op: 'rotate-etcd-encryption-key', title: 'Rotate the etcd encryption key', field: 'etcdEncryptionKey', single: true,
    text: 'A new key encrypts the cluster\'s Secrets in etcd, and all of them are encrypted anew, in one go.' },
  { op: 'rotate-observability-credentials', title: 'Rotate the observability passwords', field: 'observability', single: true,
    text: 'New passwords for the cluster\'s Plutono and Prometheus; the old ones stop working at once.' },
  { op: 'rotate-ssh-keypair-start', title: 'Start rotating the SSH key pair', field: 'sshKeypair', start: true,
    text: 'A new SSH key pair for the worker nodes; the old one is kept until you complete it.' },
  { op: 'rotate-ssh-keypair-complete', title: 'Complete rotating the SSH key pair', field: 'sshKeypair', complete: true,
    text: 'The old SSH key pair stops working on the nodes.' },
];

const ROTATING = ['Preparing', 'PreparingWithoutWorkersRollout', 'WaitingForWorkersRollout', 'Completing'];

// rotationState is a shoot's rotations: { field: { phase, initiated,
// completed } } of status.credentials.rotation.
export function rotationState(shoot) {
  const r = (shoot && shoot.status && shoot.status.credentials && shoot.status.credentials.rotation) || {};
  const out = {};
  for (const f of ['certificateAuthorities', 'serviceAccountKey', 'etcdEncryptionKey', 'observability', 'sshKeypair']) {
    const x = r[f] || {};
    out[f] = { phase: x.phase || '', initiated: x.lastInitiationTime || null, completed: x.lastCompletionTime || null,
      pendingWorkers: arr(x.pendingWorkersRollouts).map((p) => p.name) };
  }
  return out;
}

// rotationsNow are the rotations that fit a shoot now: a start where
// nothing of its field rotates, a complete where its field is Prepared,
// a single step where its field does not rotate. sshKeypair needs workers
// with SSH access.
export function rotationsNow(shoot) {
  const st = rotationState(shoot);
  const ssh = !(shoot && shoot.spec && shoot.spec.provider && shoot.spec.provider.workersSettings
    && shoot.spec.provider.workersSettings.sshAccess && shoot.spec.provider.workersSettings.sshAccess.enabled === false) && workersOf(shoot).length > 0;
  const busy = (f) => ROTATING.includes(st[f].phase);
  const prepared = (f) => st[f].phase === 'Prepared';
  return ROTATIONS.filter((r) => {
    if (r.field === 'sshKeypair' && !ssh) return false;
    if (r.op.startsWith('rotate-credentials-')) {
      const fs = ['certificateAuthorities', 'serviceAccountKey'];
      return r.complete ? fs.every(prepared) : !fs.some(busy) && !fs.some(prepared);
    }
    if (r.single) return !busy(r.field);
    if (r.complete) return prepared(r.field);
    return !busy(r.field) && !prepared(r.field);
  });
}

// ---------------------------------------------------------- misc --

// createdBy is who made a shoot, from Gardener's annotation.
export const createdBy = (o) => (o && o.metadata && o.metadata.annotations && o.metadata.annotations['gardener.cloud/created-by']) || '';

// projectOfNamespace is a project's name from its namespace: garden-<name>
// (a project may name another namespace; then it is not known here).
export const projectOfNamespace = (ns) => (/^garden-(.+)$/.exec(ns || '') || [])[1] || '';

// shortAge says a time span in a few characters: 45s, 12m, 3h, 5d, 2mo.
export function shortAge(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h`;
  const d = Math.floor(h / 24);
  if (d < 60) return `${d}d`;
  return `${Math.floor(d / 30)}mo`;
}

// inWords says a time from now: "in 3h", "5d ago".
export const fromNow = (t, now = Date.now()) => (t == null ? '' : t >= now ? `in ${shortAge(t - now)}` : `${shortAge(now - t)} ago`);
