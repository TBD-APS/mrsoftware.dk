'use strict';

// Keep existing shared feature addresses useful inside the shorter overview.
function revealRoadmapTarget() {
  let id;
  try { id = decodeURIComponent(location.hash.slice(1)); } catch { return; }
  const target = document.getElementById(id);
  if (!target) return;
  let parent = target.parentElement;
  while (parent) {
    if (parent.tagName === 'DETAILS') parent.open = true;
    parent = parent.parentElement;
  }
  if (id.startsWith('package-')) {
    const details = target.closest('.roadmap-section')?.querySelector('details');
    if (details) details.open = true;
  }
  document.fonts.ready.then(() => target.scrollIntoView({ block: 'start' }));
}
window.addEventListener('hashchange', revealRoadmapTarget);
revealRoadmapTarget();
