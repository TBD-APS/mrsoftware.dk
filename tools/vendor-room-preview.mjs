// Takes a new copy of the shop page the Room editor frames, from Shoppy's checked bundle.
//
//   node tools/vendor-room-preview.mjs <packaged preview> <shoppy revision>
//
// Shoppy packages it with `node tools/package-room-cms.ts <directory> preview`, and its CI hands the same files on as
// room-cms-delivery/preview. The files are never changed here: change the shop, and take a new copy.
import { createHash } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readRoomPreview, roomPreviewSource } from './package-azure-platform-cms-room.mjs';

export async function vendorRoomPreview(source, revision, target = roomPreviewSource) {
  if (!/^[a-f0-9]{40}(?:-dirty)?$/.test(revision ?? '')) throw new Error('Name the full Shoppy revision the preview was built from.');
  const { page, files } = await readRoomPreview(source);
  const names = [...files.keys()].sort();
  const sum = createHash('sha256').update(page);
  for (const name of names) sum.update(name).update(files.get(name));
  // The new copy is read and checked before the old one goes.
  await rm(target, { recursive: true, force: true });
  await mkdir(target, { recursive: true });
  for (const name of names) await writeFile(resolve(target, name), files.get(name));
  await writeFile(resolve(target, 'index.html'), page);
  await writeFile(resolve(target, 'assets.json'), JSON.stringify(names) + '\n');
  await writeFile(resolve(target, 'SOURCE.md'), `# The Room page preview, v1

Built by TBD-APS/shoppy from \`apps/storefront/cms/room-preview.tsx\`. Do not edit these files.

- Revision: \`${revision}\`${revision.endsWith('-dirty') ? ' (built before the change was committed)' : ''}
- SHA-256 of the page and its files: \`${sum.digest('hex')}\`

Take a new copy with \`tools/vendor-room-preview.mjs\` when the shop's front page or product page has changed.
`);
  return names;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.length !== 4) throw new Error('Provide the packaged preview and the Shoppy revision.');
  console.log((await vendorRoomPreview(process.argv[2], process.argv[3])).length + ' files taken.');
}
