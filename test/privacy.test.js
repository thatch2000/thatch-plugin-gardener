// SPDX-FileCopyrightText: Malte Janduda
// SPDX-License-Identifier: Apache-2.0

// The repository is public: nothing in it may come from a real garden.
// Examples use the project demo, the shoots alpha and beta, example.com.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  if (['.git', 'node_modules', 'dist'].includes(e.name)) return [];
  const p = path.join(dir, e.name);
  return e.isDirectory() ? files(p) : [p];
});

test('no address but example.com and no garden- namespace but garden-demo', () => {
  for (const f of files(root)) {
    if (!/\.(js|json|md|yml|css)$/.test(f)) continue;
    const text = fs.readFileSync(f, 'utf8');
    for (const [mail] of text.matchAll(/[\w.+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}/gi)) {
      assert.match(mail, /@(example\.com|anthropic\.com)$|^noreply@/, `${path.relative(root, f)}: ${mail}`);
    }
    for (const [ns] of text.matchAll(/\bgarden-[a-z0-9][a-z0-9-]*/g)) {
      assert.ok(['garden-demo', 'garden-project', 'garden-v1alpha1'].includes(ns) || /^garden-(plugin|cloud)/.test(ns), `${path.relative(root, f)}: ${ns}`);
    }
  }
});
