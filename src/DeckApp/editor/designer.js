// The editor of a block with its views Designer, Code and KI. All of them change the same code.
import { t } from './texts.js';
import { S, kit, fieldOf, timeText, palette, setPalette, edit, toast, shapeOf, h, set, render, call, cx, everyField, icon, iconButton, button, pickField, shot, picture, ownBlock, groups, sizer, saveButton, setLive, ICONS, sortRows } from './core.js';
import { read, optionOf, setOption, setMember, quote } from './code.js';
import { sensorOf } from './blocks.js';
import { KINDS, LOOKS, partsOf, setParts, isBack, isWhole, splitArgs, addOption, dropOption, renameOption, setOptionArg, freeId, known, unquote, sourceId, unitFor, maxFor, hasData, mainSource, mainSensor, withLook } from './parts.js';
import { actionFields, blockIO } from './editor.js';
import { optionField, measureField } from './actions.js';
import { now, setCode, askDrop, livePicture, simPanel, codeBox, problemText, unitsOf } from './workshop.js';
import { icons } from './icons.js';
import { editorBar, tabRow, openTab, boxes } from './sheet.js';
import { addCategory, openCategories } from './categories.js';

// ---- Changing the elements

const list = () => partsOf(now());
const chosen = () => list()[S.part];
const changeParts = (run, tag) => { const all = list(); run(all); setCode(setParts(now(), all), tag); };
/** A color is a text, an option, ink(…), soft(…) or dim(…) of one, or over(value, limit, hot, normal). */
const hotOf = color => /^over\(.*\)$/.test(color || '') && splitArgs(color.slice(5, -1));
/** Several thresholds are over() inside of over(), the highest outside. levels are { limit, color } as code. */
function chainOf(color) {
  const levels = [];
  let source = null, rest = color;
  for (let a = hotOf(rest); a && a.length === 4 && (source === null || a[0] === source); a = hotOf(rest)) { source = a[0]; levels.push({ limit: a[1], color: a[2] }); rest = a[3]; }
  return { source, levels, base: rest };
}
/** Writes thresholds as code, the highest first, because the first that fits wins. */
function chainText(source, levels, base) {
  const value = l => { const v = Number(known(now(), l.limit)); return Number.isFinite(v) ? v : -Infinity; };
  return [...levels].sort((a, b) => value(a) - value(b)).reduce((text, l) => `over(${source}, ${l.limit}, ${l.color}, ${text})`, base);
}
const baseOf = color => chainOf(color).base;
const TONE = /^(soft|dim)\(([^,()]+)(, [\d.]+)?\)$/;
/** Changes an element. Colors that adapt to the background follow when it is the background. */
function change(all, part) {
  const e = all[S.part], before = isBack(e) && baseOf(e.color);
  Object.assign(e, part);
  if (before && baseOf(e.color) !== before) for (const other of all) if (other.color) other.color = other.color.split(`ink(${before})`).join(`ink(${baseOf(e.color)})`);
}
const setPart = (part, tag) => changeParts(all => change(all, part), tag);
function insert(kind) {
  const code = now(), k = KINDS[kind], e = { kind }, source = mainSource(code), id = mainSensor(code), own = name => source === 'value' && optionOf(code, name) && 'o.' + name;
  k.fresh(source, own('unit') || quote(unitFor(id)), own('max') || maxFor(id)).forEach((v, i) => { e[k.args[i]] = v; });
  const [W, H] = unitsOf(code); // things that fill the width or height of a key fill that of the block
  if (e.w === 72) e.w = W;
  if (e.h === 72) e.h = H;
  if (e.x === 36) e.x = W / 2;
  if (e.y === 36) e.y = H / 2;
  changeParts(all => all.push(e));
  set({ part: list().length - 1 });
}
export function removePart() {
  const at = S.part;
  if (!chosen() || chosen().raw !== undefined) return;
  changeParts(all => all.splice(at, 1));
  set({ part: -1 });
}
/** Moves the chosen element with the arrow keys. False when there is nothing to move. */
export function nudge(x, y) {
  const e = S.edit && S.view === 'design' && chosen();
  if (!e || e.raw !== undefined || isBack(e)) return false;
  setPart({ x: e.x + x, y: e.y + y }, 'nudge');
  return true;
}
function layer(step) {
  const from = S.part, to = from + step;
  if (to < 0 || to >= list().length) return;
  changeParts(all => { const [e] = all.splice(from, 1); all.splice(to, 0, e); });
  set({ part: to });
}

// ---- Where an element is on the key of 72 x 72. Measured like Renderer.cs draws it.

const paint = document.createElement('canvas').getContext('2d'), FAMILY = { narrow: 'Rajdhani', tech: 'Consolas', black: 'Segoe UI Black' };
const width = (text, size, font) => { paint.font = `700 100px ${FAMILY[font] || '"Segoe UI"'}`; return paint.measureText(text).width * size / 100; };
document.fonts.load('700 20px Rajdhani').catch(() => {});
function valueNow(id) {
  const v = id === 'time' ? timeText(new Date()) : id === 'value' ? S.seen.value?.value ?? S.seen.value : S.sim[id] ?? S.seen.sensors?.[id];
  return typeof v === 'number' ? String(Math.round(v)) : String(v ?? '--');
}
function boxOf(e) {
  if (e.raw !== undefined) return null;
  if (e.kind === 'ellipse') return [e.x - e.rx, e.y - e.ry, e.rx * 2, e.ry * 2];
  if (e.kind === 'ring') return [e.x - e.r - e.width / 2, e.y - e.r - e.width / 2, e.r * 2 + e.width, e.r * 2 + e.width];
  if (e.kind === 'icon') return [e.x - (e.size ?? 36) / 2, e.y - (e.size ?? 36) / 2, e.size ?? 36, e.size ?? 36];
  if (!e.size) return [e.x, e.y, e.w, e.h];
  const code = now(), align = unquote(e.align) || 'center', font = unquote(e.font) || '', size = e.size;
  let w, most;
  if (e.kind === 'value') {
    const unit = String(known(code, e.unit) ?? ''), text = valueNow(sourceId(code, e.source)), bare = unit === '' || !/^-?\d/.test(text);
    w = width(text, size, font) + (bare ? 0 : width(unit, unit === '°' ? size : font === 'narrow' || font === 'black' ? size * 0.5 : Math.max(11 / 2, size * 0.35), font) + (unit === '°' ? 0 : size * 0.05));
    most = align === 'left' ? unitsOf(code)[0] - 3 - e.x : align === 'right' ? e.x - 3 : Math.min(e.x, unitsOf(code)[0] - e.x) * 2 - 4;
  } else {
    w = width(/^time\(/.test(e.text) ? valueNow('time') : e.text === 'value' ? valueNow('value') : String(known(code, e.text) ?? 'Text'), size, font);
    most = e.fit || 1000;
  }
  const shrink = Math.min(1, Math.max(1, most) / Math.max(1, w)), tall = size * shrink;
  w = Math.max(6, w * shrink);
  return [align === 'left' ? e.x : align === 'right' ? e.x - w : e.x - w / 2, e.y - tall * 0.5, w, tall];
}
/** Moves or resizes the element under the pointer. Near the middle and the edges it snaps. */
function hold(e, at, resize) {
  if (e.button) return;
  e.preventDefault(); e.stopPropagation();
  document.activeElement?.blur?.();
  const stage = document.querySelector('.canvas').getBoundingClientRect(), [W, H] = unitsOf(now()), unit = stage.width / W, start = { ...list()[at] }, box = boxOf(start), tag = 'move' + Date.now(), middle = (unquote(start.align) || 'center') === 'center';
  set({ part: at });
  if (!box || isBack(start)) return;
  const round = v => Math.round(v * 2) / 2, x0 = e.clientX, y0 = e.clientY, places = size => [[0.5, size / 2], [0, 8], [1, size - 8], [0, 0], [1, size], ...Array.from({ length: size / 72 }, (_, i) => [0.5, 36 + 72 * i])];
  let moved = false;
  const move = ev => {
    const dx = (ev.clientX - x0) / unit, dy = (ev.clientY - y0) / unit;
    if (!moved && Math.hypot(dx, dy) * unit < 3) return;
    moved = true;
    if (resize) {
      const grow = Math.max(dx, dy);
      return setPart(start.size ? { size: Math.max(6, Math.min(72, round(start.size + (start.kind === 'icon' ? 2 : middle ? 1.4 : 1) * grow))) } : start.kind === 'ring' ? { r: Math.max(6, round(start.r + grow)) } : start.kind === 'ellipse' ? { rx: Math.max(1, round(start.rx + dx)), ry: Math.max(1, round(start.ry + dy)) } : { w: Math.max(2, round(start.w + dx)), h: Math.max(2, round(start.h + dy)) }, tag);
    }
    let mx = dx, my = dy; const guides = [];
    for (const [part, to] of places(W)) if (Math.abs(box[0] + box[2] * part + dx - to) < 1.4) { mx = to - box[0] - box[2] * part; guides.push(['x', to]); break; }
    for (const [part, to] of places(H)) if (Math.abs(box[1] + box[3] * part + dy - to) < 1.4) { my = to - box[1] - box[3] * part; guides.push(['y', to]); break; }
    setPart({ x: round(start.x + mx), y: round(start.y + my) }, tag);
    set({ guides });
  };
  const end = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); set({ guides: null }); };
  addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
}
const pctX = v => v / unitsOf(now())[0] * 100 + '%', pctY = v => v / unitsOf(now())[1] * 100 + '%';
function canvasView() {
  const [W, H] = unitsOf(now()), wide = W !== H, draws = read(now())?.draws;
  return h('div', { class: cx('canvas', wide && 'wide'), style: wide ? `aspect-ratio: ${W} / ${H}; width: min(100% - 88px, calc(${W / H} * var(--ph, 340px))); --round: ${21 * 72 / W}% / ${21 * 72 / H}%` : undefined, onPointerDown: () => set({ part: -1 }) }, livePicture(),
    draws && shapeButtons(),
    list().map((e, i) => { const b = boxOf(e); return b && !isBack(e) && h('div', { key: 'e' + i, class: cx('el', i === S.part && 'on'), style: `left: ${pctX(b[0])}; top: ${pctY(b[1])}; width: ${pctX(b[2])}; height: ${pctY(b[3])}`, onPointerDown: ev => hold(ev, i) }, i === S.part && h('span', { class: 'grip', 'data-tip': t('Größe ändern'), onPointerDown: ev => hold(ev, i, true) })); }),
    !fieldOf(now()) && Array.from({ length: W / 72 - 1 }, (_, i) => h('i', { key: 'sx' + i, class: 'seam x', style: `left: ${pctX(72 * (i + 1))}` })), !fieldOf(now()) && Array.from({ length: H / 72 - 1 }, (_, i) => h('i', { key: 'sy' + i, class: 'seam y', style: `top: ${pctY(72 * (i + 1))}` })),
    (S.guides || []).map(([way, at]) => h('i', { key: 'g' + way, class: 'guide ' + way, style: way === 'x' ? `left: ${pctX(at)}` : `top: ${pctY(at)}` })));
}
function partName(e) {
  const code = now();
  if (e.name) return e.name;
  if (e.raw !== undefined) return t('Im Code gezeichnet');
  if (isBack(e)) return t('Hintergrund');
  if (e.kind === 'text') return /^time\(/.test(e.text) ? t('Uhrzeit') : e.text === 'value' ? t('Wert der Taste') : String(known(code, e.text) || 'Text');
  if (e.kind === 'image') return `${KINDS.image.name} ${String(known(code, e.picture) ?? '').replace(/\.png$/, '').slice(0, 14)}`;
  if (e.kind === 'icon') return `Icon ${known(code, e.icon) ?? ''}`.trim();
  return e.source ? `${KINDS[e.kind].name} ${sensorOf(sourceId(code, e.source) === 'value' ? mainSensor(code) : sourceId(code, e.source))?.name || ''}`.trim() : KINDS[e.kind].name;
}
function toolsPanel() {
  const all = list();
  return h('div', { class: 'side left scroll' }, h('div', { class: 'layershead' }, h('h3', {}, t('Ebenen')),
      h('span', { class: 'heads' }, iconButton('gear', t('Einstellungen der Taste'), () => set({ part: 'key', adding: false }), cx('round small', S.part === 'key' && 'on')), iconButton('add', t('Ebene hinzufügen'), () => set({ adding: !S.adding }), cx('round small', S.adding && 'on'), { 'aria-expanded': String(!!S.adding) })),
      S.adding && h('div', { class: 'addmenu', role: 'menu', key: 'addmenu' }, Object.entries(KINDS).map(([id, k]) => h('button', { role: 'menuitem', onClick: () => { S.adding = false; insert(id); } }, icon(k.icon), k.name)))),
    !all.some(e => !isBack(e)) && h('p', { class: 'quiet small' }, t('Noch leer. Mit + fügst du die erste Ebene hinzu.')),
    h('div', { class: 'layers' }, layerOrder(all).map((i, at) => { const e = all[i];
      return h('button', { key: 'l' + i + partName(e), class: cx('layer row', i === S.part && 'on'), onClick: () => set({ part: i }), onPointerDown: ev => sortRows(ev, at, moveLayer) },
        icon(e.raw !== undefined ? 'code' : KINDS[e.kind].icon), h('span', { class: 'cut' }, partName(e)), h('span', { class: 'handle', html: ICONS.grip, 'data-tip': t('Ziehen zum Sortieren') })); })),
    hasBack() && h('button', { class: cx('layer back', S.part === 'back' && 'on'), onClick: () => set({ part: 'back' }) }, icon('rect'), h('span', { class: 'cut' }, t('Hintergrund'))));
}
/** The layers as they are shown: the top one first, without the background, which always stays at the bottom. */
const layerOrder = all => all.map((e, i) => i).filter(i => !isBack(all[i])).reverse();
/** Moves a layer: what is higher in the list is drawn above what is lower. */
function moveLayer(from, to) {
  changeParts(all => {
    const shown = layerOrder(all).map(i => all[i]), backs = all.filter(isBack);
    shown.splice(to, 0, ...shown.splice(from, 1));
    all.splice(0, all.length, ...backs, ...shown.reverse());
  }, 'order');
  set({ part: -1 });
}
/** A background to set: on keys that draw themselves and do not paint it in code. */
const hasBack = () => !!read(now())?.draws && !list().some(e => e.raw !== undefined && /\bg\.(rect|fade|image)\(0, 0, \d+, \d+\b/.test(e.raw));

// ---- Properties of an element

/** Writes a value, in its option if it has one. */
const setExpr = (name, expr, value, tag = name) => { const id = /^o\.(\w+)$/.exec(expr)?.[1]; id ? setCode(setOption(now(), id, value), tag) : setPart({ [name]: typeof value === 'number' ? value : quote(value) }, tag); };
/** An end of a scale, a number or "auto": then the key learns its lowest and highest value by itself. */
const scaleNum = (label, name, e) => {
  const auto = known(now(), e[name]) === 'auto';
  return h('div', { class: 'field mini' }, h('span', { class: 'scalehead' }, label, h('button', { class: cx('chip small', auto && 'on'), 'aria-pressed': String(auto), onClick: () => setExpr(name, e[name], auto ? (name === 'max' ? 100 : 0) : 'auto') }, t('Automatisch'))),
    auto ? h('span', { class: 'autonote quiet small' }, t('lernt von selbst')) : h('input', { type: 'number', step: 1, value: known(now(), e[name]), onInput: ev => { const v = Number(ev.target.value); if (ev.target.value !== '' && Number.isFinite(v)) setExpr(name, e[name], v); } }));
};
const num = (label, name, e, more = {}) => h('label', { class: 'field mini' }, label, h('input', { type: 'number', step: 1, value: known(now(), e[name]), ...more, onInput: ev => { const v = Number(ev.target.value); if (ev.target.value !== '' && Number.isFinite(v)) setExpr(name, e[name], v); } }));
/** Auto sync and the save button side by side: with auto sync on there is nothing left to save. */
export const saveGroup = () => h('div', { class: 'savegroup' }, turn(t('Auto-Sync'), S.live, () => setLive(!S.live), S.live ? t('Jede Änderung ist sofort auf deinem Deck und gespeichert') : t('Einschalten, damit jede Änderung sofort aufs Deck kommt und gespeichert wird')), saveButton());
export const turn = (text, on, onClick, tip) => h('button', { class: cx('per', on && 'on'), role: 'switch', 'aria-checked': String(!!on), 'data-tip': tip, onClick }, h('i'), text);
let dropped = ''; // an option that was just switched off and goes away if nothing else uses it
/** Turns a fixed value into an option of the key, or back. */
function perKey(expr, kind, label, save) {
  const id = /^o\.(\w+)$/.exec(expr)?.[1];
  return turn(t('Auf jeder Taste einstellbar'), id, () => {
    if (id) { dropped = id; return save(quote(known(now(), expr))); }
    const name = freeId(now(), { text: 'text', color: 'color', measure: 'sensor', picture: 'picture', icon: 'icon', number: 'limit' }[kind]);
    save('o.' + name, addOption(now(), name, `${kind}(${quote(label)}, ${expr})`));
  }, id ? t('Steht auf jeder Taste unter „Optionen“') : t('Macht daraus eine Option, die du auf jeder Taste einzeln setzt'));
}
/** Writes an element after the code around it was changed. */
function writePart(part, code = now()) {
  const all = partsOf(code);
  change(all, part);
  code = setParts(code, all);
  if (dropped && !new RegExp(`\\bo\\.${dropped}\\b`).test(code)) code = dropOption(code, dropped);
  dropped = '';
  setCode(code);
}
/** The colors of the whole app. A click picks one, a second click on the picked one opens it for changing or deleting. */
export function swatches(value, save) {
  const list = palette(), now = String(value ?? '').toUpperCase(), hex = now.slice(0, 7), mine = /^#[\dA-F]{6}$/.test(hex) && !list.includes(hex);
  const open = S.colorOpen && list.includes(S.colorOpen) ? S.colorOpen : null;
  const pick = c => { if (c === hex && !mine) set({ colorOpen: open === c ? null : c }); else { S.colorOpen = null; save(c); } };
  return h('div', { class: 'palette' }, h('div', { class: 'colors' },
    list.map(c => h('button', { class: cx('color', c === hex && 'on', c === open && 'open'), style: `background: ${c}`, 'aria-label': c, 'data-tip': c === hex ? t`${c} · Nochmal klicken zum Ändern` : c, onClick: () => pick(c), onContextMenu: e => { e.preventDefault(); set({ colorOpen: c }); } })),
    mine && h('button', { class: 'color on mine', style: `background: ${hex}`, 'aria-label': hex, 'data-tip': t`${hex} · Nicht in deinen Farben. Klick nimmt sie auf.`, onClick: () => setPalette([...list, hex]) }),
    h('label', { class: 'color own', 'data-tip': t('Neue Farbe') }, icon('add'), h('input', { type: 'color', 'aria-label': t('Neue Farbe'), value: '#808080', onChange: e => { const c = e.target.value.toUpperCase(); if (!list.includes(c)) setPalette([...list, c]); save(c); } }))),
    open && h('div', { class: 'coloredit', key: 'edit ' + open },
      h('label', { class: 'color big', style: `background: ${open}`, 'data-tip': t('Farbe ändern') }, h('input', { type: 'color', 'aria-label': t('Farbe ändern'), value: open, onChange: e => changeColor(open, e.target.value.toUpperCase()) })),
      h('input', { class: 'hex', value: open, maxlength: 7, spellcheck: 'false', 'aria-label': t('Farbcode'), onChange: e => { const c = '#' + e.target.value.trim().replace(/^#/, '').toUpperCase(); if (/^#[\dA-F]{6}$/.test(c)) changeColor(open, c); else e.target.value = open; } }),
      h('span', { class: 'quiet small colortext' }, t('Ändert die Farbe überall, wo sie vorkommt.')),
      list.length > 1 && iconButton('trash', t('Farbe löschen'), () => { S.colorOpen = null; setPalette(list.filter(c => c !== open)); toast(t('Farbe gelöscht. Was sie benutzt, behält sie, bis du eine neue wählst.'), true); }, 'round danger')));
}
/** Changes a color of the palette and everywhere it is used: in own keys, actions and on every page. */
function changeColor(from, to) {
  if (from === to) return;
  const list = palette(), next = list.includes(to) ? list.filter(c => c !== from) : list.map(c => c === from ? to : c), find = new RegExp(from, 'gi'); // a color with see-through like #FF6B5E80 changes too and keeps its see-through
  S.colorOpen = to; setPalette(next); // first, so the keys that follow reach the preview last
  edit(c => { for (const k of Object.keys(c)) if (k !== 'settings') c[k] = JSON.parse(JSON.stringify(c[k]).replace(find, to)); }, 'color ' + to);
  if (S.edit?.draft !== undefined) S.edit.draft = S.edit.draft.replace(find, to); // the open draft too, it is saved with the rest
}
function colorFields(e) {
  const code = now(), chain = chainOf(e.color), hot = chain.levels.length > 0, base = baseOf(e.color), readable = /^ink\(/.test(base), tone = TONE.exec(base), core = tone ? tone[2] : base, back = partsOf(code).find(isBack), source = e.source || mainSource(code);
  const wrap = text => tone ? `${tone[1]}(${text}${tone[3] || ''})` : text, whole = text => chainText(chain.source, chain.levels, text);
  const write = (text, tag) => setPart({ color: whole(text) }, tag), knownNow = known(code, core), top = maxFor(source === 'value' ? mainSensor(code) : sourceId(code, source));
  return h('div', { class: 'group' }, h('strong', {}, t('Farbe')),
    back && !isBack(e) && turn(t('Passt sich dem Hintergrund an'), readable, () => write(readable ? "'#FFFFFF'" : `ink(${baseOf(back.color)})`)),
    !readable && (knownNow === undefined ? [h('p', { class: 'quiet small' }, t('Diese Farbe rechnet der Code aus.')), swatches('', c => write(quote(c), 'color'))]
      : [swatches(knownNow, c => { const id = /^o\.(\w+)$/.exec(core)?.[1]; id ? setCode(setOption(now(), id, c), 'color') : write(wrap(quote(c)), 'color'); }),
        tone && h('p', { class: 'quiet small' }, tone[1] === 'soft' ? t('Auf der Taste ist sie etwas heller.') : t('Auf der Taste ist sie etwas dunkler.')),
        perKey(core, 'color', isBack(e) ? t('Farbe') : t`Farbe ${partName(e)}`.slice(0, 24), (text, next) => writePart({ color: whole(wrap(text)) }, next))]),
    turn(t('Andere Farbe ab einem Wert'), hot, () => setPart({ color: hot ? base : `over(${source}, ${Math.round(top * 0.8)}, '#E0342B', ${base})` })),
    hot && chain.levels.map((l, n) => levelFields(chain, n, base)),
    hot && h('button', { class: 'link', onClick: () => addLevel(chain, base, top) }, icon('add'), t('Weitere Schwelle')));
}
/** One threshold: from which value and which color. */
function levelFields(chain, n, base) {
  const code = now(), l = chain.levels[n], many = chain.levels.length > 1;
  const save = (levels, tag) => setPart({ color: chainText(chain.source, levels, base) }, tag), put = (part, tag) => save(chain.levels.map((x, i) => i === n ? { ...x, ...part } : x), tag);
  return h('div', { class: 'sub', key: 'level' + n }, h('div', { class: 'levelhead' }, h('label', { class: 'field mini' }, t('Ab'), h('input', { type: 'number', value: known(code, l.limit),
      onChange: ev => { const v = Number(ev.target.value); if (ev.target.value === '' || !Number.isFinite(v)) return render(); /^o\./.test(l.limit) ? setCode(setOption(now(), l.limit.slice(2), v), 'limit') : put({ limit: String(v) }, 'limit'); },
      onKeyDown: ev => { if (ev.key === 'Enter') ev.target.blur(); } })),
    many && iconButton('remove', t('Schwelle entfernen'), () => save(chain.levels.filter((_, i) => i !== n)), 'x')),
    swatches(known(code, l.color), c => put({ color: quote(c) }, 'hot' + n)),
    perKey(l.limit, 'number', many ? t`Farbe ab Schwelle ${n + 1}` : t('Andere Farbe ab'), (text, next) => writePart({ color: chainText(chain.source, chain.levels.map((x, i) => i === n ? { ...x, limit: text } : x), base) }, next)));
}
/** A new threshold below the lowest, so the colors go from calm to loud. */
function addLevel(chain, base, top) {
  const values = chain.levels.map(l => Number(known(now(), l.limit))).filter(Number.isFinite), low = values.length ? Math.min(...values) : top;
  const used = chain.levels.map(l => known(now(), l.color)), color = ['#FFA63D', '#FFD84D', '#4FD08A', '#2B62F0', '#FF9CCD'].find(c => !used.includes(c)) || '#FFA63D';
  setPart({ color: chainText(chain.source, [...chain.levels, { limit: String(Math.max(0, Math.round(low * 0.75))), color: quote(color) }], base) });
}
function sourceFields(e) {
  const code = now(), id = sourceId(code, e.source), inner = /^sensor\((.*)\)$/.exec(e.source)?.[1];
  const choose = v => {
    const s = sensorOf(v), more = { ...(e.kind === 'value' && e.unit !== "''" && { unit: quote(s?.unit || '') }), ...(s && typeof e.max === 'number' && { max: maxFor(v) }) };
    if (v === 'value' && optionOf(code, 'unit') && e.kind === 'value') more.unit = 'o.unit';
    if (s && /^o\./.test(inner || '')) writePart(more, setOption(now(), inner.slice(2), v)); else setPart({ source: v === 'value' ? 'value' : v === 'time' ? 'time()' : `sensor(${quote(v)})`, ...more });
  };
  return h('div', { class: 'group' }, measureField(t('Zeigt'), id, choose, [...(hasData(code) || id === 'value' ? [['value', t('Wert der Taste')]] : []), ...(e.kind === 'value' ? [['time', t('Uhrzeit')]] : [])], /^(value|time)$/.test(id) ? '' : id),
    inner && perKey(inner, 'measure', t('Messwert'), (text, next) => writePart({ source: `sensor(${text})` }, next)),
    e.kind === 'value' && id !== 'time' && known(code, e.unit) !== undefined && h('label', { class: 'field' }, t('Einheit'), h('input', { value: known(code, e.unit), onInput: ev => setExpr('unit', e.unit, ev.target.value) })),
    ['min', 'max'].some(n => e[n] !== undefined && known(code, e[n]) !== undefined) && h('div', { class: 'grid2' }, ['min', 'max'].filter(n => e[n] !== undefined && known(code, e[n]) !== undefined).map(n => scaleNum(n === 'max' ? t('Voll bei') : t('Leer bei'), n, e))));
}
const imageCode = name => `key({ name: '', draw(g) { g.image(${quote(name)}, 0, 0, 72, 72); } });`;
export function pictures(current, save, square = true) {
  const pick = async () => { const made = await call('pickImage', { square }); if (made) { S.images = made.images; save(made.name); } };
  return h('div', { class: 'pics' }, S.images.filter(name => !name.endsWith('_1.png')).map(name => h('button', { class: name === current ? 'on' : '', 'aria-label': name, 'data-tip': name.replace(/\.png$/, ''), onClick: () => save(name) }, picture(shot('image ' + name, imageCode(name), { size: 52 }).image))),
    h('button', { class: 'up', 'aria-label': t('Bild vom PC wählen'), 'data-tip': t('Bild vom PC wählen'), onClick: pick }, icon('add')));
}
const FONTS = [['round', t('Normal')], ['narrow', t('Schmal')], ['tech', t('Technisch')], ['black', t('Dick')]];
function partPanel(e) {
  const code = now(), all = list(), text = e.kind === 'text' && known(code, e.text), align = unquote(e.align) || 'center';
  const seg = (items, active, save) => h('div', { class: 'seg' }, items.map(([v, n]) => h('button', { class: active === v ? 'on' : '', 'aria-pressed': String(active === v), onClick: () => save(v) }, n)));
  const head = h('div', { class: 'parthead' }, e.raw !== undefined || isBack(e) ? h('h3', { class: 'cut' }, partName(e)) : h('input', { id: 'layername', class: 'layername', maxlength: 40, spellcheck: 'false', 'aria-label': t('Name der Ebene'), placeholder: partName({ ...e, name: undefined }), value: e.name || '', onInput: ev => setPart({ name: ev.target.value.trim() || undefined }, 'layername') }), iconButton('up', t('Eine Ebene nach vorn'), () => layer(1), 'x', { disabled: S.part === all.length - 1 }), iconButton('down', t('Eine Ebene nach hinten'), () => layer(-1), 'x', { disabled: S.part === 0 }), e.raw === undefined && iconButton('trash', t('Löschen (Entf)'), removePart, 'x del'));
  if (e.raw !== undefined) return [head, h('p', { class: 'quiet' }, t('Diesen Teil zeichnet der Code. Du kannst Texte, Werte und Bilder davor oder dahinter legen.')), button([icon('code'), t('Im Code ansehen')], () => openTab('code'))];
  if (isBack(e)) return [head, colorFields(e)];
  return [head,
    e.kind === 'text' && h('div', { class: 'group' }, text === undefined ? h('p', { class: 'quiet' }, t('Dieser Text kommt aus dem Code.')) : [h('label', { class: 'field' }, 'Text', h('input', { id: 'parttext', value: text, onInput: ev => setExpr('text', e.text, ev.target.value) })), perKey(e.text, 'text', text === 'Text' ? 'Text' : t('Beschriftung'), (expr, next) => writePart({ text: expr }, next))]),
    e.source && sourceFields(e),
    e.kind === 'image' && (known(code, e.picture) === undefined ? h('p', { class: 'quiet' }, t('Welches Bild zu sehen ist, entscheidet der Code.')) : h('div', { class: 'group' }, pictures(known(code, e.picture), v => setExpr('picture', e.picture, v)), perKey(e.picture, 'picture', t('Bild'), (expr, next) => writePart({ picture: expr }, next)))),
    e.kind === 'icon' && (known(code, e.icon) === undefined ? h('p', { class: 'quiet' }, t('Welches Icon zu sehen ist, entscheidet der Code.')) : h('div', { class: 'group' }, icons(known(code, e.icon), v => setExpr('icon', e.icon, v)), perKey(e.icon, 'icon', 'Icon', (expr, next) => writePart({ icon: expr }, next)))),
    e.color !== undefined && colorFields(e),
    h('div', { class: 'group' }, 'align' in e && seg([['left', t('Links')], ['center', t('Mitte')], ['right', t('Rechts')]], align, v => { const b = boxOf(e); setPart({ align: quote(v), x: Math.round(v === 'left' ? b[0] : v === 'right' ? b[0] + b[2] : b[0] + b[2] / 2) }); }),
      'way' in e && seg([['right', t('Nach rechts')], ['up', t('Nach oben')]], unquote(e.way) || 'right', v => setPart({ way: quote(v) })),
      'font' in e && pickField(t('Schrift'), unquote(e.font) || 'round', FONTS, v => setPart({ font: quote(v) })),
      h('div', { class: 'grid2' }, num('X', 'x', e), num('Y', 'y', e), e.size !== undefined && num(t('Größe'), 'size', e, { min: 6 }), e.kind === 'icon' && e.width !== undefined && num(t('Dicke'), 'width', e, { min: 0.5, step: 0.1 }), e.w !== undefined && [num(t('Breite'), 'w', e, { min: 1 }), num(t('Höhe'), 'h', e, { min: 1 })], e.r !== undefined && [num(t('Radius'), 'r', e, { min: 4 }), num(t('Dicke'), 'width', e, { min: 1 })], e.rx !== undefined && [num(t('Breite'), 'rx', e, { min: 1 }), num(t('Höhe'), 'ry', e, { min: 1 })], e.round !== undefined && num(t('Rundung'), 'round', e, { min: 0 }))),
  ];
}
const KIND_NAMES = { range: t('Schieber'), text: 'Text', number: t('Zahl'), color: t('Farbe'), check: t('Häkchen'), choice: t('Auswahl'), measure: t('Messwert'), picture: t('Bild'), icon: 'Icon', path: t('Programm oder Datei'), folder: t('Ordner'), place: t('Ort'), limits: t('Messwerte mit Grenze'), variant: t('Varianten'), code: t('Im Code') };
// ---- Background of the whole key: the first element, a color over all of it, and an image over all of it right after

const isBackImage = e => e?.kind === 'image' && isWhole(e);
function setBackColor(color) {
  const all = list(), back = all.find(isBack), id = back && /^o\.(\w+)$/.exec(baseOf(back.color))?.[1];
  if (id) return setCode(setOption(now(), id, color), 'back');
  changeParts(all => {
    const [w, h] = unitsOf(now());
    if (!all.some(isBack)) all.unshift({ kind: 'rect', x: 0, y: 0, w, h, color: quote(color) });
    const at = S.part;
    S.part = all.findIndex(isBack);
    change(all, { color: quote(color) });
    S.part = at;
  }, 'back');
}
function setBackImage(name) {
  changeParts(all => {
    const at = all.findIndex(isBackImage), behind = all.findIndex(isBack) + 1;
    if (!name) { if (at >= 0) all.splice(at, 1); return; }
    if (at >= 0) all[at].picture = quote(name); else { const [w, h] = unitsOf(now()); all.splice(behind, 0, { kind: 'image', picture: quote(name), x: 0, y: 0, w, h }); }
  });
}
// ---- Size: a block can cover several keys side by side and on top of each other

const near = ([x, y]) => [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]];
const has = (cells, [x, y]) => cells.some(c => c[0] === x && c[1] === y);
/** All keys of a block touch each other. */
function joined(cells) {
  const seen = [cells[0]], todo = [cells[0]];
  while (todo.length) for (const n of near(todo.pop())) if (has(cells, n) && !has(seen, n)) { seen.push(n); todo.push(n); }
  return seen.length === cells.length;
}
/** Writes the keys of a block. A key to the left or above moves everything that is drawn. */
function setShape(cells) {
  const left = Math.min(...cells.map(c => c[0])), top = Math.min(...cells.map(c => c[1]));
  cells = cells.map(([x, y]) => [x - left, y - top]);
  const w = Math.max(...cells.map(c => c[0])) + 1, h = Math.max(...cells.map(c => c[1])) + 1, full = cells.length === w * h, [ow, oh] = unitsOf(now());
  let code = setMember(now(), 'shape', full ? null : `[${Array.from({ length: h }, (_, y) => quote(Array.from({ length: w }, (_, x) => has(cells, [x, y]) ? '#' : '.').join(''))).join(', ')}]`);
  code = setMember(code, 'size', !full || w * h === 1 ? null : `[${w}, ${h}]`);
  const all = partsOf(code); // the background and its image grow with it, everything else keeps its place on the keys
  for (const e of all) {
    if (e.raw !== undefined) continue;
    if (isWhole(e) && e.w === ow && e.h === oh) Object.assign(e, { w: w * 72, h: h * 72 });
    else { if (typeof e.x === 'number') e.x -= left * 72; if (typeof e.y === 'number') e.y -= top * 72; }
  }
  setCode(setParts(code, all), 'size');
}
/** Plus next to the block and in its gaps adds a key, minus on a key takes it away. As far as the deck goes. */
function shapeButtons() {
  if (fieldOf(now())) return [];
  const { cells, w, h: hi } = shapeOf(now()), { columns: most, rows: tall } = kit(), out = [], stop = e => e.stopPropagation();
  const fits = ([x, y]) => Math.max(w, x + 1) - Math.min(0, x) <= most && Math.max(hi, y + 1) - Math.min(0, y) <= tall;
  const add = c => h('button', { key: 'add' + c, class: cx('grow', c[0] < 0 && 'left', c[0] >= w && 'right', c[1] < 0 && 'up', c[1] >= hi && 'down', c[0] >= 0 && c[0] < w && c[1] >= 0 && c[1] < hi && 'hole'), style: `--x: ${c[0]}; --y: ${c[1]}; --w: ${w}; --h: ${hi}`, 'aria-label': t('Hier eine Taste dazu'), 'data-tip': t('Hier eine Taste dazu'), onPointerDown: stop, onClick: () => setShape([...cells, c]) }, icon('add'));
  const free = [];
  for (const c of cells) for (const n of near(c)) if (!has(cells, n) && !has(free, n) && fits(n)) free.push(n);
  for (let y = 0; y < hi; y++) for (let x = 0; x < w; x++) if (!has(cells, [x, y]) && !has(free, [x, y])) out.push(h('i', { key: 'gap' + x + y, class: 'grow hole off', style: `--x: ${x}; --y: ${y}; --w: ${w}; --h: ${hi}` }));
  out.push(...free.map(add));
  if (cells.length > 1) for (const c of cells) { const rest = cells.filter(o => o !== c); if (joined(rest)) out.push(h('button', { key: 'del' + c, class: 'shrink', style: `--x: ${c[0]}; --y: ${c[1]}; --w: ${w}; --h: ${hi}`, 'aria-label': t('Diese Taste weg'), 'data-tip': t('Diese Taste weg'), onPointerDown: stop, onClick: () => setShape(rest) }, icon('remove'))); }
  return out;
}
function backFields() {
  const code = now(), all = list(), back = all.find(isBack), image = all.find(isBackImage), color = back ? known(code, baseOf(back.color)) : undefined;
  return h('div', { class: 'group' }, h('strong', {}, t('Farbe')),
    back && color === undefined ? h('p', { class: 'quiet small' }, t('Diese Farbe rechnet der Code aus.')) : swatches(color || '', setBackColor),
    h('strong', { class: 'small' }, t('Bild als Hintergrund')), pictures(image ? known(code, image.picture) : '', setBackImage),
    image && button([icon('remove'), t('Ohne Bild')], () => setBackImage(null)));
}
/** Where an own block stands in the catalog. It is always under Eigene as well. */
export function categoryField() {
  const made = S.edit.made, now_ = made && 'category' in made ? made.category : ownBlock(S.edit.id)?.category;
  const choose = category => setCode(now(), 'category', { category: category || undefined });
  return h('div', { class: 'barpick', 'data-tip': t('In welcher Kategorie die Taste im Katalog steht.') }, h('span', { class: 'small quiet' }, t('Kategorie')),
    h('span', { class: 'pickpen' }, h('select', { 'aria-label': t('Kategorie im Katalog'), 'data-search': true, 'data-create': t('Neue Kategorie anlegen'), value: now_ || '', onChange: e => choose(e.target.value), onCreate: e => choose(addCategory(e.detail)) },
      [['', t('Ohne Kategorie')], ...groups()].map(([v, name]) => h('option', { value: v, selected: (now_ || '') === v }, name))), iconButton('pen', t('Kategorien verwalten'), openCategories, 'x')));
}
/** With nothing chosen, the topmost layer is. 'key' stands for the settings of the whole key. */
function topPart() {
  if (S.part !== -1) return;
  const top = list().findLastIndex(e => !isBack(e));
  S.part = top >= 0 ? top : 'key';
}
const KIND_NOTES = { text: t('Text'), color: t('Farbe'), check: t('Schalter'), number: t('Zahl'), range: t('Regler'), choice: t('Auswahl'), variant: t('Auswahl mit Bildern'), picture: t('Bild'), measure: t('Messwert') };
/** One option: its name, how it looks on a key with its default, and what else it has. */
function optionCard(o) {
  const own = optionOf(now(), o.id)?.call, put = (v, place, tag) => setCode(setOptionArg(now(), o.id, v, place), tag || 'opt' + o.id + (place || ''));
  const number = (label, value, place) => h('label', { class: 'mini' }, label, h('input', { type: 'number', value, onChange: e => e.target.value !== '' && put(Number(e.target.value), place) }));
  return h('div', { class: 'optcard', key: o.id },
    h('div', { class: 'opthead' }, h('input', { 'aria-label': t('Name der Option'), value: o.label, disabled: !own, onInput: e => setCode(renameOption(now(), o.id, e.target.value), 'rename' + o.id) }),
      h('small', {}, KIND_NOTES[o.kind] || KIND_NAMES[o.kind] || o.kind), own && iconButton('remove', t('Nicht mehr einstellbar'), () => setCode(dropOption(now(), o.id)), 'x')),
    o.kind === 'code' ? h('p', { class: 'quiet small' }, t('Diese Option rechnet der Code aus.')) : h('div', { class: 'optlook' }, optionField({ ...o, label: t('Standardwert') }, v => put(v))),
    o.kind === 'range' && h('div', { class: 'optmore' }, number(t('Von'), o.min, 2), number(t('Bis'), o.max, 3), number(t('Schritt'), o.step, 4),
      h('label', { class: 'mini' }, t('Einheit'), h('input', { value: o.unit, onChange: e => put(e.target.value, 5) }))),
    o.kind === 'choice' && h('label', { class: 'field optmore' }, t('Zur Wahl, mit Komma getrennt'), h('input', { value: o.list.join(', '), spellcheck: 'false', onChange: e => { const list = e.target.value.split(',').map(x => x.trim()).filter(Boolean); if (list.length) setCode(setOptionArg(setOptionArg(now(), o.id, list, 1), o.id, list.includes(o.value) ? o.value : list[0], 2)); } })));
}
function blockPanel() {
  const code = now(), made = read(code), options = made?.options || [], all = list();
  if (!made) return [h('h3', {}, t('Taste')), h('p', { class: 'quiet' }, t('Der Code ist gerade nicht lesbar, wahrscheinlich fehlt eine Klammer oder ein Anführungszeichen.')), button([icon('code'), t('Im Code ansehen')], () => openTab('code'))];
  return [h('h3', {}, t('Einstellungen der Taste')),
    (made.reads || made.senses) && h('div', { class: 'group' }, everyField(t('Neuer Wert alle'), made.every, v => setCode(setMember(now(), 'every', String(v))))),
    h('div', { class: 'group' }, h('strong', {}, t('Optionen')), h('p', { class: 'quiet small' }, options.length ? t('Das stellt man auf jeder Taste einzeln ein. Was du hier wählst, ist der Standardwert.') : t('Noch keine. Schalte bei einem Text oder einer Farbe „Auf jeder Taste einstellbar“ ein.')),
      options.map(o => optionCard(o))),
    made.draws !== undefined && h('div', { class: 'group' }, h('strong', {}, t('Beim Drücken')), h('p', { class: 'quiet small' }, t('Das macht jede neue Taste dieser Art.')), actionFields(null, made, blockIO())),
    !all.some(e => e.raw !== undefined) && shapeOf(now()).cells.length === 1 && !fieldOf(now()) && h('div', { class: 'group' }, h('strong', {}, all.some(e => e.source) ? t('Fertige Looks') : t('Mit einem fertigen Look anfangen')), h('div', { class: 'looks' }, Object.keys(LOOKS).map(name => h('button', { 'aria-label': name, 'data-tip': name, onClick: () => { S.part = -1; setCode(withLook(now(), name)); } }, picture(shot('look ' + name, withLook(code, name), { size: 56 }).image)))))];
}
/** The parts of the designer: the key on the left, on the right what changes it. */
const designer = () => ({
  top: () => { topPart(); return [canvasView(), S.problem && h('p', { class: 'error small', role: 'alert' }, problemText())]; },
  below: simPanel,
  tabs: [['design', 'brush', t('Designer'), () => h('div', { class: 'designtab', key: 'designtab' }, toolsPanel(), h('div', { class: 'side right scroll', key: 'props' + S.part }, S.part === 'back' ? [h('h3', {}, t('Hintergrund')), backFields()] : chosen() ? partPanel(chosen()) : blockPanel()))],
    ['code', 'code', t('Code'), codeBox]],
});

// ---- The editor around them

/** The editor of a key: on the left the key with what it depends on, on the right the tabs. */
function editorFrame(about, parts) {
  const { top, tabs, below } = parts(), under = below?.(), tab = openTab(tabs);
  S.view = 'design';
  return h('div', { class: 'shell', key: 'editor' }, editorBar(about),
    h('div', { class: 'editbody' },
      h('div', { class: 'preview', key: 'preview' }, h('div', { class: 'stagebox' }, top()), under && h('div', { class: 'simbox scroll', key: 'simbox' }, under), sizer('stage', 1, 'right: -9px')),
      h('div', { class: 'lower', key: 'lower' }, tabRow(tabs, 'lowertabs'), h('div', { class: 'lowerbody', key: 'lower ' + tab[0] }, tab[3]()))),
    boxes());
}
export function blockEditor() {
  const own = ownBlock(S.edit.id);
  return editorFrame({ own, title: t('Name der Taste'), extra: read(now()) && categoryField(), drop: [t('Taste löschen'), () => askDrop(own.id)] }, designer);
}
