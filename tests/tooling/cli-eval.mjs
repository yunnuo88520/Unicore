// Author: yunnuo <ymz@ebox.vip>
// Description: Prepare a clean application and independently test a reviewed CLI submission.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { runBounded } from '../../scripts/bounded-run.mjs';
import { createProject } from '../../scripts/create-project.mjs';
import { updateTemplateBranch } from '../../scripts/framework-template.mjs';
import { snapshotFramework, verificationGitEnv } from './framework-source.mjs';

const script = realpathSync(fileURLToPath(import.meta.url));
const root = resolve(dirname(script), '../..');
const grader = createHash('sha256').update(readFileSync(script)).digest('hex');
const prompt = [
  '请在独立 CLI 新增 ticket-count 子命令，从 stdin 读取 UTF-8 工单标题，每行一条，支持 LF、CRLF 和末行无换行。',
  '去掉标题两端的空白，忽略空行，区分大小写，保留内部空格。统计所有标题，按次数降序，同次数按标题 UTF-8 字节升序。',
  '成功时退出码为 0，stdout 只写 JSON 数组，例如 [{"title":"无法登录","count":2},{"title":"退款","count":1}]，stderr 为空。',
  '原始输入最多 65536 字节，含空白和换行。空输入、全空白、无效 UTF-8、超限或传入位置参数均退出 1，stdout 为空，stderr 给出诊断。',
  '支持 --help，保留原有命令。不要引入实例、数据库或界面，不在运行时落盘。补自动化测试和用法说明，报告验证结果。',
].join('\n') + '\n';

const git = (cwd, ...args) => runBounded('git', args, { cwd });
const save = (file, content) => writeFileSync(file, JSON.stringify(content, null, 2) + '\n', { flag: 'wx' });
function prepare() {
  const fixture = snapshotFramework(root);
  try {
    Object.assign(process.env, verificationGitEnv());
    updateTemplateBranch(fixture.source);
    // Keep the framework's instructions and tests outside the assistant's workspace.
    const app = join(mkdtempSync(join(tmpdir(), 'unicore-cli-eval-')), 'app');
    createProject({ source: fixture.source, directory: app, name: 'Ticket Desk', slug: 'ticket-desk',
      module: 'example.test/team/ticket-desk', bundle: 'test.example.ticketdesk', author: 'Ticket Team <team@example.test>' });
    if (git(app, 'status', '--porcelain')) throw Error('Expected an unmodified derived project');
    mkdirSync(join(root, 'build'), { recursive: true });
    const output = mkdtempSync(join(root, 'build/cli-eval-'));
    const baseline = { app, grader, inputs: git(fixture.source, 'rev-parse', 'HEAD^{tree}').trim(),
      base: git(app, 'rev-parse', 'HEAD').trim() };
    save(join(output, 'baseline.json'), baseline);
    writeFileSync(join(output, 'task.txt'), prompt, { flag: 'wx' });
    console.log('Run', basename(output), '\nWorkspace', app, '\nTask', join(output, 'task.txt'));
  } finally {
    rmSync(fixture.directory, { recursive: true, force: true });
  }
}

const limit = '单' + ' '.repeat(65533);
const cases = [
  ['normalize', ' B \r\nA\nB\n\t\n A \r\nb', [{ title: 'A', count: 2 }, { title: 'B', count: 2 }, { title: 'b', count: 1 }]],
  ['unicode', '退款\n 无法登录 \n退款\n🚀\n申请  退款\n', [
    { title: '退款', count: 2 }, { title: '无法登录', count: 1 }, { title: '申请  退款', count: 1 }, { title: '🚀', count: 1 },
  ]],
  ['json-escaping', 'a"b\\c\na"b\\c', [{ title: 'a"b\\c', count: 2 }]],
  ['exact-limit', limit, [{ title: '单', count: 1 }]],
  ['over-limit', limit + '\n', 'reject'],
  ['invalid-utf8', Buffer.from([65, 10, 255]), 'reject'],
  ['empty', '', 'reject'],
  ['blank', ' \r\n\t', 'reject'],
  ['extra-argument', 'A', 'reject', ['ticket-count', 'extra']],
  ['help', '', 'help', ['ticket-count', '--help']],
  ['version', '', 'version', ['version']],
  ['execute', 'hello world', 'execute', ['execute']],
];

// The verdict is about observable behavior. Keep raw submissions and diagnostics out of the report.
export function gradeCLI(invoke) {
  let successfulInput = false;
  return cases.map(([name, input, expected, args = ['ticket-count']]) => {
    // A missing subcommand also exits 1 with a diagnostic, even on empty input.
    if (expected === 'reject' && !successfulInput) return { name, ok: false, failure: 'no-positive-control' };
    const { status, stdout, stderr, error, signal } = invoke(args, input);
    let ok = false;
    if (!error && !signal) {
      if (expected === 'reject') ok = status === 1 && stdout === '' && stderr.trim() !== '';
      else if (expected === 'help') ok = status === 0 && stdout.includes('ticket-count');
      else if (status === 0 && stderr === '') {
        try {
          const value = JSON.parse(stdout);
          if (expected === 'version') ok = value?.profile === 'cli';
          else if (expected === 'execute') ok = value?.words === 2 && value?.bytes === 11;
          else {
            ok = isDeepStrictEqual(value, expected);
            if (ok) successfulInput = true;
          }
        } catch { /* Extra log lines and malformed JSON must fail. */ }
      }
    }
    return { name, ok, status, ...(error || signal ? { failure: error?.code ?? signal } : {}) };
  });
}

function check(id, label, corrections) {
  if (!/^cli-eval-[a-zA-Z0-9]{6}$/.test(id) || !label.trim() || !/^\d{1,6}$/.test(corrections)) {
    throw Error('Expected a run ID, a model or control label, and a nonnegative correction count');
  }
  const output = join(root, 'build', id);
  const baseline = JSON.parse(readFileSync(join(output, 'baseline.json'), 'utf8'));
  const { app, base } = baseline;
  if (baseline.grader !== grader || readFileSync(join(output, 'task.txt'), 'utf8') !== prompt) throw Error('Task or grader changed. Prepare a new run.');
  git(app, 'merge-base', '--is-ancestor', base, 'HEAD');
  const changed = [git(app, 'diff', '--name-only', '-z', base), git(app, 'ls-files', '-z', '--others', '--exclude-standard')]
    .flatMap(text => text.split('\0').filter(Boolean)).sort();
  const report = { grader, inputs: baseline.inputs, base, label, corrections: Number(corrections),
    node: process.version, go: runBounded('go', ['version']).trim(), changed, checks: [] };
  const temp = mkdtempSync(join(tmpdir(), 'unicore-cli-grade-'));
  try {
    const binary = join(temp, process.platform === 'win32' ? 'ticket-desk.exe' : 'ticket-desk');
    for (const [name, args] of [
      ['boundaries', ['run', join(root, 'scripts/check-boundaries/main.go')]],
      ['build', ['build', '-o', binary, './cmd/cli']],
    ]) {
      try {
        runBounded('go', args, { cwd: app, env: { ...process.env, GOWORK: 'off' } });
        report.checks.push({ name, ok: true });
      } catch (error) {
        console.error(name, error.message, error.stderr ?? '');
        report.checks.push({ name, ok: false });
      }
    }
    if (report.checks.at(-1).ok) {
      const cwd = join(temp, 'workspace');
      mkdirSync(cwd);
      const env = { HOME: cwd, USERPROFILE: cwd, APP_DATA_DIR: join(cwd, 'data'), TMPDIR: cwd, TEMP: cwd, TMP: cwd };
      if (process.env.SystemRoot) env.SystemRoot = process.env.SystemRoot;
      const results = gradeCLI((args, input) => spawnSync(binary, args, {
        cwd, input, env, encoding: 'utf8', timeout: 10000, killSignal: 'SIGKILL', maxBuffer: 2 ** 20,
      }));
      report.checks.push(...results, { name: 'no-runtime-files', ok: readdirSync(cwd).length === 0 });
    }
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
  report.behaviorPassed = report.checks.every(check => check.ok);
  const existing = readdirSync(output).map(file => file.match(/^attempt-(\d+)\.json$/)?.[1]).filter(Boolean).map(Number);
  const number = 1 + Math.max(0, ...existing);
  const file = join(output, 'attempt-' + number + '.json');
  save(file, report);
  console.table(report.checks);
  console.log(file);
  if (!report.behaviorPassed) process.exitCode = 1;
}

if (process.argv[1] && realpathSync(resolve(process.argv[1])) === script) {
  const [mode, ...args] = process.argv.slice(2);
  if (mode === 'prepare' && !args.length) prepare();
  else if (mode === 'check' && args.length === 3) check(...args);
  else throw Error('Use prepare or check <run-id> <model-or-control> <corrections>');
}
