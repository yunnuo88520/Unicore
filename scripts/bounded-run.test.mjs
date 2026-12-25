// Author: yunnuo <ymz@ebox.vip>
// Description: Deadline regressions for the bounded runner: the call returns or throws
// once the direct child is done even when a grandchild outlives it holding the captured
// stream — the pipe-EOF hang that stalled the desktop drill for five hours cannot recur.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runBounded } from './bounded-run.mjs';

test('captured stdout comes back like execFileSync output', () => {
  assert.equal(runBounded(process.execPath, ['-e', 'console.log("payload")']), 'payload\n');
});

test('a non-zero exit throws with the captured streams attached', () => {
  assert.throws(() => runBounded(process.execPath, ['-e', 'process.stderr.write("boom"); process.exit(3)']), error => {
    assert.equal(error.status, 3);
    assert.equal(error.stderr, 'boom');
    return true;
  });
});

test('a missing command surfaces as a launch error instead of hanging', () => {
  assert.throws(() => runBounded('unicore-definitely-not-a-command-4b21', ['--version']), error => /Failed to run/.test(error.message));
});

test('output beyond the pipe buffer size is captured in full', () => {
  const output = runBounded(process.execPath, ['-e', 'process.stdout.write("x".repeat(200001))']);
  assert.equal(output.length, 200001);
});

test('input reaches the child through stdin without a captured pipe', () => {
  const output = runBounded(process.execPath, ['-e', 'process.stdin.on("readable", () => { const chunk = process.stdin.read(); if (chunk) process.stdout.write(chunk); });'], { input: 'ping' });
  assert.equal(output, 'ping');
});

test('a shell command still resolves through the interpreter on both platforms', () => {
  assert.match(runBounded('echo', ['shell-ok'], { shell: true }), /shell-ok/);
});

test('string stdio passes through without being spread into garbage fds', () => {
  // 'inherit' is a string: spreading it produced ['i','n','h','i','t'] and crashed
  // spawnSync with an internal stdio assertion on every native runner.
  assert.equal(runBounded(process.execPath, ['-e', 'process.stdout.write("inherited")'], { stdio: 'inherit' }), '');
});

test('the deadline kills a hung child and surfaces as a thrown error', () => {
  const start = Date.now();
  assert.throws(() => runBounded(process.execPath, ['-e', 'setTimeout(() => {}, 600000)'], { timeout: 500 }), error => /bounded deadline/.test(error.message));
  assert.ok(Date.now() - start < 60000, `the deadline must surface immediately, took ${Date.now() - start}ms`);
});

test('a grandchild holding the captured stream cannot stall the return', () => {
  // The PR #190 hang shape: the direct child exits (or is killed) while a grandchild
  // keeps the captured stream open for seconds. Pipe capture blocked execFileSync on
  // that EOF; file capture returns as soon as the direct child is done.
  const script = 'const {spawn} = require("node:child_process"); spawn(process.execPath, ["-e", "setTimeout(() => {}, 15000)"], {stdio: "inherit", detached: true}).unref(); console.log("child done");';
  const start = Date.now();
  const output = runBounded(process.execPath, ['-e', script]);
  assert.match(output, /child done/);
  assert.ok(Date.now() - start < 10000, `a detached grandchild must not stall the call, took ${Date.now() - start}ms`);
});
