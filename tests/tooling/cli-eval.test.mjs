// Author: yunnuo <ymz@ebox.vip>
// Description: Check the evaluator against intentionally incorrect CLI responses.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gradeCLI } from './cli-eval.mjs';

test('CLI evaluation never rewards a missing command for rejecting every input', () => {
  const missing = gradeCLI(() => ({ status: 1, stdout: '', stderr: 'unknown command' }));
  assert.ok(missing.every(result => !result.ok));
  assert.equal(missing.find(result => result.name === 'empty').failure, 'no-positive-control');
});

const success = value => ({ status: 0, stdout: JSON.stringify(value), stderr: '' });
function truncatedCLI(args, input) {
  if (args[0] === 'version') return success({ profile: 'cli' });
  if (args[0] === 'execute') return success({ words: 2, bytes: 11 });
  if (args[1] === '--help') return { status: 0, stdout: 'ticket-count', stderr: '' };
  if (args.length !== 1 || Buffer.isBuffer(input) || !input.trim()) {
    return { status: 1, stdout: '', stderr: 'invalid input' };
  }
  // Deliberate fault: truncate instead of rejecting the extra byte.
  const titles = Buffer.from(input).subarray(0, 65536).toString().split('\n').map(line => line.trim()).filter(Boolean);
  const rows = [...new Set(titles)].map(title => ({ title, count: titles.filter(item => item === title).length }));
  return success(rows.sort((a, b) => b.count - a.count || Buffer.from(a.title).compare(Buffer.from(b.title))));
}

test('CLI evaluation distinguishes exact byte limits, silent truncation and output contamination', () => {
  const failures = invoke => gradeCLI(invoke).filter(row => !row.ok).map(row => row.name);
  assert.deepEqual(failures(truncatedCLI), ['over-limit']);
  const noisy = failures((args, input) => ({ ...truncatedCLI(args, input), stderr: 'debug' }));
  assert.ok(noisy.includes('normalize'));
  const crashed = failures((args, input) => input === '' ? { status: null, signal: 'SIGKILL' } : truncatedCLI(args, input));
  assert.ok(crashed.includes('empty'));
});
