// Author: yunnuo <ymz@ebox.vip>
// Description: Protect the first-release exception and the signed candidate's three upgrade records.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveBaseline, verifyEvidence } from './release-upgrade.mjs';

const revision = 'a'.repeat(40);
const target = 'b'.repeat(40);
const stable = tag_name => ({ tag_name, draft: false, prerelease: false });
const releases = [stable('v0.2.9'), { ...stable('v0.3.1'), prerelease: true },
  stable('v0.2.10'), { ...stable('v0.3.2'), draft: true }];
const input = { version: '0.3.0', releases, ref: 'v0.2.10', derived: false };
const resolve = tag => ({ revision, recordedVersion: tag.slice(1) });

test('only the highest published stable version or its exact SHA is a candidate source', () => {
  for (const ref of ['v0.2.10', revision]) {
    assert.deepEqual(resolveBaseline({ ...input, ref }, resolve), { revision, version: '0.2.10' });
  }
  for (const ref of ['none', 'v0.2.9', 'v0.3.1', 'v0.3.2', 'main', target, revision.slice(0, 7)]) {
    assert.throws(() => resolveBaseline({ ...input, ref }, resolve), /latest stable tag/);
  }
  assert.throws(() => resolveBaseline(input, () => ({ revision, recordedVersion: '0.2.3' })), /VERSION/);
  for (const version of ['0.2.10', '0.2.8']) {
    assert.throws(() => resolveBaseline({ ...input, version }, resolve), /newer/);
  }
});

test('none requires a new application and valid history, including its own 0.1.x releases', () => {
  const first = { ...input, derived: true, ref: 'none', releases: [] };
  assert.equal(resolveBaseline(first, resolve).revision, 'none');
  assert.throws(() => resolveBaseline({ ...first, derived: false }, resolve), /baseline/);
  assert.throws(() => resolveBaseline({ ...first, releases: [stable('v0.1.0')] }, resolve), /latest stable tag/);
  for (const releases of [null, [{}], [stable('bad')]]) {
    assert.throws(() => resolveBaseline({ ...first, releases }, resolve));
  }
});

test('the bundle requires each driver and both revisions with successful restart and restore', t => {
  const root = mkdtempSync(join(tmpdir(), 'upgrade-evidence-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const args = { revision, version: '0.2.10', target, targetVersion: '0.3.0' };
  function record(driver, overrides = {}, first = false) {
    const dir = join(root, 'upgrade-evidence-' + driver);
    mkdirSync(dir, { recursive: true });
    const evidence = first ? { baseline: true, from_ref: 'none' } : {
      from_revision: revision, from_version: args.version, upgrade: true, restart: true, restore_old_binary: true,
    };
    writeFileSync(join(dir, first ? 'upgrade-baseline.json' : 'upgrade-' + driver + '.json'),
      JSON.stringify({ driver, to_version: args.targetVersion, to_revision: target, ...evidence, ...overrides }));
  }
  for (const driver of ['sqlite', 'postgres', 'mysql']) record(driver, {}, true);
  verifyEvidence(root, { ...args, revision: 'none', version: 'none' });
  record('sqlite');
  record('postgres');
  assert.throws(() => verifyEvidence(root, args), /upgrade-mysql/);
  for (const invalid of [{ driver: 'sqlite' }, { restart: false }, { restore_old_binary: false },
    { upgrade: false }, { from_revision: target }, { to_revision: revision }, { to_version: '0.2.9' }]) {
    record('mysql', invalid);
    assert.throws(() => verifyEvidence(root, args), /mysql upgrade evidence mismatch/);
  }
  record('mysql');
  verifyEvidence(root, args);
});
