import snapshot from './.local/private-dashboard.json';
import { accessVerifier } from './dashboard/access.mjs';
import { createDashboardHandler } from './dashboard/handler.mjs';
import { withWebsiteEntry } from './website-entry.mjs';
import { withElevenLabsWebhook } from './elevenlabs-webhook.mjs';
import { withAppVersion } from './app-version.mjs';
import { withAppVersions } from './app-versions.mjs';

if (snapshot.kind !== 'private-snapshot') throw new Error('Prepare the private dashboard snapshot before deployment');
const dashboard = createDashboardHandler({ files: snapshot.files, verifyAccess: accessVerifier() });
export default { fetch: withAppVersions(withAppVersion(withElevenLabsWebhook(withWebsiteEntry(dashboard)))) };
