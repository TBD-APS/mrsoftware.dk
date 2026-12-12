import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstat, mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const snapshot = 'tools/release/boney';
const names = ['Boney.Delivery.csproj', 'Json.cs', 'DeliveryProfile.cs', 'GitHubReleaseGate.cs', 'ReleasePipeline.cs',
  'FileReleaseStore.cs', 'AzureBlobReleaseStore.cs', 'ReleaseRisk.cs', 'TrackedSources.cs', 'DeliverySnapshot.cs',
  'DeliveryScaffold.cs', 'ReferenceRelease.cs', 'DeliveryCommandLine.cs', 'CSharpProcessAdapter.cs', 'Program.cs', 'DeliveryPolicyProtocol.cs'];
const pin = 'e89eafcdd8ef9418e430411818853880874fd584';

for (const directory of ['tools', 'tools/release', snapshot]) assert((await lstat(directory)).isDirectory());
const entries = [...names, 'boney.lock.json'];
assert.deepEqual((await readdir(snapshot)).sort(), entries.sort());
const buffers = new Map();
for (const name of entries) {
  const file = path.join(snapshot, name);
  assert((await lstat(file)).isFile());
  buffers.set(name, await readFile(file));
}
const manifest = JSON.parse(buffers.get('boney.lock.json'));
assert.equal(createHash('sha256').update(buffers.get('boney.lock.json')).digest('hex'),
  '6e4b4c9d007b26e7fedaaea05ce1bca4d2dd52231b1b9d84d524330684a6ec59');
assert.equal(manifest.schemaVersion, 1);
assert.equal(manifest.sourceRepository, 'TBD-APS/boney');
assert.equal(manifest.sourceRevision, pin);
assert.deepEqual(Object.keys(manifest.files).sort(), names.sort());
for (const name of names) assert.equal(createHash('sha256').update(buffers.get(name)).digest('hex'), manifest.files[name]);

const root = await mkdtemp(path.join(process.env.RUNNER_TEMP, 'boney-commercial-'));
const temporary = path.join(root, 'source');
await mkdir(temporary);
for (const [name, content] of buffers) await writeFile(path.join(temporary, name), content, { flag: 'wx' });
const config = path.join(root, 'nuget.config');
await writeFile(config, '<configuration><packageSources><clear /></packageSources></configuration>', { flag: 'wx' });
const result = spawnSync('dotnet', ['build', 'Boney.Delivery.csproj', '-c', 'Release', '--nologo',
  '-p:ImportDirectoryBuildProps=false', '-p:ImportDirectoryBuildTargets=false', '-p:ImportDirectoryPackagesProps=false',
  `-p:RestoreConfigFile=${config}`, '-p:NuGetAudit=false'], { cwd: temporary, stdio: 'inherit', timeout: 120000 });
assert.equal(result.status, 0, 'Shared Boney delivery build must succeed');
const dll = path.join(temporary, 'bin', 'Release', 'net10.0', 'Boney.Delivery.dll');
assert((await lstat(dll)).isFile());
await writeFile(process.env.GITHUB_ENV, `BONEY_DELIVERY_DLL=${dll}\n`, { flag: 'a' });
