// SPDX-FileCopyrightText: Malte Janduda
// SPDX-License-Identifier: Apache-2.0

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { steps, values, views } from '../src/main.js';

const m = JSON.parse(fs.readFileSync(new URL('../thatch-plugin.json', import.meta.url)));
const c = m.contributions;
const walk = (o, f) => { if (o && typeof o === 'object') { f(o); for (const v of Object.values(o)) walk(v, f); } };

test('the manifest: its id, version and Thatch 0.4, for linked contexts', () => {
  assert.equal(m.id, 'maltej.gardener');
  assert.match(m.version, /^\d+\.\d+\.\d+$/);
  assert.equal(m.engines.thatch, '>=0.4.0');
  assert.deepEqual(m.permissions.contexts.link, [
    '/apis/core.gardener.cloud/v1beta1/namespaces/*/shoots/*/viewerkubeconfig',
    '/apis/core.gardener.cloud/v1beta1/namespaces/*/shoots/*/adminkubeconfig',
  ]);
  assert.deepEqual(m.activation.apiGroups, ['core.gardener.cloud', 'security.gardener.cloud']);
  assert.equal(c.perspectives.length, 1);
});

test('what it may do: no Secret, no rights it does not use', () => {
  for (const r of m.permissions.kube) {
    assert.ok(!r.resources.some((x) => /secrets$/.test(x)), 'no Secret is read');
    assert.ok(!r.verbs.includes('*') && !r.resources.includes('*'));
    if (r.verbs.some((v) => ['create', 'patch', 'delete', 'update'].includes(v))) {
      assert.ok(r.resources.every((x) => x.startsWith('shoots')), 'it changes shoots only');
      assert.ok(!r.verbs.includes('update'));
    }
  }
});

test('every value, view and form it names is in its code', () => {
  walk(c, (o) => {
    if (typeof o.value === 'string' && o.name) assert.ok(values[o.value], `the value ${o.value}`);
    if (typeof o.view === 'string') assert.ok(views[o.view], `the view ${o.view}`);
    if (typeof o.schemaFrom === 'string') assert.ok(steps[o.schemaFrom], `the form ${o.schemaFrom}`);
  });
});

test('every action and flow it names is declared, and ids are unique', () => {
  const actions = new Set(c.actions.map((a) => a.id));
  const flows = new Set(c.flows.map((f) => f.id));
  assert.equal(actions.size, c.actions.length);
  assert.equal(flows.size, c.flows.length);
  for (const k of c.kinds) for (const n of k.notices || []) if (n.action) assert.ok(actions.has(n.action), n.action);
  for (const f of c.flows) for (const s of f.steps) if (s.action) assert.ok(actions.has(s.action), s.action);
  walk(c.perspectives, (o) => { if (typeof o.flow === 'string') assert.ok(flows.has(o.flow), o.flow); });
  const entries = new Set(c.perspectives[0].sidebar.flatMap((s) => s.items.map((i) => i.id)));
  walk(c.perspectives[0].home, (o) => { if (typeof o.link === 'string') assert.ok(entries.has(o.link), o.link); });
});

test('at most three actions in a shoot\'s head: hibernate or wake up, reconcile, retry; delete apart', () => {
  const shoot = c.actions.filter((a) => (a.kinds || []).some((k) => k.kind === 'Shoot'));
  assert.deepEqual(shoot.filter((a) => a.primary).map((a) => a.id).sort(), ['hibernate', 'reconcile', 'retry', 'wake-up']);
  assert.ok(c.actions.find((a) => a.id === 'delete').danger);
  for (const a of c.actions) assert.ok(a.description && a.description.length > 30, `${a.id} says what it does`);
});

test('no two tabs that Thatch draws as one (timeline is its events tab)', () => {
  for (const k of c.kinds) {
    const tabs = ((k.layout && k.layout.tabs) || []).map((t) => (typeof t === 'string' ? (t === 'timeline' ? 'events' : t) : t.id));
    assert.equal(new Set(tabs).size, tabs.length, `${k.kind}: ${tabs.join(', ')}`);
  }
});

test('action titles say what they do, each its own', () => {
  const t = Object.fromEntries(c.actions.map((a) => [a.id, a.title]));
  assert.equal(new Set(Object.values(t)).size, c.actions.length, 'no two actions share a title');
  assert.equal(t.maintain, 'Run maintenance now');
  assert.equal(t['maintenance-window'], 'Maintenance window…');
  assert.equal(t['hibernation-schedule'], 'Hibernation schedule…');
  assert.equal(t['remove-schedule'], 'Remove hibernation schedule');
});

test('a change sets only what Gardener documents', () => {
  const ops = new Set();
  for (const a of c.actions) {
    for (const s of a.steps) {
      if (s.type !== 'change') continue;
      walk(s.objects, (o) => { if (o['gardener.cloud/operation']) ops.add(o['gardener.cloud/operation']); });
    }
  }
  assert.deepEqual([...ops].sort(), ['maintain', 'reconcile', 'retry', '{{ answers.operation }}'].sort());
  const del = c.actions.find((a) => a.id === 'delete');
  const kinds = del.steps.filter((s) => s.type === 'change').map((s) => s.objects[0].op);
  assert.deepEqual(kinds, ['patch', 'delete'], 'the confirmation first, then the delete');
  assert.ok(del.danger);
  assert.ok(del.steps.some((s) => s.schemaFrom === 'confirmDeletion'), 'the name is typed');
});

test('nothing of a real garden: synthetic names only', () => {
  const text = fs.readFileSync(new URL('../thatch-plugin.json', import.meta.url), 'utf8');
  for (const [, mail] of text.matchAll(/([\w.+-]+@[\w-]+(\.[\w-]+)+)/g)) assert.match(mail, /@example\.com$/);
});
