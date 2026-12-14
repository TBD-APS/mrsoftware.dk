import snapshot from './.local/private-dashboard.json';
import { dashboardVerifier, withDashboardSignIn } from './dashboard/sign-in.mjs';
import { createDashboardHandler } from './dashboard/handler.mjs';
import { withWebsiteEntry } from './website-entry.mjs';
import { withMobility } from './mobility/api.mjs';
import { withElevenLabsWebhook } from './elevenlabs-webhook.mjs';
import { withAppVersion } from './app-version.mjs';
import { withAppVersions } from './app-versions.mjs';
import { withStoredEditorialHome } from './cms/editorial-home.mjs';
import { withSecurityHeaders } from './security-headers.mjs';

if (snapshot.kind !== 'private-snapshot') throw new Error('Prepare the private dashboard snapshot before deployment');
const verifySignIn = dashboardVerifier();
const dashboard = createDashboardHandler({ files: snapshot.files, verifyAccess: verifySignIn, errors: snapshot.errors });
const website = withStoredEditorialHome(withMobility(withWebsiteEntry(dashboard)));
// dashboard.mrsoftware.dk is signed in through Authy before any other route answers.
// Every response, public or private, leaves with the security headers.
export default { fetch: withSecurityHeaders(withDashboardSignIn(withAppVersions(withAppVersion(withElevenLabsWebhook(website))), verifySignIn)) };
