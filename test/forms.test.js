// SPDX-FileCopyrightText: Malte Janduda
// SPDX-License-Identifier: Apache-2.0

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  basicsForm, deleteForm, infraForm, kubernetesForm, maintenanceForm, rotateForm, scheduleForm, suggestName, updateForm, windowForm, workersForm,
} from '../src/forms.js';
import { infrastructureConfig, zoneNets } from '../src/providers.js';
import { alpha, profile, shoot, NOW } from './fixtures.js';

const defaults = (schema) => Object.fromEntries(Object.entries(schema.properties).map(([k, p]) => [k, p.default]));
const bindings = [{ name: 'demo-aws', kind: 'CredentialsBinding', provider: 'aws', ref: 'Secret demo-aws' }];
const ref = { kind: 'CloudProfile', name: 'demo-aws', type: 'aws' };

// The create flow's forms, each with its defaults, as a person who takes
// them all would answer.
function createAnswers() {
  let a = {};
  a = { ...a, ...defaults(basicsForm({ projects: [{ name: 'demo', namespace: 'garden-demo' }], ns: 'garden-demo', profiles: [{ name: 'demo-aws', kind: 'CloudProfile', type: 'aws' }], taken: ['alpha'] })) };
  a = { ...a, ...defaults(infraForm({ profile, type: 'aws', bindings, networks: ['calico', 'cilium'] })) };
  a = { ...a, ...defaults(kubernetesForm({ profile, now: NOW })) };
  a = { ...a, ...defaults(maintenanceForm({ answers: a, tz: 'UTC', offset: 0 })) };
  a = { ...a, ...defaults(workersForm({ answers: a, profile, profileRef: ref, bindings })) };
  return a;
}

test('the name: free, and at most 21 characters with the project\'s', () => {
  assert.equal(suggestName(['alpha']), 'beta');
  const f = basicsForm({ ns: 'garden-demo', taken: ['alpha'] });
  assert.equal(f.properties.name.maxLength, 21 - 'demo'.length);
  assert.equal(f.properties.name.default, 'beta');
  assert.equal(f.properties.namespace.default, 'garden-demo');
});

test('a whole create: every answer the shoot\'s template uses is given', () => {
  const a = createAnswers();
  assert.equal(a.region, 'region-1');
  assert.equal(a.zones, 'region-1a');
  assert.equal(a.credentialsBindingName, 'demo-aws');
  assert.equal(a.secretBindingName, '');
  assert.equal(a.kubernetesVersion, '1.34.2', 'the newest supported, not the preview');
  assert.equal(a.machineType, 'm.large');
  assert.match(a.maintenanceBegin, /^\d{2}0000\+0000$/);
  const infra = JSON.parse(a.infrastructureConfig);
  assert.equal(infra.kind, 'InfrastructureConfig');
  assert.equal(infra.networks.zones[0].name, 'region-1a');
  const m = JSON.parse(fs.readFileSync(new URL('../thatch-plugin.json', import.meta.url)));
  const create = m.contributions.actions.find((x) => x.id === 'create-shoot');
  const used = new Set([...JSON.stringify(create.steps).matchAll(/answers\.([A-Za-z]+)/g)].map((x) => x[1]));
  for (const k of used) assert.ok(k in a, `the create uses answers.${k}, which a form gives`);
});

test('an evaluation shoot hibernates at night by default', () => {
  const a = { ...createAnswers(), purpose: 'evaluation' };
  const m = defaults(maintenanceForm({ answers: a }));
  assert.equal(m.hibernate, true);
  const w = defaults(workersForm({ answers: { ...a, ...m }, profile, profileRef: ref, bindings }));
  const [s] = JSON.parse(w.hibernationSchedules);
  assert.deepEqual(s, { start: '00 19 * * 1-5', end: '00 7 * * 1-5', location: 'UTC' });
});

test('networks: each zone its own part of the nodes\' network', () => {
  assert.deepEqual(zoneNets('10.250.0.0/16', 0), { workers: '10.250.0.0/19', public: '10.250.32.0/20', internal: '10.250.48.0/20' });
  assert.deepEqual(zoneNets('10.250.0.0/16', 1), { workers: '10.250.64.0/19', public: '10.250.96.0/20', internal: '10.250.112.0/20' });
  assert.equal(infrastructureConfig({ type: 'aws', nodes: '10.250.0.0/16', zones: ['a', 'b'] }).networks.zones.length, 2);
});

test('update: later patches and the next minor, from the profile', () => {
  const f = updateForm({ object: alpha, profile, now: NOW });
  assert.deepEqual(f.properties.version.enum.sort(), ['1.33.7', '1.34.2']);
  assert.equal(f.properties.version.default, '1.33.7');
  assert.ok(f.properties.confine);
  const confined = shoot('c');
  confined.spec.maintenance.confineSpecUpdateRollout = true;
  assert.equal(updateForm({ object: confined, profile, now: NOW }).properties.confine, undefined);
});

test('the maintenance window as it is', () => {
  const f = windowForm({ object: alpha });
  assert.equal(f.properties.begin.default, '22');
  assert.equal(f.properties.end.default, '23');
  assert.equal(f.properties.offset.default, '+0000');
  assert.equal(f.properties.kubernetesVersion.default, true);
});

test('rotations offered are values of gardener.cloud/operation', () => {
  const f = rotateForm({ object: alpha });
  assert.ok(f.properties.operation.enum.length > 3);
  for (const op of f.properties.operation.enum) assert.match(op, /^rotate-/);
  const waiting = shoot('w');
  waiting.status.credentials.rotation = { certificateAuthorities: { phase: 'WaitingForWorkersRollout', pendingWorkersRollouts: [{ name: 'pool-a' }] } };
  assert.equal(rotateForm({ object: waiting }).properties.operation.enum[0], 'rotate-rollout-workers=pool-a');
});

test('deleting asks for the name, exactly', () => {
  const re = new RegExp(deleteForm({ object: alpha }).properties.confirm.pattern);
  assert.ok(re.test('alpha'));
  assert.ok(!re.test('alph'));
  assert.ok(!re.test('alpha '));
  assert.ok(!new RegExp(deleteForm({ object: shoot('a.b') }).properties.confirm.pattern).test('aXb'), 'a dot is a dot');
});

test('a hibernation schedule reads the one it has', () => {
  const s = shoot('s', { schedules: [{ start: '00 20 * * *', end: '00 06 * * *', location: 'Europe/Berlin' }] });
  const f = scheduleForm({ object: s });
  assert.equal(f.properties.days.default, '*');
});

test('every choice has a label, one per value', () => {
  const a = createAnswers();
  const forms = [
    basicsForm({ projects: [{ name: 'demo', namespace: 'garden-demo' }], ns: 'garden-demo', profiles: [{ name: 'demo-aws', kind: 'CloudProfile', type: 'aws' }], taken: [] }),
    kubernetesForm({ profile, now: NOW }), maintenanceForm({ answers: a }), workersForm({ answers: a, profile, profileRef: ref, bindings }),
    updateForm({ object: alpha, profile, now: NOW }), rotateForm({ object: alpha }), scheduleForm({ object: alpha }),
  ];
  let labelled = 0;
  for (const f of forms) {
    for (const [k, p] of Object.entries(f.properties)) {
      if (!p.enumLabels) continue;
      labelled += 1;
      assert.equal(p.enumLabels.length, p.enum.length, `${k}: a label for each value`);
      for (const l of p.enumLabels) assert.ok(typeof l === 'string' && l.length, `${k}: a label is words`);
    }
  }
  assert.ok(labelled >= 7, `${labelled} fields with labels`);
  assert.match(kubernetesForm({ profile, now: NOW }).properties.kubernetesVersion.enumLabels[0], /^\d+\.\d+\.\d+ · /);
});
