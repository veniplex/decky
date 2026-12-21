// Back and forward through everything the user had open, like in a browser: with the extra buttons of a mouse, Alt+Left and Alt+Right, or the keys for it.
// The way is a list of places. A place is what is shown: the page of the deck, the panel with its section or key, and an open editor with its tab.
import { S, set, render, show, ownBlock, ownAction, ownSituation } from './core.js';
import { openBlock, openAction, closeEditor, unsaved } from './workshop.js';
import { openSituation } from './situations.js';
import { busyHere } from './ai.js';
import { closePopup } from './popups.js';

const way = [], MOST = 100;
let at = -1, arriving = false;

function editNow() {
  const e = S.edit;
  return e && { id: e.id, kind: e.situation ? 'situation' : e.action ? 'action' : 'block', from: e.from, number: e.key?.number, back: e.back, under: e.prev?.edit.id, lower: S.lower };
}
const here = () => ({ page: S.page, mode: S.mode, section: S.mode === 'prefs' ? S.section : '', sel: S.mode === 'key' ? S.sel : 0, tab: S.mode === 'key' ? S.tab : '', category: S.category, edit: editNow() });
/** The category only comes back with a place, choosing one is no step of its own. */
const same = (a, b) => ['page', 'mode', 'section', 'sel', 'tab'].every(x => a[x] === b[x] || a.edit && a.edit.id === b.edit?.id) && a.edit?.id === b.edit?.id && a.edit?.lower === b.edit?.lower;

/** Called whenever the app draws itself: a new place becomes the next step. */
export function track() {
  const now = here(), last = way[at];
  if (!last || arriving) { arriving = false; way[at < 0 ? at = 0 : at] = now; return; }
  if (same(now, last)) { way[at] = now; return; }
  const before = way[at - 1], up = last.edit && last.edit.id !== now.edit?.id || last.section && !now.section && now.mode === 'prefs';
  if (up && before && same(now, before)) { at--; way[at] = now; return; } // closed with its own button, that is a step back too
  way.splice(++at, Infinity, now);
  if (way.length > MOST) { way.shift(); at--; }
}
/** The deck shows another page by itself, that is no step of the user. */
export const moved = () => { arriving = true; };

const exists = e => e.kind === 'situation' ? !!ownSituation(e.id) || !!S.situations?.some(s => s.id === e.id) : e.kind === 'action' ? !!ownAction(e.id) : !!(ownBlock(e.id) || e.from);
/** Whether a place can still be shown. What was deleted is passed over. */
function open(p) {
  const deck = S.config.pages.find(x => x.id === p.page);
  if (p.edit) return S.edit?.id === p.edit.id || S.edit?.prev?.edit.id === p.edit.id || exists(p.edit);
  return !!deck && (p.mode !== 'key' || !!deck.keys[p.sel]);
}

/** Something that lies on top is closed first. */
function closeTop() {
  if (closePopup()) return true;
  for (const [name, none] of [['ask', null], ['adding', false], ['leaving', false], ['askLive', false], ['closing', false], ['docs', null], ['categories', false], ['pages', false], ['context', null], ['menu', false]])
    if (S[name] || name === 'docs' && S.docs === 0) { set({ [name]: none }); return true; }
  return false;
}

/** One step back (-1) or forward (1). */
export function go(step) {
  if (!S.config || S.drag || S.recording || closeTop()) return;
  track();
  for (let to = at + step; to >= 0 && to < way.length; to += step) if (!same(way[to], way[at]) && open(way[to])) return travel(to);
}
/** Goes to a place. sure: the user was asked about what is not saved in the open editor. */
function travel(to, sure) {
  const p = way[to], e = p.edit;
  while (S.edit && S.edit.id !== e?.id && !(e?.under && e.under === S.edit.id)) {
    if (busyHere()) return closeEditor(); // says that Decky still works on it
    if (unsaved() && !sure) { closeEditor(); S.goal = () => travel(to, true); return; }
    sure = false;
    closeEditor(true);
  }
  at = to; arriving = true;
  if (!S.edit) {
    if (S.page !== p.page && S.config.pages.some(x => x.id === p.page)) show(p.page);
    Object.assign(S, { mode: p.mode, section: p.section, sel: p.sel, category: p.category, recording: '', menu: false, context: null });
    if (p.tab) S.tab = p.tab;
  }
  if (e && S.edit?.id !== e.id) {
    const stack = !!S.edit;
    if (e.kind === 'situation') openSituation(e.id, e.back, stack);
    else if (e.kind === 'action') openAction(e.id, null, null, stack);
    else openBlock(ownBlock(e.id) ? e.id : e.from, e.number);
  }
  if (e) S.lower = e.lower;
  render();
}

// ---- What the user presses for it

let last = 0, closed = false;
const press = step => { last = performance.now(); go(step); };
const stepOf = e => e.button === 3 ? -1 : e.button === 4 ? 1 : 0;
// Nothing below the mouse hears of these buttons, so a key is not pressed or dragged with them.
for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'auxclick']) addEventListener(type, e => {
  const step = stepOf(e);
  if (!step) return;
  if (type !== 'pointerdown') e.preventDefault(); // without it the browser sends no mouseup
  e.stopPropagation();
  if (type === 'pointerdown') closed = closePopup();
  if (type === 'mouseup') { if (!closed) press(step); closed = false; }
}, true);
addEventListener('keydown', e => {
  const step = e.key === 'BrowserBack' || e.altKey && !e.ctrlKey && !e.shiftKey && e.key === 'ArrowLeft' ? -1 : e.key === 'BrowserForward' || e.altKey && !e.ctrlKey && !e.shiftKey && e.key === 'ArrowRight' ? 1 : 0;
  if (!step || S.recording) return;
  e.preventDefault(); e.stopPropagation();
  press(step);
}, true);
/** From the window: the title bar, or a mouse whose own program sends a command instead of a button. */
export const told = step => { if (performance.now() - last > 200) press(step); };
