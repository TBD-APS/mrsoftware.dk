# The Room CMS: automatisk session-fornyelse

## Formål

En udløbet CMS-session skal ikke afbryde et modul- eller mediekald, når sessionen kan fornyes sikkert. Editoren skal bevare alt indtastet indhold, hvis fornyelsen mislykkes.

## Omfang

Ændringen omfatter browserklienten i `cms/room-browser/room-editor.js` og dens tests. Den ændrer ikke loginflow, serverendpoints, produktindhold eller butikkens udseende.

## Design

- Alle CMS JSON-kald og private mediekald går gennem én intern `roomSessionFetch`-helper.
- Helperen sender det oprindelige request med `credentials: 'same-origin'`.
- Kun et HTTP 401-svar udløser fornyelse. Andre HTTP-statusser returneres uændret.
- Fornyelsen kalder `POST /auth/room-cms/refresh` med `credentials: 'same-origin'`, `cache: 'no-store'`, `redirect: 'error'`, headeren `X-Requested-With: MRSoftware` og en timeout på 15 sekunder.
- Kun HTTP 204 betyder, at sessionen er fornyet. Andre statusser, redirects og netværksfejl afviser fornyelsen.
- Samtidige fornyelser deles via én modul-scoped in-flight Promise. Når Web Locks findes, bruges låsenavnet `the-room-cms-session`, så flere faner ikke bruger samme refresh-token samtidigt. Inde i låsen genbruges en eventuelt allerede igangværende fornyelse.
- Efter en vellykket fornyelse gentages den oprindelige operation præcis én gang med samme path, init og JSON-body. Et nyt 401 returneres uden yderligere fornyelse eller retry.
- Ved afvist fornyelse returneres det oprindelige 401-svar, så den eksisterende `sign_in_required`-fejl og redigeringsadfærd bevares.
- Der tilføjes hverken timer eller automatisk redirect til login.

## Fejlhåndtering og bevaring af arbejde

Eksisterende modul- og boot-flows bevarer indtastet tekst ved fejl. Denne ændring må ikke låse editoren permanent eller overskrive kladden. En afvist fornyelse skal derfor fortsat gennem den eksisterende fejlvej, uden et nyt loginvindue eller navigation væk fra arbejdet.

## Teststrategi

Unit-/browserharness-tests dækker:

- 401 efterfulgt af 204 og præcis ét retry med identisk body.
- Ingen retry ved refresh-status 200, 401, 403, 503 eller netværksfejl.
- Ingen ekstra refresh, hvis det gentagne kald også giver 401.
- Én delt refresh ved to samtidige 401-svar og ét retry pr. operation.
- Samme adfærd for private mediekald.

En Playwright-journey beviser, at modulgemning efter en udløbet session bevarer teksten og når statussen om en gemt kladdes, samt at afvist fornyelse bevarer teksten og lader editoren forblive brugbar.

## Verifikation og releasegrænse

Fokuserede tests køres først, derefter relevant Playwright-test og `npm run test:browser`. Endelig verifikation bruger projektets Node 22-version. Implementering, tests, merge, deployment og runtime-verifikation rapporteres separat. Ingen git-commit, push, merge eller deployment uden eksplicit ønske.
