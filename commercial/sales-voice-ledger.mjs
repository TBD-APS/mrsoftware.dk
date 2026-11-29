// Bound by the commercial Worker. This script has no public entry point.
export { SalesVoiceBudget } from './server/sales-voice-budget.mjs';

export default {
  fetch() { return new Response(null, { status: 404 }); },
};
