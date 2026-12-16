// The exception transitions shared by the company walkthrough and the product demo.
export function nextRoadyDemoPhase(phase, action, pickupConfirmed = false) {
  if (action === 'reset') return 'open';
  if (phase === 'open' && action === 'acknowledge') return 'acknowledged';
  if (phase === 'acknowledged' && action === 'resolve' && pickupConfirmed === true) return 'resolved';
  return phase;
}
