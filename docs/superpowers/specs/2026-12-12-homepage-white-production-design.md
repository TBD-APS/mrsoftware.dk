# Hvid produktionsfinish til forsiden

## Beslutning

Forsiden på `/` og `/da/` får en rent hvid sidebaggrund og hvide sektionsflader. Ændringen er afgrænset til `body.home`; undersider og den delte brandpalette ændres ikke. Bordeaux, typografi, indhold, links og produktstatusser bevares.

## Antagelser

- “Hvid baggrund” dækker body, header, navigation, footer og alle forsidesektioner, inklusive den nuværende mørke arbejdsgangssektion.
- Mørke kort, videoer og produktillustrationer er indhold og må beholde deres eksisterende udtryk.
- “Spille til prod” betyder en produktionsklar og verificeret brugeroplevelse. Det er ikke tilladt at omskrive ærlige statusser som Preview eller In development til Live.
- Automatisk tilladelsestilstand betyder, at designet kan fastlægges uden en separat spørgerunde. En eventuel produktionsudrulning følger stadig projektets ejergodkendte releaseproces.

## Overvejede tilgange

1. **Forsidespecifikke tokens og sektionsregler (valgt):** præcis ændring, minimal påvirkning og enkel test på begge sprog.
2. **Global paletteændring:** ville også gøre undersider hvide, men med unødig regressionsrisiko.
3. **Fuld omlægning:** unødvendig for det ønskede udtryk og for stor til denne opgave.

## Visuelt system og komponenter

- `css/site.css` maler body, header, navigation, footer og direkte forsidesektioner hvidt med selektorer afgrænset til `body.home`. De delte brandtokens overskrives ikke, og `--mr-surface` samt `--mr-bg` fra whitelabel kan sættes til hvidt på `body.home` for knappernes flader.
- Hvide sektioner adskilles med eksisterende hårlinjer, luft og typografisk hierarki, ikke nye farvede bånd eller ekstra skygger. Kort, noter og beregnere på forsiden får hvide udgangsflader; accentfarvede hovertilstande kan bevares.
- Hvide sektioner adskilles med eksisterende hårlinjer, luft og typografisk hierarki, ikke nye farvede bånd eller ekstra skygger.
- `css/supply-chain-story.css` får et forsidespecifikt lyst tokensæt. Baggrund, illustrationernes papirflader og aktive ikoner bliver hvide; tekst bruger `--ink` og `--muted-on-light`, mens ruter og fokus bruger `--accent`.
- `index.html` opdaterer kun `theme-color` til `#ffffff`. `da/index.html` genereres med den eksisterende locale-build og redigeres ikke direkte.
- De delte whitelabel-knapper og deres hoverlinje bevares uændret.

## Adfærd og fejlhåndtering

Der ændres ingen dataflow eller JavaScript-adfærd. CTA-links, mobile menu, kort, beregner, historiepaneler, sprogskift og reduced-motion-forhold fungerer som før. Manglende medier beholder de eksisterende statiske fallback-flader. Produktstatus og eksempeldatamærkning forbliver synlig og sandfærdig.

## Verifikation

- Før implementering tilføjes browserchecks, der forventer `rgb(255, 255, 255)` på body, header, footer og alle direkte forsidesektioner.
- Kontrollér arbejdsgangssektionens tekst, illustration, valgte trin og fokus på den hvide baggrund på dansk og engelsk.
- Kontrollér desktop og mobil visuelt samt viewportmatricen 320, 375, 390, 768, 1024 og 1440 pixels.
- Kør fokuserede homepage-, supply-chain- og lokalitetstests og derefter `npm run ux-gate`.
- Kontrollér browserfejl, manglende ressourcer, vandret overflow, tastatur, reduced motion og uændrede produktionslinks.

## Acceptkriterier

Hele forsidens egen baggrund er rent hvid på begge sprog. Sektionerne er tydeligt adskilt uden rosa eller grå bånd, illustrationer og tekst har tilstrækkelig kontrast, og eksisterende funktioner, links, sprog og ærlige produktstatusser er bevaret. De relevante produktionschecks er grønne før en release eventuelt sendes til ejerreview.
