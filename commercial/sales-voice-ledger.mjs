// Bound by the commercial Worker. This script has no public entry point.
export { SalesVoiceBudget } from './server/sales-voice.mjs';

export default {
  fetch() { return new Response(null, { status: 404 }); },
};
