// A generic "Åbn backoffice" action. Input is the selected shop or its installation.
// Output is a link, or null when that installation has no address a browser may open.
// Nothing here knows the shop editor; the Platform editor can use the same action.

const httpsOrigin = value => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.origin === value && !url.username && !url.password ? url.origin : null;
  } catch { return null; }
};

const httpsHref = value => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch { return null; }
};

const shopName = selected => {
  const installation = selected?.installation && typeof selected.installation === 'object' ? selected.installation : selected;
  for (const value of [selected?.name, selected?.brand, selected?.page?.brand, installation?.name,
    installation?.brand?.name, installation?.customer?.name])
    if (typeof value === 'string' && value.trim()) return value.trim();
  return '';
};

export function openBackoffice(selected) {
  if (!selected || typeof selected !== 'object') return null;
  const installation = selected.installation && typeof selected.installation === 'object' ? selected.installation : selected;
  const explicit = httpsHref(installation.backoffice ?? selected.backoffice);
  const origin = httpsOrigin(installation.hosting?.origin ?? installation.origin ?? selected.hosting?.origin);
  const href = explicit ?? (origin ? origin + '/backoffice/' : null);
  if (!href) return null;
  const name = shopName(selected);
  return Object.freeze({
    href, label: name ? 'Åbn backoffice · ' + name : 'Åbn backoffice', target: '_blank', rel: 'noopener',
  });
}

export function mountOpenBackoffice(link, selected) {
  const action = openBackoffice(selected);
  if (!link) return action;
  if (!action) {
    link.hidden = true;
    link.removeAttribute('href');
    link.removeAttribute('target');
    link.removeAttribute('rel');
    link.textContent = '';
    return null;
  }
  link.hidden = false;
  link.href = action.href;
  link.target = action.target;
  link.rel = action.rel;
  link.textContent = action.label;
  return action;
}
