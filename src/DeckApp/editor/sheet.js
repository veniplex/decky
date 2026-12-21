// What the editors share: the bar at the top, the question when leaving, and the sheet for actions and situations, one list of rows to click together.
import { t } from './texts.js';
import { S, h, set, render, cx, icon, iconButton, button, nameOf, undo, redo, canUndo, canRedo, closingBox } from './core.js';
import { read, setName } from './code.js';
import { now, setCode, closeEditor, saveDraft, unsaved } from './workshop.js';
import { docsBox } from './docs.js';

/** The tabs of an editor: [id, icon, name, content]. The first one is shown when none is chosen. */
export const openTab = tabs => tabs.find(x => x[0] === S.lower) || tabs[0];
export const tabRow = (tabs, style) => h('div', { class: cx('seg', style), role: 'tablist', key: 'tabs' }, tabs.map(([id, image, name]) =>
  h('button', { role: 'tab', 'aria-selected': String(openTab(tabs)[0] === id), class: openTab(tabs)[0] === id ? 'on' : '', onClick: () => set({ lower: id, adding: false }) }, icon(image), name)));
/** own: whether it is saved already and can be deleted. drop: the name of that button and what it does. run comes before the save button. */
export function editorBar({ own, title, drop, extra, run }) {
  const code = now();
  return h('div', { class: 'bar floating', key: 'bar' }, iconButton('back', t('Zurück zum Deck'), () => closeEditor()),
    h('div', { class: 'title' }, h('input', { id: 'blockname', 'aria-label': title, maxlength: 30, spellcheck: 'false', value: read(code)?.name ?? nameOf(code), disabled: !read(code), onInput: ev => setCode(setName(now(), ev.target.value), 'name') }), extra),
    h('div', { class: 'space' }), iconButton('undo', t('Rückgängig (Strg+Z)'), undo, 'round', { disabled: !canUndo() }), iconButton('redo', t('Wiederholen (Strg+Y)'), redo, 'round', { disabled: !canRedo() }),
    own && iconButton('trash', drop[0], drop[1], 'round del'), run, button([icon('save'), t('Speichern')], saveDraft, 'pill main', { disabled: !unsaved() }));
}
export const boxes = () => [leaveBox(), docsBox(), closingBox()];
/** Asked when the editor is left with changes. */
const leaveBox = () => S.leaving && h('div', { class: 'scrim', key: 'leaving', onClick: e => { if (e.target === e.currentTarget) set({ leaving: false }); } },
  h('div', { class: 'askbox', role: 'alertdialog', 'aria-labelledby': 'leavetitle' }, h('h2', { id: 'leavetitle' }, t('Änderungen speichern?')),
    h('p', {}, t('Du hast etwas geändert, das noch nicht gespeichert ist.')),
    h('div', { class: 'askrow' }, button(t('Abbrechen'), () => set({ leaving: false }), 'pill'), button(t('Nicht speichern'), () => closeEditor(true), 'pill del'),
      button([icon('save'), t('Speichern')], () => { saveDraft(); closeEditor(true); }, 'pill main'))));

/** The editor of an action or a situation. */
export function sheetFrame(about, tabs) {
  S.view = 'design';
  const tab = openTab(tabs);
  return h('div', { class: 'shell', key: 'editor' }, editorBar(about), h('div', { class: 'sheet', key: 'sheet' }, tabRow(tabs, 'lowertabs'), h('div', { class: cx('sheetbody', tab[0] !== 'code' && 'scroll'), key: 'sheet ' + tab[0] }, tab[3]())), boxes());
}
/** Shown in place of the rows when the code is more than they can show. */
export const onlyCode = (text, more) => h('div', { class: 'col' }, h('p', {}, text), more, button([icon('code'), t('Zum Code')], () => set({ lower: 'code' }), 'wide soft'));
/** yes, no or undefined while it is not known. */
export const pill = (state, yes, no, style) => h('span', { class: cx('holds', state === undefined ? 'open' : state && 'yes', style), role: 'status' }, state === undefined ? '…' : [icon(state ? 'check' : 'remove'), state ? yes : no]);

// ---- The button that adds a row, and the menu it opens in its place. S.adding is the id of the open one, S.find what is searched for in it.

/** list: [[group, [[id, name]]]]. make, with a name, is the entry that makes a new one. */
export function adderRow(id, text, list, iconOf, pick, { make, onMake, link } = {}) {
  if (S.adding !== id) return h('button', { class: link ? 'link' : 'addrow', key: 'add ' + id, onClick: () => { set({ adding: id, find: '' }); setTimeout(() => { const box = document.querySelector('.pickmenu'); box?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); box?.querySelector('input').focus({ preventScroll: true }); }, 30); } }, icon('add'), text);
  const words = (S.find || '').toLowerCase().split(/\s+/).filter(Boolean), fits = list.map(([group, all]) => [group, all.filter(([, name]) => words.every(w => `${group} ${name}`.toLowerCase().includes(w)))]).filter(([, all]) => all.length);
  const choose = x => { S.adding = false; pick(x); render(); };
  return h('div', { class: 'pickmenu', key: 'menu ' + id, onKeyDown: e => { if (e.key === 'Escape') { e.stopPropagation(); set({ adding: false }); } } },
    h('div', { class: 'pickmenuhead' }, h('input', { type: 'search', placeholder: t('Suchen'), 'aria-label': t('Suchen'), spellcheck: 'false', value: S.find || '', onInput: e => set({ find: e.target.value }), onKeyDown: e => { if (e.key === 'Enter' && fits.length) choose(fits[0][1][0][0]); } }),
      make && h('button', { class: 'pill', onClick: () => { S.adding = false; onMake(S.find?.trim()); } }, icon('add'), make), iconButton('close', t('Schließen'), () => set({ adding: false }), 'x')),
    h('div', { class: 'pickmenulist' }, fits.length ? fits.map(([group, all]) => h('div', { key: group }, h('h4', {}, group), all.map(([x, name]) => h('button', { key: x, onClick: () => choose(x) }, icon(iconOf(x)), h('span', {}, name))))) : h('p', { class: 'quiet small' }, t('Nichts gefunden'))));
}
addEventListener('pointerdown', e => { if (S.adding && !e.target.closest('.layershead, .pickmenu, .pick')) set({ adding: false }); });
