// SPDX-FileCopyrightText: Malte Janduda
// SPDX-License-Identifier: Apache-2.0

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  attention, compareVersions, cronWords, health, maintenanceWindow, nextCron, parseWindowTime, projectOfNamespace,
  rotationsNow, schedules, stateOf, versionInfo, workersSummary, ROTATIONS,
} from '../src/gardener.js';
import { alpha, beta, profile, shoot, NOW } from './fixtures.js';

test('a shoot\'s state: healthy, failed, progressing, hibernated, unhealthy, deleting', () => {
  assert.equal(stateOf(alpha).key, 'healthy');
  assert.equal(stateOf(beta).key, 'error');
  assert.match(stateOf(beta).text, /quota/);
  assert.equal(stateOf(shoot('p', { state: 'Processing' })).key, 'progressing');
  assert.equal(stateOf(shoot('h', { hibernated: true })).key, 'hibernated');
  assert.equal(stateOf(shoot('u', { condition: 'False' })).key, 'error');
  const d = shoot('d', { state: 'Processing', type: 'Delete' });
  d.metadata.deletionTimestamp = new Date(NOW).toISOString();
  assert.equal(stateOf(d).key, 'deleting');
});

test('its health: the five conditions, in order, with their short names', () => {
  const hs = health(alpha);
  assert.deepEqual(hs.map((c) => c.short), ['API', 'CP', 'OC', 'N', 'SC']);
  assert.ok(hs.every((c) => c.tone === 'good'));
  assert.ok(health(shoot('u', { condition: 'False' })).every((c) => c.tone === 'bad'));
});

test('versions: a later patch, the next minor only, and when its own expires', () => {
  assert.ok(compareVersions('1.10.0', '1.9.9') > 0);
  assert.equal(compareVersions('1.33.4', '1.33.4'), 0);
  const v = versionInfo(alpha, profile, NOW);
  assert.equal(v.current, '1.33.4');
  assert.equal(v.expiresInDays, 20);
  assert.equal(v.patch, '1.33.7');
  assert.equal(v.minor, '1.34.2');
  assert.ok(!v.updates.some((u) => u.version === '1.35.0'), 'a minor cannot be skipped');
  assert.equal(versionInfo(shoot('n', { version: '1.34.2' }), profile, NOW).updates.length, 1, 'the preview 1.35.0');
});

test('what needs attention: a failed operation, a failing condition, a blocked maintenance, a version that expires', () => {
  assert.deepEqual(attention(beta, profile, NOW).map((a) => a.action), ['retry']);
  const exp = attention(alpha, profile, NOW);
  assert.equal(exp.length, 1);
  assert.match(exp[0].title, /expires in 20 days/);
  const blocked = shoot('b', { version: '1.34.2', constraints: [{ type: 'MaintenancePreconditionsSatisfied', status: 'False', message: 'a webhook' }] });
  assert.equal(attention(blocked, profile, NOW).length, 1);
  assert.equal(attention(shoot('u', { version: '1.34.2', condition: 'False' }), profile, NOW).length >= 1, true);
  assert.deepEqual(attention(shoot('h', { version: '1.34.2', hibernated: true, condition: 'Unknown' }), profile, NOW), [], 'a sleeping shoot\'s conditions are not checked');
});

test('the maintenance window: its words and its next time', () => {
  assert.deepEqual(parseWindowTime('030000+0100'), { h: 3, m: 0, s: 0, offset: 60 });
  assert.equal(parseWindowTime('3am'), null);
  const mw = maintenanceWindow(alpha, NOW);
  assert.equal(mw.words, '22:00–23:00 UTC');
  assert.equal(new Date(mw.next.start).toISOString(), '2026-03-02T22:00:00.000Z');
  assert.equal(mw.inside, false);
});

test('hibernation schedules: the next sleep and wake-up in their time zone', () => {
  const s = shoot('h', { schedules: [{ start: '00 19 * * 1-5', end: '00 07 * * 1-5', location: 'Europe/Berlin' }] });
  const [x] = schedules(s, NOW);
  assert.equal(new Date(x.nextStart).toISOString(), '2026-03-02T18:00:00.000Z');
  assert.equal(new Date(x.nextEnd).toISOString(), '2026-03-03T06:00:00.000Z');
  assert.match(x.words, /Mon–Fri/);
  // Friday evening: the next wake-up is Monday.
  const fri = Date.parse('2026-03-06T20:00:00Z');
  assert.equal(new Date(nextCron('00 07 * * 1-5', 'Europe/Berlin', fri)).toISOString(), '2026-03-09T06:00:00.000Z');
  assert.ok(cronWords({ start: '00 19 * * *', end: '00 07 * * *', location: 'UTC' }));
});

test('rotations: only the operations Gardener documents, and what fits now', () => {
  const ops = new Set(ROTATIONS.map((r) => r.op));
  assert.equal(ops.size, ROTATIONS.length);
  for (const op of ops) assert.match(op, /^rotate-(credentials|ca|serviceaccount-key|etcd-encryption-key|observability-credentials|ssh-keypair)(-start|-complete)?(-without-workers-rollout)?$/);
  const now = rotationsNow(alpha).map((r) => r.op);
  assert.ok(now.includes('rotate-credentials-start'));
  assert.ok(!now.some((o) => o.endsWith('-complete')), 'nothing to complete before a start');
  const prepared = shoot('p');
  prepared.status.credentials.rotation = { certificateAuthorities: { phase: 'Prepared' } };
  assert.ok(rotationsNow(prepared).some((r) => r.op === 'rotate-ca-complete'));
});

test('workers and projects', () => {
  assert.deepEqual(workersSummary(alpha), { text: '3–5 · m.large, m.xlarge', min: 3, max: 5, types: ['m.large', 'm.xlarge'], pools: 2 });
  assert.equal(projectOfNamespace('garden-demo'), 'demo');
  assert.equal(projectOfNamespace('default'), '');
});
