import { checkDelivery } from './delivery-model.js';
import { normalizeErrorSnapshot } from './error-snapshot.mjs';

// The dashboard's own pages. They hold no data, so they may be built into an image.
export const viewFiles = ['index.html', 'app.js', 'code-graph.js', 'styles.css', 'errors.html', 'errors.js', 'delivery.html', 'delivery.css', 'delivery-model.js', 'delivery.js'];

/** The largest snapshot the dashboard reads, in bytes of JSON. */
export const MAX_JSON = 8 * 1024 * 1024;

/** The reviewed snapshot, or an error that never quotes it. */
export function checkSnapshot(snapshot) {
  const { data, graphs } = snapshot ?? {};
  if (!data?.snapshotAt || !Array.isArray(data.projects) || !data.projects.length || !Array.isArray(graphs?.repositories) || !graphs.repositories.length) throw new Error('Snapshot is incomplete');
  for (const count of ['completed', 'remaining']) {
    if (data.projects.reduce((sum, project) => sum + project[count], 0) !== data.portfolio?.[count]) throw new Error('Portfolio and project counts do not reconcile');
  }
  return { data, graphs, delivery: snapshot.delivery == null ? null : checkDelivery(snapshot.delivery), errors: normalizeErrorSnapshot(snapshot.errors) };
}

/** Every file the private views load, for one checked snapshot. */
export function privateFiles(views, { data, graphs, delivery }) {
  return {
    ...views,
    'delivery.json': JSON.stringify(delivery),
    'data.js': 'window.MR_SOFTWARE_DATA = ' + JSON.stringify(data) + ';',
    'graphs.js': 'window.MR_SOFTWARE_GRAPHS = ' + JSON.stringify(graphs) + ';',
  };
}
