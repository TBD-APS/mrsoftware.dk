export { SalesVoiceBudget } from './server/sales-voice.mjs';
import { createApplication } from './server/application.mjs';
import { wrapCommercialApplication } from './server/assets.mjs';

export default wrapCommercialApplication(createApplication());
