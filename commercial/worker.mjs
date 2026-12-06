import { createApplication } from './server/application.mjs';
import { editorialAssets, wrapCommercialApplication } from './server/assets.mjs';
import { withEditorialBackoffice } from '../cms/editorial-backoffice.mjs';

const application = wrapCommercialApplication(createApplication());
export default { fetch: withEditorialBackoffice(application.fetch, { editorialAssets }) };
