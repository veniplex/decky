// The deck, the pages and the panel on the right.
import './popups.js';
import { t, locale, LANGUAGES } from './texts.js';
import { S, DIAL, BAR, TOUCH, FIELDS, WHENS, kit, keyNumbers, dialNumbers, touchNumbers, places, placeKind, placeName, fieldOf, fitsOn, deckSize, field, timeText, dateText, lateField, hasStyles, codeOfKey, stylePicker, ICONS, sortRows, h, cx, everyField, noteRoom, groups, save, set, shapeOf, originOf, cellsOf, coverOf, shapePicture, groupSvg, render, setView, call, listen, configLoaded, isFresh, shot, picture, copy, page, key, edit, editKey, ownBlock, codeOf, nameOf, optionsOf, stepsOf, undo, show, look, restart, forgetHistory, setting, deckScale, toast, icon, iconButton, button, choice, spark, canUndo, canRedo, redo, textField, numberField, numberText, rangeField, pickField, switchField, options, sizer, closingBox, searchField, loadApps, blocksIn, savedFirst, isLate, controlIs } from './core.js';
import { read, setSteps, variantOf } from './code.js';
import { SCENES, SCENE_FOR, pictureScene, sceneKind, sensorOf, sensorKind, actionList, actionOf, stepFor, actionGroups, actionsIn, shippedIn } from './blocks.js';
import { heardLive, voiceLive } from './speech.js';
import { go } from './pilot.js';
import { usageBox, aiFields, speechFields, mcpFields, permission, working, spent, applyProposal } from './ai.js';
import { buddy } from './buddy.js';
import { addKnob, showKnob, chatMoved, restoreChat } from './decky.js';
import { openBlock, openAction, setCode, now, askDrop, saveDraft, unsaved } from './workshop.js';
import { actionEditor, addActionCategory, optionField, measureField, placeField, stepInput } from './actions.js';
import { blockEditor, pictures, nudge, removePart, turn, saveGroup } from './designer.js';
import { situationEditor, situationFields, situationName, loadSituations, openSituation } from './situations.js';
import { categoriesBox, openCategories } from './categories.js';
import { dateField } from './datepick.js';
import { welcomeBox, welcomeParts, welcomeCheck, tourStart, iconPicker } from './welcome.js';
import { track, moved, told } from './nav.js';
/** The face of the app in one color, the color of the text next to it. Eyes and mouth are holes. */
/** The icon of the app on the plate of the deck: violet stays violet, the plain ones always stand out from the deck. */
const deckIcon = white => (S.config?.settings?.icon || 'color') === 'color' ? 'icon-color.png' : white ? 'icon-black.png' : 'icon-white.png';

// ---- Deck with drag and drop. The real key follows the pointer and nothing else moves. On release a key swaps places with its target,
// a block from the list replaces it, and a key dropped outside of the deck is removed.

const slotOf = number => document.querySelector(`[data-slot="${number}"]`);
/** A dial has two parts: its knob and the field above it. */
const nodesOf = number => document.querySelectorAll(`[data-slot="${number}"], [data-knob="${number}"]`);
const inside = (e, node) => { const b = node.getBoundingClientRect(); return e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom; };
let dragged = false;

/** Where a block that is dragged would land: its first key and all its keys, or nothing if it does not fit on the deck there. */
function landing(shape, [gx, gy], over) {
  if (!over) return { to: null, cells: [], fits: false };
  const { columns, rows } = kit(), column = (over - 1) % columns - gx, row = Math.floor((over - 1) / columns) - gy, spots = shape.cells.map(([x, y]) => [column + x, row + y]);
  const fits = spots.every(([c, r]) => c >= 0 && c < columns && r >= 0 && r < rows), cells = spots.filter(([c, r]) => c >= 0 && c < columns && r >= 0 && r < rows).map(([c, r]) => r * columns + c + 1);
  return { to: fits ? (row + shape.cells[0][1]) * columns + column + shape.cells[0][0] + 1 : null, cells, fits };
}

/** from is a key number or null for a tile of the catalog. what is a key, or makes one. at is the key that was grabbed, which can be another key of a large block. */
function grab(e, from, what, image, side, shape = { cells: [[0, 0]], w: 1, h: 1 }, at = from) {
  if (e.button || !what) return;
  const many = shape.cells.length > 1, cover = coverOf(page().keys), { columns } = kit(), code = codeOfKey(typeof what === 'function' ? what() : what), field = from >= DIAL ? placeKind(from) : fieldOf(code);
  // it has to fit there, and what it swaps places with has to fit where it was
  const fitsAt = n => fitsOn(code, n) && (!from || !page().keys[n] || fitsOn(codeOfKey(page().keys[n]), from)), open = many ? keyNumbers() : places().filter(n => n === from || fitsAt(cover[n] || n));
  const grip = many && from ? (() => { const [c, r] = originOf(from, shape), n = at - 1; return [n % columns - c, Math.floor(n / columns) - r]; })() : shape.cells[0];
  const pieces = many && from ? shape.cells.map(([x, y]) => { const [c, r] = originOf(from, shape), n = (r + y) * columns + c + x + 1; return { x, y, image: S.scene?.images[n - 1] || S.frame?.keys[n - 1] }; }) : null;
  const start = [e.clientX, e.clientY], box = e.currentTarget.getBoundingClientRect(), offset = from ? [box.left + box.width / 2 - e.clientX, box.top + box.height / 2 - e.clientY] : [0, 0];
  let moved = false, last = e.clientX, land = { to: null, cells: [], fits: false }, away = false, leaves = false;
  // a block can react itself to being pulled off the deck, like the buddies; the others get the scared face once the app has answered
  const tell = on => (leaves = on ? undefined : false, call('leave', { page: page().id, number: from, on }).then(own => { leaves = own && on; if (S.drag) set({ drag: { ...S.drag, leaves } }); }));
  const move = ev => {
    if (!moved && Math.hypot(ev.clientX - start[0], ev.clientY - start[1]) < 6) return;
    moved = true;
    const over = open.find(n => [...nodesOf(n)].some(node => inside(ev, node))) || null;
    if (many) land = landing(shape, grip, over);
    else { const to = over && (cover[over] || over); land = { to, cells: to ? (cover[to] ? keyNumbers().filter(n => cover[n] === to) : [to]) : [], fits: !!to }; }
    const was = away; away = !!from && !inside(ev, document.querySelector('.deck'));
    if (away !== was) tell(away);
    set({ drag: { leaves, field, from, image, side, shape, grip, pieces, plate: from ? S.frame?.backgrounds[from - 1] : side, over: land.cells, fits: land.fits, away, x: ev.clientX + offset[0], y: ev.clientY + offset[1], lean: Math.max(-9, Math.min(9, (ev.clientX - last) * 0.7)) } });
    last = ev.clientX;
  };
  const end = ev => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
    if (!moved) return;
    if (away) tell(false);
    dragged = true; setTimeout(() => { dragged = false; }); // the click that follows a drag is not a click
    const drop = S.drag, over = land.to, hit = ev.type === 'pointerup' && over && over !== from;
    if (away && ev.type === 'pointerup') { // the key drops out of sight, then it is taken off the page
      set({ drag: { ...drop, gone: true } });
      setTimeout(() => { remove(from); set({ drag: null }); }, 210);
      return;
    }
    S.drag = null;
    const before = S.sel, mode = S.mode; // dropping does not choose the key
    if (hit && from && many) shift(from, over); else if (hit && from) swap(from, over); else if (hit) put(over, what);
    if (hit) Object.assign(S, { sel: before === from && from ? over : before, mode: before === from && from ? mode : mode === 'key' && !page().keys[before] ? 'lib' : mode });
    render();
    const to = hit ? over : from;
    if (!to) return;
    setTimeout(() => {
      const b = slotOf(to).getBoundingClientRect(), a = from && slotOf(from).getBoundingClientRect();
      if (!many) fly(to, drop.x - b.left - b.width / 2, drop.y - b.top - b.height / 2, 3, 220);
      if (hit && from && !many) fly(from, b.left - a.left, b.top - a.top, 2, 380);
    });
  };
  addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
}
/** Moves a block over several keys. Keys in its way go, Ctrl+Z brings them back. */
function shift(from, to) {
  let gone = 0;
  edit((_, p) => { const k = p.keys[from]; delete p.keys[from]; p.keys[to] = k; gone = settle(p, to).gone; });
  S.frame = null; // the pictures come again
  Object.assign(S, { sel: to, mode: 'key' });
  roomToast(gone);
}

/** Lets a key arrive from where it was before. */
function fly(number, x, y, z, ms) {
  const node = slotOf(number)?.querySelector('.key'), s = deckScale();
  if (node && !matchMedia('(prefers-reduced-motion: reduce)').matches) node.animate([{ translate: `${x / s}px ${y / s}px`, zIndex: z }, { translate: '0px 0px', zIndex: z }], { duration: ms, easing: 'cubic-bezier(.3,1.25,.5,1)' });
}

function swap(a, b) {
  let gone = 0, wide = shapeOf(codeOfKey(page().keys[a])).cells.length > 1 || shapeOf(codeOfKey(page().keys[b])).cells.length > 1;
  edit((_, p) => {
    const [x, y] = [p.keys[a], p.keys[b]]; delete p.keys[a]; delete p.keys[b]; if (y) p.keys[a] = y; if (x) p.keys[b] = x;
    if (x) { const done = settle(p, b); b = done.number; gone += done.gone; }
    if (y && p.keys[a] === y) gone += settle(p, a).gone;
  });
  roomToast(gone);
  if (wide) S.frame = null; // the pictures come again
  if (S.frame) for (const list of [S.frame.keys, S.frame.backgrounds, S.scene?.images || []]) [list[a - 1], list[b - 1]] = [list[b - 1], list[a - 1]]; // until the app sends new pictures
  Object.assign(S, { sel: b, mode: 'key' });
}
/** A new key for a block. A second buddy gets a look that is still free, and a key that opens a page leads to one. */
function newKey(block) {
  const p = page(), style = S.config.settings.style, k = { block, options: {}, ...(style && style !== 'standard' && !ownBlock(block) && hasStyles(block) && { style }) }, variant = variantOf(codeOf(block));
  if (variant && S.library.find(b => b.id === block)?.group === 'Buddies') {
    const taken = Object.values(p.keys).filter(x => x.block === block).map(x => x.options?.[variant.id] ?? variant.value), left = variant.list.map((_, i) => i).filter(i => !taken.includes(i));
    if (taken.includes(variant.value) && left.length) k.options[variant.id] = left[Math.floor(Math.random() * left.length)];
  }
  if (block === 'page') {
    const to = S.config.pages.find(x => x.id !== p.id && kindOf(x) === 'key') || S.config.pages.find(x => x.id !== p.id) || p;
    k.options.label = to.name; k.press = [{ do: 'page', with: to.id }];
  }
  return k;
}
/** A key with a text that runs an own action. */
const actionKey = id => ({ block: 'icon', options: { label: nameOf(S.config.actions.find(a => a.id === id).code), icon: 'bolt' }, press: [{ do: 'run', with: id }] });
function put(number, what) {
  const made = typeof what === 'function' ? what() : copy(what), shape = shapeOf(codeOfKey(made)), { columns, rows } = kit();
  if (!fitsOn(codeOfKey(made), number)) return toast(t('Das passt nicht auf diesen Platz.'), true);
  if (shape.w > columns || shape.h > rows) return toast(t('Diese Tastengruppe ist zu groß für dein Deck.'), true);
  let gone = 0;
  edit((_, p) => { delete p.keys[number]; p.keys[number] = made; ({ number, gone } = settle(p, number)); });
  set({ sel: number, mode: 'key', tab: t('Optionen') });
  roomToast(gone);
}
/** A block over several keys moves so that it fits on the deck, and the keys under it go. Also a block whose area the key now lies in goes. */
function settle(p, number) {
  if (number >= DIAL) return { number, gone: 0 };
  const k = p.keys[number], shape = shapeOf(codeOfKey(k)), [column, row] = originOf(number, shape), { columns, rows } = kit();
  const dx = Math.max(0, -column) - Math.max(0, column + shape.w - columns), dy = Math.max(0, -row) - Math.max(0, row + shape.h - rows), to = number + dx + columns * dy;
  if (to !== number) { delete p.keys[number]; p.keys[to] = k; number = to; }
  const mine = cellsOf(number, shape);
  let gone = 0;
  for (const n of Object.keys(p.keys).map(Number)) if (n !== number && cellsOf(n, shapeOf(codeOfKey(p.keys[n]))).some(c => mine.includes(c))) { delete p.keys[n]; gone++; }
  return { number, gone };
}
const roomToast = gone => gone && toast(gone === 1 ? t('Eine Taste war im Weg und ist weg.') : t`${gone} Tasten waren im Weg und sind weg.`, true, true);
/** The next free place of the kind that a block is made for. There is only one info bar, so what is on it gets replaced. */
const freeSlot = (after = 0, kind = '') => { const keys = page().keys, all = places().filter(n => placeKind(n) === kind); return kind === 'bar' ? all[0] : all.find(n => n > after && !keys[n]) || all.find(n => !keys[n]); };
const full = kind => toast(kind === 'dial' ? t('Auf dieser Seite ist kein Drehregler mehr frei.') : t('Auf dieser Seite ist keine Taste mehr frei.'), true);
/** Puts a block on the chosen free slot or on the next one. */
function add(block, action) {
  const code = codeOf(action ? 'icon' : block), kind = fieldOf(code), number = S.sel && !key() && fitsOn(code, S.sel) ? S.sel : freeSlot(0, kind);
  number ? put(number, () => action ? actionKey(block) : newKey(block)) : kind ? full(kind) : toast(t('Auf dieser Seite ist kein Platz mehr frei. Zieh die Taste auf den Platz, den sie ersetzen soll.'), true);
}
const copyKey = number => set({ clip: copy(page().keys[number]) });
function duplicate(number) {
  const kind = placeKind(number), to = kind === 'bar' ? 0 : freeSlot(number, kind);
  if (kind !== 'bar') to ? put(to, page().keys[number]) : full(kind);
}

function remove(number) {
  edit((_, p) => { delete p.keys[number]; });
  toast(t('Vom Platz genommen.'), true, true);
  if (S.frame) S.frame.keys[number - 1] = '';
  if (S.scene) S.scene.images[number - 1] = undefined;
  set({ mode: 'lib' });
}

function deck() {
  const keys = page().keys, d = S.drag, marks = !d && ['key', 'lib'].includes(S.mode), cover = coverOf(keys), have = kit(), white = have.color === 'white', [wide, tall] = deckSize();
  return h('div', { class: 'stage', onClick: e => { if (!dragged && S.sel && !e.target.closest('.key, .dial, .plate')) set({ sel: 0, mode: S.mode === 'key' ? 'lib' : S.mode, recording: '' }); } }, h('div', { class: 'deckbox', style: `top: calc(48% - ${noteRoom() / 2}px); width: ${wide}px; height: ${tall}px; margin: ${-tall / 2}px 0 0 ${-wide / 2}px; transform: scale(${deckScale()})` }, h('div', { class: cx('deck', white && 'white', !S.frame && 'waiting') }, h('span', { class: 'brand', 'aria-hidden': 'true' }, h('img', { class: 'mark', alt: '', src: deckIcon(white) }), h('b', {}, 'Decky')), body())));
  function body() {
    if (have.pedal) return h('div', { class: 'pedals' }, keyNumbers().map(n => place(n, 'pedal')));
    const across = `grid-template-columns: repeat(${have.dials}, minmax(0, 1fr))`, touch = touchNumbers();
    return [h('div', { class: 'keys', style: `grid-template-columns: repeat(${have.columns}, minmax(0, 1fr))` }, keyNumbers().map(n => place(n))),
      have.dials > 0 && [h('div', { class: cx('strip', page().strip && 'whole'), style: `${across}; height: ${(wide - 72) / have.dials / 2}px` }, dialNumbers().map(n => place(n, 'field'))), h('div', { class: 'dials', style: across }, dialNumbers().map(knob))],
      (have.bar || touch.length > 0) && h('div', { class: 'neo' }, touch[0] && place(touch[0], 'touch'), have.bar && place(BAR, 'field'), touch[1] && place(touch[1], 'touch'))];
  }
  function knob(n) {
    const k = d?.from === n ? null : keys[n], side = `color-mix(in srgb, ${S.frame?.backgrounds[n - 1] || '#48425e'} 70%, #000)`;
    return h('button', { key: 'knob' + n, class: cx('dial', marks && n === S.sel && 'sel', d?.over?.includes(n) && 'target', keys[n] && 'full'), 'data-knob': n, style: `--turn: ${(n - DIAL) * 47 - 60}deg`, 'aria-label': `${placeName(n)}: ${k ? nameOf(codeOfKey(k)) : t('frei')}`, ...grips(n, n, S.frame?.keys[n - 1], side) }, h('i'));
  }
  /** What the mouse does on a place. a is the first key of the block that lies there. */
  function grips(n, a, image, side) {
    return { onPointerDown: e => grab(e, a, keys[a], image, side, keys[a] ? shapeOf(codeOfKey(keys[a])) : undefined, n), onClick: () => { if (!dragged) set({ sel: a, mode: keys[a] || a >= TOUCH ? 'key' : 'lib', recording: '' }); }, onContextMenu: e => a >= TOUCH ? e.preventDefault() : openContext(e, { number: a }) };
  }
  function place(n, kind) {
    const a = cover[n] || n, k = d?.from === a ? null : keys[a], image = d?.from !== n && S.scene?.images[n - 1] || S.frame?.keys[n - 1], drawn = !k && d?.from !== n && S.scene?.images[n - 1], side = `color-mix(in srgb, ${S.frame?.backgrounds[n - 1] || '#48425e'} 70%, #000)`, sel = marks && a === S.sel ? ' sel' : '', problem = k && n === a && S.frame?.problems[n - 1];
    // a block group lies on one plate with a frame around all of its keys
    const group = !!k && cover[n] !== undefined, shape = group && n === a && shapeOf(codeOfKey(k)), rim = sel ? 4 : 3;
    const plate = shape && h('i', { key: 'plate' + JSON.stringify(shape.cells) + !!sel, class: cx('plate', sel && 'sel'), style: `left: ${-shape.cells[0][0] * 157.2 - rim}px; top: ${-shape.cells[0][1] * 159 - rim}px; width: ${(shape.w - 1) * 157.2 + 139.2 + rim * 2}px; height: ${(shape.h - 1) * 159 + 139 + rim * 2 + (sel ? 12 : 6)}px`,
      html: groupSvg(shape, { pw: 157.2, kx: 139.2, plate: S.frame?.backgrounds[a - 1] || '#48425e', rim: sel ? 'var(--sun)' : undefined, rimWidth: rim, side: sel ? 12 : 6 }) });
    const touch = kind === 'touch', back = kind === 'field' && d?.from !== n && !k && S.frame?.keys[n - 1]; // a picture over the whole strip lies behind the fields
    return h('div', { key: n, class: `slot${kind ? ' ' + kind : ''}${n === BAR ? ' info' : ''}${k || touch ? '' : ' free'}${a !== n ? ' part' : ''}${S.flash?.includes(n) ? ' flash' : ''}${S.building?.page === S.page && S.building.keys.includes(n) ? ' tobuild' : ''}${group ? ' grp' : ''}${sel}${d?.over?.includes(n) ? (d.fits ? ' target' : ' nofit') : ''}`, 'data-slot': n }, plate, h('button', {
      class: `key${k ? ' full' : ''}${drawn ? ' drawn' : ''}${sel}`, style: touch ? `background: ${k?.options?.color || '#8D68F5'}` : `--side: ${side}`, 'aria-label': `${placeName(n)}: ${k ? nameOf(codeOfKey(k)) : touch ? t('Sensortaste') : t('frei')}`, 'aria-pressed': String(!!sel), 'data-tip': problem ? t`Im Code stimmt etwas nicht: ${problem.text}` : undefined,
      ...grips(n, a, image, side), ...touch && { onPointerDown: undefined },
    }, !touch && (k || drawn || back) && image && picture(image), kind === 'pedal' && k && h('b', {}, optionsOf(k).find(o => o.id === 'label')?.value || nameOf(codeOfKey(k))), problem ? h('span', { class: 'spark bad' }, '!') : null));
  }
}

function openContext(e, what) {
  e.preventDefault(); e.stopPropagation();
  const b = e.currentTarget.getBoundingClientRect(), mouse = e.clientX || e.clientY;
  set({ ...(what.number && { sel: what.number, mode: page().keys[what.number] ? 'key' : 'lib' }), menu: false, context: { ...what, x: mouse ? e.clientX : b.left + 20, y: mouse ? e.clientY : b.top + 20 } });
}

function contextMenu() {
  const c = S.context;
  if (!c) return null;
  const item = (name, text, keys, run, more) => h('button', { role: 'menuitem', onClick: () => { set({ context: null }); run(); }, ...more }, icon(name), h('span', {}, text), h('small', {}, keys));
  const items = c.action ? [item('add', t('Auf eine Taste legen'), '', () => add(c.action, true)), item('pen', t('Bearbeiten'), '', () => openAction(c.action)), item('trash', t('Löschen'), '', () => askDrop(c.action, true), { class: 'danger' })]
    : c.block ? [item('add', t('Auf eine Taste legen'), '', () => add(c.block)), item('pen', ownBlock(c.block) ? t('Bearbeiten') : t('Als eigene Kopie bearbeiten'), '', () => openBlock(c.block)), ownBlock(c.block) && item('trash', t('Löschen'), '', () => askDrop(c.block), { class: 'danger' })]
    : page().keys[c.number] ? [item('pen', t('Taste bearbeiten'), '', () => openBlock(page().keys[c.number].block, c.number)), item('copy', t('Kopieren'), t('Strg+C'), () => copyKey(c.number)), item('twice', t('Duplizieren'), t('Strg+D'), () => duplicate(c.number)), item('trash', t('Löschen'), t('Entf'), () => remove(c.number), { class: 'danger' })]
    : [item('paste', t('Einfügen'), t('Strg+V'), () => put(c.number, S.clip), { disabled: !S.clip }), item('add', t('Taste hinzufügen'), '', () => set({ mode: 'lib', sel: c.number }))];
  const close = e => { e.preventDefault(); set({ context: null }); };
  return [h('button', { class: 'shade top', tabindex: '-1', 'aria-label': t('Menü schließen'), onClick: close, onContextMenu: close }), h('div', { class: 'context', role: 'menu', style: `left: ${Math.min(c.x, innerWidth - 236)}px; top: ${Math.min(c.y, innerHeight - 170)}px` }, items)];
}

/** A key that is about to be deleted is scared. */
const SCARED = '<svg viewBox="0 0 140 140"><g fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"><path d="M30 36 Q40 26 52 32 M110 36 Q100 26 88 32" stroke-width="5"/><path d="M44 101 l9 -8 l9 8 l9 -8 l9 8 l9 -8 l8 8"/></g><g fill="#fff"><circle cx="47" cy="60" r="15"/><circle cx="93" cy="60" r="15"/></g><g class="look" fill="#1c1a22"><circle cx="47" cy="60" r="5"/><circle cx="93" cy="60" r="5"/></g><path class="tear" d="M122 40 q8 12 0 16 q-8 -4 0 -16 Z" fill="#6fb7ff"/></svg>';
function ghost() {
  const d = S.drag;
  if (!d) return null;
  const turn = d.gone ? 'translateY(90px) rotate(14deg) scale(.5)' : `rotateX(9deg) rotate(${d.lean}deg) scale(${deckScale() * (d.away ? 0.9 : 1.06)})`;
  const many = d.shape?.cells.length > 1, [gx, gy] = d.grip || [0, 0];
  const body = many ? h('div', { class: 'many', style: `transform: ${turn}` }, h('i', { class: 'plate', style: `left: ${-gx * 157 - 73}px; top: ${-gy * 159 - 73}px; width: ${(d.shape.w - 1) * 157 + 146}px; height: ${(d.shape.h - 1) * 159 + 155}px`,
      html: groupSvg(d.shape, { kx: 140, ky: 140, plate: d.away ? '#6a6380' : d.plate || '#48425e', pieces: d.away ? null : d.pieces, whole: d.away ? null : d.pieces ? null : d.image }) }), h('span', { class: 'face', style: 'left: -70px; top: -70px', html: SCARED }))
    : h('div', { class: d.field && 'afield', style: d.field ? `width: ${FIELDS[d.field][0]}px; height: ${FIELDS[d.field][1]}px; left: ${-FIELDS[d.field][0] / 2}px; top: ${-FIELDS[d.field][1] / 2}px; transform: ${turn}` : `transform: ${turn}` }, (d.leaves || d.image) && picture(d.leaves && S.frame?.keys[d.from - 1] || d.image), !d.leaves && h('span', { class: 'face', html: SCARED }));
  return h('div', { class: `ghost${d.away && (many || d.leaves === false) ? ' away' : ''}${d.gone ? ' gone' : ''}`, style: `left: ${d.x}px; top: ${d.y}px; --side: ${d.side}`, 'aria-hidden': 'true' }, body, d.away && !d.gone && h('p', { class: d.y > innerHeight - 190 ? 'above' : '', style: many ? (d.y > innerHeight - 190 ? `top: ${-124 - gy * 159 * deckScale() * 0.9}px` : `top: ${88 + (d.shape.h - 1 - gy) * 159 * deckScale() * 0.9}px`) : undefined }, icon('trash'), t('Loslassen zum Löschen')));
}

// ---- Pages

const KINDS = { home: ['home', t('Standardseite'), t('Erscheint, wenn nichts anderes dran ist.')], key: ['tap', t('Keine Aktion'), t('Erscheint nicht von selbst, nur wenn du sie öffnest')],
  app: ['app', t('Wenn ein Programm läuft'), t('Zum Beispiel ein Spiel')], situation: ['game', t('Wenn eine Situation zutrifft'), t('Zum Beispiel beim Spielen oder bei Musik')], idle: ['moon', t('Als Bildschirmschoner'), t('Wenn du eine Weile nichts machst.')],
  locked: ['lock', t('Wenn der PC gesperrt ist'), t('Tasten lösen dann nichts aus')], asleep: ['moon', t('Wenn der PC schläft'), t('Bleibt stehen, solange das Deck Strom hat')],
  off: ['power', t('Wenn der PC herunterfährt'), t('Bleibt stehen, solange das Deck Strom hat.')],
  quit: ['power', t('Wenn die App beendet wird'), t('Bleibt stehen, bis die App wieder startet.')] };
const kindOf = p => p.id === 'default' ? 'home' : p.when.locked ? 'locked' : p.when.idle != null ? 'idle' : S.config.settings.asleep === 'page:' + p.id ? 'asleep' : S.config.settings.off === 'page:' + p.id ? 'off' : S.config.settings.quit === 'page:' + p.id ? 'quit' : p.when.situations?.length || S.whenMode[p.id] === 'situation' ? 'situation' : p.when.focused.length || p.when.running.length || S.whenMode[p.id] ? 'app' : 'key';
/** The behaviours only one page can have. One page may have several of them, such as screensaver and lock. */
const ONLY = ['idle', 'locked', 'asleep', 'off', 'quit'];
const holds = (p, kind, c = S.config) => kind === 'idle' ? p.when.idle != null : kind === 'locked' ? !!p.when.locked : kind === 'asleep' ? c.settings.asleep === 'page:' + p.id : kind === 'off' ? c.settings.off === 'page:' + p.id : kind === 'quit' ? c.settings.quit === 'page:' + p.id : false;
/** Gives a behaviour to one page, or to none, and takes it from every other page. */
function assign(c, kind, id) {
  const before = c.pages.find(o => o.when.idle != null)?.when.idle;
  for (const o of c.pages) { if (kind === 'idle') delete o.when.idle; if (kind === 'locked') o.when.locked = false; }
  const p = id && c.pages.find(o => o.id === id);
  if (p) { p.when.focused = []; p.when.running = []; p.when.situations = []; delete S.whenMode[p.id]; }
  if (kind === 'idle' && p) p.when.idle = before ?? 10;
  if (kind === 'locked' && p) { p.when.locked = true; c.settings.locked = 'page'; }
  if (kind === 'asleep') c.settings.asleep = p ? 'page:' + p.id : 'same';
  if (kind === 'off') c.settings.off = p ? 'page:' + p.id : 'logo';
  if (kind === 'quit') c.settings.quit = p ? 'page:' + p.id : 'logo';
}
/** Makes a page the standard page: it takes the id "default", the old one gets a new id. Keys that opened the page open it still. */
function makeHome(id) {
  const fresh = 'page' + Date.now();
  edit(c => {
    const old = c.pages.find(p => p.id === 'default'), next = c.pages.find(p => p.id === id);
    old.id = fresh; next.id = 'default'; next.when = never();
    const swap = x => x === id ? 'default' : x === 'default' ? fresh : x;
    for (const k of c.pages.flatMap(p => Object.values(p.keys))) for (const when of WHENS) for (const s of k[when] || []) if (s.do === 'page' && !s.with.startsWith('@')) s.with = swap(s.with);
    for (const name of ['asleep', 'off', 'quit']) if (c.settings[name]?.startsWith('page:')) c.settings[name] = 'page:' + swap(c.settings[name].slice(5));
  });
  show('default');
}
/** Moves a page in the list, which is also the order of "next page". */
const movePage = (from, to) => edit(c => { const [p] = c.pages.splice(from, 1); c.pages.splice(to, 0, p); });
/** Sorting the page list with the mouse: the row hangs on the pointer and the others slide aside while it moves. */
const sortPages = (e, from) => sortRows(e, from, movePage);
const names = list => list.map(a => a.replace(/\.exe$/i, '')).join(', ');
const whenText = p => ({ home: () => t('Standardseite'), asleep: () => t('Wenn der PC schläft'), off: () => t('Wenn der PC herunterfährt'), quit: () => t('Wenn die App beendet wird'), key: () => t('Keine Aktion'), locked: () => S.config.settings.locked === 'page' ? t('Bei gesperrtem PC') : t('Ausgeschaltet'), idle: () => p.when.off ? t('Bildschirmschoner, gerade aus') : p.when.idle === 1 ? t('Nach einer Minute Pause') : t`Nach ${p.when.idle} Minuten Pause`,
  situation: () => p.when.situations?.length ? t`Wenn ${p.when.situations.map(situationName).join(', ')} zutrifft` : t('Noch keine Situation gewählt'),
  app: () => p.when.focused.length ? t`Für ${names(p.when.focused)}` : p.when.running.length ? t`Solange ${names(p.when.running)} läuft` : t('Noch kein Programm gewählt') })[kindOf(p)]();
const matches = (name, find) => name.toLowerCase().includes(find.trim().toLowerCase());
const never = () => ({ locked: false, focused: [], running: [], situations: [], off: false });

/** With manage the page settings open for the new page, else the deck shows it at once. */
function addPage(from, manage = true) {
  const id = 'page' + Date.now(), names = new Set(S.config.pages.map(p => p.name));
  let name = from?.name || t('Neue Seite');
  for (let n = 2; names.has(name); n++) name = `${from?.name || t('Neue Seite')} ${n}`;
  // the dials and what lies around them stay the same at first, the keys are new
  const kept = Object.fromEntries(Object.entries(page().keys).filter(([n]) => n >= DIAL));
  edit(c => { c.pages.push({ keys: copy(kept), strip: page().strip, ...from, name, id, when: never() }); });
  show(id);
  if (manage) set({ pages: true });
  else toast(t`Seite „${name}“ angelegt.`, true);
}
function deletePage(id) {
  edit(c => {
    c.pages = c.pages.filter(p => p.id !== id);
    const stays = s => !(s.do === 'page' && s.with === id);
    for (const when of WHENS) { // keys that led there
      for (const k of c.pages.flatMap(p => Object.values(p.keys))) if (k[when]) k[when] = k[when].filter(stays);
      for (const b of c.blocks) { const steps = read(b.code)?.[when]; if (steps && !steps.every(stays)) b.code = setSteps(b.code, when, steps.filter(stays)); }
    }
  });
  show('default');
  toast(t('Seite gelöscht.'), true, true);
}

function pageMenu() {
  const many = S.config.pages.length > 7, found = S.config.pages.filter(p => matches(p.name, S.pageFind));
  return [h('button', { class: 'shade', 'aria-label': t('Seitenmenü schließen'), onClick: () => set({ menu: false }) }), h('div', { class: 'menu' },
    many && h('input', { class: 'find', value: S.pageFind, placeholder: t('Seite suchen'), 'aria-label': t('Seite suchen'), onInput: e => set({ pageFind: e.target.value }) }),
    h('div', { class: 'scroll', style: 'min-height: 0' }, found.map(p => h('button', { class: 'row' + (p.id === S.page ? ' on' : ''), 'data-at': 'page:' + p.id, onClick: () => show(p.id) }, h('span', { class: 'ic' }, icon(KINDS[kindOf(p)][0])), h('span', {}, h('strong', { class: 'cut' }, p.name), h('span', { class: 'small quiet cut', style: 'display: block' }, whenText(p)))))),
    h('div', { class: 'menuend' }, button([icon('add'), t('Neue Seite')], () => addPage(undefined, false), 'wide main'), button([icon('pen'), t('Seiten verwalten')], () => set({ pages: true, menu: false }), 'wide soft')))];
}

/** A question to confirm a step, in the look of the app. */
const askBox = () => h('div', { class: 'scrim', key: 'ask', style: 'z-index: 70', onClick: e => { if (e.target === e.currentTarget) set({ ask: null }); } },
  h('div', { class: 'askbox', role: 'alertdialog', 'aria-labelledby': 'asktitle2' }, h('h2', { id: 'asktitle2' }, S.ask.title), h('p', {}, S.ask.text), S.ask.list?.length > 0 && h('ul', { class: 'asklist' }, S.ask.list.map(([name, count]) => h('li', {}, h('span', { class: 'cut' }, name), h('strong', {}, count)))),
    h('div', { class: 'askrow' }, button(t('Abbrechen'), () => set({ ask: null }), 'pill'), button(S.ask.ok, () => { const run = S.ask.run; set({ ask: null }); run(); }, S.ask.danger ? 'pill sure' : 'pill main'))));
/** The window for all pages: the list on the left, the open page on the right. */
function pagesBox() {
  const close = () => set({ pages: false });
  return h('div', { class: 'scrim', onPointerDown: e => { if (e.target === e.currentTarget) close(); } }, h('div', { class: 'pagesbox', role: 'dialog', 'aria-label': t('Seiten verwalten') },
    h('div', { class: 'head' }, h('h1', {}, t('Seiten verwalten')), iconButton('close', t('Schließen'), close, 'x')),
    h('div', { class: 'pagesgrid' },
      h('div', { class: 'pagelist' }, h('div', { class: 'scroll' }, S.config.pages.map((p, i) => h('button', {
        key: p.id, class: cx('row', p.id === S.page && 'on'), 'aria-label': p.name, onClick: () => show(p.id), onPointerDown: e => sortPages(e, i),
      }, h('span', { class: 'ic' }, icon(KINDS[kindOf(p)][0])), h('span', {}, h('strong', { class: 'cut' }, p.name), h('span', { class: 'small quiet cut', style: 'display: block' }, whenText(p))), h('span', { class: 'handle', html: ICONS.grip, 'data-tip': t('Ziehen zum Sortieren') })))),
        button([icon('add'), t('Neue Seite')], () => addPage(), 'wide main')),
      h('div', { class: 'pageedit', key: 'edit ' + S.page }, pagePanel()))));
}
/** The behaviours in two groups: those any number of pages can have, and those only one page has. */
function kindGroups(p, kind, choose, more, when) {
  const holder = id => S.config.pages.find(o => o.id !== p.id && (ONLY.includes(id) ? holds(o, id) : kindOf(o) === id));
  const isOn = id => ONLY.includes(id) ? holds(p, id) : id === kind;
  const pick = id => { if (id === kind && !ONLY.includes(id)) return; if (kind === 'home') toast(t('Das ist deine Standardseite. Mach zuerst eine andere Seite zur Standardseite, dann kannst du hier etwas anderes wählen.'), true); else choose(id); };
  const only = ['home', 'idle', 'locked', 'asleep', 'off', 'quit'];
  const item = id => { const [image, name, text] = KINDS[id], other = only.includes(id) && holder(id), extra = isOn(id) && (id === kind ? more : id === 'idle' ? idleFields : null)?.(p, when);
    const go = () => other && !isOn(id) && kind !== 'home' ? set({ ask: { title: t`„${name}“ übernehmen?`, text: t`Das hat gerade die Seite „${other.name}“. Wenn du weitermachst, wechselt es zu „${p.name}“.`, ok: t('Übernehmen'), run: () => pick(id) } }) : pick(id);
    return [choice(image, name, text, go, { on: isOn(id), badge: other && other.name }), extra && [extra].flat().some(Boolean) && h('div', { class: 'sub' }, extra)]; };
  return h('div', { class: 'group' }, h('strong', {}, t('Seitenverhalten')),
    h('div', { class: cx('kinds', kind === 'home' && 'locked') }, h('h4', { class: 'kindhead' }, t('Für beliebig viele Seiten')), ['key', 'situation', 'app'].map(item),
      h('h4', { class: 'kindhead' }, t('Nur für eine Seite')), only.map(item)));
}
function pagePanel() {
  const p = page(), kind = kindOf(p), change = (part, tag) => edit((_, x) => Object.assign(x, part), tag), when = (part, tag) => change({ when: { ...p.when, ...part } }, tag);
  const choose = to => {
    if (to === 'home') return makeHome(p.id);
    // a page may have several of the behaviours that only one page has: a click adds one, a second click takes it away again
    if (ONLY.includes(to)) return edit(c => {
      const mine = c.pages.find(x => x.id === p.id), off = holds(mine, to, c);
      assign(c, to, off ? null : p.id);
      if (!off && !mine.scene && !Object.keys(mine.keys).length) mine.scene = SCENE_FOR[to];
    });
    S.whenMode[p.id] = to === 'app' ? 'running' : to === 'situation' ? 'situation' : '';
    edit(c => { for (const k of ONLY) if (holds(c.pages.find(x => x.id === p.id), k, c)) assign(c, k, null); c.pages.find(x => x.id === p.id).when = never(); });
  };
  const more = { idle: idleFields, app: appFields, situation: pageSituations }[kind], scene = sceneKind(p.scene);
  return h('div', { class: 'body scroll' },
    textField('Name', p.name, name => change({ name }, 'page name'), { maxlength: 30 }),
    kindGroups(p, kind, choose, more, when),
    (ONLY.includes(kind) || p.scene) && h('div', { class: 'group' }, pickField(t('Hintergrund'), scene, [['keys', t('Nur meine Tasten')], ['camp', t('Decky beim Camping')], ['castle', t('Decky bewacht die Burg')], ['bed', t('Decky schläft')], ['plug', t('Decky zieht am Stecker')], ['waves', t('Wellen mit Uhrzeit')], ['clock', t('Große Uhrzeit')], ['black', t('Schwarz')], ['picture', t('Eigenes Bild')], ...(scene === 'own' ? [['own', t('Eigene Animation')]] : [])],
      v => v !== 'own' && change({ scene: v === 'keys' ? undefined : v === 'picture' ? pictureScene(S.images[0] || '') : SCENES[v], by: undefined, at: undefined })),
      scene === 'picture' && pictures(/image\('((?:[^'\\]|\\.)*)'/.exec(p.scene)?.[1], name => change({ scene: pictureScene(name) }), false), scene !== 'keys' && h('p', { class: 'quiet small' }, t('Tasten, die du dazulegst, liegen darüber.'))),
    kit().dials > 0 && h('div', { class: 'group' }, pickField(t('Touch-Streifen'), p.strip ? 'one' : 'each', [['each', t('Ein Feld je Drehregler')], ['one', t('Ein Bild über alles')]], v => change({ strip: v === 'one' ? S.images[0] || 'example.png' : undefined })),
      p.strip && pictures(p.strip, name => change({ strip: name }), false), p.strip && h('p', { class: 'quiet small' }, t('Drehst du an einem Regler, zeigt sein Feld kurz den Wert.'))),
    h('div', { class: 'two' }, button([icon('twice'), t('Duplizieren')], () => addPage({ ...copy(p), name: t`${p.name} Kopie` }), 'wide soft'),
      kind !== 'home' && button([icon('trash'), t('Löschen')], () => deletePage(p.id), 'wide danger')));
}
const idleFields = (p, when) => [switchField(t('Eingeschaltet'), !p.when.off, on => when({ off: !on })), !p.when.off && rangeField(t('Startet nach'), p.when.idle, 1, 60, idle => when({ idle }, 'idle'), ' min'), h('p', { class: 'quiet small' }, t('Im Vollbild, zum Beispiel im Spiel, startet er nicht. Der erste Tastendruck weckt das Deck nur auf.'))];
/** The situations that bring a page up. */
function pageSituations(p, when) {
  if (!S.situations) loadSituations();
  const chosen = p.when.situations || [], free = (S.situations || []).filter(s => !chosen.includes(s.id));
  return [chosen.length > 0 && h('div', { class: 'chips' }, chosen.map(id => h('span', { class: 'chip tag' }, situationName(id),
      h('button', { class: 'tagx', 'aria-label': t`${situationName(id)} entfernen`, 'data-tip': t`${situationName(id)} entfernen`, onClick: () => when({ situations: chosen.filter(x => x !== id) }) }, icon('remove'))))),
    searchField(chosen.length ? t('Noch eine Situation') : t('Situation'), '', [['', t('Auswählen …')], ...free.map(s => [s.id, s.name])], id => id && when({ situations: [...chosen, id] }), { 'data-create': t('Neue Situation anlegen'), onCreate: e => openSituation(null, null, false, e.detail) }),
    h('p', { class: 'quiet small' }, t('Die Seite erscheint, solange eine davon zutrifft, und geht danach von selbst wieder. Situationen verwaltest du in den Einstellungen.'))];
}
/** The other page that already comes up for this program, if any. */
const usedAt = (name, self = S.page) => { const n = name.toLowerCase().replace(/\.exe$/, ''); return S.config.pages.find(o => o.id !== self && [...o.when.running, ...o.when.focused].some(a => a.toLowerCase().replace(/\.exe$/, '') === n)); };
function appFields(p, when) {
  const mode = p.when.focused.length ? 'focused' : p.when.running.length ? 'running' : S.whenMode[p.id], apps = p.when[mode];
  const addApp = name => { name = name.trim(); const at = usedAt(name, p.id); if (at) { toast(t`${name} gehört schon zur Seite „${at.name}“. Ein Programm kann nur eine Seite haben.`, true); return; } if (name && !apps.some(a => a.toLowerCase() === name.toLowerCase())) when({ [mode]: [...apps, name] }); set({ appFind: '' }); };
  const iconOf = name => S.apps.find(a => a.name.toLowerCase() === name.toLowerCase() || a.name.toLowerCase() === name.toLowerCase() + '.exe')?.icon;
  return [pickField(t('Genauer'), mode, [['running', t('Solange es läuft')], ['focused', t('Nur wenn ich es gerade benutze')]], to => { S.whenMode[p.id] = to; when({ focused: [], running: [], [to]: apps }); }),
    apps.length > 0 && h('div', { class: 'chips' }, apps.map(a => h('span', { class: 'chip tag' }, iconOf(a) && h('img', { class: 'appicon', src: iconOf(a), alt: '' }), a,
      h('button', { class: 'tagx', 'aria-label': t`${a} entfernen`, 'data-tip': t`${a} entfernen`, onClick: () => when({ [mode]: apps.filter(x => x !== a) }) }, icon('remove'))))),
    appPicker(apps, addApp)];
}
/** The suggestions float above everything, under the field or above it when there is no room below. */
function placeAppMenu() {
  const menu = document.querySelector('.appmenu'), field = document.querySelector('.appfind input');
  if (!menu || !field) return;
  const r = field.getBoundingClientRect(), below = innerHeight - r.bottom - 12, above = r.top - 12, up = below < 200 && above > below;
  Object.assign(menu.style, { left: `${r.left}px`, width: `${r.width}px`, top: up ? '' : `${r.bottom + 4}px`, bottom: up ? `${innerHeight - r.top + 4}px` : '', maxHeight: `${Math.min(320, up ? above : below)}px` });
}
addEventListener('scroll', () => placeAppMenu(), true);
addEventListener('resize', () => placeAppMenu());
/** A field to type a program into, with the running programs as suggestions. */
function appPicker(taken, add) {
  const find = (S.appFind || '').trim().toLowerCase(), free = S.apps.filter(a => !taken.some(x => x.toLowerCase() === a.name.toLowerCase()));
  const shown = free.filter(a => a.name.toLowerCase().includes(find)).map(a => ({ ...a, at: usedAt(a.name) })), exact = shown.some(a => a.name.toLowerCase() === find || a.name.toLowerCase() === find + '.exe');
  const name = find && !/\.exe$/.test(find) ? S.appFind.trim() + '.exe' : (S.appFind || '').trim();
  if (S.appOpen) requestAnimationFrame(placeAppMenu);
  return h('div', { class: 'field appfind' }, t('Programm hinzufügen'), h('input', {
    value: S.appFind || '', placeholder: t('Programm suchen oder Namen eingeben'), spellcheck: 'false', 'aria-label': t('Programm hinzufügen'),
    onFocus: () => { loadApps(); set({ appOpen: true }); }, onBlur: () => setTimeout(() => set({ appOpen: false }), 150),
    onInput: e => set({ appFind: e.target.value, appOpen: true }),
    onKeyDown: e => { if (e.key === 'Enter') { e.preventDefault(); add(shown[0] && find ? shown[0].name : name); } if (e.key === 'Escape') set({ appOpen: false }); },
  }), S.appOpen && h('div', { class: 'appmenu' },
    shown.map(a => h('button', { class: 'pick-item', disabled: !!a.at, onPointerDown: e => e.preventDefault(), onClick: () => add(a.name) }, a.icon ? h('img', { class: 'appicon', src: a.icon, alt: '' }) : h('span', { class: 'appicon' }), h('span', { class: 'cut', style: 'flex: 1' }, a.name), a.at && h('small', { class: 'quiet' }, t`bei „${a.at.name}“`))),
    find && !exact && h('button', { class: 'pick-item add', onPointerDown: e => e.preventDefault(), onClick: () => add(name) }, icon('add'), t`„${name}“ hinzufügen`),
    !shown.length && !find && h('p', { class: 'quiet small', style: 'padding: 8px 12px' }, t('Gerade läuft nichts weiter. Tipp einen Namen ein.'))));
}

// ---- Panel: catalog of blocks

/** Whether the deck has a place for a block. A pedal shows nothing, so it only takes what does something. */
function usable(b) {
  const have = kit(), field = b.action ? '' : fieldOf(b.code);
  if (field) return field === 'dial' ? have.dials > 0 : have.bar;
  const made = have.pedal && !b.action && read(b.code);
  return !made || WHENS.slice(0, 3).some(when => made[when]?.length !== 0);
}
function catalog() {
  const find = S.find.trim(), all = t('Alle'), open = S.allSensors || !!find, hidden = S.library.filter(b => b.more && !b.hidden).length;
  const none = t('Ohne Kategorie'), early = ([id]) => ['Drehregler', 'Infoleiste'].includes(id), shelves = groups().map(g => [...g, blocksIn(g[0])]).filter(([,, all]) => !all.length || all.some(usable)).sort((a, b) => early(b) - early(a));
  const list = [['', none, blocksIn('')], ...shelves].flatMap(([, name, all]) => all.map(b => ({ ...b, category: name, section: name }))).filter(b => (open || !b.more) && usable(b));
  const categories = [all, ...list.some(b => b.category === none) ? [none] : [], ...shelves.map(([, name]) => name)], shown = list.filter(b => find ? matches(`${b.name} ${b.section}`, find) : S.category === all || b.category === S.category);
  const sections = [...new Set(shown.map(b => b.section))];
  const cell = b => {
    const s = b.action ? shot('tile ' + b.id, codeOf('icon'), { key: actionKey(b.id), size: 90 }) : shot('tile ' + b.id, b.own ? b.code : codeOf(b.id), { size: 120 });
    const shape = b.action ? undefined : shapeOf(b.code), many = shape?.cells.length > 1, field = !b.action && fieldOf(b.code);
    return h('div', { key: b.id, class: 'cell' },
      h('button', { class: cx('tile', field === 'bar' ? 'info' : field, many && 'many', !many && !s.image && 'waiting'), 'aria-label': b.name, onPointerDown: e => grab(e, null, () => b.action ? actionKey(b.id) : newKey(b.id), s.image, s.background, shape), onClick: () => { if (!dragged) add(b.id, b.action); }, onContextMenu: e => openContext(e, b.action ? { action: b.id } : { block: b.id }) }, many ? shapePicture(shape, null, s.image, s.background) : s.image && picture(s.image)), spark(b),
      iconButton('pen', b.own ? t('Bearbeiten') : t('Als eigene Kopie bearbeiten'), () => b.action ? openAction(b.id) : openBlock(b.id), 'editit'), h('span', { class: 'name' }, b.name));
  };
  return [h('div', { class: 'finder' }, h('input', { id: 'find', class: 'find', value: S.find, placeholder: t('Taste suchen'), 'aria-label': t('Taste suchen'), onInput: e => set({ find: e.target.value }) }),
    !find && h('div', { class: 'cats' }, h('div', { class: 'chips' }, categories.map(c => h('button', { class: cx('chip', c === S.category && 'on'), 'aria-pressed': String(c === S.category), onClick: () => set({ category: c }) }, c))), h('button', { class: 'chip', 'aria-label': t('Kategorien verwalten'), 'data-tip': t('Kategorien verwalten'), onClick: openCategories }, icon('pen')))),
  h('div', { class: 'body scroll', key: S.category }, !shown.length && h('p', { class: 'quiet' }, !find ? t('Hier ist noch keine Taste. Über den Stift bei den Kategorien kannst du Tasten hierher ziehen.') : t('Dazu gibt es keine Taste.')),
    [all, 'PC'].includes(S.category) && !find && helperHint(),
    sections.map(name => h('section', { key: name }, h('h3', {}, name), h('div', { class: cx('tiles', shown.filter(b => b.section === name).every(b => fieldOf(b.code)) && 'fields') }, shown.filter(b => b.section === name).map(cell)))),
    !find && [all, 'PC'].includes(S.category) && hidden > 0 && button(S.allSensors ? t('Weniger Messwerte zeigen') : t`${hidden} weitere Messwerte zeigen`, () => set({ allSensors: !S.allSensors }))),
  h('div', { class: 'foot' }, button([icon('add'), t('Eigene Taste')], () => openBlock(null), 'wide main'))];
}

// ---- Panel: one key. It only has options and actions, everything else is part of its block.

function keyPanel() {
  const k = key(), code = codeOfKey(k), own = ownBlock(k.block), problem = S.frame?.problems[S.sel - 1], made = read(code), kind = placeKind(S.sel), actions = S.tab === t('Aktion') && kind !== 'bar'; // nothing can be pressed on the info bar
  const changed = kind === 'touch' ? page().keys[S.sel] : actions ? WHENS.some(when => k[when]) : Object.keys(k.options || {}).length || k.every;
  return [h('div', { class: 'keyhead' }, h('div', { class: cx('thumb', kind === 'bar' ? 'info' : kind, shapeOf(code).cells.length > 1 && 'many'), style: kind === 'touch' ? `background: ${optionsOf(k)[0]?.value}` : undefined }, kind === 'touch' ? null : shapeOf(code).cells.length > 1 ? shapePicture(shapeOf(code), cellsOf(S.sel, shapeOf(code)).map((n, i) => ({ x: shapeOf(code).cells[i][0], y: shapeOf(code).cells[i][1], image: S.scene?.images[n - 1] || S.frame?.keys[n - 1] }))) : picture(S.frame?.keys[S.sel - 1] || S.scene?.images[S.sel - 1])), h('div', { style: 'min-width: 0' }, h('h2', {}, nameOf(code)),
    h('p', { class: 'small quiet' }, [shapeOf(code).cells.length > 1 && t`Tastengruppe aus ${shapeOf(code).cells.length} Feldern · `, own ? t('Eigene Taste') : t('Eingebaut')])), kind !== 'touch' && iconButton('pen', own ? t('Taste bearbeiten') : t('Als eigene Kopie bearbeiten'), () => openBlock(k.block, S.sel), 'round soft')),
  kind !== 'bar' && h('div', { class: 'tabs' }, [t('Optionen'), t('Aktion')].map(name => h('button', { class: S.tab === name ? 'on' : '', 'aria-pressed': String(S.tab === name), onClick: () => set({ tab: name, recording: '' }) }, name))),
  h('div', { class: 'body scroll', key: S.tab + S.page + S.sel }, problem && h('p', { class: 'error small', role: 'alert' }, t`Im Code stimmt etwas nicht: ${problem.text}`),
    made ? actions ? actionFields(k, made, keyIO(k), kind) : [!own && hasStyles(k.block) && stylePicker(t('Design'), k, k.style || 'standard', id => editKey(x => { if (id === 'standard') delete x.style; else x.style = id; })), hotkeyField(k), optionFields(k), (made.reads || made.senses) && h('div', { class: 'group', key: 'every' }, everyField(t('Neuer Wert alle'), k.every, v => editKey(x => { if (v) x.every = v; else delete x.every; }, 'every'), made.every),
)] : [h('p', {}, t('Der Code ist gerade nicht lesbar, wahrscheinlich fehlt eine Klammer oder ein Anführungszeichen.')), toCode()],
    !!changed && button(t('Auf Standard zurücksetzen'), () => kind === 'touch' ? edit((_, p) => { delete p.keys[S.sel]; }) : editKey(x => { if (actions) for (const when of WHENS) delete x[when]; else x.options = {}, delete x.every; }))),
  kind !== 'touch' && h('div', { class: 'foot' }, button([icon('copy'), t('Kopieren')], () => { copyKey(S.sel); toast(t('Kopiert. Mit Strg+V oder Rechtsklick auf eine freie Taste einfügen.'), true); }), kind !== 'bar' && button([icon('twice'), t('Duplizieren')], () => duplicate(S.sel)), button([icon('trash'), t('Löschen')], () => remove(S.sel), 'wide danger'))];
}
/** A key that presses a shortcut has it among its options too. It is the one of its action. */
function hotkeyField(k) {
  const steps = stepsOf(k, 'press'), step = steps?.length === 1 && ['discord', 'keys'].includes(steps[0].do) && steps[0];
  return step && h('div', { class: 'group', key: 'hotkey' }, stepInput(step, 'option hotkey', v => editKey(x => { x.press = [{ ...step, with: v }]; }, 'press'), changed => editKey(x => { x.press = [changed]; }, 'press')));
}
const toCode = () => button([icon('code'), t('Im Code ansehen')], () => openBlock(key().block, S.sel, 'code'));

/** One end of a scale: a number, or "auto", where the key learns its lowest and highest value by itself. */
const learned = {};
function scaleField(k, x, save) {
  const auto = x.value === 'auto', place = { page: page().id, number: S.sel, text: k.block }, id = `${place.page}/${place.number}/${k.block}`;
  if (auto && (!learned[id] || Date.now() - learned[id].at > 2000)) { learned[id] = { at: Date.now(), range: learned[id]?.range }; call('learned', place).then(range => { learned[id] = { at: Date.now(), range }; render(); }); }
  const range = learned[id]?.range, show = n => numberText(Math.round(n * 10) / 10), fallback = read(codeOfKey(k)).options.find(o => o.id === x.id)?.value;
  return h('div', { class: 'group scale' }, h('div', { class: 'scalehead' }, h('strong', {}, x.label),
      h('button', { class: cx('chip', auto && 'on'), 'aria-pressed': String(auto), onClick: () => save(auto ? (typeof fallback === 'number' ? fallback : x.id === 'max' ? 100 : 0) : 'auto') }, t('Automatisch'))),
    auto && x.id === 'min' && optionsOf(k).find(o => o.id === 'max')?.value === 'auto' ? null : auto ? h('div', { class: 'learned' }, h('p', { class: 'quiet small' }, range ? t`Bisher gesehen: ${show(range[0])} bis ${show(range[1])}.` : t('Die Taste merkt sich ab jetzt den kleinsten und größten Wert, den sie sieht.')),
        range && h('button', { class: 'link', onClick: async () => { await call('learnedForget', place); learned[id] = null; toast(t('Die Taste lernt ab jetzt neu.'), true); render(); } }, t('Neu lernen')))
      : numberField('', x.value, save, true));
}
const usualStyle = () => S.config.settings.style || 'standard';
function optionFields(k) {
  const code = codeOfKey(k), all = optionsOf(k), save = (x, value) => editKey(k => {
    k.options = { ...k.options, [x.id]: value };
    if (JSON.stringify(read(code).options.find(o => o.id === x.id).value) === JSON.stringify(value)) delete k.options[x.id]; // as in the block
  }, x.id);
  const special = {
    variant: x => h('div', { class: 'group' }, h('strong', {}, x.label), h('div', { class: 'variants' }, x.list.map((name, i) => h('button', { class: i === x.value ? 'on' : '', 'aria-pressed': String(i === x.value), 'aria-label': name, onClick: () => save(x, i) }, picture(shot(`look ${x.id} ${i}`, code, { key: { block: k.block, options: { ...k.options, [x.id]: i } }, size: 128 }).image), h('span', {}, name))))),
    measure: x => measureField(x.label, x.value, id => measure(k, x, id)),
    number: x => ['min', 'max'].includes(x.id) ? scaleField(k, x, v => save(x, v)) : numberField(x.label, x.value, v => save(x, v), true),
  };
  // a color with the name of one of the looks belongs to that look
  // options named after a switch, such as days_xmas after days, belong to it
  const over = x => all.find(y => y.kind === 'check' && x.id.startsWith(y.id + '_')), list = all.filter(x => over(x)?.value !== false).filter(x => x.kind !== 'color' || !all.some(v => v.kind === 'variant' && v.list.includes(x.label) && v.list[v.value] !== x.label));
  return list.length ? list.map(x => { const field = optionField(x, v => save(x, v), special); return over(x) ? h('div', { class: 'under' }, field) : field; }) : !hotkeyField(k) && h('p', { class: 'quiet' }, t('Diese Taste hat keine Optionen. Beim Bearbeiten kannst du welche anlegen.'));
}
/** Another sensor also brings its name and unit, unless they were changed. */
function measure(k, x, id) {
  const before = sensorOf(x.value), after = sensorOf(id), unit = optionsOf(k).find(o => o.id === 'unit');
  editKey(k => {
    const kind = sensorKind(id);
    if (k.block === 'sensor:' + sensorKind(x.value) && kind !== sensorKind(x.value) && S.library.some(b => b.id === 'sensor:' + kind)) {
      k.block = 'sensor:' + kind;
      for (const name of [x.id, 'unit', 'min', 'max', 'warn']) delete k.options?.[name]; // they belong to the old one
    } else k.options = { ...k.options, [x.id]: id, ...(unit && before && after && unit.value === before.unit && { unit: after.unit }) };
  });
}

/** Where the steps of a key live: on the key on the deck, or in the code of the block for every key. */
const keyIO = k => ({ key: k, steps: when => stepsOf(k, when), save: (when, list, tag) => editKey(x => { x[when] = list; }, tag), id: when => S.page + S.sel + when, place: when => ({ page: page().id, number: S.sel, when }) });
export const blockIO = () => ({ key: null, steps: when => when === 'tap' ? read(now())?.tap : read(now())?.[when] ?? [], save: (when, list, tag) => setCode(setSteps(now(), when, list || []), tag), id: when => 'block ' + when, place: () => null,
  assign: (when, at) => (code, step) => setSteps(code, when, at === undefined ? [step] : (read(code)?.[when] || []).map((s, i) => i === at ? step : s)) });
export function actionFields(k, made, io = keyIO(k), kind = fieldOf(now())) {
  const waits = io.steps('hold')?.length !== 0, doubles = io.steps('double')?.length !== 0, discord = io.steps('press')?.some(s => s.do === 'discord');
  return [k && h('div', { class: 'acthead' }, h('button', { class: 'link', onClick: () => set({ mode: 'prefs', section: 'actions', sel: 0 }) }, icon('gear'), t('Alle Aktionen verwalten'))), made.touches && h('p', { class: 'quiet small' }, t`${made.name} reagiert immer selbst, wenn du drückst. Dazu kann die Taste noch etwas auslösen.`),
    kind === 'dial' && [actionGroup(io, 'left', t('Nach links drehen')), actionGroup(io, 'right', t('Nach rechts drehen'))],
    kind === 'bar' ? null : [actionGroup(io, 'press', t('Kurz drücken')), actionGroup(io, 'hold', t('Lange drücken')), actionGroup(io, 'double', t('Doppelt drücken'))], kind === 'dial' && actionGroup(io, 'tap', t('Feld antippen')),
    (waits || doubles) && h('p', { class: 'quiet small' }, doubles ? t('Weil die Taste auch auf doppeltes Drücken achtet, reagiert kurzes Drücken einen Moment später.') : t('Kurzes Drücken wirkt beim Loslassen.')),
    discord && h('p', { class: 'quiet small' }, waits || doubles ? t('Mit langem oder doppeltem Drücken lässt sich die Anzeige nicht mehr durch Halten korrigieren.') : t('Stimmt die Anzeige nicht mit Discord überein, halte die Taste eine Sekunde gedrückt.'))];
}

function actionGroup(io, when, title) {
  const k = io.key, steps = io.steps(when), id = io.id(when), flow = steps?.length > 1; // several steps on a key itself come from earlier versions or the code
  const save = (list, tag) => io.save(when, list, tag), replace = (i, part, tag) => save(steps.map((s, j) => j === i ? { ...s, ...part } : s), tag && when + i);
  const alike = when === 'tap' && steps === undefined; // a tap does the same as a press until it has its own action
  const list = actionList(), steering = actionList(true), place = io.place(when);
  const choose = value => { if (value === 'press') return io.save(when, undefined); if (value !== 'code' && value !== 'flow') save(value === 'none' ? [] : [stepFor(value)]); };
  const make = (at, more) => openAction(null, place && { ...place, at }, null, !!S.edit, { assign: io.assign?.(when, at), ...more });
  const fresh = at => ({ 'data-create': t('Neue Aktion anlegen'), onCreate: e => make(at, { name: e.detail }) });
  return h('div', { class: 'group' }, searchField(title, alike ? 'press' : !steps ? 'code' : flow ? 'flow' : steps.length ? actionOf(steps[0]).id : 'none', [...when === 'tap' ? [['press', t('Dasselbe wie Drücken')]] : [], ...alike ? [] : !steps ? [['code', t('Im Code der Taste')]] : flow ? [['flow', t`${steps.length} Schritte nacheinander`]] : [], ['none', t('Nichts')], ...list], choose, fresh()), !steps && !alike && toCode(),
    steps && !flow && steps.length > 0 && stepInput(steps[0], id + 0, (v, tag) => {
      const old = steps[0], pageName = value => S.config.pages.find(p => p.id === value)?.name, text = k && optionsOf(k).find(o => o.id === 'text');
      if (k && old.do === 'page' && text && pageName(v) && (text.value === pageName(old.with) || k.block === 'page')) editKey(x => { x[when] = [{ ...old, with: v }]; x.options = { ...x.options, text: pageName(v) }; }); // the key shows the name of its page
      else replace(0, { with: v }, tag);
    }, (step, tag) => save([step], when + tag)),
    flow && [steps.map((s, i) => h('div', { class: 'step' }, h('div', {}, h('b', {}, i + 1), h('select', { 'aria-label': t`Schritt ${i + 1}`, value: actionOf(s).id, 'data-search': true, ...fresh(i), onChange: e => save(steps.map((s, j) => j === i ? stepFor(e.target.value) : s)) }, options(steering)), h('button', { class: 'x del', 'data-tip': t('Schritt löschen'), 'aria-label': t`Schritt ${i + 1} löschen`, onClick: () => save(steps.filter((_, j) => j !== i)) }, icon('remove'))),
      stepInput(s, id + i, (v, tag) => replace(i, { with: v }, tag), (step, tag) => save(steps.map((s, j) => j === i ? step : s), when + i + tag)))), button([icon('play'), t('Als eigene Aktion speichern')], () => make(undefined, { steps }), 'wide soft')]);
}

// ---- Panel: settings

const SECTIONS = { user: ['user', t('Über dich'), t('Name, Geburtstag und Standort')], app: ['app', 'App', t('Aussehen, Sprache, Uhrzeit, Start und Updates')], deck: ['tap', 'Deck', t('Welches Deck, Helligkeit, Farbe, Gerätedaten')], actions: ['play', t('Aktionen'), t('Eigene Abläufe, die Tasten beim Drücken auslösen')], situations: ['game', t('Situationen'), t('Was gerade am PC los ist, zum Beispiel Spiel oder Musik')], helper: ['gear', t('Helfer'), t('Zusatz-Tool, das Temperaturen, Lüfter und Leistung ausliest')], ai: ['spark', t('KI'), t('Anbieter, Schlüssel, Modell und MCP-Server')] };
const flag = (id, parts) => `<svg viewBox="0 0 30 20" width="24" height="16" aria-hidden="true"><clipPath id="fl-${id}"><rect width="30" height="20" rx="3"/></clipPath><g clip-path="url(#fl-${id})">${parts.map(([fill, d]) => `<path fill="${fill}" d="${d}"/>`).join('')}</g></svg>`;
const ALL = 'M0 0H30V20H0Z', rows = colors => colors.map((c, i) => [c, `M0 ${i * 20 / 3}H30V20H0Z`]), columns = colors => colors.map((c, i) => [c, `M${i * 10} 0H30V20H${i * 10}Z`]);
const cross = (color, w) => [color, `M${11 - w / 2} 0h${w}v${10 - w / 2}H30v${w}H${11 + w / 2}V20h${-w}V${10 + w / 2}H0v${-w}H${11 - w / 2}Z`];
const FLAGS = Object.fromEntries(Object.entries({
  da: [['#c8102e', ALL], cross('#fff', 3)], de: rows(['#000', '#dd0000', '#ffce00']), en: [['#fff', ALL], ['#b22234', [0, 2, 4, 6, 8, 10, 12].map(i => `M0 ${i * 20 / 13}H30v${20 / 13}H0Z`).join('')], ['#3c3b6e', 'M0 0H13V10.77H0Z']],
  es: [['#aa151b', ALL], ['#f1bf00', 'M0 5H30V15H0Z']], fr: columns(['#0055a4', '#fff', '#ef4135']), it: columns(['#009246', '#fff', '#ce2b37']), nl: rows(['#ae1c28', '#fff', '#21468b']),
  no: [['#ba0c2f', ALL], cross('#fff', 6), cross('#00205b', 3)], fi: [['#fff', ALL], cross('#002f6c', 5.4)], sv: [['#006aa7', ALL], cross('#fecc02', 4)], zh: [['#ee1c25', ALL], ['#ffde00', 'M7 2.500l1.200 3.200 3.400.200-2.600 2.200.900 3.300-2.900-1.900-2.900 1.900.900-3.300-2.600-2.200 3.400-.200Z']],
}).map(([id, parts]) => [id, flag(id, parts)]));
/** All actions in their groups. Own ones can be opened, deleted and sorted, a built-in one is the start of an own one. */
function actionsFields() {
  const uses = id => S.config.pages.flatMap(p => Object.values(p.keys)).filter(k => WHENS.some(w => k[w]?.some(x => x.do === 'run' && x.with === id))).length;
  const move = (list, from, to) => edit(c => { const ids = list.map(a => a.id), [x] = ids.splice(from, 1); ids.splice(to, 0, x); const places = c.actions.flatMap((a, i) => ids.includes(a.id) ? [i] : []), all = [...c.actions]; places.forEach((p, i) => { c.actions[p] = all.find(a => a.id === ids[i]); }); }, 'sort actions');
  const ownRow = list => (a, i) => { const n = uses(a.id);
    return h('div', { key: a.id, class: 'row actrow', onPointerDown: e => { if (!e.target.closest('button')) sortRows(e, i, (from, to) => move(list, from, to)); } },
      h('span', { class: 'ic', html: ICONS.play }), h('button', { class: 'rowmain', 'data-at': 'action:' + a.id, onClick: () => openAction(a.id) }, h('strong', { class: 'cut' }, nameOf(a.code)), h('span', { class: 'small quiet cut', style: 'display: block' }, !n ? t('Auf keiner Taste') : n === 1 ? t('Auf 1 Taste') : t`Auf ${n} Tasten`)),
      iconButton('pen', t('Bearbeiten'), () => openAction(a.id), 'x'), iconButton('trash', t('Löschen'), () => askDrop(a.id, true), 'x del'), h('span', { class: 'handle', html: ICONS.grip, 'data-tip': t('Ziehen zum Sortieren') })); };
  const shippedRow = a => h('button', { key: a.id, class: 'row actrow shipped', 'data-tip': t('Als eigene Aktion anpassen'), onClick: () => openAction(null, null, null, false, { name: a.name, steps: [stepFor(a.id)] }) }, h('span', { class: 'cut' }, a.name), icon('copy'));
  const isOwn = id => S.config.actionCategories?.some(c => c.id === id), rename = (id, name) => edit(c => { c.actionCategories.find(x => x.id === id).name = name; }, 'actions ' + id);
  const drop = id => edit(c => { c.actionCategories = c.actionCategories.filter(x => x.id !== id); for (const a of c.actions) if (a.category === id) delete a.category; });
  const part = ([id, name]) => { const own = actionsIn(id), shipped = shippedIn(id);
    if (!id && !own.length) return null;
    return h('div', { class: 'group', key: 'group ' + id }, isOwn(id) ? h('div', { class: 'grouphead' }, h('input', { 'aria-label': t('Name der Kategorie'), maxlength: 30, value: name, onInput: e => { if (e.target.value.trim()) rename(id, e.target.value); } }), iconButton('trash', t('Kategorie löschen, ihre Aktionen bleiben'), () => drop(id), 'x del')) : h('h3', { class: 'grouphead' }, name),
      own.length > 0 && h('div', { class: 'sortlist' }, own.map(ownRow(own))), shipped.length > 0 && h('div', {}, shipped.map(shippedRow)), !own.length && !shipped.length && h('p', { class: 'quiet small' }, t('Noch leer. Die Kategorie wählst du oben im Editor einer Aktion.'))); };
  return [button([icon('add'), t('Neue Aktion')], () => openAction(null), 'wide main'), button([icon('add'), t('Neue Kategorie')], () => addActionCategory(), 'wide soft'), [['', t('Eigene Aktionen')], ...actionGroups()].map(part)];
}
/** Which deck the editor works on, and what the app knows about it. */
function deckFields(s, save) {
  const decks = (S.decks || []).filter(x => !x.simulated || x.serial === S.chosen), d = decks.find(x => x.serial === S.chosen);
  const date = at => `${dateText(new Date(at))} ${timeText(new Date(at))}`;
  const choose = serial => savedFirst(() => call('deck', { text: serial }));
  const row = x => choice('tap', x.model, x.plugged ? t('Angeschlossen') : t`Nicht angeschlossen, zuletzt ${date(x.lastSeen)}`, () => { if (x.serial !== S.chosen) choose(x.serial); }, { on: x.serial === S.chosen, badge: x.main ? t('Hauptdeck') : undefined });
  const facts = d && [[t('Modell'), d.model], [t('Seriennummer'), d.serial], [t('Firmware'), d.firmware || t('wird beim nächsten Anstecken gelesen')], [t('Tasten'), d.pedal ? d.columns : `${d.columns} × ${d.rows} (${d.columns * d.rows})`], ...d.dials ? [[t('Drehregler'), d.dials]] : [],
    [t('Status'), d.plugged ? t('Angeschlossen per USB') : t('Nicht angeschlossen')], [t('Zuerst gesehen'), date(d.firstSeen)], [t('Zuletzt gesehen'), d.plugged ? t('Gerade eben') : date(d.lastSeen)]];
  return [h('div', { class: 'group' }, h('strong', {}, t('Deine Decks')), decks.length ? h('div', { class: 'kinds' }, decks.map(row)) : h('p', { class: 'quiet' }, t('Noch kein Stream Deck gefunden. Steck eins per USB an, die App erkennt es von selbst.'))),
    d && !d.plugged && h('p', { class: 'note' }, t('Dieses Deck ist gerade nicht angeschlossen. Du kannst es trotzdem einrichten, die Änderungen kommen drauf, sobald du es wieder ansteckst.')),
    !kit().pedal && rangeField(t('Helligkeit'), s.brightness ?? 100, 5, 100, save('brightness'), s.brightness === undefined ? t(' % (nicht eingestellt)') : ' %'),
    d?.dials > 0 && switchField(t('Wischen wechselt die Seite'), s.swipe !== false, save('swipe')),
    d && h('div', { class: 'field' }, t('Farbe des Decks in der App'), h('div', { class: 'seg' }, [['black', t('Schwarz')], ['white', t('Weiß')]].map(([color, name]) =>
      h('button', { class: cx('lang', d.color === color && 'on'), 'aria-pressed': String(d.color === color), onClick: () => call('deckColor', { text: d.serial, code: color }) }, h('span', { class: 'swatch ' + color }), name)))),
    behaviourFields(),
    d && h('div', { class: 'group' }, h('strong', {}, t('Gerätedaten')), h('dl', { class: 'facts' }, facts.map(([name, value]) => [h('dt', {}, name), h('dd', {}, value)]))),
    d && !d.plugged && !d.main && button([icon('trash'), t('Deck vergessen')], () => call('deckForget', { text: d.serial }), 'wide danger')];
}
/** The same behaviours as in the page settings: each one goes to one page or none, and one page may have several. */
function behaviourFields() {
  const pages = S.config.pages.filter(p => p.id !== 'default'), none = t('Keine Seite');
  return h('div', { class: 'group' }, h('strong', {}, t('Seitenverhalten')), h('p', { class: 'quiet small' }, t('Welche Seite das Deck in diesen Fällen zeigt.')),
    ONLY.map(kind => searchField(KINDS[kind][1], pages.find(p => holds(p, kind))?.id || '', [['', none], ...pages.map(p => [p.id, p.name])], id => edit(c => assign(c, kind, id || null), 'behaviour ' + kind))));
}
/** Everything in one file, to keep it safe or to take it to another PC. */
const backupButtons = () => h('div', { class: 'foot' },
  button([icon('saveTo'), t('Exportieren')], async () => { if (await call('export')) toast(t('Sicherung gespeichert. API-Schlüssel und MCP-Zugang sind nicht dabei.'), false); }, 'wide main'),
  button([icon('loadFrom'), t('Importieren')], () => set({ ask: { title: t('Sicherung importieren?'), text: t('Alles, was jetzt in der App ist, wird durch die Sicherung ersetzt. Der bisherige Stand bleibt als config.yaml.before-import im Ordner .deckapp liegen.'), ok: t('Importieren'), run: async () => {
    const failed = await call('import');
    if (failed) toast(failed, false); else if (failed === '') { forgetHistory(); toast(t('Sicherung importiert.'), false); }
  } } }), 'wide main'));
/** The search also finds a language by its name in the language of the app and in English. */
const languagePicker = s => { const called = [locale, 'en'].map(l => new Intl.DisplayNames(l, { type: 'language' }));
  return h('label', { class: 'field' }, t('Sprache'), h('span', { class: 'flagged' }, h('span', { class: 'flag', html: FLAGS[s.language] }),
    h('select', { value: s.language, 'data-search': true, onChange: e => { const id = e.target.value; if (id !== s.language) setting(x => { x.language = id; }).then(restart); } },
      Object.entries(LANGUAGES).map(([id, name]) => h('option', { value: id, 'data-image': FLAGS[id], 'data-more': called.map(c => c.of(id)).join(' ') }, name))))); };
/** The sensor helper: whether it is there and runs, and buttons to install, update, start, stop and remove it. */
/** Installed and current version, the button to update, and what is new: the same for the app and the helper. */
const versionFields = (installed, current, action, changes, proof) => [h('h3', { class: 'subhead' }, t('Version')),
  h('dl', { class: 'facts' }, [[t('Installierte Version'), installed], [t('Aktuelle Version'), current], ...(proof ? [[t('Herkunft'), proof]] : [])].flatMap(([name, value]) => [h('dt', {}, name), h('dd', {}, value)])), action,
  changes?.length > 0 && [h('h3', { class: 'subhead' }, t('Was ist neu?')), changes.map(c => h('div', { class: 'changes', key: c.version }, h('strong', {}, t`Version ${c.version}`), c.items.length ? h('ul', {}, c.items.map(i => h('li', {}, i))) : h('p', { class: 'quiet small' }, t('Zu dieser Version gibt es keine Liste.'))))]];
/** Whether the app could check that GitHub built the update from the code, see UpdateProof.cs. */
const proofOf = a => a.proof === 'good' ? t('Verifiziert') : a.proof === 'bad' ? t('Prüfung fehlgeschlagen') : t('Noch nicht geprüft');
const appVersion = () => {
  const a = S.app || {};
  return [versionFields(a.installed || '–', a.latest || (a.problem ? '–' : a.installed) || '–',
    a.update && a.proof === 'good' ? button([icon('loadFrom'), t`Auf Version ${a.latest} aktualisieren`], updateApp, 'wide main') : button([icon('redo'), S.checking ? t('Suche …') : t('Nach Updates suchen')], checkUpdates, 'wide soft', { disabled: !!S.checking }), a.update && a.changes, a.update && proofOf(a)),
    a.update && a.page && h('p', { class: 'small' }, h('button', { class: 'link', onClick: () => call('appPage', { text: a.page }) }, t('Release-Seite auf GitHub'))),
    a.update && a.proof === 'bad' && h('p', { class: 'quiet small' }, t('GitHub bestätigt nicht, dass dieses Update aus dem Quellcode von Decky gebaut wurde. Decky installiert es deshalb nicht.')),
    h('p', { class: 'quiet small' }, t('Freie Software, ohne Gewähr. © 2026 veniplex, AGPLv3'), ' ', h('button', { class: 'link', onClick: () => call('appPage', { text: 'https://github.com/veniplex/decky' }) }, t('Quellcode'))),
    a.removable && button([icon('trash'), t('Decky deinstallieren')], () => call('uninstall'), 'wide danger')];
};
/** The app and the helper together: the helper is part of the app. */
async function checkUpdates() {
  set({ checking: true });
  try {
    const [app, helper] = await Promise.all([call('app', { on: true }), call('helper')]);
    set({ app, helper });
    const found = [app?.update && 'Decky', helper?.update && t('Sensor-Helfer')].filter(Boolean);
    if (!found.length) toast(app?.source && app?.problem ? t('Gerade konnte ich nicht nach Updates suchen. Versuch es später noch mal.') : t('Alles ist aktuell.'), true);
  } catch { toast(t('Gerade konnte ich nicht nach Updates suchen. Versuch es später noch mal.'), true); }
  set({ checking: false });
}
/** Loads the setup, checks it and starts it. The window of the setup does the rest and looks the same. */
async function updateApp() {
  if (S.dirty && !S.live) return set({ ask: { title: t('Noch nicht gespeichert'), text: t('Das Update beendet Decky. Speichere vorher deine Änderungen.'), ok: t('Speichern'), run: async () => { await save(); if (!S.dirty) updateApp(); } } });
  set({ updating: { step: 'load' } });
  const failed = await call('update').catch(() => t('Das Update konnte nicht geladen werden. Versuch es später noch mal.'));
  set({ updating: null });
  if (failed) toast(failed);
}
function updateBox() {
  const { step, done, total } = S.updating, mb = n => Math.round(n / 1e6), loads = step === 'load';
  return h('div', { class: 'scrim', key: 'updating', style: 'z-index: 70' }, h('div', { class: 'askbox updating', role: 'dialog', 'aria-labelledby': 'updatetitle' }, buddy('read'),
    h('h2', { id: 'updatetitle' }, t('Decky aktualisieren')), h('p', {}, t`Version ${S.app.installed} → ${S.app.latest}`),
    h('ul', { class: 'steps', role: 'status' }, h('li', { class: loads ? 'now' : 'done' }, total ? t`Herunterladen, ${mb(done)} von ${mb(total)} MB` : t('Herunterladen')), h('li', { class: loads ? '' : 'now' }, t('Herkunft prüfen'))),
    h('div', { class: cx('track', !(loads && total) && 'runs') }, h('i', { style: loads && total ? `width: ${done / total * 100}%` : '' })),
    button(t('Abbrechen'), () => call('updateStop'), 'pill')));
}
call('app').then(app => set({ app })).catch(() => {});
setInterval(() => call('app').then(app => set({ app })).catch(() => {}), 30 * 60 * 1000);

async function runHelper(what) {
  set({ helperBusy: what });
  const failed = await call('helperDo', { text: what });
  set({ helperBusy: '', helper: await call('helper') });
  if (failed) toast(failed);
}
/** Updates in one place under the deck, so they are seen wherever one works. */
function updatesBar() {
  const x = S.helper, a = S.app, list = [a?.update && { id: 'app', name: 'Decky', from: a.installed, to: a.latest, run: a.proof === 'good' && updateApp, proof: proofOf(a), bad: a.proof === 'bad', more: () => set({ mode: 'prefs', section: 'app', sel: 0 }) }, x?.update && { id: 'helper', name: t('Sensor-Helfer'), from: x.installed, to: x.shipped, run: () => runHelper('install'), busy: S.helperBusy === 'install' && t('Läuft …'), more: () => set({ mode: 'prefs', section: 'helper', sel: 0 }) }].filter(Boolean);
  const warn = controlWarning();
  if (!list.length && !warn) return null;
  return h('div', { class: 'updates', key: 'updates' }, warn, list.map(u => h('div', { class: cx('update', u.bad && 'alarm'), key: u.id }, h('i', { class: 'ic', html: ICONS.loadFrom }), h('span', { class: 'text' }, h('strong', {}, t`Update für ${u.name} verfügbar`), h('small', {}, t`Version ${u.from} → ${u.to}`, u.proof && ` · ${u.proof}`)),
    button(t('Was ist neu?'), u.more, 'pill'), u.run && button(u.busy ? [h('span', { class: 'spinner' }), u.busy] : t('Aktualisieren'), u.run, 'pill main', { disabled: !!S.helperBusy }))));
}
/** When the app does not drive the deck, it says so, because then the deck does not show what is built here. */
function controlWarning() {
  const c = S.control;
  if (!c || c === 'ok') return null;
  const [title, text] = c === 'elgato' ? [t('Die Elgato-Software hat gerade das Deck'), t('Solange sie läuft, zeigt dein Deck nicht, was du hier baust. Beende sie, dann übernimmt die App von selbst.')]
    : c === 'busy' ? [t('Ein anderes Programm benutzt das Deck'), t('Schließe es, dann übernimmt die App von selbst.')]
    : !S.decks?.length || S.dev?.fresh ? [t('Noch kein Stream Deck erkannt'), t('Steck eins per USB an, die App erkennt es von selbst. Bis dahin kannst du hier schon alles einrichten.')]
    : [isLate() ? t('Deine Änderungen warten auf dein Deck') : t`${S.decks.find(d => d.serial === S.chosen)?.model || 'Stream Deck'} ist nicht angeschlossen`,
      isLate() ? t('Sie sind gespeichert und kommen drauf, sobald du es wieder ansteckst.') : S.live ? t('Du kannst hier weiterbauen. Die Änderungen kommen drauf, sobald du es wieder ansteckst.') : t('Du kannst hier weiterbauen. Was du speicherst, kommt drauf, sobald du es wieder ansteckst.')];
  return h('div', { class: cx('update', 'alarm', c === 'none' && 'calm'), key: 'control', role: 'alert' }, h('i', { class: 'ic', html: ICONS.tap }), h('span', { class: 'text' }, h('strong', {}, title), h('small', {}, text)),
    c === 'elgato' && button(S.stopping ? [h('span', { class: 'spinner' }), t('Beendet …')] : t('Elgato beenden'), async () => { set({ stopping: true }); await call('stopElgato'); setTimeout(() => set({ stopping: false }), 3000); }, 'pill main', { disabled: !!S.stopping }));
}
setInterval(async () => controlIs(S.dev?.control || await call('control').catch(() => null)), 1500);
function helperFields() {
  const x = S.helper || {}, busy = S.helperBusy, run = runHelper;
  const state = !x.installed ? [t('Nicht installiert'), 'off'] : x.running ? [x.update ? t('Läuft, Update verfügbar') : t('Läuft'), x.update ? 'warn' : 'ok'] : [t('Gestoppt'), 'off'];
  const go = (image, text, what, kind) => button([busy === what ? h('span', { class: 'spinner' }) : icon(image), text], () => run(what), kind, { disabled: !!busy });
  return [
    h('div', { class: 'helper' }, h('span', { class: cx('dot', state[1]) }), h('div', {}, h('strong', {}, t('Sensor-Helfer')), h('small', { class: 'quiet' }, state[0]))),
    h('p', { class: 'quiet small' }, t('Der Helfer gehört zur App. Er liest Temperaturen, Lüfter, Takt und Leistung, wofür Windows Administratorrechte verlangt.')),
    x.driver === false && h('div', { class: 'hint' }, h('i', { class: 'ic', html: ICONS.graph }), h('span', { class: 'text' }, t('Für Werte von Prozessor und Mainboard braucht der Helfer den Treiber PawnIO.')), button(t('Ansehen'), () => call('appPage', { text: 'https://pawnio.eu/' }), 'pill main')),
    x.installed && h('div', { class: 'grid2' }, x.running ? go('power', t('Stoppen'), 'stop') : go('play', t('Starten'), 'start'), go('undo', t('Neu starten'), 'restart')),
    x.installed && button([busy === 'remove' ? h('span', { class: 'spinner' }) : icon('trash'), t('Deinstallieren')], () => set({ ask: { title: t('Sensor-Helfer deinstallieren?'), text: t('Tasten mit Temperaturen, Lüftern und Leistung zeigen dann nichts mehr an.'), ok: t('Deinstallieren'), danger: true, run: () => run('remove') } }), 'wide danger', { disabled: !!busy }),
    versionFields(x.installed || t('keine'), x.shipped || '–', !x.installed ? go('add', t('Installieren'), 'install', 'wide main') : x.update && go('loadFrom', t`Auf Version ${x.shipped} aktualisieren`, 'install', 'wide main'), (x.update || !x.installed) && x.changes),
  ];
}
/** Shown in the catalog while hardware values are missing. */
const helperHint = () => {
  const x = S.helper;
  if (!x || x.running) return null; // updates are shown under the deck
  const text = !x.installed ? t('Für Temperaturen, Lüfter und Leistung braucht die App ihren Sensor-Helfer.') : t('Der Sensor-Helfer läuft gerade nicht.');
  return h('div', { class: 'hint helperhint', key: 'helperhint' }, h('i', { class: 'ic', html: ICONS.graph }), h('span', { class: 'text' }, text), button(!x.installed ? t('Installieren') : t('Ansehen'), () => set({ mode: 'prefs', section: 'helper' }), 'pill main'));
};

/** Who the user is: all of it can stay empty. */
/** Name and birthday may stay empty; each can be cleared again. */
const OPTIONAL = () => h('span', { class: 'quiet optional' }, ` ${t('(optional)')}`);
function userFields(s, save) {
  return [h('div', { class: 'field' }, h('span', {}, t('Dein Name'), OPTIONAL()), h('div', { class: 'cleared' },
      h('input', { value: s.name ?? '', maxlength: 40, placeholder: t('So nennt dich Decky'), spellcheck: 'false', 'aria-label': t('Dein Name'), onChange: e => save('name')(e.target.value.trim() || undefined), onKeyDown: e => { if (e.key === 'Enter') e.target.blur(); } }),
      s.name && iconButton('trash', t('Löschen'), () => save('name')(undefined), 'round small'))),
    h('div', { class: 'group' }, dateField('birthday', h('span', {}, t('Geburtstag'), OPTIONAL()), s.birthday?.length === 10 ? s.birthday : '', save('birthday')), h('p', { class: 'quiet small' }, t('An diesem Tag feiern die Buddies mit dir.'))),
    placeField({ id: 'place', label: t('Standort'), value: s.place }, v => save('place')(v || undefined)), h('p', { class: 'quiet small' }, t('Gilt für alle Tasten mit einem Ort, solange du dort keinen anderen einträgst.'))];
}
let zones = null;
/** Every time zone by its city, with the hours to UTC now. */
function zoneList() {
  return zones ??= Intl.supportedValuesOf('timeZone').map(id => [id, `${id.split('/').at(-1).replaceAll('_', ' ')} (${new Intl.DateTimeFormat('en-US', { timeZone: id, timeZoneName: 'shortOffset' }).formatToParts().find(p => p.type === 'timeZoneName').value.replace('GMT', 'UTC')})`]).sort((a, b) => a[1].localeCompare(b[1]));
}
function clockFields(s, save) {
  const now = new Date(), own = S.clock || {}, system = x => `${t('System')} (${x})`, name = id => zoneList().find(z => z[0] === id)?.[1] || id;
  return [searchField(t('Zeitzone'), s.zone || '', [['', system(name(own.zone).replace(' (', ', ').replace(')', ''))], ...zoneList()], v => save('zone')(v || undefined)),
    pickField(t('Uhrzeit anzeigen'), s.hours || 'system', [['system', system(timeText(now, own.time))], ['24', t`24 Stunden (${timeText(now, 'HH:mm')})`], ['12', t`12 Stunden (${timeText(now, 'h:mm tt')})`]], save('hours')),
    pickField(t('Datum anzeigen'), s.dates || 'system', [['system', system(dateText(now, own.date))], ...['dd.MM.yyyy', 'dd/MM/yyyy', 'MM/dd/yyyy', 'yyyy-MM-dd'].map(p => [p, dateText(now, p)])], save('dates'))];
}

function prefsPanel() {
  const s = S.config.settings, save = name => value => setting(x => { x[name] = value; });
  if (!S.section) return [h('div', { class: 'body scroll' }, h('div', { class: 'kinds' }, Object.entries(SECTIONS).map(([id, [image, name, text]]) => choice(image, name, text, () => set({ section: id }), { more: 'next', at: 'section:' + id })))), backupButtons()];
  return h('div', { class: 'body scroll', key: S.section }, {
    user: () => userFields(s, save),
    app: () => [pickField(t('Aussehen'), s.theme, [['system', t('System')], ['light', t('Hell')], ['dark', t('Dunkel')]], save('theme')), iconPicker(s.icon, save('icon')), stylePicker(t('Design für Standardtasten'), { block: 'cpu', options: {} }, usualStyle(), save('style')), languagePicker(s), clockFields(s, save), switchField(t('Mit Windows starten'), S.autostart, async on => set({ autostart: await call('autostart', { on }) })),
      switchField(t('Beim Schließen im Hintergrund weiterlaufen'), s.hideOnClose ?? true, save('hideOnClose')), h('p', { class: 'quiet small' }, t('Ein Doppelklick auf das Symbol unten rechts öffnet das Fenster wieder.')), button(t('Tutorial starten'), tourStart), appVersion()],
    deck: () => deckFields(s, save),
    actions: actionsFields,
    situations: situationFields,
    helper: helperFields,
    developer: () => S.dev.fields(),
    ai: () => [aiFields(), h('h3', { class: 'subhead' }, t('MCP-Server')), mcpFields()],
  }[S.section]());
}

// ---- Everything together

/** Builds from the code have a page more in the settings, which the setup does not have. */
async function develop(models) {
  S.dev = { models };
  const page = await import('./developer.js');
  S.dev.fields = page.fields;
  SECTIONS.developer = page.section;
  set({});
}

setView(() => {
  welcomeCheck();
  track();
  showKnob();
  const toasts = S.error && !S.besides && !(S.undoable && S.edit) && h('div', { class: 'toast' + (S.hint ? ' hint' : '') + (S.undoable ? ' undoable' : ''), role: 'alert', key: 'toast' }, h('span', {}, S.error), S.undoable && h('button', { class: 'undoit', onClick: () => { undo(); set({ error: '', undoable: false }); } }, icon('undo'), t('Rückgängig')));
  if (S.edit) return [S.edit.situation ? situationEditor() : S.edit.action ? actionEditor() : blockEditor(), S.categories && categoriesBox(), S.ask && askBox(), S.updating && updateBox(), usageBox('app'), toasts, welcomeBox()];
  if (S.mode === 'key' && !key()) S.mode = 'lib';
  const p = page(), section = S.mode === 'prefs' && S.section;
  return [h('main', { key: 'deck' }, h('div', { class: 'bar' },
    h('button', { class: 'pill pages', 'aria-expanded': String(S.menu), onClick: () => set({ menu: !S.menu, pageFind: '' }) }, h('span', {}, h('strong', { class: 'cut' }, p.name), h('small', { class: 'cut' }, whenText(p))), icon('down')),
    h('div', { class: 'space' }), iconButton('undo', t('Rückgängig (Strg+Z)'), undo, 'round', { disabled: !canUndo() }), iconButton('redo', t('Wiederholen (Strg+Y)'), redo, 'round', { disabled: !canRedo() }),
    saveGroup()), S.menu && pageMenu(), deck(), updatesBar()),
  h('aside', { key: 'side' }, sizer('side', -1, 'left: 0'), S.mode === 'page' || section ? h('div', { class: 'head' }, iconButton('back', t('Zurück'), () => set(section ? { section: '' } : { mode: 'lib' }), 'x'), h('h1', {}, S.mode === 'page' ? t('Seite bearbeiten') : SECTIONS[section][1]))
    : S.mode === 'key' ? h('div', { class: 'head' }, iconButton('back', t('Zurück zum Katalog'), () => set({ mode: 'lib', sel: 0, recording: '' }), 'x'), h('h1', {}, placeName(S.sel)))
    : S.mode === 'prefs' && h('div', { class: 'head' }, iconButton('back', t('Zurück zum Katalog'), () => set({ mode: 'lib' }), 'x'), h('h1', {}, t('Einstellungen'))),
  { lib: catalog, key: keyPanel, page: pagePanel, prefs: prefsPanel }[S.mode]()),
  S.pages && pagesBox(), S.categories && categoriesBox(), S.ask && askBox(), S.updating && updateBox(), usageBox('app'), contextMenu(), ghost(), closingBox(), toasts, welcomeBox()];
});
// the guide of the first start shows the same fields as the settings
welcomeParts({
  language: languagePicker,
  look: (s, save) => [pickField(t('Aussehen'), s.theme, [['system', t('System')], ['light', t('Hell')], ['dark', t('Dunkel')]], save('theme')), iconPicker(s.icon, save('icon'))],
  you: (s, save) => userFields(s, save).slice(0, 2),
  place: (s, save) => [...userFields(s, save).slice(2), clockFields(s, save)[0]],
  clock: (s, save) => clockFields(s, save).slice(1),
  ai: () => aiFields(true),
  talk: () => speechFields(),
});

// ---- The window's own title bar, so the editor does not sit in a plain Windows frame

function titleBar() {
  const bar = document.getElementById('titlebar'), line = d => `<svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1" aria-hidden="true">${d}</svg>`;
  const buttons = [['min', t('Minimieren'), line('<path d="M0 5.5 H10"/>')], ['max', t('Maximieren'), line('<rect x=".5" y=".5" width="9" height="9"/>') + line('<path d="M2.5 .5 H9.5 V7.5 M.5 2.5 H7.5 V9.5 H.5 Z"/>')], ['close', t('Schließen'), line('<path d="M0 0 L10 10 M10 0 L0 10"/>')]];
  bar.innerHTML = `<span class="appname"><img class="mark" id="appicon" alt="" src="icon-color.png">Decky<em>Beta</em><small></small></span><span class="winbtns">${buttons.map(([id, name, image]) => `<button class="win ${id}" data-win="${id}" aria-label="${name}" data-tip="${name}">${image}</button>`).join('')}</span>`;
  bar.insertAdjacentHTML('beforeend', ['left', '', 'right'].map(edge => `<i class="edge ${edge}" data-edge="${edge}"></i>`).join(''));
  bar.querySelectorAll('[data-win]').forEach(b => b.addEventListener('click', () => call('window', { text: b.dataset.win })));
  bar.querySelectorAll('[data-edge]').forEach(b => b.addEventListener('pointerdown', e => { e.preventDefault(); call('window', { text: 'edge' + b.dataset.edge }); }));
}
titleBar();
let tabbed = 0; // when the window comes back to the front, the browser puts the focus on the first button of the page, which nobody asked for
addEventListener('keydown', e => { if (e.key === 'Tab') tabbed = Date.now(); }, true);
document.getElementById('titlebar').addEventListener('focusin', e => { if (Date.now() - tabbed > 300) e.target.blur(); });
addKnob();

listen({
  icon: ({ text }) => { const mark = document.getElementById('appicon'); if (mark && /^icon-\w+\.png$/.test(text)) mark.src = text; },
  maximized: ({ on }) => document.getElementById('titlebar').classList.toggle('maxed', on),
  closing: () => set({ closing: true }),
  nav: ({ step }) => told(step),
  config: data => { const first = !S.config; configLoaded(data); document.getElementById('titlebar').classList.toggle('beta', !!data.app?.beta); document.querySelector('.appname small').textContent = data.app?.installed || ''; if (data.developer && !S.dev) develop(data.developer); if (first) restoreChat(); },
  chat: chatMoved,
  step: ({ at }) => { if (S.ran?.busy) set({ ran: { ...S.ran, at } }); },
  library: data => set({ library: data.library }),
  sensors: data => set({ sensors: data.sensors }),
  decks: data => set({ decks: data.decks, chosen: data.chosen }),
  page: ({ page }) => { if (!S.edit && page !== S.page && S.config.pages.some(p => p.id === page)) { moved(); show(page); } }, // a key on the deck changed it
  aiWork: working, aiUsed: spent, heard: heardLive, voice: voiceLive,
  aiAsk: ({ source, where }) => permission({ source, where }),
  aiGo: async ({ input }) => call('aiWent', { text: await go(input).catch(e => `That did not work: ${e.message}`) }),
  mcp: data => set({ mcp: data }),
  helper: ({ helper }) => set({ helper }),
  setting: ({ name, value }) => setting(x => { x[name] = value; }).then(() => { if (name === 'language') restart(); }), // from the tray menu
  updating: ({ step, done, total }) => { if (S.updating) set({ updating: { step, done, total } }); },
  app: ({ app, helper, autostart }) => set({ app, helper, autostart }),
  change: ({ proposal }) => { applyProposal(proposal); toast(t`${proposal.by} hat etwas geändert.`, true); },
  scene: ({ scene }) => { // several times a second, so the pictures are put in place without a whole render
    if (scene.page !== S.page) return;
    const first = !S.scene, images = S.scene?.images || [];
    scene.images.forEach((image, i) => { if (!image) return; images[i] = image; const node = slotOf(i + 1)?.querySelector('.key img'); if (node) node.src = `data:image/png;base64,${image}`; });
    S.scene = { page: scene.page, images };
    if (first) render();
  },
  frame: ({ frame }) => {
    if (!isFresh(frame)) return;
    // a newer picture wins, and a place that is empty now ("") shows no moving picture of what was there before
    if (S.scene) frame.keys.forEach((image, i) => { if (image || image === '') S.scene.images[i] = undefined; });
    set({ frame });
  },
});
addEventListener('keydown', e => {
  if (S.recording) return;
  if (e.key === 'Escape' && S.categories && !S.ask) return set({ categories: false });
  if (S.categories) return;
  if (e.key === 'Escape' && (S.menu || S.context)) return set({ menu: false, context: null });
  const name = e.key.toLowerCase(), box = e.target.id === 'code' && e.target;
  if (box && e.ctrlKey && 'zy'.includes(name)) { const at = box.selectionStart; setTimeout(() => box.setSelectionRange(at, at)); }
  else if (e.target.matches('input, textarea, select')) return;
  if (S.edit && !e.ctrlKey && S.view === 'design') {
    const arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (arrow && nudge(...arrow)) return e.preventDefault();
    if (e.key === 'Delete') return removePart();
    if (e.key === 'Escape') return set({ part: -1 });
  }
  const deck = !S.edit && ['key', 'lib'].includes(S.mode) && S.sel, filled = deck && key();
  const run = e.ctrlKey && !e.altKey ? { s: S.edit ? unsaved() && saveDraft : S.dirty && save, z: e.shiftKey ? redo : undo, y: redo, c: filled && (() => copyKey(S.sel)), d: filled && (() => duplicate(S.sel)), v: deck && !filled && S.clip && (() => put(S.sel, S.clip)) }[name] : name === 'delete' && filled && (() => remove(S.sel));
  if (run) { e.preventDefault(); S.context = null; run(); }
});
addEventListener('contextmenu', e => { if (!e.target.matches('input, textarea')) e.preventDefault(); });
let resizeTimer;
addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(look, 200); render(); });
