import snapshot from './.local/private-dashboard.json';
import { accessVerifier } from './dashboard/access.mjs';
import { createDashboardHandler } from './dashboard/handler.mjs';
import { withWebsiteEntry } from './website-entry.mjs';
import { withElevenLabsWebhook } from './elevenlabs-webhook.mjs';
import { withAppVersion } from './app-version.mjs';
import { withAppVersions } from './app-versions.mjs';
import { withStoredEditorialHome } from './cms/editorial-home.mjs';

if (snapshot.kind !== 'private-snapshot') throw new Error('Prepare the private dashboard snapshot before deployment');
const dashboard = createDashboardHandler({ files: snapshot.files, verifyAccess: accessVerifier() });
const website = withStoredEditorialHome(withWebsiteEntry(dashboard));
export default { fetch: withAppVersions(withAppVersion(withElevenLabsWebhook(website))) };
