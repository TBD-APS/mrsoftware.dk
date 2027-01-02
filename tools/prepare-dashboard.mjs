import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { checkSnapshot, privateFiles, viewFiles } from '../dashboard/private-files.mjs';
import { readDelivery, readErrorSnapshot } from './dashboard-snapshot.mjs';

const source = process.argv[2] || process.env.DASHBOARD_SNAPSHOT_DIR;
if (!source) throw new Error('Pass the reviewed private snapshot directory. No sample data is used for deployment.');
const dataText = await readFile(resolve(source, 'data.json'), 'utf8');
const graphsText = await readFile(resolve(source, 'graphs.json'), 'utf8');
const data = JSON.parse(dataText), graphs = JSON.parse(graphsText);
const errors = await readErrorSnapshot(source);
const delivery = await readDelivery(source);
checkSnapshot({ data, graphs, delivery, errors });
await mkdir('.local', { recursive: true });
const files = privateFiles(Object.fromEntries(await Promise.all(viewFiles.map(async name => [name, await readFile(resolve('dashboard', name), 'utf8')]))), { data, graphs, delivery });
await writeFile('.local/private-dashboard.json', JSON.stringify({ kind: 'private-snapshot', snapshotAt: data.snapshotAt, files, errors }));
await writeFile('.local/dashboard-provenance.json', JSON.stringify({ snapshotAt: data.snapshotAt, taskSha256: createHash('sha256').update(dataText).digest('hex'), graphSha256: createHash('sha256').update(graphsText).digest('hex'), deliverySha256: createHash('sha256').update(files['delivery.json']).digest('hex'), errorsSha256: createHash('sha256').update(JSON.stringify(errors)).digest('hex') }, null, 2));
console.log('Prepared the private snapshot for the Worker bundle; no data was added to static assets.');
