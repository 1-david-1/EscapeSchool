# Lösungsansätze — Spiel-Button-Problem

**Datum:** 2026-06-06
**Symptom:** Nach Klick auf den „SPIELEN"-Button bleibt das Spiel hängen, das
Game-Screen wird nicht angezeigt bzw. die `boot()`-Promise resolved nie.

---

## 1. Hauptursache: fehlende GLTF-Asset-Dateien

Im Build-Ordner `crazygames_submission_build/assets/models/` lagen nur die
`.gltf`-JSON-Dateien, **NICHT** die referenzierten Binär-Buffer (`.bin`) und
die externe PNG-Textur (`furniturebits_texture.png`). Jede `.gltf` referenziert
mindestens eine `.bin` und eine `.png`.

### Was passierte

`THREE.GLTFLoader.load()` versucht, die externe `.bin`-Datei per XHR zu laden.
Wenn die Datei nicht da ist, schlägt der Ladevorgang fehl — in **einigen**
Three.js r128 Builds wird der `onError`-Handler der Promise **nicht**
aufgerufen (bzw. erst mit großer Verzögerung), und die `await`-Schleife in
`AssetManager.loadAll()` hängt **für immer**. Folgen:

- `boot()` blockt bei `await AssetManager.loadAll()` (Zeile 1693 in game.js).
- `this._goMenu()` (Zeile 1699) wird nie aufgerufen.
- Start-Screen bleibt sichtbar; ein Klick auf „SPIELEN" hat keine Wirkung,
  weil `_startGame()` zwar aufgerufen wird, aber `_initThree()` (oder der
  darauf folgende `_buildLevel()`) mit Three.js-Ressourcen arbeitet, die
  durch den hängenden Boot-State nicht initialisiert sind.

### Fix

1. **Fehlende Assets kopiert** aus
   `Game Modifik/KayKit_Furniture_Bits_1.0_FREE/Assets/gltf/` nach
   `crazygames_submission_build/assets/models/`:
   - `cabinet_medium_decorated.bin`
   - `table_medium.bin`
   - `chair_B.bin`
   - `book_set.bin`
   - `shelf_B_small.bin`
   - `furniturebits_texture.png` (aus `Assets/obj/`)
2. **`AssetManager.loadAll()`** mit einem 6-Sekunden-Timeout pro Asset
   abgesichert (`withTimeout()`-Helfer), damit ein Stall **niemals** den
   Boot blockiert. Bei Timeout fällt das Spiel auf seine prozeduralen
   Primitive zurück (Lockers, Desks aus Box-Meshes).

**Status:** ✅ erledigt

---

## 2. Sekundäres Risiko: fehlende `escape` für Tastatur-Scroll-Prevention

Auf CrazyGames läuft das Spiel in einem `<iframe>`. Wenn die Pfeiltasten
nicht per `e.preventDefault()` abgefangen werden, scrollt das Host-Fenster
(oder springt im Editor) und das Spiel reagiert nicht mehr. Das ist im
Master-Prompt Phase 1.2 gefordert.

**Status:** offen (Master-Prompt anwenden)

---

## 3. Sekundäres Risiko: Endlosschleife in `_loop()`

`_loop()` enthält folgende Sequenz:

```js
if (this.state !== 'playing' && this.state !== 'escaping') return;
// … render
this.animId = requestAnimationFrame(() => this._loop());
```

Falls der State aus irgendeinem Grund kurz auf `'menu'`/`'paused'`/etc.
springt, **bricht der Loop** und muss neu gestartet werden. Beim ersten
Spielstart wird `_loop()` direkt aufgerufen — also OK. Aber: wenn der
State direkt nach `this.state = 'playing'` noch ein letztes Mal vom GC
umgeschrieben wird, hängt das Rendering.

**Lösungsidee (Master-Prompt 4.1):** `dt` mit `Math.min(..., 0.05)` deckeln
ist bereits da. Zusätzlich den `return` durch ein `continue` ersetzen,
sodass die Schleife weiterläuft und nur das Rendern überspringt.

**Status:** offen

---

## 4. Debug-Instrumentation entfernen (Master-Prompt 1.1)

Funktionen wie `_installSe3dLayoutDebugOverlay()`, `__debugLog`,
`fetch('http://127.0.0.1:7332/…')` rufen in iframe/CrazyGames-Umgebung
geblockte HTTP-Requests hervor und können das Boot durch Pending-Fetches
künstlich verlangsamen. Bereits in der Console beobachtet.

**Status:** offen

---

## 5. Reihenfolge nach Fix

1. ✅ Fehlende GLTF-Assets bereitstellen — **erledigt**
2. ✅ AssetManager mit Timeout absichern — **erledigt**
3. ⏭ Master-Prompt Phasen 1.1–4.3 anwenden (Debug-Code raus, Wand-Collider,
   NPC State Machine, Minimap, Design System, Glow, Lampen, Stamina Bar,
   Exit-Animation)
4. ⏭ Lokal testen (Browser-Console muss ohne Fehler laden)
5. ⏭ crazygames_submission_build.zip neu erstellen
6. ⏭ Bei CrazyGames einreichen

---

## 6. Schnelltest, ob der Fix wirkt

Im Browser-Console nach Klick auf „SPIELEN" folgende Logs erwarten:

```
[Boot] start
[CG] SDK v3 bereit      (oder „timeout — continuing without SDK")
[AssetManager] All assets loaded (or timed out)!  ['locker', 'desk', 'chair', …]
[Boot] finished
[StartGame] entering
[StartGame] CG.gameplayStart() done
```

Wenn der Bildschirm schwarz bleibt, aber die letzte Zeile `[StartGame] done`
erscheint, ist das Render-Loop das Problem (siehe 3.). Wenn die Console
bei `await AssetManager.loadAll()` einfriert, ist es wieder ein Asset-Loader.
