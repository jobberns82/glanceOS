# glanceOS: ontwerp

Richting: strak en rustig, met een zachte gloed van boven. Links de pagina's, rechts de inhoud.

Alle kleuren en maten staan in `web/css/theme.css`. Pagina's gebruiken alleen de namen.

## Kleur
- Vijf thema's: Blauw (standaard), Oranje, Petrol, Paars en Magenta, elk in licht en donker. Het thema geldt voor de server, licht of donker per browser.
- `--accent` is de hoofdknop, `--mark` wat gekozen of aan is, `--strong` het gekozen tabblad.
- Groen is actief, oranje vraagt aandacht, rood is alleen kapot, gestopt door een fout of onomkeerbaar. Er staat altijd tekst bij.
- De twee lijnkleuren (`--s1`, `--s2`) zijn per thema gecontroleerd op verschil bij kleurenblindheid. Een test bewaakt dat tekst in elk thema leesbaar is.

## Letter
Hanken Grotesk voor alles, JetBrains Mono alleen voor code. Beide staan in `web/vendor/fonts` (licentie erbij); er wordt niets van buiten geladen.

## Vorm
- Panelen 8 px afgerond, knoppen en velden 5 px. Tussen panelen altijd 12 px, langs de rand 14 px (telefoon 10 px).
- Naast elkaar alleen in gelijke helften. Binnen een paneel dunne lijnen of een rustige tint, nooit een kader in een kader.
- Maten staan in rem en groeien mee met de ingestelde tekstgrootte. Op een aanraakscherm zijn knoppen 44 px hoog.

## Onderdelen
- **Kop** (`heading` in `core.js`): pad, titel, knoppen van de pagina, zoeken en licht of donker. Daaronder, alleen als er iets is, de meldingen.
- **Serverkop** (`pages/server.js`): naam, feiten, tabbladen Overzicht, Apps, Updates en Logboek, en het energiemenu.
- **Regel** (`line`): icoon, tekst met eventueel uitleg, rechts de waarde of knoppen. **Tabel** (`.tb`): om en om getint.
- **Dashboard:** Informatie, Belasting, Schijven en Apps. Ringen tonen de vier grootste schijven, de lijst ernaast alle.
- **App toevoegen:** compose boven, formulier eronder. Alle velden staan op dezelfde vier lijnen (`.frm`, `.row2`).
- **Iconen:** `js/icons.js`, één raster en één lijndikte. **Logo:** `logo.svg`, dezelfde tekening als `brand()`.

## Beweging
Alles reageert al bij het indrukken en is altijd te onderbreken. Een menu groeit uit zijn knop. Staat "minder beweging" aan op het
apparaat, dan staat alles stil; bij minder transparantie of meer contrast worden de vlakken effen.
