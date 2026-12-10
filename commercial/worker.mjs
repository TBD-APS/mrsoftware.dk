import { createApplication } from './server/application.mjs';
import { editorialAssets, wrapCommercialApplication } from './server/assets.mjs';
import { withEditorialBackoffice } from '../cms/editorial-backoffice.mjs';
import { withPlatformCms } from '../cms/platform-cms.mjs';

const application = wrapCommercialApplication(createApplication());
export default { fetch: withPlatformCms(withEditorialBackoffice(application.fetch, { editorialAssets })) };
