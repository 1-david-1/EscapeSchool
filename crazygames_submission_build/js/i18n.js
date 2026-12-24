'use strict';
// ─────────────────────────────────────────────────────────────
//  Texts. English is the default, other languages only when the
//  player's locale asks for them.
// ─────────────────────────────────────────────────────────────
const STRINGS = {
  en: {
    loading: 'Loading', play: 'Play', continue: 'Continue', levels: 'Levels', wardrobe: 'Wardrobe', daily: 'Daily coins', claimed: '+{n} coins',
    level: 'Level {n}', next: 'Next level', retry: 'Try again', replay: 'Play again', menu: 'Menu', back: 'Back', resume: 'Resume', restart: 'Restart level',
    paused: 'Paused', sound: 'Sound', music: 'Music', on: 'On', off: 'Off',
    timetable: 'Timetable', ch_1: 'Morning', ch_2: 'Afternoon', ch_3: 'After dark', locked: 'Locked',
    slip_title: 'Detention slip', slip_student: 'Student', slip_you: 'You', slip_place: 'Caught in', slip_time: 'Time', slip_by: 'Caught by', slip_reason: 'Reason', stamp_caught: 'Caught',
    reason_run: 'Running in the hallway', reason_hide: 'Climbing into a locker', reason_seen: 'Skipping class', reason_cam: 'Smiling at the camera',
    by_teacher: 'Teacher', by_monitor: 'Hall monitor', by_janitor: 'Janitor', by_principal: 'The principal',
    report_title: 'Report card', star_escape: 'Escaped', star_coins: 'All coins found', star_ghost: 'Never chased', best: 'New best time', earned: 'Coins earned', time: 'Time',
    double: 'Double coins', ad_none: 'No ad available right now',
    final_title: 'School\'s out!', final_text: 'You slipped past every teacher and caught the last bus. {n} of 36 stars collected.', final_all: 'Every star, every level. The school never stood a chance.',
    hud_keys: 'Keys', hud_exit: 'Catch the bus!',
    hint_move_keys: 'Move with {keys}', hint_move_touch: 'Drag on the left side to move',
    hint_key: 'Find the key to unlock the exit', hint_exit: 'The exit is open. Get to the bus!',
    hint_cone: 'Stay out of the light: that is what teachers can see',
    hint_hide: 'Chased? Break line of sight and jump into a yellow locker',
    hint_sprint_keys: 'Hold {keys} to sprint, but teachers can hear it', hint_sprint_touch: 'Hold the shoe to sprint, but teachers can hear it',
    hint_throw_keys: 'Throw paper balls with {keys} or a click to lure teachers away', hint_throw_touch: 'Tap the paper ball to lure teachers away',
    hint_pass: 'A hall pass gets you out of trouble once', hint_cam: 'Cameras call the nearest teacher', hint_principal: 'The principal is fast. Hide early.', hint_dark: 'Lights out. Look for the flashlights.',
    act_hide: 'Hide', act_leave: 'Get out',
    got_key: 'Key {a} of {b}', got_paper: 'Paper balls', got_drink: 'Energy drink', got_pass: 'Hall pass', used_pass: 'Hall pass accepted. Run!', seen_hiding: 'They saw you climb in!', exit_locked: 'Locked. {n} more to find.', exit_locked_1: 'Locked. One more key to find.',
    wear: 'Wear', worn: 'Wearing', take_off: 'Take off', short: '{n} coins short',
    slot_shirt: 'Hoodies', slot_hat: 'Headwear', slot_bag: 'Bags', slot_face: 'Glasses',
    item_shirt_red: 'Brick red', item_shirt_blue: 'Pool blue', item_shirt_green: 'Chalkboard', item_shirt_yellow: 'School bus', item_shirt_purple: 'Grape', item_shirt_black: 'Ninja',
    item_hat_cap: 'Cap', item_hat_beanie: 'Beanie', item_hat_phones: 'Headphones', item_hat_grad: 'Graduate', item_hat_crown: 'Prom royalty',
    item_bag_blue: 'Blue bag', item_bag_yellow: 'Yellow bag', item_bag_rocket: 'Rocket bag', item_face_glasses: 'Glasses', item_face_shades: 'Shades',
    rank_0: 'New kid', rank_1: 'Class clown', rank_2: 'Hall runner', rank_3: 'Locker ghost', rank_4: 'Escape artist', rank_5: 'School legend',
    controls_keys: 'WASD\u00a0or\u00a0arrows:\u00a0move   Shift:\u00a0sprint   E:\u00a0hide   Q\u00a0or\u00a0click:\u00a0throw   P:\u00a0pause',
    lvl_1: 'First bell', lvl_2: 'Locker talk', lvl_3: 'Paper trail', lvl_4: 'Hall pass', lvl_5: 'Smile!', lvl_6: 'Double period', lvl_7: 'Watch list', lvl_8: 'Principal\'s round', lvl_9: 'Lights out', lvl_10: 'The long way', lvl_11: 'All eyes', lvl_12: 'Last bus',
    key_space: 'Space', key_shift: 'Shift', no_webgl: 'Your browser could not start 3D graphics. Please enable hardware acceleration or try another browser.',
  },
  de: {
    loading: 'Lädt', play: 'Spielen', continue: 'Weiterspielen', levels: 'Level', wardrobe: 'Garderobe', daily: 'Tagesmünzen', claimed: '+{n} Münzen',
    level: 'Level {n}', next: 'Nächstes Level', retry: 'Noch einmal', replay: 'Nochmal spielen', menu: 'Menü', back: 'Zurück', resume: 'Weiter', restart: 'Level neu starten',
    paused: 'Pause', sound: 'Ton', music: 'Musik', on: 'An', off: 'Aus',
    timetable: 'Stundenplan', ch_1: 'Vormittag', ch_2: 'Nachmittag', ch_3: 'Bei Nacht', locked: 'Gesperrt',
    slip_title: 'Nachsitzen', slip_student: 'Name', slip_you: 'Du', slip_place: 'Erwischt in', slip_time: 'Zeit', slip_by: 'Erwischt von', slip_reason: 'Grund', stamp_caught: 'Erwischt',
    reason_run: 'Rennen im Flur', reason_hide: 'Klettern in den Spind', reason_seen: 'Schwänzen', reason_cam: 'Lächeln in die Kamera',
    by_teacher: 'Lehrkraft', by_monitor: 'Fluraufsicht', by_janitor: 'Hausmeister', by_principal: 'Schulleitung',
    report_title: 'Zeugnis', star_escape: 'Entkommen', star_coins: 'Alle Münzen gefunden', star_ghost: 'Nie verfolgt worden', best: 'Neue Bestzeit', earned: 'Verdiente Münzen', time: 'Zeit',
    double: 'Münzen verdoppeln', ad_none: 'Gerade ist keine Werbung verfügbar',
    final_title: 'Schule aus!', final_text: 'Du bist an allen vorbeigekommen und hast den letzten Bus erwischt. {n} von 36 Sternen gesammelt.', final_all: 'Alle Sterne, alle Level. Die Schule hatte keine Chance.',
    hud_keys: 'Schlüssel', hud_exit: 'Ab zum Bus!',
    hint_move_keys: 'Bewege dich mit {keys}', hint_move_touch: 'Ziehe links über den Bildschirm, um zu laufen',
    hint_key: 'Finde den Schlüssel für den Ausgang', hint_exit: 'Der Ausgang ist offen. Schnell zum Bus!',
    hint_cone: 'Bleib aus dem Licht: So weit können Lehrkräfte sehen',
    hint_hide: 'Wirst du verfolgt? Verschwinde aus dem Blick und spring in einen gelben Spind',
    hint_sprint_keys: 'Halte {keys} zum Sprinten, aber das hört man', hint_sprint_touch: 'Halte den Schuh zum Sprinten, aber das hört man',
    hint_throw_keys: 'Wirf Papierkugeln mit {keys} oder Klick, um abzulenken', hint_throw_touch: 'Tippe auf die Papierkugel, um abzulenken',
    hint_pass: 'Ein Flurpass rettet dich genau einmal', hint_cam: 'Kameras rufen die nächste Lehrkraft', hint_principal: 'Die Schulleitung ist schnell. Versteck dich früh.', hint_dark: 'Licht aus. Achte auf die Taschenlampen.',
    act_hide: 'Verstecken', act_leave: 'Rauskommen',
    got_key: 'Schlüssel {a} von {b}', got_paper: 'Papierkugeln', got_drink: 'Energydrink', got_pass: 'Flurpass', used_pass: 'Flurpass akzeptiert. Lauf!', seen_hiding: 'Du wurdest beim Verstecken gesehen!', exit_locked: 'Abgeschlossen. Es fehlen noch {n}.', exit_locked_1: 'Abgeschlossen. Ein Schlüssel fehlt noch.',
    wear: 'Anziehen', worn: 'Angezogen', take_off: 'Ausziehen', short: '{n} Münzen fehlen',
    slot_shirt: 'Hoodies', slot_hat: 'Kopf', slot_bag: 'Taschen', slot_face: 'Brillen',
    item_shirt_red: 'Ziegelrot', item_shirt_blue: 'Poolblau', item_shirt_green: 'Tafelgrün', item_shirt_yellow: 'Schulbus', item_shirt_purple: 'Traube', item_shirt_black: 'Ninja',
    item_hat_cap: 'Cap', item_hat_beanie: 'Mütze', item_hat_phones: 'Kopfhörer', item_hat_grad: 'Doktorhut', item_hat_crown: 'Krone',
    item_bag_blue: 'Blauer Rucksack', item_bag_yellow: 'Gelber Rucksack', item_bag_rocket: 'Raketenrucksack', item_face_glasses: 'Brille', item_face_shades: 'Sonnenbrille',
    rank_0: 'Neu hier', rank_1: 'Klassenclown', rank_2: 'Flurflitzer', rank_3: 'Spindgeist', rank_4: 'Ausbruchsprofi', rank_5: 'Schullegende',
    controls_keys: 'WASD\u00a0oder\u00a0Pfeile:\u00a0Laufen   Shift:\u00a0Sprinten   E:\u00a0Verstecken   Q\u00a0oder\u00a0Klick:\u00a0Werfen   P:\u00a0Pause',
    lvl_1: 'Erste Stunde', lvl_2: 'Spindgeflüster', lvl_3: 'Papierspur', lvl_4: 'Flurpass', lvl_5: 'Bitte lächeln', lvl_6: 'Doppelstunde', lvl_7: 'Unter Aufsicht', lvl_8: 'Chefrunde', lvl_9: 'Licht aus', lvl_10: 'Der lange Weg', lvl_11: 'Alle Augen', lvl_12: 'Letzter Bus',
    key_space: 'Leertaste', key_shift: 'Umschalt', no_webgl: 'Dein Browser konnte keine 3D-Grafik starten. Bitte aktiviere die Hardwarebeschleunigung oder nutze einen anderen Browser.',
  },
};
let LANG = 'en';
function setLanguage(locale) {
  const l = String(locale || 'en').slice(0, 2).toLowerCase();
  LANG = STRINGS[l] ? l : 'en';
  if (typeof document !== 'undefined') {
    document.documentElement.lang = LANG;
    document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
    document.querySelectorAll('[data-i18n-label]').forEach(el => { el.setAttribute('aria-label', t(el.dataset.i18nLabel)); el.title = t(el.dataset.i18nLabel); });
  }
}
function t(key, vars) {
  let s = STRINGS[LANG][key] ?? STRINGS.en[key] ?? key;
  if (vars) for (const k in vars) s = s.replace('{' + k + '}', vars[k]);
  return s;
}
