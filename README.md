# Loopmaatje 🏃

Een speelse Android-loopapp die een trainingsschema maakt voor jouw doel en het bijstuurt op basis van de trainingen die je invoert. Alles staat enkel op je toestel. Met een backup bewaar je je gegevens en zet je ze later terug.

## Wat de app doet

- **Doel instellen:** 5 km, 10 km, 15 km, halve marathon, marathon of een eigen afstand, met een wedstrijddatum, je eigen loopdagen (3 tot 6, bv. ma–wo–za) en de dag van je lange duurloop, je niveau en optioneel een recente prestatie.
- **Schema maken:** fases basis 🌱, opbouw 🧱, piek ⛰️ en afbouw 🏁. Het weekvolume stijgt hoogstens 10% per week, met elke 4e week een rustweek. Trainingen zijn rustige duurlopen, tempolopen, intervallen en een lange duurloop op de dag die jij kiest. Zware trainingen vallen nooit vlak voor of na de lange duurloop en nooit twee dagen na elkaar, als je dagen dat toelaten.
- **Trainingen invoeren:** afstand, tijd (optioneel), hoe zwaar het voelde (1–10) en een opmerking. Je kunt ook een training als gemist markeren of een losse loop toevoegen.
- **Plan bijsturen:** de app beoordeelt je trainingen per drie.
  - Liep je sneller dan gepland zonder dat het zwaar voelde? Dan worden je tempo's 2% sneller.
  - Was het te zwaar of liep je duidelijk korter? Dan worden de tempo's trager en de afstanden korter.
  - Twee of meer gemiste trainingen in een week maken de volgende weken iets lichter.
  - De bijsturing wordt telkens opnieuw berekend uit al je invoer. Wis of wijzig je een training, dan klopt het plan meteen weer.
- **Verplaatsen en schrappen:** open een training en kies *Verplaatsen 📅* (naar een voorgestelde dag of een eigen datum; staat er al een training, dan kun je ze wisselen) of *Schrappen 🗑️* met een reden (ziek, blessure, andere). Met *Ziek of geblesseerd? 🤒* op het startscherm schrap je in één keer een hele periode. Geschrapte trainingen tellen niet als gemist en zijn altijd terug te zetten. Na 2 of meer geschrapte trainingen door ziekte of blessure volgt een lichtere herstartweek (−30% afstand, rustiger tempo).
- **Voorbereidingswedstrijd 🏅:** voeg een kortere wedstrijd toe aan je plan (bv. een 10 km drie weken voor je halve marathon). De app vervangt de training van die dag, maakt de dag ervoor een kort loopje, zet zware trainingen in de 2 dagen erna om in herstel en laat bij 10 km of meer de wedstrijd tellen als lange duurloop van die week. Je ziet vooraf wat er verandert. Je wedstrijdtijd is de beste meting van je vorm: al je tempo's en je verwachte eindtijd worden erop afgestemd. Haal je de wedstrijd weer uit je plan, dan wordt alles teruggezet.
- **Automatische backup:** na elke ingevoerde loop (en na elke andere wijziging) maakt de app vanzelf een backup op het toestel. De laatste 10 worden bewaard. Kies je bij *Backups 💾* een map (bv. Documenten), dan komt er ook telkens een kopie in die map. Die kopie blijft bewaard als je de app verwijdert. Vóór het inlezen van een backup wordt de huidige toestand eerst automatisch bewaard.
- **Backup delen en inlezen:** de app maakt één JSON-bestand dat je via het deelmenu van Android bewaart (Google Drive, Bestanden, mail…). Bij het inlezen (knop *Backup inlezen 📥* op het startscherm) wordt het bestand eerst gecontroleerd en pas na bevestiging ingelezen.

## Techniek

- [Expo](https://expo.dev) (SDK 58) + React Native + TypeScript
- Expo Router voor de schermen (`src/app/`)
- `expo-sqlite` als database op het toestel
- `expo-file-system`, `expo-sharing` en `expo-document-picker` voor de backup

```
src/
  app/            schermen (start, doel, schema, training, losse loop, backup)
  components/     herbruikbare UI-onderdelen
  db/             database, backup-service, data-hook
  lib/            pure logica: schema, bijsturing, backup-controle, datums
  theme/          kleuren en stijl
tests/            tests voor de logica
```

## Kant-en-klaar installeren via GitHub 📲

Bij elke push naar `main` bouwt GitHub automatisch de Android-app (zie `.github/workflows/android-apk.yml`). De app verschijnt als nieuwe release met het bestand `loopmaatje.apk`.

**Vaste downloadlink** (vervang naam en repo):

```
https://github.com/<jouw-naam>/<repo>/releases/latest/download/loopmaatje.apk
```

1. Open de link op je Android-telefoon en download het bestand.
2. Open `loopmaatje.apk`. Sta de installatie toe als Android vraagt om apps van onbekende bronnen toe te laten.
3. Klaar! Een nieuwe versie installeer je gewoon over de oude heen. Je gegevens blijven dan bewaard.

Het bouwen duurt ongeveer 15 tot 25 minuten. Je volgt de voortgang in het tabblad **Actions** van je repository.

> De app is ondertekend met de standaard testsleutel van Expo. Dat is prima om zelf te installeren, maar voor de Play Store heb je een eigen sleutel nodig.

### Web-voorbeeld (optioneel)

De map `web-voorbeeld` bevat het klikbare voorbeeld. Wil je het online zetten via GitHub Pages, stel dan eenmalig in: **Settings → Pages → Source: GitHub Actions**. Het staat daarna op `https://<jouw-naam>.github.io/<repo>/`.

## Zelf ontwikkelen

### Aan de slag

Je hebt [Node.js](https://nodejs.org) (versie 20 of hoger) nodig.

```bash
npm install
npx expo start
```

Installeer **Expo Go** uit de Play Store op je Android-telefoon en scan de QR-code. Telefoon en computer moeten op hetzelfde wifi-netwerk zitten.

### Controleren

```bash
npm run typecheck   # TypeScript
npm test            # tests van de schema-, bijstuur- en backuplogica
```

### Zelf een APK maken met EAS

Met [EAS Build](https://docs.expo.dev/build/introduction/) bouw je de app in de cloud, zonder Android Studio:

```bash
npm install -g eas-cli
eas login
eas build -p android --profile preview   # levert een .apk die je rechtstreeks installeert
```

Een gratis Expo-account volstaat. Voor publicatie in de Play Store heb je een Google Play-ontwikkelaarsaccount nodig (eenmalig $25).

## Opmerking

Loopmaatje geeft algemene trainingsschema's en is geen medisch advies. Luister naar je lichaam.
