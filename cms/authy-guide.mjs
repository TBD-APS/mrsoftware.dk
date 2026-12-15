// The guide people see inside Authy at /guide: six drawings, each with a heading and a
// short text. Backoffice edits and publishes them like the website's own content, and
// Authy reads the published parts from authyGuidePath.
export const authyGuidePath = '/cms-content/authy-guide/';
export const authyGuideUrl = 'https://authy.mrsoftware.dk/guide';

const part = (id, title, da, en) => Object.freeze({ id, entry: 'authy-' + id, title, suggestion: Object.freeze({ da, en }) });

// The order is the order in Authy. The texts are suggestions in the editor until a draft is saved.
export const authyGuideParts = Object.freeze([
  part('hierarchy', 'Hierarchy', {
    heading: 'Hierarki',
    body: 'En organisation kan have flere filialer. Hver person hører til en organisation og kan også høre til en filial.',
    alt: 'Organisationen Hansen VVS har filialerne Aarhus og Odense. Sara og Jens hører til Aarhus, Ali og Mette til Odense.',
  }, {
    heading: 'Hierarchy',
    body: 'An organization can have several branches. Each person belongs to an organization and can also belong to a branch.',
    alt: 'The organization Hansen VVS has the branches Aarhus and Odense. Sara and Jens belong to Aarhus, Ali and Mette to Odense.',
  }),
  part('roles', 'Roles', {
    heading: 'Roller',
    body: 'Hver person har én rolle i organisationen. Rollen følger med, når personen logger ind i en app.',
    alt: 'Sara har rollen Medarbejder. De andre roller er Administrator, Lagermedarbejder og Agent.',
  }, {
    heading: 'Roles',
    body: 'Each person has one role in the organization. The role goes with the person when they sign in to an app.',
    alt: 'Sara has the role Employee. The other roles are Administrator, Warehouse employee and Agent.',
  }),
  part('relations', 'Relations', {
    heading: 'Forhold',
    body: 'Adgang til en app kan vælges for organisationen, filialen og personen. Det nærmeste valg gælder: Personens valg går forud for filialens, og filialens går forud for organisationens.',
    alt: 'Organisationen siger Afvis, filialen siger Arv, og personen siger Tillad. Personens valg gælder.',
  }, {
    heading: 'Relations',
    body: 'Access to an app can be chosen for the organization, the branch and the person. The closest choice applies: the person’s choice comes before the branch’s, and the branch’s before the organization’s.',
    alt: 'The organization says Deny, the branch says Inherit and the person says Allow. The person’s choice applies.',
  }),
  part('groups', 'Groups', {
    heading: 'Grupper',
    body: 'En regel for en organisation eller en filial gælder alle i den. Nye personer er automatisk med.',
    alt: 'Én regel giver alle i filialen Aarhus adgang til en app, også den nye person.',
  }, {
    heading: 'Groups',
    body: 'A rule for an organization or a branch applies to everyone in it. New people are included automatically.',
    alt: 'One rule gives everyone in the Aarhus branch access to an app, including the new person.',
  }),
  part('documents', 'Documents', {
    heading: 'Dokumenter',
    body: 'Authy bekræfter, hvem du er. Dokumenterne ligger i appen, og appen afgør, hvilke af dem du må se.',
    alt: 'En person logger ind med Authy og åbner en app. Appen viser to dokumenter og holder det tredje låst.',
  }, {
    heading: 'Documents',
    body: 'Authy confirms who you are. The documents are in the app, and the app decides which of them you may see.',
    alt: 'A person signs in with Authy and opens an app. The app shows two documents and keeps the third locked.',
  }),
  part('key-vault', 'Key vault', {
    heading: 'Nøgleboks',
    body: 'Appens nøgler ligger i en nøgleboks, Azure Key Vault. Personen logger ind med Authy, og appen henter selv den nøgle, den skal bruge.',
    alt: 'En person logger ind med Authy og åbner en app. Appen henter nøglen i nøgleboksen.',
  }, {
    heading: 'Key vault',
    body: 'The app’s keys are in a key vault, Azure Key Vault. The person signs in with Authy, and the app fetches the key it needs by itself.',
    alt: 'A person signs in with Authy and opens an app. The app fetches the key from the key vault.',
  }),
]);

export const authyGuideEntries = Object.freeze(authyGuideParts.map(({ entry }) => entry));

// The guide as a page of the CMS. `publishes` tells the editor that these parts have no
// place on the website: they are published from the part itself and shown in Authy.
export const authyGuidePage = Object.freeze({
  id: 'authy', title: 'Authy', entries: authyGuideEntries, publishes: authyGuideUrl,
  sections: authyGuideParts.map(({ id, entry, title }) => ({
    id, title,
    items: [
      { entry, field: 'media.image', label: 'Picture', kind: 'image' },
      { entry, field: 'heading', label: 'Heading', limit: 120 },
      { entry, field: 'body', label: 'Text', limit: 1200, multiline: true },
    ],
  })),
});

const answer = (request, status, body) => new Response(request.method === 'HEAD' ? null : JSON.stringify(body), {
  status,
  headers: {
    'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex',
  },
});

// The published parts in one language. A part without a picture or a publication is left out.
// A failed read answers 503, so Authy can tell it from a guide nobody has published.
export async function serveAuthyGuide(request, locale, readPart, mediaPath) {
  if (!['GET', 'HEAD'].includes(request.method)) {
    const refused = answer(request, 405, { error: { code: 'method_not_allowed' } });
    refused.headers.set('Allow', 'GET, HEAD');
    return refused;
  }
  try {
    const published = await Promise.all(authyGuideParts.map(({ entry }) => readPart(entry, locale)));
    return answer(request, 200, {
      version: 1, locale,
      parts: authyGuideParts.flatMap(({ id }, index) => {
        const { revision, block, media } = published[index] ?? {};
        if (!block || !media?.image) return [];
        return [{ id, revision, heading: block.heading, body: block.body,
          image: { path: mediaPath + media.image.key, alt: media.image.alt[locale] } }];
      }),
    });
  } catch {
    return answer(request, 503, { error: { code: 'store_unavailable' } });
  }
}
