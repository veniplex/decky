// Decky uses the app like the user does, with a pointer of its own, so one can follow: it goes to a place, or shows what it has just changed.
// Every click of the pointer is a real one on what is there. What cannot be clicked is set directly, so Decky always arrives.
import { t, LANGUAGES } from './texts.js';
import { S, dateText, STYLES, h, set, show, page } from './core.js';
import { openBlock, openAction, closeEditor, unsaved } from './workshop.js';
import { openSituation, loadSituations } from './situations.js';
import { placeName } from './decky.js';
import { place, NAME } from './ai.js';

const pointer = document.createElement('div');
let run = 0, hiding = 0, x = 0, y = 0;
const still = () => document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches;
const sleep = ms => new Promise(done => setTimeout(done, still() ? 0 : ms));
const move = (to, speed) => { [x, y] = to; pointer.style.transition = speed ? `transform ${speed}ms cubic-bezier(.45, .05, .25, 1), opacity .2s` : 'none'; pointer.style.transform = `translate(${x}px, ${y}px)`; };
const middle = r => [r.left + r.width / 2, r.top + r.height / 2];

/** Starts something new. Gives a question: does it still go on, or did the user stop it or something newer begin? */
function begin() { const mine = ++run; clearTimeout(hiding); S.flash = null; return () => mine === run; }
function end(after = 900) { clearTimeout(hiding); hiding = setTimeout(() => pointer.classList.remove('on'), after); }
/** The user stops Decky. */
export function letGo() { run++; end(0); if (S.building) set({ building: null }); }

let last = null; // what was pointed at, and when
/** The floating chat steps to the other side when it lies over what is shown. Its place is calculated, because it can be on its way. */
function stepAside(r, chat = document.querySelector('.chatfloat:not(.folded)')) {
  if (!chat) return;
  const left = chat.classList.contains('left'), over = at => { const x = at ? 10 : innerWidth - 10 - chat.offsetWidth; return r.right > x && r.left < x + chat.offsetWidth && r.bottom > chat.offsetTop && r.top < chat.offsetTop + chat.offsetHeight; };
  if (over(left) && !over(!left)) chat.classList.toggle('left');
}
/** The chat comes back and should not cover what Decky has just shown. */
export const stayClear = chat => { if (last && Date.now() - last.at < 15000) stepAside(last.r, chat); };
async function pointAt(node) {
  if (!pointer.isConnected) {
    pointer.className = 'pointer';
    pointer.setAttribute('aria-hidden', 'true');
    pointer.innerHTML = `<i></i><svg viewBox="0 0 24 24"><path d="M4 2.500 L20 11.200 L12.600 13 L9.200 20 Z"/></svg><b>${NAME}</b>`;
    document.body.append(pointer);
  }
  node.scrollIntoView({ block: 'nearest' });
  const r = node.getBoundingClientRect(), to = middle(r);
  last = { r, at: Date.now() };
  stepAside(r);
  if (!pointer.classList.contains('on')) { move(middle((document.querySelector('.wcard .wdecky') || document.querySelector('.knob')).getBoundingClientRect())); pointer.getBoundingClientRect(); pointer.classList.add('on'); }
  const speed = Math.max(260, Math.min(620, Math.hypot(to[0] - x, to[1] - y) * 0.9));
  move(to, still() ? 0 : speed);
  await sleep(speed + 70);
}
async function tap() {
  pointer.classList.remove('tap'); pointer.getBoundingClientRect(); pointer.classList.add('tap');
  await sleep(130);
}
/** Drags a key like a hand would, so the editor reacts as it does for the user. The real mouse has to wait meanwhile. hold keeps it in the air for a moment before it is let go. */
export async function carry(node, to, hold = 0) {
  const wait = e => { if (e.isTrusted) e.stopImmediatePropagation(); }, kinds = ['pointermove', 'pointerup', 'pointercancel'];
  const fire = (type, target = window) => target.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true, cancelable: true }));
  begin();
  await pointAt(node); await tap();
  kinds.forEach(kind => addEventListener(kind, wait, true));
  try {
    fire('pointerdown', node);
    const from = [x, y], steps = still() ? 1 : 55;
    for (let i = 1; i <= steps; i++) {
      const part = i / steps, eased = part * part * (3 - 2 * part);
      move([from[0] + (to[0] - from[0]) * eased, from[1] + (to[1] - from[1]) * eased], 0);
      fire('pointermove');
      await sleep(16);
    }
    await sleep(hold);
    fire('pointerup');
  } finally { kinds.forEach(kind => removeEventListener(kind, wait, true)); end(500); }
  await sleep(500);
}
/** Clicks something and stays there for a moment, so one sees what it did. */
export async function click(selector) { await press(selector, begin()); await sleep(900); end(0); }
/** Goes to what the selector finds and clicks it. */
async function press(selector, goes) {
  const node = document.querySelector(selector);
  if (!node || !goes()) return;
  await pointAt(node);
  if (!goes()) return;
  await tap();
  if (goes()) document.querySelector(selector)?.click(); // it may have been drawn anew
  await sleep(170);
}

// ---- Places. Each one is reached by clicks and then made sure of.

async function toPage(id, goes) {
  if (S.page === id) return;
  if (!S.menu) await press('.pill.pages', goes);
  await press(`[data-at="page:${id}"]`, goes);
  if (goes() && S.page !== id) show(id);
}
async function toPanel(mode, section, goes) {
  if (S.mode === mode && (mode === 'lib' || S.section === section)) return;
  if (S.mode === 'prefs' && S.section) await press('aside > .head .x', goes);
  if (S.mode !== mode) await press(mode === 'prefs' ? '[data-at="settings"]' : 'aside > .head .x', goes);
  if (section) await press(`[data-at="section:${section}"]`, goes);
  if (goes() && (S.mode !== mode || mode === 'prefs' && S.section !== section)) set({ mode, section, sel: 0 });
}
async function toKey(number, goes) {
  await press(`[data-slot="${number}"] .key`, goes);
  if (goes() && !S.sel) set({ sel: number, mode: page().keys[number] ? 'key' : 'lib' });
}
const SECTION = { action: 'actions', situation: 'situations' };
/** Leaves what is open. False when something there is not saved. */
async function leave(goes) {
  while (S.edit && goes()) {
    if (unsaved()) return false;
    if (S.thinking) S.thinking.place = ''; // Decky leaves it itself
    const was = S.edit;
    await press('.bar.floating > button', goes);
    if (goes() && S.edit === was) closeEditor(true);
  }
  return goes();
}
/** Decky wants to be somewhere: { to, id, number }, which the app has checked. Gives what the user sees then, for the AI. */
export async function go({ to, id, number }) {
  const goes = begin(), here = () => S.edit && place().id === `${to}:${id}`;
  if (S.ask || S.leaving) return 'Not possible now: the app asks the user something. Let them answer it first.';
  if (S.menu || S.pages || S.categories) set({ menu: false, pages: false, categories: false });
  if (!here()) {
    if (!await leave(goes)) return goes() ? 'Not possible now: what is open has changes that are not saved. Ask the user to save it or to leave it.' : 'The user stopped it.';
    if (to === 'page') await toPage(id, goes);
    else if (to === 'key') { await toPage(id, goes); await toKey(number, goes); }
    else if (to === 'catalog') await toPanel('lib', '', goes);
    else if (to === 'settings') await toPanel('prefs', id || '', goes);
    else if (to === 'block') {
      const at = Object.keys(page().keys).find(n => page().keys[n].block === id);
      if (at) { await toKey(Number(at), goes); await press('.keyhead > button', goes); }
      if (goes() && !here()) openBlock(id, at && Number(at));
    } else {
      if (to === 'situation') await loadSituations();
      await toPanel('prefs', SECTION[to], goes);
      await press(`[data-at="${to}:${id}"]`, goes);
      if (goes() && !here()) { if (to === 'action') openAction(id); else openSituation(id, { mode: 'prefs', section: 'situations' }); }
    }
  }
  if (!goes()) return 'The user stopped it.';
  end();
  const open = place(), beside = S.mode === 'prefs' ? `the settings${S.section && ', section ' + S.section}` : S.mode === 'key' ? `the settings of key ${S.sel}` : 'the catalog';
  return `Done. The user sees now: ${S.edit ? `the editor of ${open.id}` : `the page '${S.page}', beside it ${beside}`} (${placeName(open)}).`;
}

// ---- What Decky changed

const onOff = v => v ? t('An') : t('Aus'), pageOr = v => v?.startsWith('page:') ? S.config.pages.find(p => p.id === v.slice(5))?.name || '–' : t('Keine Seite');
/** The settings Decky may change: their section, their name there, and how a value is called. The same ones are in Proposal.cs. */
const SETTINGS = {
  name: ['user', t('Dein Name'), v => v || '–'], place: ['user', t('Standort'), v => v?.replace(/ \(-?[\d.]+, .*/, '') || '–'],
  zone: ['app', t('Zeitzone'), v => v || t('System')], hours: ['app', t('Uhrzeit anzeigen'), v => ({ 24: '24 h', 12: '12 h' })[v] || t('System')], dates: ['app', t('Datum anzeigen'), v => v === 'system' ? t('System') : dateText(new Date(), v)],
  style: ['app', t('Design für Standardtasten'), v => STYLES.find(([id]) => id === v)?.[1] || v],
  theme: ['app', t('Aussehen'), v => ({ light: t('Hell'), dark: t('Dunkel') })[v] || t('System')], icon: ['app', t('App-Icon'), v => ({ white: t('Weiß'), black: t('Schwarz'), system: t('System') })[v] || t('Violett')], language: ['app', t('Sprache'), v => LANGUAGES[v]], hideOnClose: ['app', t('Beim Schließen im Hintergrund weiterlaufen'), onOff],
  brightness: ['deck', t('Helligkeit'), v => `${v} %`], asleep: ['deck', t('Wenn der PC schläft'), pageOr], off: ['deck', t('Wenn der PC herunterfährt'), pageOr], quit: ['deck', t('Wenn die App beendet wird'), pageOr],
  aiIdeas: ['ai', t('Vorschläge im Chat'), onOff], aiTokens: ['ai', t('Token-Verbrauch anzeigen'), onOff], aiEnter: ['ai', t('Mit Enter abschicken'), onOff],
};
/** For the preview in the chat. */
export const settingLines = list => h('dl', { class: 'facts', key: 'settings' }, list.flatMap(({ name, value }) => [h('dt', {}, SETTINGS[name][1]), h('dd', {}, SETTINGS[name][2](value))]));

/** The keys of a change that show up one after the other, for S.building. */
export const toBuild = (keys, id) => still() ? null : { page: id, keys: keys.filter(k => k.block && (k.page || 'default') === id).map(k => k.number) };
/** Walks to everything that is new, so the user sees where it is. The change is made already, the keys on the open page only wait to be uncovered. */
/** quick: the user saw the change and said yes, so the page only jumps there and the keys light up. */
export async function present({ pages = [], keys = [], actions = [], situations = [] }, settings = [], quick = false) {
  const goes = begin(), alone = () => goes() && !S.edit && !S.ask, building = S.building;
  const seen = async find => { if (alone() && find()) { await pointAt(find()); if (alone()) await tap(); await sleep(380); } };
  try {
    for (const { name } of quick ? [] : settings.slice(0, 4)) {
      const [section, label] = SETTINGS[name];
      await toPanel('prefs', section, alone);
      await seen(() => [...document.querySelectorAll('aside .field, aside .switch')].find(f => f.textContent.trim().startsWith(label)));
    }
    for (const [kind, list] of [['action', actions], ['situation', situations]]) {
      const made = list.filter(m => m.code).slice(0, 2);
      if (quick || !made.length || !alone()) continue;
      if (kind === 'situation') await loadSituations();
      await toPanel('prefs', SECTION[kind], alone);
      for (const { id } of made) await seen(() => document.querySelector(`[data-at="${kind}:${id}"]`));
    }
    const at = keys.length ? keys[0].page || 'default' : pages[0]?.id;
    if (!at || !S.config.pages.some(p => p.id === at)) return;
    if (quick) {
      if (S.page !== at) show(at);
      set({ flash: keys.filter(k => (k.page || 'default') === at).map(k => k.number) });
      return setTimeout(() => { if (goes()) set({ flash: null }); }, 1600);
    }
    await toPage(at, alone);
    const numbers = keys.filter(k => (k.page || 'default') === at).map(k => k.number);
    for (const [i, n] of numbers.entries()) {
      if (!alone()) break;
      if (i < 8 && !still()) { await pointAt(document.querySelector(`[data-slot="${n}"]`)); if (!alone()) break; await tap(); }
      set({ building: S.building && { ...S.building, keys: S.building.keys.filter(b => b !== n) }, flash: [...(S.flash || []), n] });
      if (i < 8) await sleep(140);
    }
    setTimeout(() => { if (goes()) set({ flash: null }); }, 2600);
  } finally {
    if (S.building?.page === building?.page && building) set({ building: null }); // also when something else began meanwhile, or the new keys would stay hidden
    if (goes()) end();
  }
}
