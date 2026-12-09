// SPDX-FileCopyrightText: Malte Janduda
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { files } from '../scripts/build.js';

test("the plugin's icon is an SVG of its package, as Thatch 0.4.3 shows it", () => {
  const { manifest, files: fs_ } = files();
  assert.equal(manifest.icon, 'src/gardener.svg');
  const f = fs_.find((x) => x.name === manifest.icon);
  assert.ok(f, 'the package holds the icon');
  assert.ok(f.data.length <= 64 * 1024, 'at most 64 KB');
  const text = f.data.toString('utf8');
  assert.match(text, /<svg[\s>]/);
  assert.doesNotMatch(text, /<script|\son[a-z]+=|href="(?!#)/i, 'nothing that runs or loads');
  // A Thatch before 0.4.3 shows the perspective's named icon.
  assert.equal(manifest.contributions.perspectives[0].icon, 'globe');
  assert.equal(fs.readFileSync('src/gardener.svg', 'utf8'), text);
});
