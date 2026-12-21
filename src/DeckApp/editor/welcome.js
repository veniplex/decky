// The first start: Decky greets the user, helps with the basic settings and shows around. Settings > App starts the tour alone again.
// The steps use the very controls of the settings, so what is set here looks the same there later.
import { S, SAFE, h, cx, set, render, call, setting, button, edit, show, page, keyNumbers } from './core.js';
import { t } from './texts.js';
import { buddy } from './buddy.js';
import { NAME } from './ai.js';
import { carry, click } from './pilot.js';

const KEPT = 'welcome'; // the step survives the restart that a new language needs
const TOUR = 'tour'; // instead of a step: only the tour
const GUEST = 'mochi', LENT = 'welcome.guest'; // the buddy that shows what one does with a key, and a note on which page it is, because it is there only for that
let parts = {}, pictures = null, said = '', typed = '', typing = 0, looking = 0, acting = false, visit = null; // visit: the page and the place for the buddy, or false when it does not come

/** The settings panels give their fields: language, look, about you, place, clock, AI, talking. */
export const welcomeParts = given => { parts = given; };
export const welcoming = () => S.welcome !== undefined && S.welcome !== null;
/** The tour points at the catalog, and the gear in the title bar can open the settings over it at any time. */
const withCatalog = () => ({ mode: 'lib', section: '', sel: 0, find: '', category: t('Alle'), pages: false, menu: false });
/** The tour alone, from the settings. */
export function tourStart() { said = ''; visit = null; set({ welcome: TOUR, welcomeTip: 0, ...withCatalog() }); }
/** Shown by itself until it was finished or skipped once. */
export function welcomeCheck() {
  if (SAFE) localStorage.removeItem(KEPT);
  if (SAFE || welcoming() || !S.config) return;
  const kept = localStorage.getItem(KEPT);
  if (kept !== null) S.welcome = Number(kept) || 0;
  else if (!S.config.settings.welcomed) S.welcome = 0;
}
function finish() {
  localStorage.removeItem(KEPT);
  takeBack();
  visit = null;
  set({ welcome: null });
  if (!S.config.settings.welcomed) setting(x => { x.welcomed = true; });
}

/** The tour: what Decky points at in the real window, and what it shows there when one goes on. */
const tips = () => [
  ...visit ? [
    ['.tiles', t('Hier ist der Katalog. Von hier ziehst du Tasten auf dein Deck.'), () => carry(document.querySelector('.tile[aria-label="Mochi"]'), middle(slot()))],
    [SLOT(), t('Da ist Mochi! Klickst du eine Taste an, öffnen sich ihre Einstellungen.'), () => click(`${SLOT()} .key`)],
    ['aside', t('Hier stellst du ein, was die Taste zeigt und was beim Drücken passiert. Mochi probiert mal den Partyhut an.'), () => click(`aside .variants [aria-label="${t('Partyhut')}"]`)],
    [SLOT(), t('Schick! Und wenn du eine Taste nicht mehr möchtest, ziehst du sie einfach vom Deck.'), () => carry(slot().querySelector('.key'), [middle(slot())[0], Math.min(innerHeight - 90, document.querySelector('.deck').getBoundingClientRect().bottom + 80)], 1500)],
    ['.deck', t('Bye-bye, Mochi! Jetzt gehört das Deck dir.')],
  ] : [
    ['.tiles', t('Hier ist der Katalog. Von hier ziehst du Tasten auf dein Deck.')],
    ['.deck', t('Das ist dein Deck. Klick eine Taste an, dann stellst du ein, was sie zeigt und was beim Drücken passiert.')],
  ],
  ['.pill.pages', t('Hier wechselst du die Seite. Seiten können auch von selbst kommen, zum Beispiel beim Spielen oder als Bildschirmschoner.')],
  ['.savegroup', t('Mit Auto-Sync ist jede Änderung sofort auf deinem Deck.')],
  S.config.settings.ai && ['.knob', t('Und hier findest du mich, wenn du etwas bauen willst. Sag mir einfach, was du brauchst.')],
  ['.gearknob', t('In den Einstellungen änderst du alles, wann immer du willst. Dort findest du unter „App“ auch dieses Tutorial wieder.')],
].filter(Boolean);
const SLOT = () => `[data-slot="${visit.at}"]`, slot = () => document.querySelector(SLOT());
const middle = node => { const b = node.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; };

/** The buddy only visits an empty page. */
function invite() {
  takeBack(); // the app was closed in the middle of the tour
  visit = !Object.keys(page().keys).length && { page: page().id, at: Math.min(7, keyNumbers().length) };
}
function takeBack() {
  const id = localStorage.getItem(LENT), at = Math.min(7, keyNumbers().length);
  localStorage.removeItem(LENT);
  if (id && S.config.pages.find(p => p.id === id)?.keys[at]?.block === GUEST) edit(c => { delete c.pages.find(p => p.id === id).keys[at]; });
}
/** Goes to a tip and makes sure that the window is as the tip needs it: on the way back, and when the user did something else meanwhile. */
function goTip(n) {
  said = '';
  if (visit && n > 0 && n < 4) {
    if (S.page !== visit.page) show(visit.page);
    localStorage.setItem(LENT, visit.page);
    const has = page().keys[visit.at], hat = n === 3 ? 1 : undefined;
    if (has?.block !== GUEST || has.options?.hat !== hat) edit((_, p) => { p.keys[visit.at] = { block: GUEST, options: hat ? { hat } : {} }; });
  } else takeBack();
  set({ welcomeTip: n, ...withCatalog(), ...(visit && (n === 2 || n === 3) && { mode: 'key', sel: visit.at, tab: t('Optionen') }) });
}
/** What a tip shows happens only when the user goes on, and then comes the next tip. */
async function goOn(n, demo) {
  if (demo) {
    acting = true; render();
    try { await demo(); } catch (e) { console.warn(e); } // what it could not do, goTip does
    acting = false;
  }
  if (welcoming()) goTip(n + 1);
}

/** Each step: what Decky says, how it looks, and the fields below. */
function steps() {
  const s = S.config.settings, save = name => value => setting(x => { x[name] = value; });
  return [
    { say: t('Hallo! Welche Sprache sprichst du?'), mood: 'wave', body: () => parts.language(s) },
    { say: t`Ich bin ${NAME}. Ich helfe dir, alles einzurichten. Was wir jetzt einstellen, kannst du später jederzeit in den Einstellungen ändern.`, mood: 'glad', big: true },
    { say: t('Wie soll die App aussehen?'), body: () => parts.look(s, save) },
    { say: t('Wie soll ich dich nennen? Und wenn du mir deinen Geburtstag verrätst, feiern wir Buddies mit dir.'), mood: 'listen', body: () => parts.you(s, save) },
    { say: t('Wo bist du? Das brauche ich zum Beispiel für das Wetter in deiner Umgebung.'), mood: 'search', body: () => parts.place(s, save) },
    { say: t('Wie zeigst du Uhrzeit und Datum am liebsten?'), mood: 'think', body: () => parts.clock(s, save) },
    { say: t('Wenn du willst, baue ich dir Tasten und Seiten. Du sagst einfach, was du brauchst. Dafür brauche ich einen KI-Anbieter.'), mood: 'code', body: () => [parts.ai(), h('p', { class: 'quiet small' }, t('Ein KI-Programm wie Claude Code oder Codex verbindest du später unter Einstellungen > KI > MCP-Server.'))] },
    s.ai && { say: t('Wir können auch miteinander reden. Dann hörst du mich, und ich höre dich.'), mood: 'speak', body: () => parts.talk() },
    { say: t('Und das sind meine Freunde, die Buddies. Sie wohnen auf deinen Tasten, spielen mit, tanzen zur Musik, schlafen nachts und passen auf deinen PC auf. Drück mal drauf!'), mood: 'glad', body: buddiesRow },
    { tour: true },
  ].filter(Boolean);
}

/** Decky's friends, each in a scene of its own, live like on the deck: they see each other, play together and answer a click. */
const FRIENDS = [
  { id: 'mochi', key: 6, pretend: { activity: 'music', open: ['music'], sound: 0.4, playing: true } },
  { id: 'glibber', key: 7, pretend: { activity: 'game', open: ['game'], fullscreen: true, cpu: 55, gpu: 90 } },
  { id: 'tinte', key: 8, pretend: { activity: 'read', open: ['read'] } },
];
const slotOf = f => `welcome@${f.key}`;
function buddiesRow() {
  if (!pictures) { pictures = []; live(); }
  return h('div', { class: 'wbuddies' }, FRIENDS.map((f, i) => h('button', { class: 'wbuddy', 'aria-label': f.id[0].toUpperCase() + f.id.slice(1),
      onClick: () => call('press', { page: S.page, number: 0, slot: slotOf(f), when: 'press', pretend: f.pretend }) },
    pictures[i] ? h('img', { src: pictures[i], alt: '', draggable: 'false' }) : h('i', { class: 'skeleton' }),
    h('strong', {}, f.id[0].toUpperCase() + f.id.slice(1)))));
}
async function live() {
  const { codeOf } = await import('./core.js');
  while (document.querySelector('.wbuddies')) {
    const started = performance.now(), size = Math.round((document.querySelector('.wbuddy img, .wbuddy .skeleton')?.clientWidth || 120) * devicePixelRatio);
    try {
      const made = await call('draw', { sketches: FRIENDS.map(f => ({ code: codeOf(f.id), key: { options: {} }, slot: slotOf(f), pretend: f.pretend })), size });
      const first = !pictures.length;
      pictures = made.map(x => 'data:image/png;base64,' + x.image);
      if (first) render(); else document.querySelectorAll('.wbuddy img').forEach((img, i) => { img.src = pictures[i]; });
    } catch { }
    await new Promise(done => setTimeout(done, Math.max(1, 1000 / 15 - (performance.now() - started))));
  }
  pictures = null;
}

/** Decky's words appear as if spoken; Decky talks while they come. */
function speak() {
  const bubble = document.querySelector('.wsay'), face = document.querySelector('.wdecky .buddy');
  if (!bubble || bubble.dataset.say === said) return;
  said = bubble.dataset.say; cancelAnimationFrame(typing);
  const text = said, start = performance.now(), mood = face?.dataset.mood || 'rest';
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { typed = text; render(); return; }
  if (face) face.className = mood === 'point' ? 'buddy point speak' : 'buddy speak'; // pointing goes on while Decky talks
  const step = now => {
    const n = Math.min(text.length, Math.round((now - start) / 14));
    bubble.textContent = text.slice(0, n);
    if (n < text.length) typing = requestAnimationFrame(step); else { typed = text; if (face) face.className = 'buddy ' + mood; render(); }
  };
  typing = requestAnimationFrame(step);
}

/** The whole guide, drawn on top of the editor. */
export function welcomeBox() {
  if (!welcoming()) return null;
  if (S.welcome === TOUR) { queueMicrotask(speak); return tourTip(); }
  const list = steps(), at = Math.min(S.welcome, list.length - 1), now = list[at];
  const go = to => { localStorage.setItem(KEPT, String(to)); said = ''; visit = null; set({ welcome: to, welcomeTip: 0 }); };
  queueMicrotask(speak);
  const dots = h('div', { class: 'wdots', 'aria-hidden': 'true' }, list.map((_, i) => h('i', { class: cx(i === at && 'on', i < at && 'done') })));
  if (now.tour) return tourTip(() => go(at - 1));
  const face = h('div', { class: 'wdecky' }, h('i', { class: cx('buddy', now.mood || 'rest'), 'data-mood': now.mood || 'rest', html: buddy().props.html }));
  return h('div', { class: 'scrim welcome', key: 'welcome', style: 'z-index: 80' },
    h('div', { class: cx('wbox', now.big && 'hero'), role: 'dialog', 'aria-modal': 'true', 'aria-label': t('Einführung') },
      h('div', { class: 'whead' }, dots, button(t('Überspringen'), finish, 'link')),
      h('div', { class: 'wtalk' }, face, h('p', { class: 'wsay', 'data-say': now.say, 'aria-live': 'polite' }, typed === now.say ? now.say : '')),
      now.body && h('div', { class: 'wbody' }, now.body()),
      h('div', { class: 'wrow' }, at > 0 ? button(t('Zurück'), () => go(at - 1), 'pill') : h('span'),
        button(at === 1 ? t('Los geht’s') : t('Weiter'), () => go(at + 1), 'pill main'))));
}

/** One tip of the tour: a ring around the real thing and Decky next to it. Without a step before it, the tour can be left at its start. */
function tourTip(before) {
  if (visit === null) invite();
  const all = tips(), n = Math.min(S.welcomeTip || 0, all.length - 1), [where, text, demo] = all[n], last = n + 1 === all.length;
  const target = document.querySelector(where), box = target?.getBoundingClientRect();
  if (!box) { clearTimeout(looking); looking = setTimeout(() => set(withCatalog()), 150); } // a timer, because a microtask would keep the page from ever getting what it waits for
  const back = () => n > 0 ? goTip(n - 1) : (before || finish)();
  const around = b => b && { left: b.left - 6, top: b.top - 6, width: b.width + 12, height: b.height + 12 }, ring = around(box);
  const light = acting && S.drag ? around(document.querySelector('.deck').getBoundingClientRect()) : ring; // follows the key that is dragged, the card stays
  // the card sits beside the ring where there is room, and never leaves the window
  const width = 340, left = ring ? (ring.left + ring.width + width + 24 < innerWidth ? ring.left + ring.width + 16 : Math.max(16, ring.left - width - 16)) : 16;
  const top = ring ? Math.min(Math.max(16, ring.top), innerHeight - 260) : 16;
  const px = o => Object.entries(o).map(([k, v]) => `${k}: ${Math.round(v)}px`).join('; ');
  // Decky stands on the side of the card next to the ring and points at it
  const flip = ring && left < ring.left, face = { x: flip ? left + width - 42 : left + 42, y: top + 40 };
  const aim = ring ? Math.atan2(ring.top + ring.height / 2 - face.y, (ring.left + ring.width / 2 - face.x) * (flip ? -1 : 1)) * 180 / Math.PI : 0;
  return h('div', { class: 'wtour', key: 'welcome' }, ring && h('div', { class: 'wring', style: px(light) }),
    h('div', { class: cx('wcard', flip && 'flip'), role: 'dialog', 'aria-label': t('Tutorial'), style: px({ left, top, width }) },
      h('div', { class: 'wtalk' }, h('div', { class: 'wdecky small', style: `--aim: ${Math.round(aim)}deg; --ax: ${Math.cos(aim * Math.PI / 180).toFixed(2)}; --ay: ${Math.sin(aim * Math.PI / 180).toFixed(2)}` }, h('i', { class: 'buddy point speak', 'data-mood': 'point', html: buddy().props.html })), h('p', { class: 'wsay', 'data-say': text, 'aria-live': 'polite' }, typed === text ? text : '')),
      h('div', { class: 'wrow' }, h('small', { class: 'quiet' }, t`${n + 1} von ${all.length}`), h('span', { class: 'space' }),
        button(n || before ? t('Zurück') : t('Schließen'), back, 'pill', { disabled: acting }), button(last ? t('Fertig') : t('Weiter'), () => last ? finish() : goOn(n, demo), 'pill main', { disabled: acting }))));
}

/** The app icon as four cards, with the picture the taskbar shows. Also in the settings. */
export const iconPicker = (value, save) => h('div', { class: 'field' }, t('App-Icon'), h('div', { class: 'icons4', role: 'radiogroup', 'aria-label': t('App-Icon') },
  [['color', t('Violett')], ['system', t('System')], ['white', t('Weiß')], ['black', t('Schwarz')]].map(([id, name]) =>
    h('button', { class: cx('icon4', (value ?? 'color') === id && 'on', id === 'black' && 'light'), role: 'radio', 'aria-checked': String((value ?? 'color') === id), onClick: () => save(id) },
      h('span', {}, h('img', { src: `icon-${id === 'system' ? 'white' : id}.png`, alt: '' })), name))));
