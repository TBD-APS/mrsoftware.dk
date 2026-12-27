import {carriers} from './parcel-contract.mjs';
import {copy} from './azure-site-copy.mjs';
import {localeHome} from './azure-locales.mjs';

// This lookup is intentionally isolated from the marketing page, its third-party
// scripts and the public demo. Only static translations appear in this HTML.
const words={
  da:{
    script:'Slå JavaScript til for at slå pakken op.',
    carrier:'Transportør', auto:'Find automatisk',
    title:'Spor din pakke', number:'Pakkenummer', postal:'Modtagers postnummer (valgfrit)', submit:'Spor pakke',
    intro:'Følg pakken fra afsendelse til levering. Kortet forbinder de omtrentlige steder, hvor transportøren har scannet pakken.',
    consent:'Jeg må følge denne pakke og accepterer, at nummer og eventuelt postnummer sendes til 17TRACK.',
    time:'Der kan gå op til tre timer, før en ny scanning vises. Tiderne vises i din tidszone.', clear:'Ryd', busy:'Henter registreringer …',
    invalid:'Kontrollér nummeret og postnummeret.', unknown:'Ingen pakke fundet. Kontrollér nummeret, og vælg eventuelt transportør.',
    empty:'Transportøren har endnu ingen daterede registreringer.', unavailable:'Sporing er midlertidigt utilgængelig. Prøv senere.',
    limit:'Grænsen for opslag er nået. Prøv senere.', noPoint:'Ingen kortposition for dette stop.', city:'Bymidte', area:'Omtrentligt område',
    stages:['Registreret','Forsendelse oprettet','Afhentet','Undervejs','Klar til afhentning','Ude til levering','Levering mislykkedes','Leveret','Afvigelse','Sporing udløbet']
  },
  en:{
    script:'Enable JavaScript to look up your parcel.',
    carrier:'Carrier', auto:'Detect automatically',
    title:'Track your parcel', number:'Tracking number', postal:'Destination postcode (optional)', submit:'Track parcel',
    intro:'See the carrier’s scans from dispatch to delivery. The map shows approximate locations, not continuous GPS.',
    consent:'I may track this parcel and agree to share the number and any postcode with 17TRACK.',
    time:'Results may be up to three hours old. Times are shown in your time zone.', clear:'Clear', busy:'Looking up scans …',
    invalid:'Check the tracking number and postcode.', unknown:'No parcel found. Check the number or try your carrier.',
    empty:'The carrier has no dated scans yet.', unavailable:'Tracking is temporarily unavailable. Try later.',
    limit:'Lookup limit reached. Try later.', noPoint:'No map position for this scan.', city:'City centre', area:'Approximate area',
    stages:['Scanned','Shipment created','Collected','In transit','Ready for pickup','Out for delivery','Delivery failed','Delivered','Exception','Tracking expired']
  },
  de:{
    script:'Aktivieren Sie JavaScript, um Ihr Paket zu verfolgen.',
    carrier:'Paketdienst', auto:'Automatisch erkennen',
    title:'Paket verfolgen', number:'Sendungsnummer', postal:'Postleitzahl des Empfängers (optional)', submit:'Paket verfolgen',
    intro:'Vom Versand bis zur Zustellung sehen Sie die Meldungen des Paketdienstes. Die Karte zeigt ungefähre Orte, keine GPS-Liveposition.',
    consent:'Ich darf dieses Paket verfolgen und stimme zu, die Nummer und ggf. die Postleitzahl an 17TRACK zu senden.',
    time:'Daten können bis zu drei Stunden alt sein. Zeiten in Ihrer Zeitzone.', clear:'Löschen', busy:'Meldungen werden geladen …',
    invalid:'Nummer und Postleitzahl prüfen.', unknown:'Kein Paket gefunden. Nummer prüfen oder beim Paketdienst nachsehen.',
    empty:'Noch keine Meldungen mit Zeitangabe.', unavailable:'Die Verfolgung ist vorübergehend nicht verfügbar.',
    limit:'Abfragelimit erreicht. Später erneut versuchen.', noPoint:'Keine Position für diese Meldung.', city:'Stadtmitte', area:'Ungefähres Gebiet',
    stages:['Erfasst','Angekündigt','Abgeholt','Unterwegs','Abholbereit','In Zustellung','Zustellung fehlgeschlagen','Zugestellt','Abweichung','Verfolgung abgelaufen']
  },
  sv:{
    script:'Aktivera JavaScript för att spåra paketet.',
    carrier:'Transportör', auto:'Identifiera automatiskt',
    title:'Spåra ditt paket', number:'Spårningsnummer', postal:'Mottagarens postnummer (valfritt)', submit:'Spåra paket',
    intro:'Se transportörens registreringar från avsändning till leverans. Kartan visar ungefärliga platser, inte löpande GPS.',
    consent:'Jag får spåra paketet och godkänner att numret och eventuellt postnummer skickas till 17TRACK.',
    time:'Uppgifterna kan vara upp till tre timmar gamla. Tiderna visas i din tidszon.', clear:'Rensa', busy:'Hämtar registreringar …',
    invalid:'Kontrollera nummer och postnummer.', unknown:'Inget paket hittades. Kontrollera numret eller kontakta transportören.',
    empty:'Transportören har ännu inga daterade registreringar.', unavailable:'Spårningen är tillfälligt otillgänglig.',
    limit:'Gränsen för sökningar har nåtts. Försök senare.', noPoint:'Ingen kartposition för detta stopp.', city:'Centrum', area:'Ungefärligt område',
    stages:['Registrerat','Försändelse skapad','Upphämtat','På väg','Kan hämtas','Ute för leverans','Leveransen misslyckades','Levererat','Avvikelse','Spårningen har löpt ut']
  },
  nb:{
    script:'Slå på JavaScript for å spore pakken.',
    carrier:'Transportør', auto:'Finn automatisk',
    title:'Spor pakken din', number:'Sporingsnummer', postal:'Mottakerens postnummer (valgfritt)', submit:'Spor pakke',
    intro:'Se transportørens registreringer fra sending til levering. Kartet viser omtrentlige steder, ikke løpende GPS.',
    consent:'Jeg har lov til å spore pakken og godtar at nummeret og eventuelt postnummer sendes til 17TRACK.',
    time:'Opplysningene kan være opptil tre timer gamle. Tidene vises i din tidssone.', clear:'Tøm', busy:'Henter registreringer …',
    invalid:'Sjekk nummer og postnummer.', unknown:'Fant ingen pakke. Sjekk nummeret eller kontakt transportøren.',
    empty:'Ingen daterte registreringer ennå.', unavailable:'Sporing er midlertidig utilgjengelig.',
    limit:'Grensen for oppslag er nådd. Prøv senere.', noPoint:'Ingen kartposisjon for dette stoppet.', city:'Sentrum', area:'Omtrentlig område',
    stages:['Registrert','Sending opprettet','Hentet','Underveis','Klar for henting','Ute for levering','Levering mislyktes','Levert','Avvik','Sporing utløpt']
  },
  fi:{
    script:'Ota JavaScript käyttöön paketin seuraamiseksi.',
    carrier:'Kuljetusyhtiö', auto:'Tunnista automaattisesti',
    title:'Seuraa pakettiasi', number:'Seurantatunnus', postal:'Vastaanottajan postinumero (valinnainen)', submit:'Seuraa pakettia',
    intro:'Näet kuljetusyhtiön kirjaukset lähetyksestä toimitukseen. Kartalla näkyvät likimääräiset paikat, ei jatkuvaa GPS-paikannusta.',
    consent:'Minulla on oikeus seurata pakettia ja hyväksyn tunnuksen ja mahdollisen postinumeron lähettämisen 17TRACKille.',
    time:'Tiedot voivat olla enintään kolme tuntia vanhoja. Ajat näkyvät aikavyöhykkeelläsi.', clear:'Tyhjennä', busy:'Haetaan tietoja …',
    invalid:'Tarkista tunnus ja postinumero.', unknown:'Pakettia ei löytynyt. Tarkista tunnus tai ota yhteys kuljetusyhtiöön.',
    empty:'Ei vielä päivättyjä kirjauksia.', unavailable:'Seuranta ei ole tällä hetkellä käytettävissä.',
    limit:'Hakujen enimmäismäärä on saavutettu. Yritä myöhemmin.', noPoint:'Sijainti puuttuu kartalta.', city:'Keskusta', area:'Likimääräinen alue',
    stages:['Kirjattu','Lähetys luotu','Noudettu','Matkalla','Noudettavissa','Jakelussa','Toimitus epäonnistui','Toimitettu','Poikkeama','Seuranta vanhentunut']
  },
  nl:{
    script:'Schakel JavaScript in om je pakket te volgen.',
    carrier:'Vervoerder', auto:'Automatisch herkennen',
    title:'Volg je pakket', number:'Trackingnummer', postal:'Postcode ontvanger (optioneel)', submit:'Volg pakket',
    intro:'Bekijk de scans van de vervoerder vanaf verzending tot bezorging. De kaart toont geschatte locaties, geen doorlopende gps-positie.',
    consent:'Ik mag dit pakket volgen en ga akkoord met het delen van het nummer en de eventuele postcode met 17TRACK.',
    time:'De gegevens kunnen tot drie uur oud zijn. De tijden staan in je eigen tijdzone.', clear:'Wissen', busy:'Scans ophalen …',
    invalid:'Controleer het nummer en de postcode.', unknown:'Geen pakket gevonden. Controleer het nummer of vraag het aan de vervoerder.',
    empty:'Nog geen scans met datum.', unavailable:'Volgen is tijdelijk niet beschikbaar.',
    limit:'Zoeklimiet bereikt. Probeer het later opnieuw.', noPoint:'Geen kaartpositie voor deze scan.', city:'Stadscentrum', area:'Geschat gebied',
    stages:['Gescand','Zending aangemaakt','Opgehaald','Onderweg','Klaar om af te halen','Onderweg voor bezorging','Bezorging mislukt','Bezorgd','Afwijking','Tracking verlopen']
  }
};

export const trackingPath=locale=>localeHome(locale)+'products/shippy/track/';
export const parcelPath='/tracking/v1/parcel';
export const trackingPolicy="default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'";

export async function offerTracking(response,locale,markdown) {
  const title=words[locale].title, path=trackingPath(locale);
  const html=await response.text();
  const marker='<h2 id="order-map-title">';
  const link=`<p><a class="button button-primary" data-kind="nav" href="${path}">${title}</a></p>`;
  const body=markdown ? html+`\n[${title}](https://mrsoftware.dk${path})\n` : html.replace(marker,link+marker);
  return new Response(body,{headers:response.headers});
}

export function trackingPage(locale) {
  const w=words[locale];
  const labels=JSON.stringify(w).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');
  return new Response(`<!doctype html>
<html lang="${locale}" data-mr-theme="white" data-mr-buttons="kinds" data-mr-design="v05">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${w.title} | MR Software</title>
<link rel="icon" href="/assets/images/brand/favicon.svg">
<link rel="stylesheet" href="/css/site.css"><link rel="stylesheet" href="/css/homepage-design-v05.css">
<link rel="stylesheet" href="/css/azure-minimum.css"><link rel="stylesheet" href="/css/mappy-order.css">
<link rel="stylesheet" href="/css/mappy-checkpoints.css"><link rel="stylesheet" href="/css/parcel.css">
<script type="module" src="/js/parcel.js"></script></head>
<body class="minimum-site">
<header class="minimum-bar"><a href="${localeHome(locale)}">MR Software</a><a href="${localeHome(locale)}products/shippy/#order-map">← Shippy</a></header>
<main id="tracking" data-labels="${labels}">
<h1>${w.title}</h1><p>${w.intro}</p>
<form id="find" autocomplete="off" method="post">
<label>${w.number}<input type="text" id="parcel-number" autocapitalize="off" spellcheck="false" maxlength="60" required></label>
<label>${w.carrier}<select id="carrier"><option value="auto">${w.auto}</option>
${Object.entries(carriers).map(([id,c])=>`<option value="${id}">${c.label}</option>`).join('')}</select></label>
<label>${w.postal}<input type="text" id="parcel-postal" maxlength="12" spellcheck="false"></label>
<label class="permission"><input type="checkbox" required>${w.consent}</label>
<button class="button button-primary" id="lookup" type="submit" disabled>${w.submit}</button>
</form>
<p id="script-required">${w.script}</p>
<div class="parcel-status"><p id="message" role="status"></p><button id="clear" type="button" hidden>${w.clear}</button></div>
<section id="history" class="mappy-order" hidden>
<div class="mp-stops"></div><div class="mo-atlas">
<svg class="mo-map" viewBox="0 0 760 440" aria-hidden="true"></svg>
<p id="precision" aria-live="polite"></p><small>Mappy · Natural Earth · <a href="https://www.geonames.org/" rel="noreferrer">GeoNames</a> <a href="https://creativecommons.org/licenses/by/4.0/" rel="noreferrer">CC BY 4.0</a></small></div></section>
<p class="notice">17TRACK · ${w.time} · <a href="${localeHome(locale)}privacy-policy/#parcel">${copy[locale].privacy}</a></p>
</main></body></html>`,{headers:{'Content-Type':'text/html; charset=utf-8'}});
}
