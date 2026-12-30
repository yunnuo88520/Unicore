// Author: yunnuo <ymz@ebox.vip>
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pnpmCompatibility, pinnedPnpm } from './doctor.mjs';
test('doctor accepts compatible pnpm patches/minors and retains the reproducible pin as guidance', () => {
  for (const version of ['11.25.0', '11.25.1', '11.26.0', '11.0.0']) assert.equal(pnpmCompatibility('11.25.0', version).ok, true);
  assert.match(pnpmCompatibility('11.25.0', '11.25.1').reason, /CI uses package.json pin 11.25.0/);
  for (const version of ['10.25.0', '12.0.0', 'bad']) assert.equal(pnpmCompatibility('11.25.0', version).ok, false);
});

test('doctor extracts the pnpm version amid warnings and accepts same-major prereleases', () => {
  const output = 'WARN Node 24.15.0 is newer than expected\n11.26.0-rc.1\nWARN configuration warning\n';
  assert.equal(pnpmCompatibility('11.25.0', output).ok, true);
  assert.match(pnpmCompatibility('11.25.0', output).reason, /11\.26\.0-rc\.1/);
  assert.equal(pnpmCompatibility('11.25.0', 'pnpm version: 11.26.0-beta.2+build.1').ok, true);
  assert.equal(pnpmCompatibility('11.25.0', 'WARN Node 24.15.0\n12.0.0-rc.1\n').ok, false);
});

test('doctor reads Corepack pins with integrity suffixes', () => {
  for (const pin of ['pnpm@11.25.0', 'pnpm@11.25.0+sha256.abcdef012345', 'pnpm@11.25.0+sha512.abcdef012345']) {
    assert.equal(pinnedPnpm(pin), '11.25.0');
    assert.equal(pnpmCompatibility(pinnedPnpm(pin), '10.25.0').ok, false);
  }
  assert.equal(pinnedPnpm('pnpm@11.26.0-rc.1+sha256.abcdef'), '11.26.0-rc.1');
  assert.equal(pinnedPnpm('npm@11.25.0'), undefined);
});
