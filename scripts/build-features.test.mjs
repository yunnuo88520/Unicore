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
