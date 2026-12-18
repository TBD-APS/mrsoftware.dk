import { authyGuideEntries } from './authy-guide.mjs';
import { editorialPages, homePageEntry } from './editorial-pages.mjs';

export const editorialEntries = Object.freeze({
  'home-hero': 'hero', 'workslip-case': 'story',
  ...Object.fromEntries(authyGuideEntries.map(entry => [entry, 'story'])),
  ...Object.fromEntries(Object.keys(editorialPages).map(entry => [entry, 'fields'])),
});

// The pages the backoffice CMS page shows, each with the CMS entries it edits.
// The homepage keeps its structured hero/case entries; other pages are plain field pages.
export const cmsSnapshotPages = Object.freeze([
  { id: 'home', title: 'Homepage', entry: homePageEntry, paths: editorialPages[homePageEntry].paths, entries: [homePageEntry, 'home-hero', 'workslip-case'] },
]);

// All editable public pages (used by the Platform CMS page picker / change-brief page names).
export const platformCmsPages = Object.freeze(Object.entries(editorialPages).map(([entry, page]) => ({
  id: entry,
  title: page.title,
  entry,
  paths: page.paths,
})));

// Texts, links and media of the structured homepage entries, and where they show.
// The selectors match applyEditorialHome in editorial-home.mjs.
const heroLink = '.workflow-hero .hero-actions > a.button-primary';
const caseLink = '#results .text-link > a';
export const structuredFields = Object.freeze([
  { entry: 'home-hero', field: 'heading', selector: '#hero-heading > span', label: 'Heading', limit: 120 },
  { entry: 'home-hero', field: 'emphasis', selector: '#hero-heading > em', label: 'Highlighted words in the heading', limit: 100 },
  { entry: 'home-hero', field: 'cta.label', selector: heroLink, label: 'Button text', limit: 80 },
  { entry: 'home-hero', field: 'cta.path', selector: heroLink, label: 'Button goes to', limit: 200, kind: 'path' },
  { entry: 'home-hero', field: 'media.image', selector: '.hero-media', label: 'Picture', kind: 'image' },
  { entry: 'home-hero', field: 'media.video', selector: '.hero-media', label: 'Film', kind: 'video' },
  { entry: 'workslip-case', field: 'heading', selector: '#results-heading', label: 'Heading', limit: 120 },
  { entry: 'workslip-case', field: 'body', selector: '#results .copy > p.lead', label: 'Text', limit: 1200, multiline: true },
  { entry: 'workslip-case', field: 'link.label', selector: caseLink, label: 'Link text', limit: 80 },
  { entry: 'workslip-case', field: 'link.path', selector: caseLink, label: 'Link goes to', limit: 200, kind: 'path' },
  { entry: 'workslip-case', field: 'media.image', selector: '#results .workslip-frame img', label: 'Picture', kind: 'image' },
]);

// Plain names for the parts of the pages. Unknown parts use their own heading.
export const sectionTitles = Object.freeze({
  home: {
    hero: 'Top of the page', page: 'Moving band of systems', results: 'Workslip customer story', solutions: 'Use cases and products',
    stories: 'Stories', 'related-home': 'Try the software', 'time-cost': 'Time calculator', integrations: 'Integrations',
    foundation: 'Why work with us', who: 'The team', responsibility: 'Technical responsibility', questions: 'Questions', contact: 'Contact',
  },
});

const words = {
  kicker: 'Small label above the heading', eyebrow: 'Small label above the heading', heading: 'Heading', intro: 'Intro text',
  body: 'Text', lead: 'Intro text', link: 'Link text', label: 'Label', caption: 'Picture caption', note: 'Note', name: 'Name',
  role: 'Role', bio: 'About', description: 'Description', summary: 'Short description', sector: 'Industry', detail: 'Detail',
};

// A readable name for a page text, from its field ID. The prefix the texts of
// one part share, such as team-, is left out.
export function fieldLabel(id, prefix = '') {
  const parts = (prefix && id.startsWith(prefix + '-') ? id.slice(prefix.length + 1) : id).split('-');
  const last = parts.at(-1);
  // Words that only say where a text sits, such as hero or card, are left out.
  const rest = parts.slice(0, -1).filter(part => !['hero', 'card', 'commercial', 'link'].includes(part)).join(' ');
  const name = words[last] ?? last;
  return rest ? `${rest[0].toUpperCase()}${rest.slice(1)}: ${name.toLowerCase()}` : `${name[0].toUpperCase()}${name.slice(1)}`;
}

// The labels, limits and kinds of the texts in one part of a page.
export function sectionItems(section) {
  const items = section.items.map(item => ({
    item,
    structured: structuredFields.find(field => field.entry === item.entry && field.field === item.field),
  }));
  const first = items.filter(({ structured }) => !structured).map(({ item }) => item.field.split('-')[0]);
  const prefix = first.length > 1 && first.every(part => part === first[0]) ? first[0] : '';
  return items.map(({ item, structured }) => {
    if (structured) {
      const { selector, ...rest } = structured;
      return { ...item, ...rest };
    }
    return { ...item, label: fieldLabel(item.field, prefix), limit: 1200 };
  });
}
