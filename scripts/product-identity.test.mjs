// Author: yunnuo <ymz@ebox.vip>
// Description: Strict identity validation, surgical mixed-file updates, idempotent writes and read-only checks.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {enabledProfiles,profilePlan,releaseMatrix,releaseProfiles,normalizeRepository,repositoryImage,projectWorkspaceLinks,applyRepositoryLinks,applyIdentity,ciSecretPrefix,cookiePrefix,identityGenGo,loadIdentity,setHTMLString,setJSONStringField,validateIdentity} from './product-identity.mjs';

const identity=validateIdentity({author:'yunnuo <ymz@ebox.vip>',schemaVersion:1,product:{name:'My Product',slug:'my-product',description:'基于 Unicore 构建'},go:{module:'example.test/team/product'},cli:{command:'my-product',opsCommand:'my-product-ops',description:'My Product CLI'},desktop:{bundleId:'test.example.product',outputName:'my-product-desktop'},deployment:{serviceName:'my-product',serviceUser:'my-product',installDirectory:'/opt/my-product',dataDirectory:'/var/lib/my-product',image:'my-product',volume:'my-product_data'},release:{artifactPrefix:'my-product'}});

const files={
 'assets/theme/tokens.json':'{\n  "author": "theme",\n  "brand": {\n    "name": "Old",\n    "accent": "#6662ec"\n  },\n  "modes": {}\n}\n',
 'assets/theme/resolved.gen.json':'{\n  "brand": {\n    "name": "Old",\n    "accent": "#6662ec"\n  },\n  "light": {}\n}\n',
 'assets/brand/wordmark.svg':'<svg><text x="82" y="54">Old<tspan fill="#6662ec">.</tspan></text></svg>\n',
 'assets/brand/identity.json':'{\n  "author": "brand",\n  "bundleId": "old.example.product"\n}\n',
 'cmd/desktop/wails.json':'{\n  "name": "Old",\n  "outputfilename": "old-desktop",\n  "info": {\n    "productName": "Old",\n    "productVersion": "9.9.9",\n    "comments": "Old · Go + React"\n  }\n}\n',
 'package.json':'{\n  "name": "old",\n  "version": "9.9.9"\n}\n',
 'packages/contracts/openapi.json':'{\n  "info": {\n    "title": "Old platform foundation API"\n  },\n  "paths": {},\n  "components": {\n    "securitySchemes": {\n      "SessionCookie": {\n        "type": "apiKey",\n        "in": "cookie",\n        "name": "unicore_session"\n      },\n      "AdministratorSession": {\n        "type": "apiKey",\n        "in": "cookie",\n        "name": "unicore_session",\n        "description": "Management surface uses the same unicore_session Cookie and server-side RBAC as the user workspace."\n      }\n    }\n  }\n}\n',
 'apps/web/index.html':'<!doctype html><html><head><meta name="description" content="Old · stale" /><title>Old · 工作空间</title></head><body></body></html>\n',
 'apps/web/admin.html':'<!doctype html><html><head><meta name="description" content="Old · stale" /><title>Old · 管理后台</title></head><body></body></html>\n',
 'apps/desktop/index.html':'<!doctype html><html><head><title>Old · 桌面工作空间</title></head><body></body></html>\n',
 'apps/web/public/site.webmanifest':'{"name":"Old","short_name":"Old"}',
 'apps/desktop/public/site.webmanifest':'{"name":"Old","short_name":"Old"}',


 'deploy/tar/unicore.service':'[Unit]\nDescription=Unicore application server\n\n[Service]\nUser=unicore\nGroup=unicore\nWorkingDirectory=/var/lib/unicore\nEnvironmentFile=-/etc/unicore/unicore.env\nExecStart=/opt/unicore/current/bin/server\n',
 'deploy/tar/nginx.conf.example':'server {\n    root /opt/unicore/current/web;\n}\n',
 'deploy/docker/compose.yaml':'services:\n  app:\n    image: ${UNICORE_IMAGE:-unicore:local}\n    volumes:\n      - unicore_data:/data\nvolumes:\n  unicore_data:\n',
 'deploy/docker/compose.dev.yaml':'services:\n  db:\n    environment:\n      POSTGRES_USER: unicore\n',
 'deploy/docker/Dockerfile':'FROM scratch\nLABEL org.opencontainers.image.title="Unicore"\n',
 'docs/product/guide.md':'# Guide\n\nRun unicore-ops backup or deploy/tar/unicore; service unicore.service; volume unicore_data; cookie unicore_session; table unicore_sessions.\n',
 'distribution/manifest.json':'{"documents":[{"source":"docs/product/guide.md","target":"docs/product/guide.md","audiences":["project-template"]}]}',
 'go.mod':'module example.test/team/product\n\ngo 1.26.12\n',
 'Makefile':'LDFLAGS := -X $(GO_MODULE)/internal/buildinfo.Version=1\n',
};

function project(){
 const root=mkdtempSync(join(tmpdir(),'unicore-identity-'));
 for(const [p,text] of Object.entries(files)){mkdirSync(dirname(join(root,p)),{recursive:true});writeFileSync(join(root,p),text);}
 mkdirSync(join(root,'internal/buildinfo'),{recursive:true});
 mkdirSync(join(root,'packages/web-ui/src'),{recursive:true});
 writeFileSync(join(root,'product.identity.json'),JSON.stringify(identity,null,2)+'\n');
 return root;
}

test('identity schema rejects unsafe, unknown or domain fields',()=>{
 assert.equal(ciSecretPrefix('my-product'),'MY_PRODUCT');
 assert.equal(cookiePrefix('my-product'),'my_product');
 assert.throws(()=>validateIdentity({...identity,schemaVersion:2}),/schemaVersion/);
 assert.throws(()=>validateIdentity({...identity,website:{url:'https://x.test'}}),/not part of the product identity schema/);
 assert.throws(()=>validateIdentity({...identity,product:{...identity.product,slug:'Bad_Slug'}}),/product\.slug/);
 assert.throws(()=>validateIdentity({...identity,go:{module:'example.test/../team'}}),/traverse/);
 assert.throws(()=>validateIdentity({...identity,deployment:{...identity.deployment,dataDirectory:'/var/lib/../etc'}}),/traverse/);
 assert.throws(()=>validateIdentity({...identity,desktop:{...identity.desktop,bundleId:'com.wails'}}),/bundleId/);
 assert.throws(()=>validateIdentity({...identity,cli:{...identity.cli,description:'bad\nline'}}),/cli\.description/);
 assert.throws(()=>validateIdentity({...identity,cli:{command:'my-product'}}),/cli\.opsCommand is required/);
});

test('setJSONStringField and setHTMLString rewrite exactly one occurrence',()=>{
 const text='{\n  "author": "someone",\n  "brand": {\n    "name": "Old",\n    "accent": "#6662ec"\n  },\n  "info": {\n    "name": "nested"\n  }\n}\n';
 assert.equal(setJSONStringField(text,['brand','name'],'New Product'),text.replace('"name": "Old"','"name": "New Product"'));
 assert.match(setJSONStringField(text,['info','name'],'x'),/"name": "x"/);
 const wails='{\n  "name": "Old",\n  "author": {\n    "name": "keepme"\n  }\n}\n';
 const renamed=setJSONStringField(wails,['name'],'New');
 assert.match(renamed,/^\{\n  "name": "New",/);
 assert.match(renamed,/"name": "keepme"/);
 assert.throws(()=>setJSONStringField(text,['brand','missing'],'x'),/matched 0 lines/);
 assert.throws(()=>setJSONStringField(text,['missing','name'],'x'),/declarations/);
 const html='<html><title>Old</title><title>Old</title></html>';
 assert.throws(()=>setHTMLString(html,'<title>[^<]*</title>','<title>New</title>'),/matched 2 occurrences/);
 assert.equal(setHTMLString('<meta name="description" content="Old"/>','(<meta name="description" content=")[^"]*(")','$1New$2'),'<meta name="description" content="New"/>');
});

test('applyIdentity applies every projection idempotently and check mode never writes',()=>{
 const root=project();
 try{
  assert.equal(loadIdentity(root).product.slug,'my-product');
  applyIdentity(root,identity,false);
  const renamed=['deploy/tar/unicore.service'];
  const paths=[...Object.keys(files).filter(p=>!renamed.includes(p)),'deploy/tar/my-product.service','internal/buildinfo/identity.gen.go','packages/web-ui/src/product.gen.ts'];
  const snapshot=Object.fromEntries(paths.map(p=>[p,readFileSync(join(root,p),'utf8')]));
  applyIdentity(root,identity,false);
  for(const [p,text] of Object.entries(snapshot))assert.equal(readFileSync(join(root,p),'utf8'),text,`second run changed ${p}`);
  assert.equal(JSON.parse(snapshot['assets/theme/tokens.json']).brand.name,'My Product');
  assert.equal(JSON.parse(snapshot['assets/theme/resolved.gen.json']).brand.name,'My Product');
  assert.match(snapshot['assets/brand/wordmark.svg'],/<text x="82" y="54">My Product<tspan/);
  assert.match(snapshot['assets/theme/tokens.json'],/#6662ec/);
  assert.equal(JSON.parse(snapshot['assets/brand/identity.json']).bundleId,'test.example.product');
  const wails=JSON.parse(snapshot['cmd/desktop/wails.json']);
  assert.equal(wails.name,'My Product');assert.equal(wails.outputfilename,'my-product-desktop');
  assert.equal(wails.info.productName,'My Product');assert.equal(wails.info.productVersion,'9.9.9');
  assert.equal(JSON.parse(snapshot['package.json']).name,'my-product');
  assert.equal(JSON.parse(snapshot['package.json']).version,'9.9.9');
  const openapi=JSON.parse(snapshot['packages/contracts/openapi.json']);
  assert.equal(openapi.info.title,'My Product platform foundation API');
  assert.equal(openapi.components.securitySchemes.SessionCookie.name,'my_product_session');
  assert.equal(openapi.components.securitySchemes.AdministratorSession.name,'my_product_session');
  assert.match(openapi.components.securitySchemes.AdministratorSession.description,/my_product_session/);
  assert.match(snapshot['apps/web/index.html'],/<title>My Product · 工作空间<\/title>/);
  assert.match(snapshot['apps/web/index.html'],/content="My Product · 基于 Unicore 构建"/);
  assert.match(snapshot['apps/web/admin.html'],/<title>My Product · 管理后台<\/title>/);
  assert.match(snapshot['apps/desktop/index.html'],/<title>My Product · 桌面工作空间<\/title>/);
  assert.equal(JSON.parse(snapshot['apps/web/public/site.webmanifest']).name,'My Product');
  assert.match(snapshot['packages/web-ui/src/product.gen.ts'],/export const productName = "My Product";/);
  assert.match(snapshot['internal/buildinfo/identity.gen.go'],/CLIRootDescription = "My Product CLI"/);
  assert.equal(existsSync(join(root,'deploy/tar/old.service')),false);
  assert.match(snapshot['deploy/tar/my-product.service'],/User=my-product/);
  assert.match(snapshot['deploy/tar/my-product.service'],/\/var\/lib\/my-product/);
  assert.match(snapshot['deploy/tar/my-product.service'],/\/etc\/my-product\/my-product\.env/);
  assert.match(snapshot['deploy/tar/my-product.service'],/Description=My Product application server/);
  assert.match(snapshot['deploy/docker/compose.yaml'],/MY_PRODUCT_IMAGE/);
  assert.match(snapshot['deploy/docker/compose.yaml'],/my-product_data/);
  assert.match(snapshot['deploy/docker/compose.dev.yaml'],/POSTGRES_USER: my-product/);
  assert.match(snapshot['deploy/tar/nginx.conf.example'],/root \/opt\/my-product\/current\/web;/);
  assert.match(snapshot['deploy/docker/Dockerfile'],/org\.opencontainers\.image\.title="My Product"/);
  assert.match(snapshot['docs/product/guide.md'],/Run my-product-ops backup or deploy\/tar\/my-product; service my-product\.service; volume my-product_data; cookie my_product_session; table unicore_sessions\./);
  // check mode is read-only: a stale token field fails without writing
  writeFileSync(join(root,'assets/theme/tokens.json'),files['assets/theme/tokens.json']);
  assert.throws(()=>applyIdentity(root,identity,true),/stale/);
  assert.equal(readFileSync(join(root,'assets/theme/tokens.json'),'utf8'),files['assets/theme/tokens.json']);
  writeFileSync(join(root,'go.mod'),'module other.test/team\n');
  assert.throws(()=>applyIdentity(root,identity,false),/go\.mod module/);
 }finally{rmSync(root,{recursive:true,force:true});}
});

// Import-path boundaries also make conflict continuation idempotent for forks.
test('module rewrites preserve other modules with a shared name prefix', async()=>{
 const {replaceModuleReferences}=await import('./product-identity.mjs');
 const from='github.com/team/base', to='github.com/team/base-custom';
 const input='module '+from+'\nimport \"'+from+'/internal/domain\"\nimport \"'+to+'/api\"\n';
 const once=replaceModuleReferences(input,from,to);
 assert.equal(replaceModuleReferences(once,from,to),once);
 assert.match(once,/base-custom\/internal\/domain/);
 assert.doesNotMatch(once,/base-custom-custom/);
});

test('module rewrites include escaped source-string line endings', async()=>{
 const {replaceModuleReferences}=await import('./product-identity.mjs');
 assert.equal(replaceModuleReferences(String.raw`module github.com/team/base\n`, 'github.com/team/base', 'example.test/product'), String.raw`module example.test/product\n`);
});

test('repository URLs and image references are independent of Git hosting', () => {
  for (const repository of ['https://gitlab.com/group/subgroup/app.git', 'https://gitea.example.test:3443/team/app/', 'https://git.example.test/app']) {
    assert.equal(normalizeRepository(repository), repository.replace(/\/$/, '').replace(/\.git$/, ''));
    assert.ok(!repositoryImage(repository).startsWith('ghcr.io/'));
    assert.equal(repositoryImage(repository, 'registry.example.test:5050/team/app:v1'), 'registry.example.test:5050/team/app:v1');
    assert.ok(projectWorkspaceLinks("documentation: '', quickStart: ''", normalizeRepository(repository)).includes(normalizeRepository(repository)));
  }
  assert.equal(repositoryImage('https://github.com/Team/App.git'), 'ghcr.io/team/app');
  for (const value of ['http://git.example.test/team/app', 'https://name:secret@git.example.test/team/app', 'https://git.example.test/team/app?token=secret', 'https://git.example.test/team/app#ref', 'https://git.example.test', 'https://git.example.test/a/../app', 'not-a-url']) assert.throws(() => normalizeRepository(value), /repository/);
  for (const value of ['https://registry.example.test/app', 'registry.example.test/team app', 'registry.example.test/team/app;echo']) assert.throws(() => repositoryImage(undefined, value), /image/);
});

test('repository projections preserve dollar signs and normalize repeated trailing slashes', () => {
  assert.equal(normalizeRepository('https://git.example.test/team/app.git///'), 'https://git.example.test/team/app');
  const repository = normalizeRepository('https://git.example.test/team/app$&$1');
  assert.equal(projectWorkspaceLinks("documentation: '', quickStart: ''", repository), `documentation: '${repository}', quickStart: '${repository}'`);
});

test('image projection works without a repository and preserves upstream attribution', () => {
  const root = project();
  try {
    const path = join(root, 'docs/product/guide.md');
    writeFileSync(path, 'Repository https://github.com/yunnuo88520/Unicore\nImage ghcr.io/yunnuo88520/unicore\n');
    const shell = join(root, 'packages/web-ui/src/shell-tools.tsx');
    writeFileSync(shell, "documentation: 'https://unicore.ebox.vip', quickStart: 'https://unicore.ebox.vip/product/'");
    applyRepositoryLinks(root, null, 'my-product', 'registry.example.test/team/app:v1');
    assert.equal(readFileSync(path, 'utf8'), 'Repository https://github.com/yunnuo88520/Unicore\nImage registry.example.test/team/app:v1\n');
    assert.equal(readFileSync(shell, 'utf8'), "documentation: '', quickStart: ''");
  } finally { rmSync(root, {recursive: true, force: true}); }
});


test('profiles are optional, validated and copied in declaration order', () => {
  assert.deepEqual(enabledProfiles(identity), ['web-platform', 'web-standalone', 'desktop', 'cli']);
  for (const profiles of [null, [], 'cli', ['web'], ['cli', 'cli'], [null], [1]]) {
    assert.throws(() => validateIdentity({...identity, profiles}), /profiles/);
  }
  const selected = {...identity, profiles: ['web-standalone', 'web-platform']};
  const copy = enabledProfiles(selected); copy.reverse();
  assert.deepEqual(selected.profiles, ['web-standalone', 'web-platform']);
  assert.match(identityGenGo({...identity, profiles: ['desktop']}), /ApplicationProfiles = \[\]string\{"desktop"\}/);
  const root = project();
  try {
    applyIdentity(root, selected, false);
    assert.doesNotThrow(() => applyIdentity(root, selected, true));
    assert.throws(() => applyIdentity(root, {...identity, profiles: ['cli']}, true), /identity.gen.go is stale/);
  } finally { rmSync(root, {recursive: true, force: true}); }
});

for (const [profiles, count, web, desktop, cli] of [
  [undefined, 13, 'web-platform,web-standalone', true, true],
  [['web-platform'], 2, 'web-platform', false, false],
  [['web-standalone'], 2, 'web-standalone', false, false],
  [['desktop'], 3, '', true, false],
  [['web-platform', 'cli'], 8, 'web-platform', false, true],
]) {
  test(`profile plan and release matrix: ${profiles ?? 'legacy defaults'}`, () => {
    const selected = {...identity, ...(profiles ? {profiles} : {})};
    const plan = profilePlan(selected), matrix = releaseMatrix(selected);
    assert.equal(plan.has_web, !!web);
    assert.equal(plan.has_platform, enabledProfiles(selected).includes('web-platform'));
    assert.equal(plan.has_standalone, enabledProfiles(selected).includes('web-standalone'));
    assert.equal(plan.has_desktop, desktop);
    assert.equal(plan.has_cli, cli);
    assert.equal(plan.web_profiles, web);
    assert.equal(plan.release_profiles, enabledProfiles(selected).filter(p => p !== 'desktop').join(','));
    assert.deepEqual(releaseProfiles(selected), enabledProfiles(selected).filter(p => p !== 'desktop'));
    assert.deepEqual(releaseProfiles(selected, 'cli'), ['cli']);
    assert.equal(matrix.archiveCount, count);
    assert.equal(matrix.desktopOS.length, desktop ? 3 : 0);
    assert.equal(matrix.targets.filter(t => t.startsWith('cli/')).length, cli ? 6 : 0);
  });
}

test('explicit release selections reject malformed or repeated profiles', () => {
  for (const override of ['desktop', 'bad', 'cli,cli', 'cli,', ',web-platform']) assert.throws(() => releaseProfiles(identity, override), /profiles/);
});
