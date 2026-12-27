import map from './order-map.json' with {type:'json'};
import {escapeText, escapeMarkdown} from './azure-minimum-pages.mjs';

// The website supplies the language and the enquiry destination. The Mappy export
// contains the fixed public route. No customer data or tracking number is accepted.
const copy = {
  en: {
    title: 'Where is my order?', example: 'Example order',
    lead: 'Has the shipment reached the port, or has it been delivered? Select a stop to see the route and the time of each handover.',
    note: 'Simulated shipment. The lines show the sequence of stops. Times are local to each stop (CET).',
    legs: ['Left by ship', 'Arrived at the port', 'Arrived by rail', 'Delivered by truck'],
    cta: 'Discuss tracking for your orders'
  },
  da: {
    title: 'Hvor er min ordre?', example: 'Eksempelordre',
    lead: 'Er varen nået til havnen, eller er den leveret? Vælg et stop, og se, hvor langt varen var nået på det tidspunkt.',
    note: 'Fiktiv forsendelse. Linjerne viser rækkefølgen af stop. Tiderne er lokale for hvert stop (CET).',
    legs: ['Afsendt med skib', 'Ankommet til havnen', 'Ankommet med tog', 'Leveret med lastbil'],
    cta: 'Tal med os om sporing af jeres ordrer'
  },
  sv: {
    title: 'Var är min order?', example: 'Exempelorder',
    lead: 'Har varan nått hamnen eller har den levererats? Välj ett stopp för att se hur långt varan hade kommit då.',
    note: 'Fiktiv försändelse. Linjerna visar stoppen i tur och ordning. Tiderna anges i lokal tid för varje stopp (CET).',
    legs: ['Skickad med fartyg', 'Framme i hamnen', 'Ankom med tåg', 'Levererad med lastbil'],
    cta: 'Prata med oss om att spåra era order'
  },
  nb: {
    title: 'Hvor er ordren min?', example: 'Eksempelordre',
    lead: 'Har varen kommet til havnen, eller er den levert? Velg et stopp og se hvor langt varen hadde kommet da.',
    note: 'Fiktiv forsendelse. Linjene viser rekkefølgen på stoppene. Tidene er lokale for hvert stopp (CET).',
    legs: ['Sendt med skip', 'Ankommet havnen', 'Ankommet med tog', 'Levert med lastebil'],
    cta: 'Snakk med oss om sporing av ordrene deres'
  },
  de: {
    title: 'Wo ist meine Bestellung?', example: 'Beispielbestellung',
    lead: 'Ist die Ware im Hafen angekommen oder schon zugestellt? Wählen Sie eine Station und sehen Sie, wie weit die Ware zu diesem Zeitpunkt war.',
    note: 'Fiktive Sendung. Die Linien zeigen die Reihenfolge der Stationen. Die Uhrzeiten gelten für den jeweiligen Ort (MEZ).',
    legs: ['Per Schiff versandt', 'Im Hafen angekommen', 'Per Bahn angekommen', 'Per Lkw zugestellt'],
    cta: 'Sprechen wir über Ihre Sendungsverfolgung'
  },
  fi: {
    title: 'Missä tilaukseni on?', example: 'Esimerkkitilaus',
    lead: 'Onko tavara saapunut satamaan vai jo perille? Valitse pysähdyspaikka ja katso, kuinka pitkälle lähetys oli tuolloin edennyt.',
    note: 'Kuvitteellinen lähetys. Viivat näyttävät pysähdysten järjestyksen. Kellonajat ovat kunkin pysähdyspaikan paikallista aikaa (CET).',
    legs: ['Lähti laivalla', 'Saapui satamaan', 'Saapui junalla', 'Toimitettu kuorma-autolla'],
    cta: 'Keskustellaan tilaustenne seurannasta'
  },
  nl: {
    title: 'Waar is mijn bestelling?', example: 'Voorbeeldbestelling',
    lead: 'Is de zending in de haven aangekomen of al afgeleverd? Kies een stop en bekijk waar de zending op dat moment was.',
    note: 'Fictieve zending. De lijnen tonen de volgorde van de stops. De tijden zijn de lokale tijden bij elke stop (CET).',
    legs: ['Per schip verzonden', 'In de haven aangekomen', 'Per trein aangekomen', 'Per vrachtwagen afgeleverd'],
    cta: 'Bespreek het volgen van uw bestellingen'
  }
};

function story(locale) {
  const words = copy[locale];
  if (map.version !== 1 || map.evidence !== 'simulation' || map.milestones.length !== words.legs.length)
    throw Error('Expected the public Mappy example');
  // Poland, Sweden and Denmark share CET on these dates. The reader’s language only affects formatting.
  const clock = new Intl.DateTimeFormat(locale, {timeZone:'Europe/Copenhagen',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  return {...words, steps:map.milestones.map(({name,at},i)=>({name,time:clock.format(new Date(at)),leg:words.legs[i]}))};
}

export function disableOrderMapPreview(markup) {
  // The checked Mappy export has one exact fieldset. A changed export must fail the
  // private bundle build instead of silently exposing active preview controls.
  const fieldset = '<fieldset class="mappy-order">';
  const starts = markup.match(/<fieldset\b[^>]*>/gi) ?? [];
  if (starts.length !== 1 || starts[0] !== fieldset)
    throw Error('Expected exactly one public order map fieldset');
  return markup.replace(fieldset, '<fieldset class="mappy-order" disabled>');
}

export function orderMap(locale, enquiry, {preview = false} = {}) {
  const {title, example, lead, note, cta, steps}=story(locale);
  const fields={group:'shippy-order',example};
  steps.forEach(({time,leg},i)=>{fields['time'+i]=time;fields['leg'+i]=leg;});
  const markup=map.html.replace(/\{\{(\w+)\}\}/g,(_,key)=>escapeText(fields[key]));
  const html=preview ? disableOrderMapPreview(markup) : markup;
  return `<section id="order-map" aria-labelledby="order-map-title">
      <h2 id="order-map-title">${escapeText(title)}</h2>
      <p>${escapeText(lead)}</p>
      ${html}
      <p class="minimum-map-note">${escapeText(note)}</p>
      <a class="button button-primary" data-kind="nav" data-mr-delight="press"${preview ? '' : ` href="${enquiry}"`}>${escapeText(cta)}</a>
    </section>`;
}

export function orderMarkdown(locale, enquiry) {
  const {title,example,note,cta,steps}=story(locale);
  return [`## ${escapeMarkdown(title)}`, `${example} · ${map.order}`,
    steps.map(({name,time,leg})=>`- ${escapeMarkdown(name)} · ${escapeMarkdown(time)} · ${escapeMarkdown(leg)}`).join('\n'),
    escapeMarkdown(note), `[${escapeMarkdown(cta)}](${enquiry})`].join('\n\n');
}
