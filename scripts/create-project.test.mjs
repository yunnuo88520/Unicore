// Author: yunnuo <ymz@ebox.vip>
// Description: Export only declared template files, preserve licensing/identity and reject dirty or unsafe inputs.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,existsSync,realpathSync,rmSync,symlinkSync,cpSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname,resolve,relative,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createProject} from './create-project.mjs';
import {exportTemplateTree} from './framework-template.mjs';
import {applyCleanTemplate} from './template-clean.mjs';
import {createHash,generateKeyPairSync,verify} from 'node:crypto';
import {signUpdates} from './update-sign.mjs';

const repository=resolve(dirname(fileURLToPath(import.meta.url)),'..');

process.env.GIT_AUTHOR_NAME='Fixture';process.env.GIT_AUTHOR_EMAIL='fixture@example.test';
process.env.GIT_COMMITTER_NAME='Fixture';process.env.GIT_COMMITTER_EMAIL='fixture@example.test';

// Shared creator fixture: a whitelisted template source with internal documents,
// untracked noise and a project-template distribution manifest.
function materializeFixtureSource(source){
  const files={'go.mod':'module github.com/yunnuo/unicore\n','VERSION':'0.1.0\n','Makefile':'LDFLAGS := -X $(GO_MODULE)/internal/buildinfo.Version=$(VERSION)\n','framework.manifest.json':'{}','assets/updates/config.json':'{"repository":"upstream/repo","keys":{"upstream":"test"}}','package.json':'{\n  "name": "unicore",\n  "version": "0.1.0"\n}\n','assets/theme/tokens.json':'{\n  "author": "yunnuo <ymz@ebox.vip>",\n  "brand": {\n    "name": "Unicore",\n    "accent": "#6662ec"\n  }\n}\n','assets/brand/identity.json':'{\n  "author": "yunnuo <ymz@ebox.vip>",\n  "bundleId": "vip.ebox.unicore"\n}\n','cmd/desktop/wails.json':'{\n  "name": "Unicore",\n  "outputfilename": "unicore-desktop",\n  "info": {\n    "productName": "Unicore",\n    "productVersion": "0.1.0",\n    "comments": "Unicore · Go + React"\n  }\n}\n','packages/contracts/openapi.json':'{\n  "info": {\n    "title": "Unicore platform foundation API"\n  },\n  "paths": {}\n}\n','apps/web/index.html':'<!doctype html><html><head><meta name="description" content="Unicore · 一份核心，运行于每个终端" /><title>Unicore · 工作空间</title></head><body></body></html>\n','apps/web/admin.html':'<!doctype html><html><head><meta name="description" content="Unicore · 一份核心，运行于每个终端" /><title>Unicore · 管理后台</title></head><body></body></html>\n','apps/desktop/index.html':'<!doctype html><html><head><title>Unicore · 桌面工作空间</title></head><body></body></html>\n','assets/theme/resolved.gen.json':'{\n  "brand": {\n    "name": "Unicore",\n    "accent": "#6662ec"\n  }\n}\n','assets/brand/wordmark.svg':'<svg><text x="82" y="54">Unicore<tspan fill="#6662ec">.</tspan></text></svg>\n','apps/web/public/site.webmanifest':'{"name":"Unicore","short_name":"Unicore"}','apps/desktop/public/site.webmanifest':'{"name":"Unicore","short_name":"Unicore"}','deploy/tar/unicore.service':'[Unit]\nDescription=Unicore application server\n\n[Service]\nUser=unicore\nGroup=unicore\nWorkingDirectory=/var/lib/unicore\nEnvironmentFile=-/etc/unicore/unicore.env\nExecStart=/opt/unicore/current/bin/server\n','deploy/tar/nginx.conf.example':'server {\n    root /opt/unicore/current/web;\n}\n','deploy/docker/compose.yaml':'services:\n  app:\n    image: ${UNICORE_IMAGE:-unicore:local}\n    build:\n      args:\n        FEATURE_NOTES: ${FEATURE_NOTES:-true}\n    volumes:\n      - unicore_data:/data\nvolumes:\n  unicore_data:\n','deploy/docker/compose.dev.yaml':'services:\n  db:\n    environment:\n      POSTGRES_USER: unicore\n','deploy/docker/Dockerfile':'FROM scratch\nARG FEATURE_LICENSE=false\nARG FEATURE_UPDATER=true\nARG FEATURE_NOTES=true\nRUN FEATURE_LICENSE=${FEATURE_LICENSE} FEATURE_UPDATER=${FEATURE_UPDATER} FEATURE_NOTES=${FEATURE_NOTES} node scripts/build-features.mjs --tags > /tmp/build-tags.txt\nLABEL org.opencontainers.image.title="Unicore"\n','main.go':'package main // github.com/yunnuo/unicore/internal/domain\n','docs/product/faq.md':'# FAQ\n\n发行流程会在 Release 发布后构建 `ghcr.io/yunnuo88520/unicore` 镜像。\n','LICENSE':'MIT license fixture','data/private.txt':'must not copy','.env':'must not copy'};
  files['product.identity.json']=JSON.stringify({author:'yunnuo <ymz@ebox.vip>',schemaVersion:1,product:{name:'Unicore',slug:'unicore',description:'Unicore workspace'},go:{module:'github.com/yunnuo/unicore'},cli:{command:'unicore',opsCommand:'unicore-ops',description:'Unicore CLI'},desktop:{bundleId:'vip.ebox.unicore',outputName:'unicore-desktop'},deployment:{serviceName:'unicore',serviceUser:'unicore',installDirectory:'/opt/unicore',dataDirectory:'/var/lib/unicore',image:'unicore',volume:'unicore_data'},release:{artifactPrefix:'unicore'}},null,2)+'\n';
  files['packages/web-ui/src/shell-tools.tsx']="export const workspaceLinks = { documentation: 'https://github.com/yunnuo88520/Unicore/tree/main/docs', quickStart: 'https://github.com/yunnuo88520/Unicore#readme' };\n";
  files['.github/ISSUE_TEMPLATE/config.yml']='# Author: yunnuo <ymz@ebox.vip>\ncontact_links:\n  - url: https://github.com/yunnuo88520/Unicore/blob/main/SUPPORT.md\n';
  for(const [p,text] of Object.entries(files)){mkdirSync(dirname(join(source,p)),{recursive:true});writeFileSync(join(source,p),text);}
  const framework={contract:'packages/contracts/openapi.json',readFirst:['AGENTS.md'],profiles:{},sources:{},skills:['sample'],commands:{},contextOutput:'docs/developer/context.gen.md'};
  files['framework.manifest.json']=JSON.stringify(framework);
  files['AGENTS.md']='application instructions';
  files['packages/contracts/openapi.json']=JSON.stringify({info:{title:'Unicore platform foundation API'},paths:{},components:{schemas:{}}},null,2)+'\n';
  files['docs/public/start.md']='# Guide';
  files['migrations/sqlite/0013_prefix_core.sql']='-- Author: yunnuo <ymz@ebox.vip>\nALTER TABLE users RENAME TO unicore_users;\n';
  files['.agents/skills/sample/SKILL.md']='---\nname: sample\ndescription: Fixture task\n---\n';
  const distribution={format_version:1,documents:[{source:'docs/public/start.md',target:'docs/public/start.md',audiences:['user-release','project-template','public-wiki'],slug:'Home',title:'Guide'}],template_files:Object.keys(files).filter(p=>!['data/private.txt','.env','docs/public/start.md'].includes(p))};
  distribution.template_files.push('distribution/manifest.json');
  files['distribution/manifest.json']=JSON.stringify(distribution);
  for(const [p,text] of Object.entries(files)){mkdirSync(dirname(join(source,p)),{recursive:true});writeFileSync(join(source,p),text);}
  mkdirSync(join(source,'.agents/skills'),{recursive:true});
}

// A template ref must carry a real generator export, not a raw source tree: build one
// with the same code the generator uses, optionally recording the Source trailer.
function exportTemplateCommit(git,source,version,trailer=null){
  const {tree}=exportTemplateTree(source);
  const args=trailer?['commit-tree',tree,'-m',`Framework template ${version}`,'-m',`Source: ${trailer}`]:['commit-tree',tree,'-m',`Framework template ${version}`];
  return git(...args).toString().trim();
}

test('clean projection handles CRLF sources without changing published SQL',()=>{
 const root=mkdtempSync(join(tmpdir(),'unicore-clean-crlf-'));
 const files={
  'deploy/docker/Dockerfile':'FROM scratch\nARG FEATURE_NOTES=true\nRUN FEATURE_LICENSE=${FEATURE_LICENSE} FEATURE_UPDATER=${FEATURE_UPDATER} FEATURE_NOTES=${FEATURE_NOTES} build\n',
  'deploy/docker/compose.yaml':'services:\n  app:\n    build:\n      args:\n        FEATURE_NOTES: ${FEATURE_NOTES:-true}\n',
  'packages/sdk/src/index.ts':'export interface NoteClient {\n listNotes(): void;\n}\nexport interface FileClient {}\n',
  'cmd/server/main.go':'package main\nimport (\n\tnotesmodule "github.com/yunnuo/unicore/internal/modules/notes"\n)\nfunc register() {\n\tmodule.Register(notesmodule.Module)\n}\n',
  // 852170dc lifted the desktop registration to the runDesktop top level (one
  // tab); keep both depths covered so clean exports never leak a stray call.
  'cmd/desktop/main.go':'package main\nimport (\n\tnotesmodule "github.com/yunnuo/unicore/internal/modules/notes"\n\t_ "github.com/yunnuo/unicore/internal/modules/notes/desktop"\n\t"github.com/yunnuo/unicore/internal/module"\n)\nfunc runDesktop() error {\n\tmodule.Register(notesmodule.Module)\n\tif deep {\n\t\tmodule.Register(notesmodule.Module)\n\t}\n}\n',
  'migrations/core/sqlite/0001_fixture.sql':'-- Published migration bytes stay frozen.\nSELECT 1;\n',
 };
 try{
  for(const [path,text] of Object.entries(files)){
   mkdirSync(dirname(join(root,path)),{recursive:true});
   writeFileSync(join(root,path),text.replaceAll('\n','\r\n'));
  }
  const migration=readFileSync(join(root,'migrations/core/sqlite/0001_fixture.sql'));
  applyCleanTemplate(root);
  for(const path of Object.keys(files).filter(path=>!path.endsWith('.sql'))){
   const output=readFileSync(join(root,path),'utf8');
   assert.doesNotMatch(output,/FEATURE_NOTES|NoteClient|listNotes|notesmodule|\r/);
  }
  assert.match(readFileSync(join(root,'packages/sdk/src/index.ts'),'utf8'),/export interface FileClient \{\}/);
  assert.deepEqual(readFileSync(join(root,'migrations/core/sqlite/0001_fixture.sql')),migration);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('project export and destination boundaries',()=>{
 const root=mkdtempSync(join(tmpdir(),'unicore-creator-')),source=join(root,'source');mkdirSync(source);
 materializeFixtureSource(source);
 const git=(...args)=>execFileSync('git',['-C',source,...args],{stdio:'pipe'});
 git('init','-q');git('add','.');git('-c','user.name=Fixture','-c','user.email=fixture@example.test','commit','-qm','fixture');
 writeFileSync(join(source,'untracked.txt'),'must not copy');
 mkdirSync(join(source,'docs/04-ai'),{recursive:true});writeFileSync(join(source,'docs/04-ai/audit.md'),'must not copy');git('add','docs/04-ai/audit.md');git('-c','user.name=Fixture','-c','user.email=fixture@example.test','commit','-qm','Add excluded fixture');
 const options={source,directory:join(root,'app'),name:'My Product',slug:'my-product',module:'example.test/team/product',bundle:'test.example.product'};
 try{
  createProject(options);
  assert.equal(JSON.parse(readFileSync(join(options.directory,'package.json'))).name,'my-product');
  assert.equal(readFileSync(join(options.directory,'migrations/sqlite/0013_prefix_core.sql'),'utf8'),'-- Author: yunnuo <ymz@ebox.vip>\nALTER TABLE users RENAME TO unicore_users;\n');
  const trust=JSON.parse(readFileSync(join(options.directory,'assets/updates/config.json')));assert.equal(trust.repository,'');assert.deepEqual(trust.keys,{});assert.equal(trust.allow_unsigned_platform,true);
  assert.equal(JSON.parse(readFileSync(join(options.directory,'assets/theme/tokens.json'))).brand.name,'My Product');
  const identity=JSON.parse(readFileSync(join(options.directory,'product.identity.json')));
  assert.equal(identity.product.name,'My Product');assert.equal(identity.go.module,'example.test/team/product');
  assert.equal(identity.cli.command,'my-product');assert.equal(identity.cli.opsCommand,'my-product-ops');
  assert.equal(identity.desktop.bundleId,'test.example.product');assert.equal(identity.desktop.outputName,'my-product-desktop');
  assert.equal(identity.deployment.dataDirectory,'/var/lib/my-product');
  assert.match(readFileSync(join(options.directory,'internal/buildinfo/identity.gen.go'),'utf8'),/CLIRootCommand\s+= "my-product"/);
  assert.match(readFileSync(join(options.directory,'apps/web/index.html'),'utf8'),/<title>My Product · 工作空间<\/title>/);
  assert.match(readFileSync(join(options.directory,'apps/web/admin.html'),'utf8'),/<title>My Product · 管理后台<\/title>/);
  assert.equal(JSON.parse(readFileSync(join(options.directory,'packages/contracts/openapi.json'))).info.title,'My Product platform foundation API');
  assert.equal(JSON.parse(readFileSync(join(options.directory,'apps/web/public/site.webmanifest'))).name,'My Product');
  assert.match(readFileSync(join(options.directory,'packages/web-ui/src/product.gen.ts'),'utf8'),/export const productName = "My Product";/);
  // The FAQ image registry follows the application's own release account.
  assert.match(readFileSync(join(options.directory,'docs/product/faq.md'),'utf8'),/ghcr\.io\/<your-release-account>\/<your-image-name>/);
  assert.equal(existsSync(join(options.directory,'deploy/tar/my-product.service')),true);
  assert.equal(existsSync(join(options.directory,'deploy/tar/unicore.service')),false);
  const exportedManifest=JSON.parse(readFileSync(join(options.directory,'distribution/manifest.json'),'utf8'));
  assert.ok(exportedManifest.template_files.includes('deploy/tar/my-product.service'));
  assert.ok(!exportedManifest.template_files.includes('deploy/tar/unicore.service'));
  const service=readFileSync(join(options.directory,'deploy/tar/my-product.service'),'utf8');
  assert.match(service,/User=my-product/);assert.match(service,/\/var\/lib\/my-product/);assert.match(service,/\/etc\/my-product\/my-product\.env/);
  assert.match(readFileSync(join(options.directory,'deploy/docker/compose.yaml'),'utf8'),/MY_PRODUCT_IMAGE/);assert.match(readFileSync(join(options.directory,'deploy/docker/compose.yaml'),'utf8'),/my-product_data/);
  assert.match(readFileSync(join(options.directory,'deploy/docker/Dockerfile'),'utf8'),/org\.opencontainers\.image\.title="My Product"/);
  assert.match(readFileSync(join(options.directory,'main.go'),'utf8'),/example.test\/team\/product\/internal\/domain/);
  assert.match(readFileSync(join(options.directory,'project.provenance.json'),'utf8'),/"revision": "[0-9a-f]{40}"/);
  const provenanceText=readFileSync(join(options.directory,'project.provenance.json'),'utf8');
  assert.match(provenanceText,/"framework_version": "0\.1\.0"/);assert.match(provenanceText,/"generator_version": 1/);assert.match(provenanceText,/"identity_sha256": "[0-9a-f]{64}"/);
  const targetGit=(...args)=>execFileSync('git',['-C',options.directory,...args],{stdio:['ignore','pipe','pipe']}).toString().trim();
  assert.equal(targetGit('rev-list','--count','HEAD'),'1');
  assert.match(targetGit('log','-1','--format=%s'),/Initial baseline from Unicore 0\.1\.0/);
  assert.equal(targetGit('remote','get-url','framework'),'https://github.com/yunnuo88520/Unicore');
  assert.equal(targetGit('remote','get-url','--push','framework'),'disabled://framework');
  assert.equal(targetGit('branch','--show-current'),'main');
  assert.ok(targetGit('ls-files').split('\n').includes('product.identity.json'));
  // A derived publisher can authorize native packages without purchasing OS certificates.
  const pair=generateKeyPairSync('ed25519'),privateKey=pair.privateKey.export({format:'pem',type:'pkcs8'});
  const bundle=join(root,'native-bundle');mkdirSync(bundle);
  const bytes=Buffer.from('derived native package');for(const os of ['darwin','windows'])writeFileSync(join(bundle,`native-${os}.tar.gz`),bytes);
  const native={version:'0.1.1',source_commit:'a'.repeat(40),artifacts:['darwin','windows'].map(os=>({artifact:`native-${os}.tar.gz`,sha256:createHash('sha256').update(bytes).digest('hex'),profile:'desktop',os,arch:'arm64',schema_generation:'unicore-1',schema_fingerprint:'c'.repeat(64),features:{updater:true,license:false},platform_signature:'unsigned'}))};
  writeFileSync(join(bundle,'manifest.json'),JSON.stringify(native));
  assert.throws(()=>signUpdates(bundle,{root:options.directory,privateKey}),/trusted/);
  const ownTrust={...trust,keys:{publisher:Buffer.from(pair.publicKey.export({format:'jwk'}).x,'base64url').toString('base64')}};
  writeFileSync(join(options.directory,'assets/updates/config.json'),JSON.stringify(ownTrust));
  const signed=signUpdates(bundle,{root:options.directory,privateKey});assert.equal(signed.application_id,options.bundle);assert.equal(signed.artifacts.length,2);
  const signature=JSON.parse(readFileSync(join(bundle,'update-manifest.sig')));
  assert.equal(verify(null,readFileSync(join(bundle,'update-manifest.json')),pair.publicKey,Buffer.from(signature.signature,'base64')),true);
  ownTrust.allow_unsigned_platform=false;writeFileSync(join(options.directory,'assets/updates/config.json'),JSON.stringify(ownTrust));
  assert.throws(()=>signUpdates(bundle,{root:options.directory,privateKey}),/Native signed artifacts required/);
  writeFileSync(join(options.directory,'assets/updates/config.json'),JSON.stringify(trust,null,2)+'\n');
  assert.equal(readFileSync(join(options.directory,'LICENSE'),'utf8'),'MIT license fixture');
  assert.match(readFileSync(join(options.directory,'README.md'),'utf8'),/\]\(README\.en\.md\)/);
  assert.match(readFileSync(join(options.directory,'README.en.md'),'utf8'),/My Product[\s\S]*example\.test\/team\/product[\s\S]*test\.example\.product/);
  assert.match(readFileSync(join(options.directory,'README.en.md'),'utf8'),/\]\(README\.md\)/);
  // A normal clone has a remote-tracking template ref, without a local framework-template
  // branch. The ref carries a real generator export whose commit has no Source trailer —
  // exactly an older release's template — and the creator must accept it as the correct
  // ancestor for this exact source instead of demanding a trailer.
  const templateRevision=exportTemplateCommit(git,source,'0.1.0');
  git('update-ref','refs/remotes/origin/framework-template',templateRevision);
  const own={...options,directory:join(root,'LicenHub'),name:'LicenHub',slug:'licenhub',module:'github.com/team/LicenHub',bundle:'vip.ebox.licenhub',repository:'https://github.com/team/LicenHub.git'};
  createProject(own);
  const ownGit=(...args)=>execFileSync('git',['-C',own.directory,...args],{stdio:'pipe'}).toString().trim();
  assert.equal(ownGit('remote','get-url','origin'),own.repository);
  assert.equal(ownGit('remote','get-url','framework'),'https://github.com/yunnuo88520/Unicore');
  assert.equal(ownGit('rev-parse','HEAD^'),templateRevision);
  assert.equal(ownGit('branch','--show-current'),'main');
  assert.match(readFileSync(join(own.directory,'packages/web-ui/src/shell-tools.tsx'),'utf8'),/https:\/\/github\.com\/team\/LicenHub\/tree\/main\/docs/);
  assert.match(readFileSync(join(own.directory,'.github/ISSUE_TEMPLATE/config.yml'),'utf8'),/github\.com\/team\/LicenHub\/blob\/main\/SUPPORT\.md/);
  assert.match(readFileSync(join(own.directory,'README.md'),'utf8'),/origin：https:\/\/github\.com\/team\/LicenHub/);
  assert.equal(readFileSync(join(own.directory,'LICENSE'),'utf8'),'MIT license fixture');
  assert.equal(JSON.parse(readFileSync(join(own.directory,'product.identity.json'))).cli.command,'licenhub');
  assert.match(readFileSync(join(own.directory,'docs/product/faq.md'),'utf8'),/ghcr\.io\/team\/licenhub/);
  for (const [index, repository] of ['https://gitlab.com/team/subgroup/MyApp.git', 'https://gitea.example.test:3443/team/MyApp', 'https://git.example.test/repos/app'].entries()) {
    const directory = join(root, `external-${index}`);
    createProject({...own, directory, repository, image: 'registry.example.test:5050/team/my-app'});
    assert.equal(execFileSync('git', ['-C', directory, 'remote', 'get-url', 'origin']).toString().trim(), repository.replace(/\/$/, ''));
    const provenance = JSON.parse(readFileSync(join(directory, 'project.provenance.json')));
    assert.equal(provenance.repository, repository.replace(/\.git$/, ''));
    assert.equal(provenance.image, 'registry.example.test:5050/team/my-app');
    assert.match(readFileSync(join(directory, 'docs/product/faq.md'), 'utf8'), /registry.example.test:5050\/team\/my-app/);
    assert.ok(!readFileSync(join(directory, 'docs/product/faq.md'), 'utf8').includes('ghcr.io/https:'));
  }
  for(const repository of ['https://user:secret@github.com/team/LicenHub','javascript:alert(1)','https://github.com/team/LicenHub?token=secret'])assert.throws(()=>createProject({...own,directory:join(root,'bad-repository'),repository}),/repository/);
  for(const p of ['.env','data/private.txt','untracked.txt','docs/04-ai/audit.md'])assert.equal(existsSync(join(options.directory,p)),false);
  for(const directory of [options.directory,source,join(source,'nested')])assert.throws(()=>createProject({...options,directory}));
  assert.throws(()=>createProject({...options,directory:join(root,'bad'),module:'../../oops'}));
  writeFileSync(join(source,'main.go'),'package main // reviewed working change\n');
  assert.throws(()=>createProject({...options,directory:join(root,'dirty')}),/uncommitted/);
  assert.equal(existsSync(join(root,'dirty')),false);
  createProject({...options,directory:join(root,'reviewed'),allowDirty:true});
  const provenance=JSON.parse(readFileSync(join(root,'reviewed/project.provenance.json')));
  assert.equal(provenance.source_mode,'reviewed-working-tree');assert(provenance.input_files.some(file=>file.target==='main.go'&&file.sha256.length===64));
  rmSync(join(source,'main.go'));symlinkSync('LICENSE',join(source,'main.go'));assert.throws(()=>createProject({...options,directory:join(root,'symlink'),allowDirty:true}),/links/);
  assert.equal(existsSync(join(root,'symlink')),false);
  // Baseline-ancestor consistency: a template ref whose tree drifted from this source
  // (the rolling branch moved within one VERSION) is refused with the recovery instead
  // of producing a misleading common ancestor; regenerating the template fixes it.
  rmSync(join(source,'main.go'));writeFileSync(join(source,'main.go'),'package main // reviewed working change\n');
  writeFileSync(join(source,'VERSION'),'0.2.0\n');git('-c','user.name=Fixture','-c','user.email=fixture@example.test','commit','-aqm','bump version and restore main.go');
  // The drifted ancestor is the real export of the previous state: content moved on,
  // so a fresh export of this checkout no longer matches its tree.
  git('update-ref','refs/remotes/origin/framework-template',templateRevision);
  assert.throws(()=>createProject({...options,directory:join(root,'drifted')}),/does not match this source checkout[\s\S]*framework-template\.mjs/);
  assert.equal(existsSync(join(root,'drifted')),false);
  const recoveredTemplate=exportTemplateCommit(git,source,'0.2.0',git('rev-parse','HEAD').toString().trim());
  git('update-ref','refs/remotes/origin/framework-template',recoveredTemplate);
  const recovered=createProject({...options,directory:join(root,'recovered'),name:'Recovered',slug:'recovered',module:'example.test/team/recovered',bundle:'test.example.recovered'});
  assert.equal(execFileSync('git',['-C',recovered,'rev-parse','HEAD^']).toString().trim(),recoveredTemplate);
 }finally{rmSync(root,{recursive:true,force:true});}
});
test('the CLI accepts --author and the application team passes its own checks',()=>{
 const root=mkdtempSync(join(tmpdir(),'unicore-cli-')),directory=join(root,'probe-app');
 // The CLI exports the checkout its script lives in (there is no --source), so run it
 // from a private copy of the working tree: hermetic against the development tree's
 // git state, and it exercises the code under test, not some committed ancestor.
 const checkoutPath=join(root,'checkout');
 mkdirSync(checkoutPath,{recursive:true});
 // Only top-level entries are excluded: the checkout under test may itself live
 // inside a build/ directory (the derived drills), which a path-segment filter
 // would exclude wholesale and empty the copy.
 const ignoredTop=new Set(['.git','node_modules','build','.zcode','test-results']);
 cpSync(repository,checkoutPath,{recursive:true,filter:path=>{const rel=relative(repository,path);return !rel||!ignoredTop.has(rel.split(sep)[0]);}});
 const source=realpathSync(checkoutPath);
 const git=(...args)=>execFileSync('git',['-C',source,...args],{stdio:['ignore','pipe','pipe']});
 git('init','-q');git('add','-A');git('commit','-qm','Private checkout for the creator CLI probe');
 // Regenerating the template inside the copy records this exact HEAD as the Source,
 // so the creator's baseline check takes the trailer fast path. realpathSync matters:
 // the CLI's main-module check compares argv[1] with the module URL across the /var
 // symlink, and cwd pins the generator to the copy, not the test's cwd.
 execFileSync(process.execPath,[join(source,'scripts','framework-template.mjs')],{cwd:source,stdio:['ignore','pipe','pipe']});
 const cli=join(source,'scripts','create-project.mjs');
 const stdout=execFileSync(process.execPath,[cli,'--directory',directory,'--name','Probe App','--slug','probe-app','--module','example.test/probe/app','--bundle','test.example.probeapp','--author','Probe Team <probe@example.test>'],{encoding:'utf8',stdio:['ignore','pipe','pipe'],cwd:source});
 assert.match(stdout,/Created .+probe-app/);
 const identity=JSON.parse(readFileSync(join(directory,'product.identity.json')));
 const provenance=JSON.parse(readFileSync(join(directory,'project.provenance.json')));
 assert.equal(identity.author,'Probe Team <probe@example.test>');
 assert.equal(provenance.author,'Probe Team <probe@example.test>');
 // The application team authors business code with its own header; the author check
 // accepts it through the recorded identity without any framework author header.
 const business='// Author: Probe Team <probe@example.test>\n// Description: Business probe for the application-team author policy.\npackage probe\n\ntype Ticket struct { Subject string }\n';
 mkdirSync(join(directory,'internal/business'),{recursive:true});
 writeFileSync(join(directory,'internal/business/ticket.go'),business);
 execFileSync(process.execPath,[join(source,'scripts','check-authors.mjs')],{cwd:directory,stdio:'pipe'});
 assert.throws(()=>execFileSync(process.execPath,[cli,'--directory',join(root,'bad'),'--name','XX','--slug','xx','--module','example.test/x','--bundle','test.example.x','--author','bad!author'],{stdio:'pipe'}),/author is invalid|invalid/);
 rmSync(root,{recursive:true,force:true});
});
test('the creator runs when invoked through a symlinked script path',()=>{
 if(process.platform==='win32') return; // creating the symlink needs privileges there
 const root=mkdtempSync(join(tmpdir(),'unicore-symlink-')),directory=join(root,'probe-app');
 const checkoutPath=join(root,'checkout');
 mkdirSync(checkoutPath,{recursive:true});
 const ignoredTop=new Set(['.git','node_modules','build','.zcode','test-results']);
 cpSync(repository,checkoutPath,{recursive:true,filter:path=>{const rel=relative(repository,path);return !rel||!ignoredTop.has(rel.split(sep)[0]);}});
 const source=realpathSync(checkoutPath);
 const git=(...args)=>execFileSync('git',['-C',source,...args],{stdio:['ignore','pipe','pipe']});
 git('init','-q');git('add','-A');git('commit','-qm','Private checkout for the symlinked-entry probe');
 execFileSync(process.execPath,[join(source,'scripts','framework-template.mjs')],{cwd:source,stdio:['ignore','pipe','pipe']});
 // Invoke through a symlink: node realpaths the module URL, so a raw resolve()
 // entry check compares the link path against the real path and silently exits
 // 0 without creating anything (macOS /var/folders vs /private/var/folders).
 const linked=join(root,'create-project-link.mjs');
 symlinkSync(join(source,'scripts','create-project.mjs'),linked);
 const stdout=execFileSync(process.execPath,[linked,'--directory',directory,'--name','Probe App','--slug','probe-app','--module','example.test/probe/app','--bundle','test.example.probeapp'],{encoding:'utf8',stdio:['ignore','pipe','pipe'],cwd:root});
 assert.match(stdout,/Created .+probe-app/);
 assert.equal(existsSync(join(directory,'go.mod')),true);
 rmSync(root,{recursive:true,force:true});
});
test('baseline validation exports the given source, never the caller directory',()=>{
  const root=mkdtempSync(join(tmpdir(),'unicore-baseline-')),source=join(root,'source'),caller=join(root,'caller');
  mkdirSync(source);mkdirSync(caller);
  materializeFixtureSource(source);
  // Ship the real generator so the source exports itself through --export-tree,
  // exactly like a current framework checkout does during baseline validation.
  mkdirSync(join(source,'scripts'),{recursive:true});
  for(const script of ['framework-template.mjs','template-clean.mjs','product-identity.mjs','distribution.mjs','bounded-run.mjs']) writeFileSync(join(source,'scripts',script),readFileSync(resolve(dirname(fileURLToPath(import.meta.url)),script)));
  const git=(...args)=>execFileSync('git',['-C',source,...args],{stdio:'pipe'});
  git('init','-q');git('add','.');git('commit','-qm','fixture');
  const template=exportTemplateCommit(git,source,'0.1.0');
  git('update-ref','refs/remotes/origin/framework-template',template);
  // A foreign caller whose own tree differs from the source: without pinning the
  // spawned generator to the export root, it read the caller's VERSION and the
  // correct old template was rejected with a fabricated drift.
  writeFileSync(join(caller,'VERSION'),'9.9.9\n');
  const previousCwd=process.cwd();
  process.chdir(caller);
  try{
    const app=createProject({source,directory:join(root,'app'),name:'Baseline',slug:'baseline',module:'example.test/baseline/app',bundle:'test.example.baseline'});
    assert.equal(execFileSync('git',['-C',app,'rev-parse','HEAD^']).toString().trim(),template);
  }finally{process.chdir(previousCwd);}
  rmSync(root,{recursive:true,force:true});
});


test('creator persists selected profiles without deleting the unused source tree', () => {
  const root = mkdtempSync(join(tmpdir(), 'unicore-creator-profiles-'));
  const source = join(root, 'source'); mkdirSync(source); materializeFixtureSource(source);
  const options = {source, name: 'My Product', slug: 'my-product', module: 'example.test/team/product', bundle: 'test.example.product'};
  try {
    for (const [index, profiles] of ['web-platform', 'desktop', 'web-platform,cli'].entries()) {
      const directory = join(root, `app-${index}`);
      createProject({...options, directory, profiles});
      assert.deepEqual(JSON.parse(readFileSync(join(directory, 'product.identity.json'))).profiles, profiles.split(','));
      assert.ok(existsSync(join(directory, 'cmd/desktop/wails.json')));
      assert.ok(existsSync(join(directory, 'apps/web/index.html')));
      assert.match(readFileSync(join(directory, 'internal/buildinfo/identity.gen.go'), 'utf8'), /ApplicationProfiles/);
    }
    for (const profiles of ['', 'invalid', 'cli,cli', 'web-platform,']) {
      const directory = join(root, 'bad');
      assert.throws(() => createProject({...options, directory, profiles}), /profiles/);
      assert.equal(existsSync(directory), false);
    }
  } finally { rmSync(root, {recursive: true, force: true}); }
});
