// Author: yunnuo <ymz@ebox.vip>
// Description: execFileSync-compatible bounded runner whose deadline always surfaces.
// execFileSync(..., {timeout}) signals only the direct child and then keeps blocking
// on the captured stdout/stderr pipes until EOF, so a grandchild that outlives its
// killed parent (node -> node -> gofmt in the five-hour desktop-drill hang) stalls
// the call until GitHub's 6-hour job limit. Captured stdio is redirected to temporary
// files here: the wait tracks only the direct child, a surviving grandchild cannot
// hold anything open that the caller blocks on, and output of any size is captured
// without the 64 KB pipe-buffer deadlock.
import { spawnSync } from 'node:child_process';
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Every bounded command runs with a total deadline: a stalled TLS connection during
// pnpm/go module downloads otherwise hangs the CI job for hours (three such hangs on
// native runners in two days), while a bounded failure reruns.
export const COMMAND_TIMEOUT = 30 * 60 * 1000;

export function runBounded(command, args, {
  cwd,
  env,
  encoding = 'utf8',
  stdio = ['ignore', 'pipe', 'pipe'],
  shell = false,
  timeout = COMMAND_TIMEOUT,
  input,
} = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'unicore-bounded-run-'));
  const owned = [];
  try {
    // String stdio ('inherit'/'ignore') passes through untouched; only array entries
    // get their 'pipe' slots redirected to files so no grandchild can hold a pipe.
    const redirected = Array.isArray(stdio) ? [...stdio] : stdio;
    const paths = {};
    if (Array.isArray(redirected)) {
      for (const index of [0, 1, 2]) {
        if (index === 0 && input !== undefined && ['pipe', 'ignore'].includes(redirected[0])) {
          // execFileSync semantics: input reaches the child through stdin.
          writeFileSync(join(directory, 'stdio-0'), input);
          const fd = openSync(join(directory, 'stdio-0'), 'r');
          owned.push(fd);
          redirected[0] = fd;
          continue;
        }
        if (index > 0 && redirected[index] === 'pipe') {
          paths[index] = join(directory, `stdio-${index}`);
          const fd = openSync(paths[index], 'a+');
          owned.push(fd);
          redirected[index] = fd;
        }
      }
    }
    const result = spawnSync(command, args, { cwd, env, stdio: redirected, shell, timeout });
    const captured = {};
    for (const index of [1, 2]) {
      if (paths[index]) captured[index === 1 ? 'stdout' : 'stderr'] = encoding ? readFileSync(paths[index], encoding) : readFileSync(paths[index]);
    }
    // Node surfaces the deadline either as an ETIMEDOUT error or as a signal kill
    // depending on version; both mean the bounded deadline fired for a hung child.
    if (result.error?.code === 'ETIMEDOUT' || (!result.error && (result.signal || result.killed))) {
      throw failure(`${command} was killed (${result.error?.code ?? result.signal ?? 'signal'}) by its ${formatTimeout(timeout)} bounded deadline; a bounded failure reruns the job instead of burning the runner budget`, { status: result.status, signal: result.signal, ...captured });
    }
    if (result.error) throw failure(`Failed to run ${command}: ${result.error.message}`, { cause: result.error, ...captured });
    if (result.status !== 0) throw failure(`Command failed: ${command} ${args.join(' ')}`, { status: result.status, ...captured });
    return captured.stdout ?? '';
  } finally {
    for (const fd of owned) { try { closeSync(fd); } catch { /* already closed */ } }
    // Best effort: a grandchild that outlived the killed child may still hold a
    // captured file open (Windows refuses deleting open files), leaving a temp
    // directory to the runner's own cleanup instead of stalling the caller.
    try { rmSync(directory, { recursive: true, force: true }); } catch { /* leftover temp files are harmless */ }
  }
}

function formatTimeout(timeout) {
  return timeout >= 60000 ? `${Math.round(timeout / 60000)}-minute` : `${Math.round(timeout / 1000)}-second`;
}

function failure(message, { cause, status, signal, stdout, stderr } = {}) {
  const error = new Error(message, cause ? { cause } : undefined);
  error.status = status ?? null;
  error.signal = signal ?? null;
  error.stdout = stdout;
  error.stderr = stderr;
  return error;
}
