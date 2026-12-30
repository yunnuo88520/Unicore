// Author: yunnuo <ymz@ebox.vip>
// Description: Feature choices keep notes opt-out and reject attempts to trim foundation settings.
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { featureBuild, readFeatures } from './build-features.mjs';

// Vitest intentionally omits the catalog route. Load the actual DEV registry
// without a listening port so a missing route cannot make the menu test pass.
test('the development catalog stays addressable but out of local business menus', async t => {
  const vite = await createServer({
    configFile: false,
    define: { ...featureBuild().define, 'import.meta.env.DEV': 'true', 'import.meta.env.VITEST': 'false' },
    server: { middlewareMode: true, watch: null, hmr: false },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => vite.close());
  const { buildNavigation, flattenNavigation, isRegisteredPage } =
    await vite.ssrLoadModule('/packages/web-ui/src/navigation.ts');
  assert.equal(isRegisteredPage('ui-preview'), true);
  for (const profile of ['web-standalone', 'desktop']) {
    await t.test(profile, () => {
      const menu = buildNavigation({ profile, capabilities: { database: true, updater: true } });
      const pages = menu.sections.flatMap(section => flattenNavigation(section.entries).map(({ node }) => node.routeId));
      assert.ok(pages.includes('overview'));
      assert.ok(!pages.includes('ui-preview'));
    });
  }
});

test('notes remain enabled by default including direct Go builds', () => {
 const {features,tags}=readFeatures({});
 assert.equal(features.notes,true);
 assert(!tags.includes('no_notes'));
});
test('notes omission composes with existing integrations', () => {
 for(const license of [true,false])for(const updater of [true,false]){
  const {features,tags}=readFeatures({FEATURE_NOTES:'false',FEATURE_LICENSE:String(license),FEATURE_UPDATER:String(updater)});
  assert.equal(features.notes,false);
  assert.deepEqual(tags.split(',').sort(),[license&&'license',updater&&'updater','no_notes'].filter(Boolean).sort());
 }
});
test('foundation settings cannot be trimmed and invalid booleans fail closed', () => {
 for(const env of [{FEATURE_SETTINGS:'false'},{FEATURE_USERS:'false'},{FEATURE_NOTES:'0'},{FEATURE_notes:'false'}]) assert.throws(()=>readFeatures(env));
});

test('desktop Make targets compose flags accepted by the Wails CLI', () => {
 for (const notes of [true,false]) for (const license of [true,false]) for (const updater of [true,false]) {
  const env={...process.env,FEATURE_NOTES:String(notes),FEATURE_LICENSE:String(license),FEATURE_UPDATER:String(updater)};
  for (const target of ['dev-desktop','build-desktop']) {
   const plan=execFileSync('make',['--no-print-directory','-n',target],{env,encoding:'utf8'});
   const tags=plan.match(/wails (?:dev|build) -tags '([^']+)'/)[1];
   assert(!(tags.includes(' ')&&tags.includes(',')),`${target}: Wails rejects mixed separators`);
   assert.deepEqual(tags.split(/[ ,]+/).filter(Boolean),['desktop',...readFeatures(env).tags.split(',').filter(Boolean)]);
  }
 }
});

test('built entry graphs defer English, picker and charts, and desktop excludes platform pages', async t => {
  const { build } = await import('vite');
  const { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const output = mkdtempSync(join(tmpdir(), 'unicore-bundles-'));
  t.after(() => rmSync(output, { recursive: true, force: true }));
  for (const app of ['web', 'desktop']) {
    const root = fileURLToPath(new URL(`../apps/${app}/`, import.meta.url));
    const outDir = join(output, app);
    mkdirSync(join(outDir, 'assets'), { recursive: true });
    writeFileSync(join(outDir, 'assets', 'obsolete.js'), 'stale');
    writeFileSync(join(outDir, 'brand.svg'), 'preserve root assets');
    await build({ root, configFile: join(root, 'vite.config.ts'), logLevel: 'silent', build: { outDir, manifest: true, copyPublicDir: false, rollupOptions: { input: app === 'web' ? { client: join(root, 'index.html'), administrator: join(root, 'admin.html') } : join(root, 'index.html') } } });
    assert.equal(existsSync(join(outDir, 'assets', 'obsolete.js')), false);
    assert.equal(readFileSync(join(outDir, 'brand.svg'), 'utf8'), 'preserve root assets');
    const manifest = JSON.parse(readFileSync(join(outDir, '.vite', 'manifest.json'), 'utf8'));
    const graph = key => {
      const seen = new Set();
      const visit = key => { if (seen.has(key)) return; seen.add(key); for (const dep of manifest[key]?.imports ?? []) visit(dep); };
      visit(key); return [...seen];
    };
    const deferred = /(?:locales\/en\.json|navigation-icon-library|vendor-charts)/;
    assert.ok(Object.keys(manifest).some(key => key.endsWith('/locales/en.json')));
    assert.ok(Object.keys(manifest).some(key => key.includes('vendor-charts')));
    for (const [key, chunk] of Object.entries(manifest)) {
      if (chunk.isEntry || key.includes('pages/auth') || key.includes('runtime-format')) assert.ok(graph(key).every(dep => !deferred.test(dep)), `${app}: eager dependency in ${key}`);
    }
    if (app === 'desktop') assert.ok(Object.keys(manifest).every(key => !/pages\/(?:admin\/|auth\.|install\.|authorize\.)|modules\/notes\/management|live-logs/.test(key)));
  }
});

test('production configs omit manifests and cleanup removes previously generated manifests', async t => {
  const { resolveConfig } = await import('vite');
  const { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const output = mkdtempSync(join(tmpdir(), 'unicore-manifest-'));
  t.after(() => rmSync(output, {recursive: true, force: true}));
  for (const app of ['web', 'desktop']) {
    const root = fileURLToPath(new URL(`../apps/${app}/`, import.meta.url));
    const outDir = join(output, app);
    const config = await resolveConfig({root, configFile: join(root, 'vite.config.ts'), build: {outDir}}, 'build');
    assert.equal(config.build.manifest, false);
    mkdirSync(join(outDir, '.vite'), {recursive: true});
    writeFileSync(join(outDir, '.vite/manifest.json'), 'stale');
    const plugin = featureBuild().plugin;
    plugin.configResolved(config);
    plugin.buildStart();
    assert.equal(existsSync(join(outDir, '.vite/manifest.json')), false);
  }
});
