// Author: yunnuo <ymz@ebox.vip>
// Description: The annotation compat transform stays limited to the two offending Zod core files, preserves genuine pure annotations and keeps production builds warning-free.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'vite';
import { zodAnnotationCompat } from './vite-zod-annotations.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const genuine = 'export const date = /*@__PURE__*/ anchor(dateSource);';
const prose = '/** Anchors a pattern source. esbuild will not drop a `@__PURE__` call whose own argument interpolates a variable. */';

test('only the two offending Zod core files are rewritten', () => {
  const plugin = zodAnnotationCompat();
  for (const id of [
    'packages/web-ui/src/pages/api-docs.tsx',
    'node_modules/zod/v4/core/schemas.js',
    'node_modules/zod/v4/mini/regexes.js',
    'node_modules/zod/v4/classic/util.js',
  ]) {
    assert.equal(plugin.transform(`${prose}\n${genuine}`, join(root, id)), null, id);
  }
  const hit = plugin.transform(`${prose}\n${genuine}`, join(root, 'node_modules/zod/v4/core/regexes.js'));
  assert.ok(hit);
  assert.equal(hit.map, null);
  assert.ok(!hit.code.includes('`@__PURE__`'), 'the prose mention of the annotation is reworded');
  assert.ok(hit.code.includes('pure-annotated'));
  assert.ok(hit.code.endsWith(genuine), 'genuine pure annotations pass through byte-identical');
  // Vite plugin pipelines may attach queries to the module id; the rewrite still applies.
  const queried = plugin.transform(prose, join(root, 'node_modules/zod/v4/core/util.js?commonjs-proxy'));
  assert.ok(queried && !queried.code.includes('`@__PURE__`'));
});

test('the transform is a no-op when a file no longer mentions the annotation in prose', () => {
  const plugin = zodAnnotationCompat();
  assert.equal(plugin.transform(genuine, join(root, 'node_modules/zod/v4/core/util.js')), null);
});

test('the installed Zod still ships the offending prose; the transform fixes a real production build', async t => {
  // Tripwire for the removal condition: when a corrected Zod release (or template baseline)
  // drops the prose, this assertion fails and the compat plugin should be removed entirely.
  const require = createRequire(new URL('../packages/contracts/package.json', import.meta.url));
  const zodCore = join(dirname(require.resolve('zod/package.json')), 'v4/core');
  for (const file of ['regexes.js', 'util.js']) {
    const source = readFileSync(join(zodCore, file), 'utf8');
    assert.ok(source.includes('`@__PURE__`'), `zod/v4/core/${file} no longer contains the annotation prose; remove scripts/vite-zod-annotations.mjs, its vite.config wiring and this test`);
  }

  // Under packages/contracts/node_modules the bare 'zod' specifier resolves through its own dependency.
  const worktree = mkdtempSync(join(root, 'packages/contracts/node_modules', 'zod-annotation-repro-'));
  t.after(() => rmSync(worktree, { recursive: true, force: true }));
  writeFileSync(join(worktree, 'entry.js'), "export { z } from 'zod';\n");
  const config = {
    configFile: false,
    root: worktree,
    logLevel: 'silent',
    build: {
      lib: { entry: join(worktree, 'entry.js'), formats: ['es'], fileName: 'index' },
      minify: true,
      outDir: join(worktree, 'dist'),
      emptyOutDir: true,
    },
  };
  const warningsOf = async plugins => {
    const warnings = [];
    await build({ ...config, plugins, build: { ...config.build, rollupOptions: { onwarn: warning => warnings.push(warning) } } });
    return warnings;
  };
  const unpatched = await warningsOf([]);
  assert.deepEqual(unpatched.filter(warning => warning.code === 'INVALID_ANNOTATION').map(warning => warning.id?.split('/').slice(-2).join('/')).sort(), ['core/regexes.js', 'core/util.js'], 'the installed Zod no longer reproduces INVALID_ANNOTATION; remove the compat plugin');
  const patched = await warningsOf([zodAnnotationCompat()]);
  assert.deepEqual(patched.filter(warning => warning.code === 'INVALID_ANNOTATION'), [], 'the production build completes without dependency annotation warnings');
});
