// Author: yunnuo <ymz@ebox.vip>
// Description: Exercise the real distributed source tree, including mapped files, product branding and repeatable upstream merges.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {existsSync,mkdirSync,readFileSync,realpathSync,rmSync,symlinkSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {snapshotFramework} from '../tests/tooling/framework-source.mjs';
import {createProject} from './create-project.mjs';
import {updateTemplateBranch} from './framework-template.mjs';
import {checkTemplate,syncTemplate} from './framework-sync.mjs';
import {applyIdentity,loadIdentity} from './product-identity.mjs';
import {scanResiduals} from './check-product-residuals.mjs';
import {renderAIContext} from './ai-context.mjs';
import {generateMigrations} from './generate-migrations.mjs';

const repository=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const derived=existsSync(join(repository,'project.provenance.json'));
const env={...process.env,GIT_AUTHOR_NAME:'Template regression',GIT_AUTHOR_EMAIL:'template@example.test',GIT_COMMITTER_NAME:'Template regression',GIT_COMMITTER_EMAIL:'template@example.test'};
const git=(root,...args)=>execFileSync('git',['-C',root,...args],{env,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();

function checkQualityGate(ci,framework) {
 const expected=['plan','native-desktop','docker-build','generated','backend','frontend','packages'];
 if(framework) expected.push('browser','editions','derived');
 const quality=ci.match(/^  quality:\n([\s\S]*?)(?=^  [\w-]+:)/m)?.[1]??'';
 assert.match(quality,/if: always\(\)/);
 assert.match(quality,/toJSON\(needs\)/);
 assert.match(quality,/\.plan.result == "success"/);
 assert.match(quality,/has_desktop == "false"/);
 assert.match(quality,/has_web == "false"/);
 assert.deepEqual([...quality.matchAll(/^      - ([\w-]+)$/gm)].map(([,name])=>name),expected);
 for(const job of expected) assert.match(ci,new RegExp('^  '+job+':','m'));
}

test('the required quality check aggregates all independent framework suites', {skip:derived},()=>{
 checkQualityGate(readFileSync(join(repository,'.github/workflows/ci.yml'),'utf8'),true);
});

test('quality accepts only declared optional skips and rejects every failed or cancelled job', {skip: derived || spawnSync('jq', ['--version']).status !== 0}, () => {
 const ci=readFileSync(join(repository,'.github/workflows/ci.yml'),'utf8');
 const quality=ci.match(/^  quality:\n([\s\S]*?)(?=^  [\w-]+:)/m)[1];
 const query=quality.match(/jq -e '([\s\S]*?)' <<</)[1];
 const jobs=['plan','native-desktop','docker-build','generated','backend','frontend','packages','browser','editions','derived'];
 const pass=needs=>spawnSync('jq',['-e',query],{input:JSON.stringify(needs)}).status===0;
 const full=()=>Object.fromEntries(jobs.map(job=>[job,{result:'success',...(job==='plan'?{outputs:{has_desktop:'true',has_web:'true'}}:{})}]));
 assert.ok(pass(full()));
 for(const job of jobs) for(const result of ['failure','cancelled','skipped']) {
  const needs=full(); needs[job].result=result; assert.equal(pass(needs),false,`${job} ${result}`);
 }
 for(const [desktop,web] of [[false,true],[true,false],[false,false]]) {
  const needs=full(); needs.plan.outputs={has_desktop:String(desktop),has_web:String(web)};
  if(!desktop) needs['native-desktop'].result='skipped';
  if(!web) needs['docker-build'].result='skipped';
  assert.ok(pass(needs));
  needs.backend.result='skipped'; assert.equal(pass(needs),false);
 }
});

function checkApplicationWorkflows(app) {
 const read=path=>readFileSync(join(app,path),'utf8');
 const scripts=JSON.parse(read('package.json')).scripts;
 const makefile=read('Makefile');
 const workflow=name=>read('.github/workflows/'+name+'.yml');
 const ci=workflow('ci'), release=workflow('release');
 checkQualityGate(ci,false);
 assert.doesNotMatch(ci,/framework-only|verify-derived-project|test:notes|test:tooling|test-upgrade|test-e2e|test-features|release-assets\.test/);
 for(const command of ['make docs','make test','make build-web','make build-desktop','make release','make test-deploy']) assert.ok(ci.includes(command),command);
 assert.match(release,/if: needs\.baseline\.outputs\.revision != 'none'[\s\S]*hook=scripts\/application-upgrade\.mjs[\s\S]*exit 1[\s\S]*node "\$hook"/);
 assert.match(release,/needs: \[baseline, candidate, upgrade\]/);
 assert.match(release,/release-upgrade\.mjs verify[\s\S]*update-sign\.mjs/);
 assert.match(ci,/make docs[\s\S]*git status --porcelain[\s\S]*make test-gen/);
 assert.doesNotMatch(ci,/^  (browser|editions|derived):|^      - (browser|editions|derived)$/m);
 assert.match(release,/if-no-files-found: error/);
 const desktop=JSON.parse(read('apps/desktop/package.json'));
 for(const source of [ci,release,workflow('security'),workflow('quick'),read('.github/actions/setup-ci/action.yml')]){
  const yaml=source.replace(/^[ \t]*#.*$/gm,'');
  for(const [,workspace,name] of yaml.matchAll(/\bpnpm --filter (\S+) (\S+)/g)){
   assert.equal(workspace,desktop.name);
   assert.ok(Object.hasOwn(desktop.scripts,name),name);
  }
  for(const [,name] of yaml.matchAll(/\bpnpm (?!exec\b|install\b|--filter\b)([\w:-]+)/g)) assert.ok(Object.hasOwn(scripts,name),name);
  for(const [,targets] of yaml.matchAll(/\bmake ((?:[a-z][a-z-]*\b[ ]*)+)/g)){
   for(const target of targets.trim().split(/ +/)) assert.match(makefile,new RegExp('^'+target+':','m'));
  }
  for(const [,path] of yaml.matchAll(/(?:node (?:--test )?|run: \.\/)(scripts\/[\w./-]+)/g)) assert.ok(existsSync(join(app,path)),path);
  for(const [,path] of yaml.matchAll(/uses: \.\/([\w./-]+)/g)) assert.ok(existsSync(join(app,path,'action.yml')),path);
 }
}

test('the real exported template retains the complete migration catalog and generated metadata', {skip:derived?'Framework publisher regression runs in the upstream/template source checkout':false},()=>{
 const {directory,source}=snapshotFramework(repository);
 try{
  // Validate the exported bytes, not the source checkout. Packaging and fresh
  // application startup need every dialect referenced by the framework catalog.
  // Downstream business modules are application-owned, outside this whitelist.
  generateMigrations(source,true);
 }finally{rmSync(directory,{recursive:true,force:true});}
});

// Application checkouts consume the template; publishing a new framework is a
// maintainer operation. Their normal contract, Go, frontend and tooling checks still run.
test('real exported product renames, retains business/theme and merges two framework updates', {skip:derived?'Framework publisher regression runs in the upstream/template source checkout':false},()=>{
 const {directory,source}=snapshotFramework(repository);
 const oldEnv={};for(const key of Object.keys(env).filter(key=>key.startsWith('GIT_AUTHOR_')||key.startsWith('GIT_COMMITTER_'))){oldEnv[key]=process.env[key];process.env[key]=env[key];}
 try{
  const baseline=updateTemplateBranch(source);
  const app=join(directory,'app');
  const offline=join(directory,'offline');
  createProject({source,directory:offline,name:'Local Desk',slug:'local-desk',module:'example.test/team/local-desk',bundle:'test.example.localdesk'});
  const shell=project=>join(project,'packages/web-ui/src/shell-tools.tsx');
  const links=project=>readFileSync(shell(project),'utf8');
  assert.deepEqual(scanResiduals(offline),[]);
  assert.match(links(offline),/documentation: '',\s+quickStart: ''/);
  assert.match(git(source,'show',baseline.commit+':packages/web-ui/src/shell-tools.tsx'),/documentation: '',\s+quickStart: ''/);
  assert.match(readFileSync(join(offline,'go.mod'),'utf8'),/github\.com\/prometheus\/common \S+ \/\/ indirect/);
  checkApplicationWorkflows(offline);
  git(offline,'remote','set-url','framework',source);
  createProject({source,directory:app,name:'Harbor.Desk',slug:'harbor-desk',module:'example.test/team/harbor-desk',bundle:'test.example.harbor',repository:'https://github.com/example/harbor-desk'});
  assert.equal(git(app,'rev-parse','HEAD^'),baseline.commit);
  assert.ok(links(app).includes("documentation: 'https://github.com/example/harbor-desk/tree/main/docs'"));
  assert.ok(links(app).includes("quickStart: 'https://github.com/example/harbor-desk/tree/main/docs/product'"));
  assert.equal(JSON.parse(readFileSync(join(app,'project.provenance.json'))).repository,'https://github.com/example/harbor-desk');
  assert.equal(git(app,'remote','get-url','--push','framework'),'disabled://framework');
  assert.equal(git(app,'remote','get-url','origin'),'https://github.com/example/harbor-desk.git');
  assert.ok(existsSync(join(app,'docs/product/framework-upgrade.md')));
  // Inspect the materialized application's instruction routes, not just the publisher whitelist.
  const skillPath='.agents/skills/framework-upstream/SKILL.md';
  const appManifest=JSON.parse(readFileSync(join(app,'framework.manifest.json')));
  assert.ok(appManifest.skills.includes('framework-upstream'));
  assert.equal(readFileSync(join(app,skillPath),'utf8'),readFileSync(join(repository,skillPath),'utf8'));
  const guide='docs/product/framework-upgrade.md';
  const agentGuide=readFileSync(join(app,'AGENTS.md'),'utf8');
  assert.ok(agentGuide.includes(skillPath));
  assert.ok(agentGuide.includes(guide));
  // Agents start at the project root, including when a task only asks for app work.
  assert.match(agentGuide,/`project\.provenance\.json`[\s\S]*先查该上游已有的 Issues 和 PR/);
  assert.match(agentGuide,/上游 Issue[\s\S]*草稿及目标仓库/);
  assert.match(agentGuide,/修复已进入 `framework-template`[\s\S]*`pnpm framework:sync`/);
  assert.match(agentGuide,/业务模块的操作和管理页面默认只放在用户工作台的业务区/);
  assert.match(agentGuide,/只有需求明确指定某个业务页面在此呈现时/);
  assert.match(agentGuide,/\(docs\/product\/development\.md#业务导航规划\)/);
  const appDevelopment=readFileSync(join(app,'docs/product/development.md'),'utf8');
  assert.match(appDevelopment,/^### 业务导航规划$/m);
  assert.match(readFileSync(join(app,'docs/product/development.md'),'utf8'),/上游反馈流程/);
  const appSkill=readFileSync(join(app,skillPath),'utf8');
  assert.match(appSkill,/已有 Issue\/PR/);
  assert.match(appSkill,/最小复现/);
  assert.match(appSkill,/build\//);
  const appUpgrade=readFileSync(join(app,guide),'utf8');
  assert.match(appUpgrade,/应用反馈与框架通用问题/);

  const context=renderAIContext(app);
  assert.ok(context.content.includes('../../'+skillPath));
  assert.equal(appManifest.sources.frameworkUpgrade,guide);
  assert.equal(appManifest.commands.frameworkCheck,'pnpm framework:check');
  assert.equal(appManifest.commands.frameworkSync,'pnpm framework:sync');
  assert.match(readFileSync(join(app,'SUPPORT.md'),'utf8'),/https:\/\/github.com\/example\/harbor-desk\/issues/);
  const deployment=readFileSync(join(app,'docs/product/deployment.md'),'utf8');
  assert.match(deployment,/git clone https:\/\/github.com\/example\/harbor-desk.git harbor-desk-source/);
  assert.match(deployment,/cd harbor-desk-source/);
  assert.match(deployment,/SCHEMA public TO "harbor-desk"/);
  assert.match(deployment,/HARBOR_DESK_IMAGE/);
  applyIdentity(app,loadIdentity(app),true);
  assert.deepEqual(scanResiduals(app),[]);
  const sql=readFileSync(join(app,'migrations/platform/sqlite/0001_initial.sql'));
  assert.deepEqual(sql,readFileSync(join(repository,'migrations/platform/sqlite/0001_initial.sql')));
  mkdirSync(join(app,'internal/business'),{recursive:true});
  const rules = join(app, 'docs/application/README.md');
  const customRules = readFileSync(rules,'utf8') + '\nTickets belong to their submitting account.\n';
  writeFileSync(rules,customRules);
  const ownership=loadIdentity(app);ownership.author='Application Team <team@example.test>';
  writeFileSync(join(app,'product.identity.json'),JSON.stringify(ownership,null,2)+'\n');
  const business='// Author: Application Team <team@example.test>\npackage business\nimport "example.test/team/harbor-desk/internal/domain"\ntype Ticket struct { domain.BaseEntity; Subject string }\n';
  writeFileSync(join(app,'internal/business/ticket.go'),business);
  const theme=JSON.parse(readFileSync(join(app,'assets/theme/tokens.json')));theme.brand.accent='#1177ee';
  writeFileSync(join(app,'assets/theme/tokens.json'),JSON.stringify(theme,null,2)+'\n');
  git(app,'add','-A');git(app,'commit','-qm','Add independent ticket business and custom theme');
  execFileSync(process.execPath,['scripts/check-authors.mjs'],{cwd:app,env,stdio:'pipe'});
  git(app,'remote','set-url','framework',source);
  for(const number of [1,2]){
   if(number===2){
    const metadata=JSON.parse(readFileSync(join(app,'project.provenance.json')));delete metadata.repository;
    writeFileSync(join(app,'project.provenance.json'),JSON.stringify(metadata,null,2)+'\n');
    git(app,'remote','set-url','origin','git@github.com:example/harbor-desk.git');
    git(app,'add','-A');git(app,'commit','-qm','Exercise older provenance with an SSH origin');
   }
   const path=join(source,'internal/adapter/cli/command.go');
   writeFileSync(path,readFileSync(path,'utf8')+`\n// Upstream regression patch ${number}: github.com/yunnuo/unicore/internal/domain\n`);
   git(source,'add','-A');git(source,'commit','-qm',`Framework regression patch ${number}`);
   updateTemplateBranch(source);
   if(number===2){
    writeFileSync(shell(offline),links(offline).replace("documentation: ''","documentation: 'https://help.example.test'"));
    git(offline,'add','-A');git(offline,'commit','-qm','Use independent application documentation');
   }
   syncTemplate(offline);
   assert.equal(checkTemplate(offline).up_to_date,true);
   assert.deepEqual(scanResiduals(offline),[]);
   assert.ok(links(offline).includes(number===1?"documentation: ''":"documentation: 'https://help.example.test'"));
   assert.ok(links(offline).includes("quickStart: ''"));
   assert.equal(checkTemplate(app).up_to_date,false);
   syncTemplate(app);
   assert.ok(links(app).includes("quickStart: 'https://github.com/example/harbor-desk/tree/main/docs/product'"));
   const identity=loadIdentity(app);
   assert.equal(identity.author,'Application Team <team@example.test>');
   assert.equal(identity.product.name,'Harbor.Desk');assert.equal(identity.go.module,'example.test/team/harbor-desk');
   assert.equal(JSON.parse(readFileSync(join(app,'assets/theme/tokens.json'))).brand.accent,'#1177ee');
   assert.equal(readFileSync(join(app,'internal/business/ticket.go'),'utf8'),business);
   assert.equal(readFileSync(rules,'utf8'), customRules);
   assert.match(readFileSync(join(app,'internal/adapter/cli/command.go'),'utf8'),new RegExp(`patch ${number}: example.test/team/harbor-desk/internal/domain`));
   assert.deepEqual(readFileSync(join(app,'migrations/platform/sqlite/0001_initial.sql')),sql);
   assert.ok(existsSync(join(app,'deploy/tar/harbor-desk.service')));
   assert.equal(existsSync(join(app,'deploy/tar/unicore.service')),false);
   assert.match(readFileSync(join(app,'docs/product/deployment.md'),'utf8'),/https:\/\/github.com\/example\/harbor-desk/);
   applyIdentity(app,identity,true);assert.deepEqual(scanResiduals(app),[]);
   assert.equal(checkTemplate(app).up_to_date,true);assert.equal(git(app,'status','--porcelain'),'');
  }
 }finally{
  rmSync(directory,{recursive:true,force:true});
  for(const [key,value] of Object.entries(oldEnv)){if(value===undefined)delete process.env[key];else process.env[key]=value;}
 }
});

test('exported API registrations enforce the full security matrix for a newly declared root', {timeout:180000,skip:derived?'Framework exporter regression runs in the upstream source checkout':false},()=>{
 const {directory,source}=snapshotFramework(repository);
 try{
  // Add operations to the exported authoritative contract, then compile the
  // real embedded-contract server. No production v2 aliases or policy mocks.
  const path=join(source,'packages/contracts/openapi.json');
  const spec=JSON.parse(readFileSync(path));
  const operation=(oldPath,method,id,patch={})=>{
   const result=structuredClone(spec.paths[oldPath][method]);
   result.operationId=id;Object.assign(result['x-unicore'],patch);return result;
  };
  spec.paths['/api/v2/probe']={get:operation('/api/v1/notes','get','fixtureV2Read'),post:operation('/api/v1/notes','post','fixtureV2Write',{permissions:['notes:update']})};
  spec.paths['/api/v2/admin/probe']={get:operation('/api/v1/admin/announcements','get','fixtureV2Admin')};
  spec.paths['/api/v2/health/live']={get:operation('/api/v1/health/live','get','fixtureV2Health')};
  spec.paths['/api/v2/bootstrap']={get:operation('/api/v1/bootstrap','get','fixtureV2Bootstrap')};
  spec.paths['/api/v2/standalone']={get:operation('/api/v1/settings','get','fixtureV2Standalone')};
  spec.paths['/api/v2/auth/login']={post:operation('/api/v1/auth/login','post','fixtureV2Login')};
  spec.paths['/api/v2/account/tokens']={get:operation('/api/v1/account/tokens','get','fixtureV2Credentials')};
  writeFileSync(path,JSON.stringify(spec,null,2)+'\n');
  execFileSync(process.execPath,['scripts/generate-contracts.mjs'],{cwd:source,stdio:'pipe',timeout:60000});
  const generated=readFileSync(join(source,'packages/contracts/src/operations.gen.ts'),'utf8');
  assert.match(generated,/"path": "\/api\/v2\/probe"/);
  try{
   execFileSync('go',['test','-race','-tags','api_root_fixture','./internal/adapter/http','-run','^TestRegisteredAPIRootContractFixture$','-count=1','-v'],{cwd:source,stdio:'pipe',timeout:150000});
  }catch(error){throw new Error(`API root integration failed:\n${error.stdout??''}\n${error.stderr??''}`,{cause:error});}
 }finally{rmSync(directory,{recursive:true,force:true});}
});

test('clean application renders shared tables and grids with its shipped test setup', {skip:derived}, () => {
 // Keep the fixture on the dependency store's volume. Windows TEMP may use
 // another drive and an 8.3 alias, which gives Vite two roots for setup files.
 const scratch=join(repository,'build'); mkdirSync(scratch,{recursive:true});
 const {directory,source}=snapshotFramework(repository,scratch);
 try {
  const destination=join(directory,'application');
  execFileSync(process.execPath,['scripts/create-project.mjs','--directory',destination,'--name','Table Desk','--slug','table-desk',
   '--module','example.test/team/table','--bundle','test.example.table'],{cwd:source,env,stdio:'pipe'});
  // Windows TEMP may use an 8.3 user-directory alias. Vite expands file URLs to
  // the long path, so use that same canonical root for setup and module loading.
  const app=realpathSync.native(destination);
  // Exercise exported source and setup, using the already installed dependency set.
  symlinkSync(join(repository,'node_modules'),join(app,'node_modules'),'junction');
  for(const workspace of ['ui','theme']) {
   symlinkSync(join(repository,'packages',workspace,'node_modules'),join(app,'packages',workspace,'node_modules'),'junction');
  }
  // make exports the framework demo flag; the clean application has no Notes edition.
  const testEnv={...process.env}; delete testEnv.FEATURE_NOTES;
  writeFileSync(join(app,'packages/ui/src/template-environment.test.tsx'), `// Author: yunnuo <ymz@ebox.vip>
import {render,screen} from '@testing-library/react';
import {expect,it} from 'vitest';
import {Table,TableBody,TableCell,TableRow} from './table';
import {DataGrid} from './data-grid/data-grid';

it('renders a shared table without a test-local browser stub', () => {
 render(<Table><TableBody><TableRow><TableCell>Exported table</TableCell></TableRow></TableBody></Table>);
 expect(screen.getByRole('cell',{name:'Exported table'})).toBeVisible();
});
it('cleans up previous renders and mounts the shared grid', () => {
 expect(screen.queryByRole('table')).toBeNull();
 render(<DataGrid label="Exported grid" columns={[{id:'name',header:'Name',kind:'text',getValue:row=>row.name}]}
   data={[{id:'one',name:'Exported row'}]} getRowId={row=>row.id} />);
 expect(screen.getByRole('grid',{name:'Exported grid'})).toBeVisible();
 expect(screen.getByText('Exported row')).toBeVisible();
});
`);
  try {
   execFileSync(process.execPath,[join(repository,'node_modules/vitest/vitest.mjs'),'run','--root',app,'packages/ui/src/template-environment.test.tsx'],{cwd:app,env:testEnv,encoding:'utf8',stdio:'pipe',timeout:60000});
  } catch(error) {
   throw new Error(`Exported application component tests failed:\n${error.stdout??''}\n${error.stderr??''}`,{cause:error});
  }
  // Reproduce the published empty setup: the same consumer tests must detect
  // the missing API, rather than passing through a test-local observer stub.
  writeFileSync(join(app,'tests/setup.ts'),'// Author: yunnuo <ymz@ebox.vip>\n');
  assert.throws(() => execFileSync(process.execPath,[join(repository,'node_modules/vitest/vitest.mjs'),'run','--root',app,'packages/ui/src/template-environment.test.tsx'],{cwd:app,env:testEnv,encoding:'utf8',stdio:'pipe',timeout:60000}),
   error => /ResizeObserver is not defined/.test(String(error.stderr)));
 } finally { rmSync(directory,{recursive:true,force:true}); }
});

test('clean application ships task guidance, executable onboarding and independent smoke tests', {skip:derived}, () => {
 const {directory,source}=snapshotFramework(repository);
 try {
  const app=join(directory,'application');
  const createArgs=['scripts/create-project.mjs','--directory',app,'--name','Pilot Desk','--slug','pilot-desk',
   '--module','example.test/team/pilot','--bundle','test.example.pilot','--author','Pilot Team <pilot@example.test>'];
  execFileSync(process.execPath,createArgs,{env,cwd:source,stdio:'pipe'});
  const read=file=>readFileSync(join(app,file),'utf8');
  const run=(...args)=>execFileSync(process.execPath,args,{env,cwd:app,encoding:'utf8',stdio:'pipe'});
  const script='scripts/module-create.mjs';
  const sample=['accesscard','我的身份','My identity'];
  const skillIndex=read('.agents/skills/develop-application/SKILL.md');
  assert.ok(!existsSync(join(app,'tests/tooling/cli-eval.mjs')));
  const manifest=JSON.parse(read('framework.manifest.json'));
  const scripts=JSON.parse(read('package.json')).scripts;
  const makefile=read('Makefile');
  assert.equal(read('docs/README.md'),read('distribution/template/docs-index.md'));
  assert.doesNotMatch(read('docs/product/storage.md'),/businessFiles\('avatar'\)/);
  for(const name of manifest.skills) {
   const skill=read('.agents/skills/'+name+'/SKILL.md');
   for(const [,command] of skill.matchAll(/\bpnpm ([a-z][a-z0-9:-]*)/g)) {
    if(!['exec','install'].includes(command)) assert.ok(Object.hasOwn(scripts,command),name+' cites unknown pnpm command '+command);
   }
   for(const [,target] of skill.matchAll(/\bmake ([a-z][a-z0-9-]*)/g)) {
    assert.match(makefile,new RegExp('^'+target+':','m'),name+' cites unknown make target '+target);
   }
  }
  for(const task of ['design-feature','add-business-module','add-api-operation','add-business-page','db-migration',
    'integrate-framework','add-cli-command','verify-feature','framework-upstream']) {
   assert.ok(manifest.skills.includes(task),task);
   assert.ok(skillIndex.includes('../'+task+'/SKILL.md'),task);
  }
  for(const file of ['internal/adapter/http/envelope_test.go','internal/adapter/http/policy_test.go',
    'packages/sdk/src/dedup.test.ts','tests/e2e/fixtures.ts']) assert.ok(existsSync(join(app,file)),file);
  assert.doesNotMatch(read('vitest.config.ts'),/passWithNoTests:\s*true/);
  assert.doesNotMatch(read('internal/adapter/http/policy_test.go'),/edition\.Notes/);
  assert.doesNotMatch(read('docs/product/first-feature.md'),/notes-tag|module\.notes/);
  assert.ok(read('docs/product/first-feature.md').includes('pnpm module:create accesscard 我的身份 "My identity" --apply'));
  assert.equal(scripts['module:create'],'node '+script);
  for (const file of ['README.md','README.en.md','docs/product/development.md']) {
   assert.ok(read(file).includes('pnpm version:sync --release'),file);
   assert.ok(!read(file).includes('pnpm release --release'),file);
  }
  assert.match(run('scripts/check-docs.mjs'),/PASS documentation/);
  assert.match(run(script,...sample),/Preview only/);
  assert.throws(()=>run(script,'second','当前登录账号','Account','--apply'),/Reserved title/);
  assert.throws(()=>run(script,'second',' 我的身份','Account','--apply'),/module:create/);
  for(const slug of ['../bad','users','login','settings','admin','api','workspaces','con']) {
   assert.throws(()=>run(script,slug,...sample.slice(1),'--apply'),/Reserved or used|module:create/);
  }
  assert.equal(git(app,'status','--porcelain'),'');
  const router='packages/web-ui/src/router.tsx';
  const original=read(router);
  const routes='packages/web-ui/src/routes.ts';
  const originalRoutes=read(routes);
  const sdk='packages/sdk/src/index.ts';
  const originalSDK=read(sdk);
  writeFileSync(join(app,sdk),originalSDK.replace('export interface WebClient extends InboxClient {','export interface ChangedWebClient extends InboxClient {'));
  assert.throws(()=>run(script,...sample,'--apply'),/changed integration point/);
  writeFileSync(join(app,sdk),originalSDK);
  assert.equal(git(app,'status','--porcelain'),'');
  run(script,...sample,'--apply');
  assert.match(read('internal/modules/accesscard/module.go'),/Author: Pilot Team/);
  assert.match(read('internal/modules/accesscard/module.go'),/Assignable: false/);
  assert.match(read('cmd/server/main.go'),/module\.Register\(accesscardmodule\.Module\)/);
  assert.equal(read(router),original);
  assert.equal(read(routes),originalRoutes);
  assert.ok(read('packages/web-ui/src/modules/accesscard/index.ts').includes("mount('/accesscard', () => import('./page'))"));
  const policy=JSON.parse(read('packages/contracts/openapi.json')).paths['/api/v1/accesscard/viewer'].get['x-unicore'];
  assert.deepEqual(policy.profiles,['web-platform']);
  assert.deepEqual(policy.permissions,['accesscard:read']);
  assert.equal(policy.access,'session');
  assert.equal(policy.uiPage,'accesscard');
  const previous=read('packages/contracts/openapi.json');
  assert.throws(()=>run(script,...sample,'--apply'),/Reserved or used/);
  assert.throws(()=>run(script,'second',...sample.slice(1),'--apply'),/Duplicate module title/);
  assert.equal(read('packages/contracts/openapi.json'),previous);
  run('scripts/generate-contracts.mjs');
  run('scripts/generate-contracts.mjs','--check');
  run('scripts/check-authors.mjs');
 } finally {
  rmSync(directory,{recursive:true,force:true});
 }
});
