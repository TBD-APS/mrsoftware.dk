// The browser editor and the Node catalogue compiler share this plain-data contract.
export const sectionLimits = Object.freeze({ items: 6, heading: 80, text: 280, label: 80 });

export function sectionStarter(kind, locale) {
  if (locale !== 'da' && locale !== 'en') throw new TypeError('Invalid CMS locale');
  const da = locale === 'da';
  switch (kind) {
    case 'benefits':
      return { items: [da ? { heading: 'Ny fordel', text: 'Beskriv fordelen.' }
        : { heading: 'New benefit', text: 'Describe this benefit.' }] };
    case 'steps':
      return { items: [da ? { heading: 'Nyt trin', text: 'Beskriv trinnet.' }
        : { heading: 'New step', text: 'Describe this step.' }] };
    case 'cta':
      return da ? { heading: 'Vil du vide mere?', label: 'Læs mere' }
        : { heading: 'Want to know more?', label: 'Learn more' };
    default:
      throw new TypeError('Invalid CMS section kind');
  }
}
