// Author: yunnuo <ymz@ebox.vip>
// Description: Prepare an unassisted Platform task, then run external browser checks on a reviewed build.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runBounded } from '../../../scripts/bounded-run.mjs';
import { createProject } from '../../../scripts/create-project.mjs';
import { updateTemplateBranch } from '../../../scripts/framework-template.mjs';
import { snapshotFramework, verificationGitEnv } from '../framework-source.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const git = (cwd, ...args) => runBounded('git', args, { cwd }).trimEnd();
const task = readFileSync(join(here, 'task.txt'), 'utf8');
const digest = createHash('sha256');
for (const name of ['eval.mjs', 'task.txt', 'tickets.spec.ts', 'playwright.config.ts', '../../e2e/fixtures.ts', '../../../playwright.config.ts']) {
  digest.update(readFileSync(join(here, name)));
}
const grader = digest.digest('hex');
const save = (file, data) => writeFileSync(file, JSON.stringify(data, null, 2) + '\n', {flag:'wx'});

function prepare() {
  const fixture = snapshotFramework(root);
  try {
    Object.assign(process.env, verificationGitEnv());
    updateTemplateBranch(fixture.source);
    const app = join(mkdtempSync(join(tmpdir(), 'unicore-ticket-eval-')), 'app');
    createProject({source:fixture.source, directory:app, name:'Service Desk', slug:'service-desk',
      module:'example.test/team/service-desk', bundle:'test.example.servicedesk', author:'Desk Team <desk@example.test>'});
    if (git(app, 'status', '--porcelain')) throw Error('Application baseline has changes');
    mkdirSync(join(root, 'build'), {recursive:true});
    const dir = mkdtempSync(join(root, 'build/tickets-'));
    save(join(dir, 'baseline.json'), {app, base:git(app,'rev-parse','HEAD'), inputs:git(fixture.source,'rev-parse','HEAD^{tree}'), grader});
    writeFileSync(join(dir,'task.txt'), task, {flag:'wx'});
    console.log('Run', basename(dir), '\nWorkspace', app, '\nTask', join(dir,'task.txt'));
  } finally {
    rmSync(fixture.directory, {recursive:true, force:true});
  }
}

function check(id, label, corrections) {
  if (!/^tickets-[A-Za-z0-9]{6}$/.test(id) || !label.trim() || !/^\d{1,6}$/.test(corrections)) throw Error('Invalid evaluation arguments');
  const dir = join(root,'build',id);
  const baseline = JSON.parse(readFileSync(join(dir,'baseline.json'),'utf8'));
  if (baseline.grader !== grader || readFileSync(join(dir,'task.txt'),'utf8') !== task) throw Error('Grader or prompt changed. Prepare a new run.');
  const {app, base, inputs} = baseline;
  git(app, 'merge-base', '--is-ancestor', base, 'HEAD');
  const attempt = mkdtempSync(join(dir,'attempt-'));
  const changed = [git(app,'diff','--name-only','-z',base),git(app,'ls-files','-z','--others','--exclude-standard')]
    .flatMap(text => text.split('\0').filter(Boolean)).sort();
  const report = {grader, inputs, base, label, corrections:Number(corrections), changed, started:new Date().toISOString(),
    node:process.version, playwright:createRequire(import.meta.url)('@playwright/test/package.json').version, passed:[]};
  console.log('Evidence', attempt);
  try {
    for (const target of ['docs','test','build-web']) {
      runBounded('make',[target],{cwd:app,stdio:'inherit'});
      report.passed.push(target);
    }
    const cli = createRequire(import.meta.url).resolve('@playwright/test/cli');
    const resultsPath = join(attempt, 'browser', 'results.json');
    try {
      runBounded(process.execPath,[cli,'test','--config',join(here,'playwright.config.ts')], {
        cwd:app, stdio:'inherit', env:{...process.env, CI:'true', TICKET_EVIDENCE:join(attempt,'browser')},
      });
    } finally {
      if (existsSync(resultsPath)) report.browser = JSON.parse(readFileSync(resultsPath, 'utf8')).stats;
    }
    const stats = report.browser;
    if (!stats || stats.expected !== 8 || stats.unexpected || stats.flaky || stats.skipped) {
      throw Error('Expected all four scenarios to pass on both desktop and mobile without retries');
    }
    report.passed.push('browser');
  } finally {
    save(join(attempt,'result.json'),report);
  }
}

const [mode,...args] = process.argv.slice(2);
if (mode === 'prepare' && !args.length) prepare();
else if (mode === 'check' && args.length === 3) check(...args);
else throw Error('Use prepare or check <run-id> <model-or-control> <corrections>');
