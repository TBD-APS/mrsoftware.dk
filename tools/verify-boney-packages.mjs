// Checks every vendored Boney package against boney-packages.json, and every lockfile against both.
// Copied from tools/boney-updates/app in TBD-APS/platformy. Change it there. Run it from the repository root.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { basename, dirname } from 'node:path';

const FIRST_PARTY = /^(?:Boney\.|MrSoftware\.|@mr-software\/|@mrsoftware\/|boney-)/i;
const ARCHIVE = /^(?:(?:Boney|MrSoftware)\..+\.nupkg|(?:mr-software|mrsoftware|boney)-.+\.tgz)$/i;
const json = path => JSON.parse(readFileSync(path, 'utf8'));
const problems = [];
const expect = (ok, problem) => ok || problems.push(problem);

const { schemaVersion, locks, artifacts } = json('boney-packages.json');
expect(schemaVersion === 1, 'boney-packages.json: unknown schemaVersion');
const listed = new Map(artifacts.map(item => [item.id, item]));
expect(listed.size === artifacts.length, 'boney-packages.json: a package is listed twice');

for (const { id, version, file, integrity, source, unpublished } of artifacts) {
  const name = `${id} ${version}`;
  expect(source?.repository === 'https://github.com/TBD-APS/boney' && /^[a-f0-9]{40}$/.test(source.commit) && source.dirty === false && (source.releaseEligible === true || unpublished === true),
    `${name}: the source is not a clean Boney release`);
  expect('sha512-' + createHash('sha512').update(readFileSync(file)).digest('base64') === integrity, `${name}: the archive differs from boney-packages.json`);
}

const files = new Set(artifacts.map(item => item.file));
for (const folder of new Set(artifacts.map(item => dirname(item.file)))) {
  for (const name of readdirSync(folder)) expect(!ARCHIVE.test(name) || files.has(`${folder}/${name}`), `${folder}/${name} is not listed in boney-packages.json`);
}

// A Boney package that is locked but not listed could have come from a public feed.
for (const path of locks) {
  const lock = json(path);
  const held = basename(path) === 'package-lock.json'
    ? Object.entries(lock.packages).filter(([at, item]) => at.includes('node_modules/') && !item.link).map(([at, item]) => [at.slice(at.lastIndexOf('node_modules/') + 13), item.version, item.integrity])
    : Object.values(lock.dependencies).flatMap(group => Object.entries(group)).filter(([, item]) => item.type !== 'Project').map(([id, item]) => [id, item.resolved, `sha512-${item.contentHash}`]);
  for (const [id, version, integrity] of held.filter(([id]) => FIRST_PARTY.test(id))) {
    const item = listed.get(id);
    if (!item) problems.push(`${path}: ${id} is not listed in boney-packages.json`);
    else expect(item.version === version && item.integrity === integrity, `${path}: ${id} differs from boney-packages.json`);
  }
}

if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`Verified ${artifacts.length} Boney packages and ${locks.length} lockfiles.`);
for (const { id, version } of artifacts.filter(item => item.unpublished)) console.log(`Not published by Boney yet: ${id} ${version}`);
