// The chat with Decky and the button for it. It floats over the app, or has a window of its own, see ChatWindow.cs.
// S.chat is { open, at, folded }, at is 'app' or 'window'. The one over the app folds into the button while Decky works, so the user sees the app, and unfolds when Decky needs them.
import { t, language } from './texts.js';
import { S, h, cx, set, call, setSide, sideDoc, iconButton, ICONS } from './core.js';
import { closeEditor } from './workshop.js';
import { chatPanel, usageBox, place, scrollTalk, status, NAME } from './ai.js';
import { stayClear } from './pilot.js';
import { checkTalk, quiet } from './speech.js';
import { buddy, moodClass } from './buddy.js';

const KEPT = 'deck.chat', LAST = 'deck.chat.at'; // where it was open when the app was closed, and where it was open last
let win = null, float = null, focus = false, kept = false; // kept: the user opened it while Decky works, so it stays
const toWish = () => setTimeout(() => sideDoc()?.getElementById('wish')?.focus(), 120);

/** Opens it over the app. asked: the user did it, so the text box gets the focus. */
export function openChat(asked = true) {
  if (!S.config.settings.ai) return;
  const was = S.chat?.at;
  localStorage.setItem(KEPT, 'app'); localStorage.setItem(LAST, 'app');
  if (asked) kept = true;
  S.news = false;
  if (!float) {
    float = document.createElement('section');
    float.className = 'chatfloat';
    float.setAttribute('aria-label', NAME);
    float.addEventListener('keydown', e => {
      if (e.key === 'Escape') closeChat();
      if (!e.ctrlKey && !e.altKey) e.stopPropagation(); // the keys for the deck are not meant here
    });
    document.body.append(float);
  }
  if (asked) float.classList.remove('left');
  setSide(float, chatView);
  if (!asked) stayClear(float);
  aim();
  float.inert = false;
  float.classList.remove('folded');
  set({ chat: { open: true, at: 'app' } });
  if (was === 'window') call('chat', { text: 'hide' });
  if (asked) toWish();
}
/** Opens it where it was open last. */
export const openLast = (asked = true) => localStorage.getItem(LAST) === 'window' ? openWindow(asked) : openChat(asked);
/** A new wish or a yes: from now on it may fold again. */
export const mayFold = () => { kept = false; };
/** Puts it away while Decky does something, unless the user is busy in it. It is still drawn, so talking goes on. */
export function fold() {
  if (!S.chat?.open || S.chat.at !== 'app' || kept || S.mic || S.decky?.wish.trim()) return;
  aim();
  float.inert = true;
  float.classList.add('folded');
  set({ chat: { open: false, at: 'app', folded: true } });
}
/** It grows out of the button and shrinks into it. */
function aim() {
  const b = knob.firstChild.getBoundingClientRect(), left = float.classList.contains('left') ? 10 : innerWidth - 10 - float.offsetWidth;
  float.style.transformOrigin = `${b.left + b.width / 2 - left}px ${b.top + b.height / 2 - float.offsetTop}px`;
}
/** Opens it in its own window. */
function openWindow(asked = true) {
  if (!S.config.settings.ai) return;
  focus = asked;
  if (win && !win.closed && win.document.getElementById('app')) return connect(win);
  win = window.open(`chat.html?lang=${language}&theme=${document.documentElement.dataset.theme}`, 'decky', 'popup');
}
function connect(from) {
  win = from;
  localStorage.setItem(KEPT, 'window'); localStorage.setItem(LAST, 'window');
  S.news = false;
  setSide(win.document.getElementById('app'), chatView);
  dropFloat();
  set({ chat: { open: true, at: 'window' } });
  call('chat', { text: 'show', on: focus });
  if (focus) toWish();
}
const hush = (doc, at) => doc.addEventListener('visibilitychange', () => { if (doc.hidden && S.chat?.at === at) quiet(); });
hush(document, 'app');
window.deckChat = from => { connect(from); hush(from.document, 'window'); };
function dropFloat() {
  const box = float;
  if (!box) return;
  aim();
  float = null;
  box.inert = true;
  box.classList.add('gone');
  setTimeout(() => box.remove(), 180);
}
export function closeChat() {
  const was = S.chat?.at;
  localStorage.removeItem(KEPT);
  quiet();
  setSide(null);
  dropFloat();
  set({ chat: null });
  if (was === 'window') call('chat', { text: 'hide' });
}
/** The app tells what became of the window, which can be closed with the keyboard too. */
export function chatMoved({ open, pinned }) { if (!open && S.chat?.at === 'window') closeChat(); else if (S.pinned !== pinned) set({ pinned }); }
/** As it was when the app was closed. */
export const restoreChat = () => { const at = localStorage.getItem(KEPT); if (at === 'window') openWindow(false); else if (at) openChat(false); };

const WHERE = { page: name => t`Seite „${name}“`, block: name => t`Taste „${name}“`, action: name => t`Aktion „${name}“`, situation: name => t`Situation „${name}“` };
export const placeName = ({ kind, name }) => WHERE[kind](name);
function chatView() {
  setTimeout(() => { scrollTalk(); checkTalk(); });
  return [S.chat?.at === 'window' && ['left', '', 'right'].map(edge => h('i', { class: 'edge ' + edge, key: 'edge' + edge, onPointerDown: e => { e.preventDefault(); call('window', { text: 'chatedge' + edge }); } })),
    h('header', { class: 'chatbar', key: 'bar' }, buddy('still'), h('strong', {}, NAME), h('span', { class: 'space' }),
    S.chat?.at === 'window' && iconButton('pin', S.pinned ? t('Von der App lösen') : t('Rechts an die App anheften'), () => call('chat', { text: 'pin', on: !S.pinned }), cx('x', S.pinned && 'on'), { key: 'pin', 'aria-pressed': String(!!S.pinned) }),
    S.chat?.at === 'window' ? iconButton('popin', t('Zurück in die App holen'), () => openChat(), 'x', { key: 'dock' }) : iconButton('popout', t('In eigenem Fenster öffnen'), () => openWindow(), 'x', { key: 'out' }), iconButton('close', t('Schließen'), closeChat, 'x', { key: 'close' })),
    h('p', { class: 'sees', key: 'sees' }, t('Sieht gerade:'), ' ', h('b', {}, placeName(place()))), chatPanel(), usageBox('window'),
    S.error && S.besides && h('div', { class: cx('toast', S.hint && 'hint'), role: 'alert', key: 'toast' }, S.error)];
}

// ---- The button with Decky, in the title bar. While the chat is not in its own window, it tells what Decky does.

const knob = document.createElement('button');
/** Puts the button next to those of the window. It is made only once. */
export function addKnob() {
  knob.className = 'knob';
  knob.innerHTML = `<i class="buddy rest">${buddy('rest').props.html}</i><span class="name">${NAME}</span>`;
  knob.onclick = () => S.chat?.open ? closeChat() : openLast();
  gear.className = 'gearknob';
  gear.innerHTML = ICONS.gear;
  gear.dataset.at = 'settings';
  gear.onclick = () => !S.edit && S.mode === 'prefs' ? set({ mode: 'lib', section: '' }) : openSettings();
  document.querySelector('.winbtns').prepend(knob, gear);
}
const gear = document.createElement('button');
/** Opens the settings from anywhere. An open editor is closed first, which asks when something is not saved. */
function openSettings() {
  while (S.edit) {
    const open = S.edit;
    closeEditor();
    if (S.leaving) { S.goal = () => { closeEditor(true); openSettings(); }; return; }
    if (S.edit === open) return; // Decky works in it
  }
  set({ mode: 'prefs', section: '', recording: '', menu: false, sel: 0 });
}
function say(text) {
  const name = knob.querySelector('.name');
  if (name.textContent === text) return;
  const from = knob.offsetWidth, next = name.cloneNode();
  next.textContent = text;
  name.replaceWith(next);
  const to = knob.offsetWidth;
  if (from && from !== to && !matchMedia('(prefers-reduced-motion: reduce)').matches) knob.animate([{ width: from + 'px' }, { width: to + 'px' }], { duration: 240, easing: 'cubic-bezier(.3, .9, .3, 1)' });
}
/** Called whenever the app draws itself. */
export function showKnob() {
  const open = !!S.chat?.open, apart = open && S.chat.at === 'window', doing = apart ? null : status();
  const settings = !S.edit && S.mode === 'prefs';
  gear.classList.toggle('on', settings);
  gear.setAttribute('aria-pressed', String(settings));
  gear.ariaLabel = gear.dataset.tip = t('Einstellungen');
  knob.hidden = !S.config.settings.ai;
  knob.classList.toggle('on', open);
  knob.classList.toggle('busy', !!doing);
  knob.classList.toggle('news', !!S.news && !open);
  const face = 'buddy ' + (doing ? moodClass(doing.mood) : 'rest');
  if (knob.firstChild.className !== face) knob.firstChild.className = face;
  say(doing ? doing.words : NAME);
  knob.setAttribute('aria-pressed', String(open));
  knob.ariaLabel = knob.dataset.tip = open ? t`${NAME} schließen` : t`${NAME} öffnen`;
  if (S.chat && !S.config.settings.ai) closeChat();
}
