import { createApplication } from './server/application.mjs';
import { editorialAssets, wrapCommercialApplication } from './server/assets.mjs';
import { withEditorialBackoffice } from '../cms/editorial-backoffice.mjs';
import { withPlatformCms } from '../cms/platform-cms.mjs';
import { maintainEditorialTranslations } from '../cms/editorial-operations.mjs';
import { withStorageyDemo } from './server/storagey-demo.mjs';

const application = wrapCommercialApplication(createApplication());
export default {
  fetch: withStorageyDemo(withPlatformCms(withEditorialBackoffice(application.fetch, { editorialAssets }))),
  scheduled(_event, env, context) {
    context.waitUntil(maintainEditorialTranslations(env));
  },
};
