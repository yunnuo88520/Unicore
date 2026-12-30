// Author: yunnuo <ymz@ebox.vip>
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const checker = fileURLToPath(new URL('./check-authors.mjs', import.meta.url));
test('upstream stays strict while derived projects accept valid contributor signatures', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'unicore-authors-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const check = () => execFileSync(process.execPath, [checker], { cwd, stdio: 'pipe' });
  writeFileSync(join(cwd, 'source.ts'), '// Author: yunnuo <ymz@ebox.vip>\nexport {};\n');
  assert.doesNotThrow(check);
  writeFileSync(join(cwd, 'source.ts'), '// Author: Contributor Name <person@example.test>\nexport {};\n');
  assert.throws(check, /Missing author/);
  writeFileSync(join(cwd, 'project.provenance.json'), '{}');
  writeFileSync(join(cwd, 'product.identity.json'), JSON.stringify({ author: 'Team <team@example.test>' }));
  assert.doesNotThrow(check);
  for (const header of ['// Author: Name <not-an-email>', '// Author: Name <person@@example.test>', '// Author: Name <person@exam@ple.test>', '// Author: Name <person @example.test>', '// person@example.test', '// Author: <person@example.test>', '// No author']) {
    writeFileSync(join(cwd, 'source.ts'), header);
    assert.throws(check, /Missing author/);
  }
});
