import { startCommercialSite } from './tests/helpers/commercial-http.mjs';
import { authyCustomerFixture } from './tests/helpers/authy-customer.mjs';
import { ownerSubject } from './tests/helpers/commercial.mjs';

export default {
  start: async () => {
    const features = authyCustomerFixture();
    const app = await startCommercialSite({ editorial: true, customerFeatureReader: features.reader, bindings: {
      ...features.settings, CMS_BACKOFFICE_ENABLED: 'true', CMS_AUTHORING_ENABLED: 'true', CMS_EDITOR_SUBJECTS: ownerSubject,
    } });
    return { ...app, base: app.privateBase + 'backoffice/' };
  },
  ready: page => page.waitForSelector('main[data-ready="true"] h1'),
  routes: () => ['', '?page=workslip', '?page=home&section=hero', '?page=workslip&section=flow-field', 'feature-flags/', 'newsletter/', 'youtube/', 'seo/'],
  roots: ['main'], nav: '.workspace-nav a', heading: 'main h1', output: '.ux-gate/private',
};
