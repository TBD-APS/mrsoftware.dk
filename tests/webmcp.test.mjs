import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, cp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkServed, SERVED_SCRIPT } from '../tools/webmcp.mjs';

const root = new URL('../', import.meta.url);
const text = relative => readFile(new URL(relative, root), 'utf8');

test('the site serves an exact copy of the vendored webmcp package', async () => {
  const served = await checkServed();
  assert.deepEqual([...served.keys()], [SERVED_SCRIPT]);
  assert.match(served.get(SERVED_SCRIPT).toString(), /export function registerTools/);
  assert.equal(served.get(SERVED_SCRIPT).toString(), await text(SERVED_SCRIPT));
});

const expectedError = {
  archive: /vendor\/webmcp\/mr-software-webmcp-.*differs from boney-packages\.json/,
  register: /@mr-software\/webmcp: website dependency or lock differs from boney-packages\.json/,
  served: /WebMCP: js\/webmcp\/index\.js differs from the verified package/,
  source: /@mr-software\/webmcp: invalid Boney source/,
};

for (const corruption of ['archive', 'register', 'served', 'source']) {
  test('rejects a changed webmcp package or served copy: ' + corruption, async t => {
    const copy = await mkdtemp(join(tmpdir(), 'website-webmcp-')); t.after(() => rm(copy, { recursive: true, force: true }));
    await cp(new URL('vendor/', root), join(copy, 'vendor'), { recursive: true });
    for (const file of ['boney-packages.json', 'package.json', 'package-lock.json', SERVED_SCRIPT]) {
      await mkdir(join(copy, file, '..'), { recursive: true });
      await cp(new URL(file, root), join(copy, file));
    }
    await checkServed(copy);
    const path = join(copy, 'boney-packages.json'), register = JSON.parse(await readFile(path));
    const item = register.artifacts.find(artifact => artifact.id === '@mr-software/webmcp');
    if (corruption === 'archive') await writeFile(join(copy, item.file), 'another build of the same version');
    if (corruption === 'source') { item.source.dirty = true; await writeFile(path, JSON.stringify(register)); }
    if (corruption === 'register') { item.version = '9.9.9'; await writeFile(path, JSON.stringify(register)); }
    if (corruption === 'served') await writeFile(join(copy, SERVED_SCRIPT), 'export function registerTools() {}\n');
    await assert.rejects(checkServed(copy), expectedError[corruption]);
  });
}

test('the agent tools only read the page and import nothing but the served package', async () => {
  const source = await text('js/agent-tools.js');
  assert.deepEqual([...source.matchAll(/\bimport\b[^;]*?from\s+'([^']+)'/g)].map(match => match[1]), ['./webmcp/index.js']);
  assert.deepEqual([...source.matchAll(/\bname: '([a-z_]+)'/g)].map(match => match[1]), ['list_products', 'get_product', 'get_contact']);
  assert.equal([...source.matchAll(/kind: 'read'/g)].length, 3);
  assert.doesNotMatch(source, /\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|localStorage|sessionStorage|document\.cookie|indexedDB|kind: 'write'/);
});
