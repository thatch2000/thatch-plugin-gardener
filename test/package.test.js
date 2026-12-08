// SPDX-FileCopyrightText: Malte Janduda
// SPDX-License-Identifier: Apache-2.0

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { build, files } from '../scripts/build.js';
import { unzip, zip } from '../scripts/zip.js';

test('a zip reads back as it was written', () => {
  const z = zip([{ name: 'a.txt', data: 'hello' }, { name: 'd/b.json', data: '{"x":1}' }]);
  const back = unzip(z);
  assert.deepEqual(back.map((f) => [f.name, f.data.toString()]), [['a.txt', 'hello'], ['d/b.json', '{"x":1}']]);
  assert.equal(back[0].crc, zlib.crc32(Buffer.from('hello')));
  assert.deepEqual(zip([{ name: 'a', data: 'x' }]), zip([{ name: 'a', data: 'x' }]), 'the same files, the same bytes');
});

test('the package: the manifest at its root, its main and what that imports', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'thatch-plugin-gardener-'));
  try {
    const { out } = build(undefined, dir);
    const m = JSON.parse(fs.readFileSync(new URL('../thatch-plugin.json', import.meta.url)));
    assert.equal(path.basename(out), `maltej.gardener-${m.version}.thatch`);
    const got = unzip(fs.readFileSync(out));
    const names = got.map((f) => f.name);
    assert.equal(names[0], 'thatch-plugin.json');
    assert.ok(names.includes(m.main));
    for (const f of got.filter((x) => x.name.endsWith('.js'))) {
      for (const [, imp] of f.data.toString().matchAll(/from '(\.[^']+)'/g)) {
        assert.ok(names.includes(path.posix.join(path.posix.dirname(f.name), imp)), `${f.name} imports ${imp}, which is in the package`);
      }
    }
    assert.ok(!names.some((n) => n.includes('test') || n.startsWith('scripts/') || n.startsWith('.')));
    assert.deepEqual(JSON.parse(got[0].data), m);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the manifest\'s version is the package\'s', () => {
  const { manifest } = files();
  const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url)));
  assert.equal(manifest.version, pkg.version);
  assert.equal(manifest.id, 'maltej.gardener');
});

test('the package is the same bytes each time, its entries stored', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gardener-pkg-'));
  const a = fs.readFileSync(build(undefined, path.join(dir, 'a')).out);
  const b = fs.readFileSync(build(undefined, path.join(dir, 'b')).out);
  assert.ok(a.equals(b));
  for (const e of unzip(a)) assert.equal(zlib.crc32(e.data), e.crc, e.name);
  // method 0 (stored) in every local header: no zlib in the bytes
  let p = 0;
  let n = 0;
  while ((p = a.indexOf(Buffer.from([0x50, 0x4b, 0x03, 0x04]), p)) >= 0) { assert.equal(a.readUInt16LE(p + 8), 0); p += 4; n++; }
  assert.ok(n >= 4);
});
