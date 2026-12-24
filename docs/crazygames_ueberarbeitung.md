# School Escape 3D: Ablehnung bei CrazyGames und Überarbeitung

Der Ablehnungstext von CrazyGames lag nicht vor. Die Gründe unten stammen aus dem alten Code,
aus dem Spielen des alten Builds im Browser und aus dem Abgleich mit den CrazyGames-Vorgaben.
Der alte Stand liegt weiter in der Git-Historie (Commit `5fc6df5`).

## Gefundene Gründe und Lösung

| Alter Build | Jetzt |
|---|---|
| Level 6–12 nicht gewinnbar: Ausgang nicht erreichbar, in Level 8–12 Start in einer Wand | 12 neue Karten. `tests/levels.test.js` prüft den Weg vom Start über alle Schlüssel zum Ausgang |
| Verstecken im Spind stürzte ab (`reading 'color'`) | Verstecken neu gebaut |
| Klick auf ein Level in der Karte ohne Wirkung | Neue Levelauswahl |
| Oberfläche nur auf Deutsch, Englisch ist Pflicht | Englisch als Standard, Deutsch bei deutscher Spracheinstellung |
| `[DEBUG]`-Meldungen im Spiel, interne Notizen im Build | Entfernt |
| Button „AMONG US STARTEN“ (fremde Marke), Mehrspielermodus ohne Siegbedingung und mit fremdem Server | Mehrspielermodus entfernt |
| Werbung: Das Spiel lief nach 5 s unter der Werbung weiter, ohne Stummschaltung; `gameplayStart` doppelt, `loadingStart` nie gesendet | SDK-Anbindung neu, Pause und Stummschaltung während Werbung, höchstens eine Anfrage alle 3 Minuten |
| 44–105 dynamische Lichter je Level | Ein Schattenlicht, etwa 12–25 Zeichenaufrufe |
| Vier fremde CDNs und Google Fonts | Alles liegt lokal, extern ist nur das CrazyGames-SDK |
| Tagesbonus-Fenster beim ersten Start, abgeschnitten bei 907×510 | Kleiner Button im Menü, erst nach dem ersten geschafften Level |
| Nach einer Niederlage zurück zu Level 1 | „Noch einmal“ startet dasselbe Level |
| Ungenutzte Texturen, darunter `Room_Builder_free` mit unklarer Lizenz | Entfernt |

## Prüfen

```bash
node --test tests/levels.test.js
```

```bash
python3 -m http.server 8000 -d crazygames_submission_build
```

Danach `http://localhost:8000` öffnen, für Deutsch `http://localhost:8000/?lang=de`.

## Einreichen

1. Den **Inhalt** von `crazygames_submission_build/` hochladen, `index.html` muss ganz oben liegen.
2. Im QA-Werkzeug von CrazyGames spielen und die SDK-Ereignisse kontrollieren.
3. Cover aus `marketing/` verwenden (1920×1080, 800×1200, 800×800).
4. Für den Full Launch in `js/sdk.js` `REWARDED_ADS` auf `true` stellen. Dann erscheint nach einem Sieg „Münzen verdoppeln“.

## Lizenzen

- 3D-Modelle Schrank, Tisch, Stuhl und Bücher: KayKit (CC0), umgewandelt in `js/models.js`
- Schriften Alfa Slab One, Rubik, Patrick Hand: SIL Open Font License
- three.js r128: MIT
- Figuren, Räume, Musik und Geräusche entstehen im Code
