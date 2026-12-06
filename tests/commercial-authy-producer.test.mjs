import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, cp, readFile, writeFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verifyAuthyStandard } from '../tools/verify-authy-standard.mjs';

test('the actual runtime consumes the complete original published SDK selection', async () => {
  assert.equal(await verifyAuthyStandard(), true);
});
for (const corruption of ['archive', 'missing', 'symlink', 'manifest', 'publication', 'reference', 'lock']) {
  test('rejects producer/consumer corruption: ' + corruption, async t => {
    const root = await mkdtemp(join(tmpdir(), 'website-authy-source-')); t.after(() => rm(root, { recursive: true, force: true }));
    await cp(new URL('../vendor/authy-standard/', import.meta.url), join(root, 'vendor/authy-standard'), { recursive: true });
    for (const file of ['package.json', 'package-lock.json']) await cp(new URL('../' + file, import.meta.url), join(root, file));
    const archive = join(root, 'vendor/authy-standard/mr-software-feature-flags-0.3.0.tgz');
    if (corruption === 'archive') await writeFile(archive, 'another build of the same version');
    if (['missing', 'symlink'].includes(corruption)) { await rm(archive); if (corruption === 'symlink') await symlink(join(root, 'package.json'), archive); }
    if (corruption === 'manifest') await writeFile(join(root, 'vendor/authy-standard/manifest.json'), '{}');
    if (corruption === 'publication') await writeFile(join(root, 'vendor/authy-standard/provenance.json'), '{}');
    if (corruption === 'reference') {
      const path = join(root, 'package.json'), value = JSON.parse(await readFile(path)); value.dependencies['@mr-software/feature-flags'] = '0.3.0'; await writeFile(path, JSON.stringify(value));
    }
    if (corruption === 'lock') {
      const path = join(root, 'package-lock.json'), value = JSON.parse(await readFile(path)); value.packages['node_modules/@mr-software/feature-flags'].integrity = 'rewritten'; await writeFile(path, JSON.stringify(value));
    }
    await assert.rejects(verifyAuthyStandard(root));
  });
}
