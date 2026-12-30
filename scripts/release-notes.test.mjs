// Author: yunnuo <ymz@ebox.vip>
// Description: Prevent untranslated release preparation and wrong-source public download instructions.
import {loadIdentity,releaseMatrix} from './product-identity.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bilingualNotes, versionNotes, renderRelease} from './release-notes.mjs';
const notes = '### 中文\n\n- 修复配置加载，升级前备份。\n\n### English\n\n- Fix configuration loading; back up before upgrading.';
test('missing, empty, unpaired and placeholder translations fail closed', () => {
  for (const bad of ['- English only', '### 中文\n- 修复\n### English\n', notes + '\n- Untranslated addition.', notes.replace('Fix configuration', 'TODO configuration')]) assert.throws(() => bilingualNotes(bad));
  assert.equal(bilingualNotes(notes).en, '- Fix configuration loading; back up before upgrading.');
  const log = `## Unreleased\n\n## 1.2.3 — 2026-10-31\n\n${notes}\n\n## 1.2.2 — 2026-10-28\n\n- Old monolingual history.\n`;
  assert.equal(versionNotes(log, '1.2.3').zh, '- 修复配置加载，升级前备份。');
  assert.throws(() => versionNotes(log, '1.2.4'), /Missing/);
});
test('notes use actual bundle targets and native downloads, with exact provenance', () => {
  const options = {version:'1.2.3', brand:'Sample App', repository:'team/product', ciRun:'123', candidateRun:'456', securityRun:'789', notes, manifest:{version:'1.2.3', source_commit:'a'.repeat(40), artifacts:[{profile:'desktop',os:'darwin',arch:'arm64',artifact:'sample-desktop-darwin-arm64-v1.2.3.tar.gz',platform_signature:'unsigned',downloads:[{format:'dmg',artifact:'sample-desktop-darwin-arm64-v1.2.3.dmg'}]}]}};
  const result = renderRelease(options);
  assert.match(result, /## 中文[\s\S]+## English/);
  assert.match(result, /releases\/download\/v1.2.3\/sample-desktop-darwin-arm64-v1.2.3.dmg/);
  assert.match(result, /actions\/runs\/123/);
  assert.match(result, /actions\/runs\/456/);
  assert.match(result, /actions\/runs\/789/);
  assert.match(result, /--source-digest a{40}/);
  assert(!result.includes('desktop-windows'));
  assert(!result.includes('yunnuo88520'));
  assert(!result.includes('Old monolingual history'));
  const stable = renderRelease({...options,releaseKind:'stable'});
  assert.match(stable,/Stable release/);
  assert.match(stable,/正式发行版/);
  assert(!stable.includes('not a stable release'));
  assert(!stable.includes('没有公开注册表镜像'));
  assert.throws(() => renderRelease({...options,releaseKind:'stable',manifest:{...options.manifest,channel:'preview'}}), /channel/i);
  assert.throws(() => renderRelease({...options,manifest:{...options.manifest,channel:'stable'}}), /channel/i);
  assert.throws(() => renderRelease({...options,releaseKind:'unknown'}));
  assert.throws(() => renderRelease({...options, version:'1.2.4'}));
  assert.throws(() => renderRelease({...options, ciRun:'wrong'}));
  assert.throws(() => renderRelease({...options, repository:'https://example.test'}));
});


for (const profiles of [undefined, ['web-platform'], ['desktop'], ['web-platform', 'cli']]) {
  test(`release download table follows profiles: ${profiles ?? 'all'}`, () => {
    const identity = {...loadIdentity(), ...(profiles ? {profiles} : {})};
    const matrix = releaseMatrix(identity);
    const artifacts = [...matrix.targets, ...matrix.desktopOS.map(os => `desktop/${os}/amd64`)].map(target => {
      const [profile,os,arch] = target.split('/');
      return {profile,os,arch,artifact:`sample-${profile}-${os}-${arch}.tar.gz`};
    });
    const options = {version:'1.2.3', brand:'Sample App', repository:'team/product', ciRun:'123', candidateRun:'456', securityRun:'789', notes, identity, manifest:{version:'1.2.3', source_commit:'a'.repeat(40), artifacts}};
    const rendered = renderRelease(options);
    for (const profile of ['web-platform','web-standalone','desktop','cli']) {
      assert.equal(rendered.includes(`| ${profile} |`), artifacts.some(item => item.profile === profile));
    }
    assert.equal(rendered.includes('For Web,'), artifacts.some(item => item.profile.startsWith('web-')));
    assert.equal(rendered.includes('For CLI,'), artifacts.some(item => item.profile === 'cli'));
    assert.throws(() => renderRelease({...options, identity:{...identity,profiles:['cli']}}), /disabled/);
  });
}
