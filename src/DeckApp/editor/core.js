// State, messages to the app, pictures of keys and a small renderer. The views are in editor.js and ai.js.

import { t, language, locale } from './texts.js';
import { read } from './code.js';

export const S = {
  config: null, images: [], sensors: [], autostart: false, error: '', hint: false,
  page: 'default', sel: 0, mode: 'lib', tab: t('Optionen'), menu: false, section: '', find: '', pageFind: '', allSensors: false,
  frame: null, scene: null, drag: null, clip: null, context: null, category: t('Alle'), whenMode: {}, recording: '', apps: [], talk: null, aiState: null, mcp: null,
  library: [], edit: null, view: 'design', part: -1, guides: null, split: true, fresh: [], problem: null, seen: {}, sim: {}, // of the editor for blocks
};

// ---- DOM: h() describes an element, patch() changes only what is different, so inputs keep their focus.

export const h = (tag, props, ...kids) => ({ tag, props: props || {}, kids: kids.flat(Infinity).filter(k => k || k === 0).map(k => typeof k === 'object' ? k : { text: String(k) }) });

function patch(parent, kids) {
  kids.forEach((want, i) => {
    let node = parent.childNodes[i];
    if (want.text !== undefined) {
      if (node?.nodeType === 3) { if (node.data !== want.text) node.data = want.text; return; }
      const text = parent.ownerDocument.createTextNode(want.text);
      node ? parent.replaceChild(text, node) : parent.append(text);
      return;
    }
    if (!node || node.want?.tag !== want.tag || node.want.props.key !== want.props.key) {
      const fresh = parent.ownerDocument.createElement(want.tag); // the parent may be in the window of Decky
      fresh.want = { tag: want.tag, props: {} };
      node ? parent.replaceChild(fresh, node) : parent.append(fresh);
      node = fresh;
    }
    const old = node.want.props, props = want.props;
    for (const name of Object.keys(old)) if (!(name in props)) setProp(node, name, undefined);
    for (const name of Object.keys(props)) if (name !== 'value' && props[name] !== old[name]) setProp(node, name, props[name]);
    node.want = want;
    if (props.html === undefined) patch(node, want.kids);
    // after the options of a select. A field someone is typing in keeps what they typed until the value itself changes.
    const typing = node === node.ownerDocument.activeElement && node.tagName !== 'SELECT' && String(props.value ?? '') === String(old.value ?? '');
    if ('value' in props && !typing && node.value !== String(props.value ?? '')) node.value = props.value ?? '';
  });
  while (parent.childNodes.length > kids.length) parent.lastChild.remove();
}

function setProp(node, name, value) {
  if (name === 'key') return;
  if (name.startsWith('on')) node[name.toLowerCase()] = value ?? null;
  else if (name === 'html') node.innerHTML = value ?? '';
  else if (name === 'disabled') node.disabled = !!value;
  else if (value === undefined || value === null || value === false) node.removeAttribute(name);
  else node.setAttribute(name, value === true ? 'true' : value);
}

let view = () => [], planned = false, side = null;
/** A second window that shows something of the same state: its box and what makes the content. */
export const setSide = (box, make) => { side = box && { box, make }; if (box) render(); };
/** The page of that window, or nothing when it is closed. */
export const sideDoc = () => side?.box.ownerDocument;
export const setView = make => { view = make; };
/** Tab bars get one marker that slides to the chosen tab, instead of the tabs changing color at once. */
function slideMarks() {
  for (const bar of document.querySelectorAll('.tabs, .seg')) {
    const items = [...bar.children].filter(x => x.tagName === 'BUTTON'), on = items.findIndex(x => x.classList.contains('on'));
    bar.classList.toggle('slides', on >= 0);
    if (on < 0) continue;
    const box = items[on];
    if (!bar.dataset.ready) bar.style.setProperty('--speed', '0s'); // no slide when the bar first appears
    bar.style.setProperty('--x', box.offsetLeft + 'px'); bar.style.setProperty('--w', box.offsetWidth + 'px');
    if (!bar.dataset.ready) { bar.dataset.ready = '1'; requestAnimationFrame(() => bar.style.removeProperty('--speed')); }
  }
}
addEventListener('resize', () => slideMarks());

let appeared = false;
/** The window did not appear the last time, so it opens without what goes on by itself. */
export const SAFE = new URLSearchParams(location.search).has('safe');
export function render() {
  if (planned) return;
  planned = true;
  queueMicrotask(() => {
    planned = false;
    if (!S.config) return;
    applyTheme(S.config.settings.theme);
    wanted.clear();
    patch(document.getElementById('app'), [view()].flat(Infinity).filter(Boolean));
    if (!appeared) { appeared = true; setTimeout(() => post({ type: 'shown' })); } // only comes when the page is not stuck, else the app opens the window anew
    if (side) { sideDoc().documentElement.dataset.theme = document.documentElement.dataset.theme; patch(side.box, [side.make()].flat(Infinity).filter(Boolean)); }
    slideMarks();
    for (const id of shots.keys()) if (!wanted.has(id)) shots.delete(id);
    requestShots();
  });
}
export const set = part => { Object.assign(S, part); render(); };

// ---- Messages

const waiting = new Map();
let lastId = 0;
const post = message => window.chrome.webview.postMessage(message);
export const call = (type, data) => new Promise((done, fail) => { const id = ++lastId; waiting.set(id, [done, fail]); post({ type, id, ...data }); });
export const listen = handlers => {
  window.chrome.webview.addEventListener('message', ({ data }) => {
    if (data.type === 'answer') { waiting.get(data.id)?.[0](data.result); waiting.delete(data.id); }
    else if (data.type === 'error') { waiting.get(data.id)?.[1](new Error(data.text)); waiting.delete(data.id); toast(data.text); }
    else handlers[data.type]?.(data);
  });
  post({ type: 'ready' });
};
addEventListener('unhandledrejection', e => e.preventDefault()); // failed calls are already shown as a toast

// ---- Theme and language

const windowsDark = matchMedia('(prefers-color-scheme: dark)');
let shownTheme;
function applyTheme(theme) {
  const now = theme === 'system' ? windowsDark.matches ? 'dark' : 'light' : theme;
  if (now === shownTheme) return;
  shownTheme = document.documentElement.dataset.theme = now;
  post({ type: 'theme', on: now === 'dark' }); // for the title bar
}
windowsDark.addEventListener('change', () => render());
applyTheme(new URLSearchParams(location.search).get('theme') || 'system');
/** Loads the page again in the chosen language. */
export const restart = () => location.replace(`index.html?lang=${S.config.settings.language}&theme=${S.config.settings.theme}#prefs`);

let toastTimer;
/** A hint is not an error, so it is not red. */
/** A message at the bottom. With canUndo it has a button that takes the last change back. */
export function toast(text, hint = false, canUndo = false) {
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => set({ error: '' }), canUndo ? 9000 : hint ? 7000 : Math.min(20000, Math.max(9000, String(text).length * 90))); // long enough to read
  set({ error: text, hint, undoable: canUndo, besides: !canUndo && !!side && sideDoc() !== document && sideDoc().hasFocus() }); // where the user is
}

// ---- Pictures. The app draws every key, so the editor shows exactly what the deck shows.

const wanted = new Map(), shots = new Map(), slots = new Map();
let asking = false;
const shown = new Set();
/** The picture of a key. Until a changed one is ready, the last picture with the same slot name stays. design is an id, designs are some that are not saved yet. */
// sim are values to try the key with instead of the real ones.
export function shot(slot, code, { key, design, size = 90, designs, sim } = {}) {
  const ask = { code, key, design, ...(sim && { sim, slot: 'try ' + slot }) }, pixels = Math.round(size * devicePixelRatio), id = JSON.stringify([ask, pixels, designs]);
  wanted.set(id, { ask, pixels, designs });
  shown.add(id);
  const found = shots.get(id);
  if (found) slots.set(slot, found);
  return found || slots.get(slot) || { image: '', background: '#2a2636' };
}
// ---- Block groups: blocks over several keys, drawn as one plate with their keys on it

/** The outline of a block group with round corners, also the inner ones. Sizes as on the deck: a key is k wide, from key to key it is pw and ph. */
export function groupPath(cells, pw, ph, kx, ky, r) {
  const has = (x, y) => cells.some(c => c[0] === x && c[1] === y), rects = [];
  for (const [x, y] of cells) {
    rects.push([x * pw, y * ph, x * pw + kx, y * ph + ky]);
    if (has(x + 1, y)) rects.push([x * pw + kx, y * ph, (x + 1) * pw, y * ph + ky]); // the gaps between keys of the group are part of it
    if (has(x, y + 1)) rects.push([x * pw, y * ph + ky, x * pw + kx, (y + 1) * ph]);
    if (has(x + 1, y) && has(x, y + 1) && has(x + 1, y + 1)) rects.push([x * pw + kx, y * ph + ky, (x + 1) * pw, (y + 1) * ph]);
  }
  const xs = [...new Set(rects.flatMap(q => [q[0], q[2]]))].sort((a, b) => a - b), ys = [...new Set(rects.flatMap(q => [q[1], q[3]]))].sort((a, b) => a - b);
  const filled = (i, j) => i >= 0 && j >= 0 && i < xs.length - 1 && j < ys.length - 1 && rects.some(q => q[0] <= xs[i] && q[2] >= xs[i + 1] && q[1] <= ys[j] && q[3] >= ys[j + 1]);
  const next = new Map(); // edges clockwise, inside on the right
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) if (filled(i, j)) {
    if (!filled(i, j - 1)) next.set(`${i},${j}`, [i + 1, j]);
    if (!filled(i + 1, j)) next.set(`${i + 1},${j}`, [i + 1, j + 1]);
    if (!filled(i, j + 1)) next.set(`${i + 1},${j + 1}`, [i, j + 1]);
    if (!filled(i - 1, j)) next.set(`${i},${j + 1}`, [i, j]);
  }
  const start = next.keys().next().value, points = [];
  let at = start.split(',').map(Number);
  do { points.push(at); at = next.get(at.join(',')); } while (at.join(',') !== start && points.length < 400);
  const corners = points.map(([i, j]) => [xs[i], ys[j]]).filter((p, n, all) => { const a = all[(n + all.length - 1) % all.length], b = all[(n + 1) % all.length]; return !(a[0] === p[0] && p[0] === b[0] || a[1] === p[1] && p[1] === b[1]); });
  const f = v => Math.round(v * 10) / 10;
  return corners.map((p, n) => {
    const a = corners[(n + corners.length - 1) % corners.length], b = corners[(n + 1) % corners.length], toward = (q, d) => { const len = Math.hypot(q[0] - p[0], q[1] - p[1]); return [p[0] + (q[0] - p[0]) / len * d, p[1] + (q[1] - p[1]) / len * d]; };
    const round = Math.min(r, Math.hypot(a[0] - p[0], a[1] - p[1]) / 2, Math.hypot(b[0] - p[0], b[1] - p[1]) / 2), from = toward(a, round), to = toward(b, round);
    return `${n ? 'L' : 'M'}${f(from[0])} ${f(from[1])}Q${f(p[0])} ${f(p[1])} ${f(to[0])} ${f(to[1])}`;
  }).join('') + 'Z';
}
let uid = 0;
/** A block group as SVG: the plate and, if given, its keys. A piece is { x, y, image } or cut from whole, the picture of the area. */
export function groupSvg({ cells, w, h: hi }, { pw = 157, ph = 159, kx = 139, ky = 139, inset = 9, plate = '#2a2636', rim = '#ffffff30', rimWidth = 3, side = true, pieces, whole } = {}) {
  const id = 'g' + ++uid, path = groupPath(cells, pw, ph, kx, ky, 30), W = (w - 1) * pw + kx, H = (hi - 1) * ph + ky, k = kx - inset * 2, drop = side === true ? 9 : side || 0;
  const keys = (pieces || whole) ? cells.map(([x, y], n) => {
    const own = pieces?.find(p => p.x === x && p.y === y)?.image, src = own || whole, left = x * pw + inset, top = y * ph + inset;
    if (!src) return '';
    const image = own ? `<image href="data:image/png;base64,${src}" x="${left}" y="${top}" width="${k}" height="${k}" preserveAspectRatio="none"/>`
      : `<svg x="${left}" y="${top}" width="${k}" height="${k}" viewBox="${x * 72} ${y * 72} 72 72" preserveAspectRatio="none"><image href="data:image/png;base64,${src}" width="${w * 72}" height="${hi * 72}" preserveAspectRatio="none"/></svg>`;
    return `<clipPath id="${id}${n}"><rect x="${left}" y="${top}" width="${k}" height="${k}" rx="22"/></clipPath><g clip-path="url(#${id}${n})">${image}</g>`;
  }).join('') : '';
  return `<svg viewBox="${-rimWidth} ${-rimWidth} ${W + rimWidth * 2} ${H + rimWidth * 2 + drop}" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">${side ? `<path d="${path}" transform="translate(0 ${drop})" style="fill: color-mix(in srgb, ${plate} 55%, #000)"/>` : ''}<path d="${path}" style="fill: color-mix(in srgb, ${plate} 78%, #000); stroke: ${rim}; stroke-width: ${rimWidth}px"/>${keys}</svg>`;
}
/** A block group in the catalog and next to the name of a key. */
export function shapePicture(shape, pieces, whole, background) {
  const W = (shape.w - 1) * 157 + 139, H = (shape.h - 1) * 159 + 148;
  return h('div', { class: 'shape', style: `aspect-ratio: ${W} / ${H}; width: ${W >= H ? '100%' : `${W / H * 100}%`}`, html: groupSvg(shape, { plate: background || '#48425e', pieces, whole }) });
}
export const picture = image => h('img', { alt: '', draggable: 'false', src: image ? `data:image/png;base64,${image}` : 'data:,' });

async function requestShots(all) {
  if (asking) return;
  const open = [...wanted].filter(([id]) => all ? shown.has(id) : !shots.has(id)); // again only what is on screen, so hidden sensors are not read
  if (all) shown.clear();
  if (!open.length) return;
  asking = true;
  const groups = Map.groupBy(open, ([, w]) => JSON.stringify([w.pixels, w.designs]));
  try {
    for (const group of groups.values()) {
      const { pixels, designs } = group[0][1], drawn = await call('draw', { sketches: group.map(([, w]) => w.ask), size: pixels, designs });
      group.forEach(([id], i) => { shots.set(id, drawn[i]); if (drawn[i].moves) moving.add(id); else moving.delete(id); });
    }
  } finally { asking = false; }
  render();
}
setInterval(() => requestShots(true), 2000); // values change

/** Pictures a second for moving keys in the editor: designer and previews. */
export const fps = () => 30; // smooth in the editor, whatever the deck can show
const moving = new Set(), catalogFps = 20; // many at once, so a little slower than the key that is being edited
(async function animate() {
  for (;;) {
    const started = performance.now(), open = [...wanted].filter(([id]) => moving.has(id) && shown.has(id));
    if (open.length && !asking && !document.hidden) {
      try {
        for (const group of Map.groupBy(open, ([, w]) => JSON.stringify([w.pixels, w.designs])).values()) {
          const { pixels, designs } = group[0][1], drawn = await call('draw', { sketches: group.map(([, w]) => w.ask), size: pixels, designs });
          group.forEach(([id], i) => { shots.set(id, drawn[i]); if (!drawn[i].moves) moving.delete(id); });
        }
        render();
      } catch { }
    }
    await new Promise(done => setTimeout(done, Math.max(1, 1000 / catalogFps - (performance.now() - started))));
  }
})();

// ---- Config. Every change is one step to undo, reaches the deck at once and is saved by the app.

let past = [], future = [], lastTag = '', lastTime = 0, revision = 0;
export const copy = value => structuredClone(value);
export const page = () => S.config.pages.find(p => p.id === S.page) || S.config.pages.find(p => p.id === 'default');
/** The key that is chosen. A touch point does something before anybody changed it. */
export const key = () => page().keys[S.sel] || (S.sel >= TOUCH ? untouched(S.sel) : undefined);
const untouched = number => ({ block: 'touch', options: {}, press: [{ do: 'page', with: number === TOUCH ? '@previous' : '@next' }] });

// ---- The deck whose pages are open. As in DeckModel.cs: keys count from 1, then come the dials, the info bar and the touch points

export const DIAL = 101, BAR = 201, TOUCH = 211;
const USUAL = { columns: 5, rows: 3, dials: 0, bar: false, touch: 0, pedal: false, color: 'black' }, count = (length, from) => Array.from({ length }, (_, i) => from + i);
export const kit = () => S.decks?.find(d => d.serial === S.chosen) || USUAL;
export const keyNumbers = () => count(kit().columns * kit().rows, 1), dialNumbers = () => count(kit().dials, DIAL), touchNumbers = () => count(kit().touch, TOUCH);
/** Every place that can take a block. */
export const places = () => [...keyNumbers(), ...dialNumbers(), ...kit().bar ? [BAR] : []];
export const placeKind = n => n >= TOUCH ? 'touch' : n >= BAR ? 'bar' : n >= DIAL ? 'dial' : '';
/** Units of a place that is no key. */
export const FIELDS = { dial: [200, 100], bar: [248, 58] };
/** The kind of place a block is made for, '' for a key. */
export const fieldOf = code => /^\s*field:\s*['"](dial|bar|touch)['"]/m.exec(code || '')?.[1] || '';
/** A key also works on a dial, everything else only where it belongs. */
export const fitsOn = (code, n) => { const field = fieldOf(code), kind = placeKind(n); return field === kind || !field && kind === 'dial' && shapeOf(code).cells.length === 1; };
export const placeName = n => ({ dial: t`Drehregler ${n - DIAL + 1}`, bar: t('Infoleiste'), touch: n === TOUCH ? t('Sensortaste links') : t('Sensortaste rechts') })[placeKind(n)] || (kit().pedal ? t`Pedal ${n}` : t`Taste ${n}`);
/** Everything a key can react to. */
export const WHENS = ['press', 'hold', 'double', 'left', 'right', 'tap'];
/** Size of the drawn deck. */
export function deckSize({ columns, rows, dials, bar, touch, pedal } = kit()) {
  if (pedal) return [818, 434];
  const w = columns * 157.2 + 54;
  return [w, 114 + rows * 159 + (dials ? 26 + (w - 72) / dials / 2 + 28 + 104 : 0) + (bar || touch ? 104 : 0)];
}

// ---- Blocks and the keys that show them

export const ownBlock = id => S.config.blocks.find(b => b.id === id);
/** The designs of the built-in keys. As in Looks.cs. */
export const STYLES = [['standard', t('Standard')], ['pur', 'Pur'], ['pop', 'Pop']];
/** A built-in block in a design: code and looks. Without a style it is the one of the catalog, from the settings. */
export const shippedBlock = (id, style) => { const b = S.library.find(b => b.id === id); return b?.styles?.[style || S.config.settings.style] ?? b; };
/** Whether a built-in block looks different in the designs. */
export const hasStyles = id => { const b = S.library.find(b => b.id === id); return Object.values(b?.styles || {}).some(x => x.code !== b.code); };
export const codeOf = (id, style) => ownBlock(id)?.code ?? shippedBlock(id, style)?.code ?? '';
export const codeOfKey = k => k ? codeOf(k.block, k.style || 'standard') : '';
/** The same key in each design as pictures to choose from. */
export const stylePicker = (label, k, chosen, save) => h('div', { class: 'group' }, h('strong', {}, label), h('div', { class: cx('variants', fieldOf(codeOf(k.block)) && 'fields') }, STYLES.map(([id, name]) =>
  h('button', { class: id === chosen ? 'on' : '', 'aria-pressed': String(id === chosen), 'aria-label': name, onClick: () => save(id) }, picture(shot(`style ${label} ${id}`, codeOf(k.block, id), { key: { ...k, style: id }, size: 128 }).image), h('span', {}, name)))));
export const nameOf = code => read(code)?.name || /\bname:\s*(['"])(.*?)\1/.exec(code)?.[2] || t('Taste');
export const usedBy = id => S.config.pages.flatMap(p => Object.values(p.keys)).filter(k => k.block === id).length;
export const ownAction = id => S.config.actions.find(a => a.id === id);
export const ownSituation = id => S.config.situations?.find(s => s.id === id);
const withValues = (code, values) => (read(code)?.options || []).map(o => values && o.id in values ? { ...o, value: values[o.id] } : o);
/** The options of a step that runs an own action. */
export const actionOptions = step => withValues(ownAction(step.with)?.code || '', step.options);
/** How many keys a block covers side by side and on top of each other. As in KeyScript.cs. */
/** The keys of a block in its area, in reading order, and the size of the area. As in KeyScript.cs: size: [w, h] or shape: ['##', '#.']. */
export function shapeOf(code) {
  let cells = [];
  const shape = /\n {2}shape: \[([^\]]*)\]/.exec(code || ''), size = /\n {2}size: \[\s*(\d+),\s*(\d+)\s*\]/.exec(code || '');
  if (shape) [...shape[1].matchAll(/'([^']*)'/g)].forEach(([, line], y) => [...line].forEach((c, x) => { if (c === '#' && x < 9 && y < 4) cells.push([x, y]); }));
  else if (size) for (let y = 0; y < Math.min(4, Math.max(1, +size[2])); y++) for (let x = 0; x < Math.min(9, Math.max(1, +size[1])); x++) cells.push([x, y]);
  if (!cells.length) cells = [[0, 0]];
  const left = Math.min(...cells.map(c => c[0])), top = Math.min(...cells.map(c => c[1]));
  cells = cells.map(([x, y]) => [x - left, y - top]).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  return { cells, w: Math.max(...cells.map(c => c[0])) + 1, h: Math.max(...cells.map(c => c[1])) + 1 };
}
export const spanOf = code => { const s = shapeOf(code); return [s.w, s.h]; };
/** Where the area of a block starts when it is on this key: it is on its first key. */
export const originOf = (number, { cells }) => { const { columns } = kit(); return [(number - 1) % columns - cells[0][0], Math.floor((number - 1) / columns) - cells[0][1]]; };
/** The keys a block covers when it is on this key. */
export function cellsOf(number, shape) {
  if (number >= DIAL) return [number];
  const [column, row] = originOf(number, shape), { columns, rows } = kit();
  return shape.cells.map(([x, y]) => [column + x, row + y]).filter(([c, r]) => c >= 0 && c < columns && r >= 0 && r < rows).map(([c, r]) => r * columns + c + 1);
}
/** For every key under a block over several keys, the key the block is on. As in KeyRunner.CoverOf. */
export function coverOf(keys) {
  const cover = {};
  for (const n of Object.keys(keys).map(Number).sort((a, b) => a - b)) if (!cover[n] && keys[n]?.block) { const cells = cellsOf(n, shapeOf(codeOfKey(keys[n]))); if (cells.length > 1) for (const c of cells) cover[c] ??= n; }
  return cover;
}
export const optionsOf = k => withValues(codeOfKey(k), k.options);
/** The steps of a key for "press", "hold" or "double". null when the code of the block decides. */
export const stepsOf = (k, when) => k[when] ?? (read(codeOfKey(k)) ? read(codeOfKey(k))[when] : []);

/** Changes with the same tag in a row count as one step, for example while typing. */
export function edit(change, tag) {
  const now = Date.now(), next = copy(S.config);
  change(next, next.pages.find(p => p.id === page().id));
  if (!tag || tag !== lastTag || now - lastTime > 1500) past.push(S.config);
  if (past.length > 100) past.shift();
  future = [];
  [lastTag, lastTime] = [tag, now];
  S.config = next;
  send();
  render();
}
export const editKey = (change, tag) => edit((_, p) => change(S.sel >= TOUCH ? p.keys[S.sel] ??= untouched(S.sel) : p.keys[S.sel]), tag);
// In the editor of a key or action, undo works on its draft, see setCode.
const draftNow = () => S.edit.draft ?? (S.edit.action ? ownAction(S.edit.id) : ownBlock(S.edit.id))?.code ?? S.edit.code;
/** Stands for the last change. As long as it is the same, undo takes back that change. Changed settings keep it. */
export const lastStep = () => past.at(-1)?.pages;
export const canUndo = () => S.edit ? !!S.edit.past?.length : past.length > 0, canRedo = () => S.edit ? !!S.edit.future?.length : future.length > 0;
export const undo = () => S.edit ? draftStep(S.edit.past, S.edit.future) : step(past, future), redo = () => S.edit ? draftStep(S.edit.future, S.edit.past) : step(future, past);
function draftStep(from, to) {
  if (!from?.length) return;
  to.push(draftNow());
  S.edit.draft = from.pop();
  S.fresh = [];
  if (S.part >= 0) S.part = -1;
  render();
}
function step(from, to) {
  if (!from.length) return;
  to.push(S.config);
  S.config = from.pop();
  lastTag = '';
  S.fresh = [];
  if (S.edit && S.part >= 0) S.part = -1;
  if (!S.config.pages.some(p => p.id === S.page)) show('default');
  send();
  render();
}
let saved = '';
/** Sends the changes to the editor's own pictures. The deck gets them on saving. With live on they are on the deck and saved at once. */
const send = () => { if (S.live) { saved = JSON.stringify(S.config); late(); } S.dirty = JSON.stringify(S.config) !== saved; post({ type: 'config', config: S.config, revision: ++revision }); keepHistory(); };
/** The last 20 steps stay undoable after a restart, as long as the deck still has the same setup. */
let keepTimer = 0;
/** After an import the old steps belong to another setup. */
export function forgetHistory() { past = []; future = []; keepHistory(); }

function keepHistory() {
  clearTimeout(keepTimer);
  keepTimer = setTimeout(() => { try { localStorage.setItem('deck.history', JSON.stringify({ now: S.config, past: past.slice(-20), future: future.slice(-20) })); } catch { localStorage.removeItem('deck.history'); } }, 400);
}
function restoreHistory(config) {
  try {
    const kept = JSON.parse(localStorage.getItem('deck.history') || 'null');
    if (kept && JSON.stringify(kept.now) === JSON.stringify(config)) { past = kept.past; future = kept.future; }
  } catch { }
}
/** Settings work at once: they skip the save button and the undo steps. */
export function setting(change) {
  const next = copy(S.config); change(next.settings);
  const names = [...new Set([...Object.keys(S.config.settings), ...Object.keys(next.settings)])].filter(n => JSON.stringify(S.config.settings[n]) !== JSON.stringify(next.settings[n]));
  if (!names.length) return Promise.resolve();
  const patch = c => { const settings = { ...c.settings }; for (const n of names) { if (next.settings[n] === undefined) delete settings[n]; else settings[n] = next.settings[n]; } return { ...c, settings }; };
  const base = patch(JSON.parse(saved)); saved = JSON.stringify(base);
  past = past.map(patch); future = future.map(patch);
  S.config = next; S.dirty = JSON.stringify(S.config) !== saved;
  keepHistory(); render();
  return call('setting', { config: S.config, text: names.join(',') });
}
// What is saved while the deck is not connected gets there later. The editor remembers that for each deck, also when it was closed.
const LATE = 'deck.late.';
export const isLate = () => !!localStorage.getItem(LATE + (S.chosen || ''));
function late() {
  if (!S.control || S.control === 'ok') return false;
  localStorage.setItem(LATE + (S.chosen || ''), '1');
  return true;
}
/** Whether the app drives the deck, asked again and again. */
export function controlIs(control) {
  if (control === 'ok' && (isLate() || localStorage.getItem(LATE))) {
    localStorage.removeItem(LATE + (S.chosen || '')); localStorage.removeItem(LATE);
    toast(t('Dein Deck ist verbunden und zeigt jetzt alle Änderungen.'), true);
  }
  if (control !== S.control) set({ control });
}
/** Changes to a deck are saved before the editor goes to another one. */
export const savedFirst = go => { if (S.dirty) set({ ask: { title: t('Erst speichern?'), text: t('Deine Änderungen an diesem Deck werden gespeichert, bevor du zum anderen wechselst.'), ok: t('Speichern und wechseln'), run: go } }); else go(); };
export async function save() {
  const text = JSON.stringify(S.config);
  if (!await call('save', {})) return;
  saved = text;
  S.dirty = JSON.stringify(S.config) !== saved;
  toast(late() ? t('Gespeichert. Dein Deck zeigt es, sobald es verbunden ist.') : t('Gespeichert.'), true);
}
export const setLive = (on, sure) => { if (on && S.dirty && !sure) { set({ askLive: true }); return; } S.askLive = false; S.live = on; localStorage.setItem('deck.live', on ? '1' : '0'); if (on) { saved = JSON.stringify(S.config); S.dirty = false; } call('live', { on, page: S.page }); render(); };
/** The save button, and next to it a clear sign while something is not saved yet. */
export const saveButton = () => !S.live && h('button', { class: cx('saveit', S.dirty && 'due'), key: 'saveit', disabled: !S.dirty, 'aria-label': t('Speichern'), 'data-tip': S.dirty ? t('Speichern: erst dann zeigt dein Deck die Änderungen (Strg+S)') : t('Alles gespeichert'), onClick: save }, icon('save'));
/** Asked by the window when it is about to close with changes that are not saved. */
export const closingBox = () => S.askLive ? liveBox() : S.closing && h('div', { class: 'scrim', key: 'closing', onClick: e => { if (e.target === e.currentTarget) set({ closing: false }); } },
  h('div', { class: 'askbox', role: 'alertdialog', 'aria-labelledby': 'asktitle' }, h('h2', { id: 'asktitle' }, t('Noch nicht gespeichert')),
    h('p', {}, t('Du hast Änderungen, die dein Deck noch nicht kennt. Willst du sie speichern, bevor der Editor zugeht?')),
    h('div', { class: 'askrow' }, button(t('Abbrechen'), () => set({ closing: false }), 'pill'), button(t('Nicht speichern'), () => call('window', { text: 'close-drop' }), 'pill del'),
      button([icon('save'), t('Speichern und schließen')], () => call('window', { text: 'close-save' }), 'pill main'))));
/** Asked before Auto-Sync starts while there are changes the deck does not have yet. */
const liveBox = () => h('div', { class: 'scrim', key: 'asklive', onClick: e => { if (e.target === e.currentTarget) set({ askLive: false }); } },
  h('div', { class: 'askbox', role: 'alertdialog', 'aria-labelledby': 'livetitle' }, h('h2', { id: 'livetitle' }, t('Auto-Sync einschalten?')),
    h('p', {}, t('Du hast schon Änderungen gemacht, die noch nicht gespeichert sind. Mit Auto-Sync kommen sie sofort auf dein Deck und werden gespeichert.')),
    h('div', { class: 'askrow' }, button(t('Abbrechen'), () => set({ askLive: false }), 'pill'), button(t('Auto-Sync einschalten'), () => setLive(true, true), 'pill main'))));
export const isFresh = frame => frame.revision >= revision && frame.page === S.page;
let started = false;
export function configLoaded(data) {
  const first = !started;
  started = true;
  if (!first && data.chosen !== S.chosen) Object.assign(S, { sel: 0, mode: S.mode === 'key' ? 'lib' : S.mode, frame: null, scene: null, control: undefined }); // another deck has other places
  past = []; future = [];
  if (first) restoreHistory(data.config);
  Object.assign(S, { config: data.config, images: data.images, autostart: data.autostart, clock: data.clock, signs: data.signs, helper: data.helper, app: data.app, decks: data.decks || [], chosen: data.chosen, aiState: null, mode: !first ? S.mode : location.hash === '#prefs' ? 'prefs' : 'lib' });
  if (S.config.settings.language !== language) return restart();
  history.replaceState(null, '', location.pathname + location.search); // the settings only open again after a change of language
  if (first && data.shown) S.page = data.shown; // the page the deck shows right now
  if (!S.config.pages.some(p => p.id === S.page)) S.page = 'default';
  revision = 0;
  saved = JSON.stringify(S.config);
  S.dirty = false;
  look();
  render();
  if (first && localStorage.getItem('deck.live') === '1' && !S.live) setLive(true, true); // as it was when the editor closed
}

// ---- Panes the user can make wider or narrower, remembered between starts

const WIDTHS = { stage: [420, 240, 900], code: [440, 300, 900], side: [380, 280, 640], tools: [196, 150, 380], props: [272, 220, 520], codeside: [272, 220, 560], chat: [300, 240, 600], mid: [280, 200, 560], flowside: [300, 240, 560] };
const widths = (() => { try { return JSON.parse(localStorage.getItem('deck.widths') || '{}'); } catch { return {}; } })();
export const widthOf = name => widths[name] || WIDTHS[name][0];
export const applyWidths = () => { for (const name in WIDTHS) document.documentElement.style.setProperty('--w-' + name, widthOf(name) + 'px'); };
/** A handle on the edge of a pane. way is 1 when dragging right makes the pane wider, -1 when dragging left does. A double click gives back the normal width. */
export const sizer = (name, way, style) => h('i', { class: cx('sizer', style === 'left: 0' && 'edge'), style, 'aria-label': t('Ziehen für mehr oder weniger Platz, Doppelklick für die normale Breite'), onDblClick: () => { delete widths[name]; localStorage.setItem('deck.widths', JSON.stringify(widths)); applyWidths(); render(); },
  onPointerDown: e => {
    e.preventDefault();
    const [, min, max] = WIDTHS[name], start = e.clientX, from = widthOf(name);
    const move = ev => { widths[name] = Math.round(Math.min(max, Math.max(min, from + (ev.clientX - start) * way))); applyWidths(); render(); };
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); document.body.classList.remove('sizing'); localStorage.setItem('deck.widths', JSON.stringify(widths)); };
    addEventListener('pointermove', move); addEventListener('pointerup', up); document.body.classList.add('sizing');
  } });
applyWidths();
/** Room under the deck for the notes about updates and the deck itself. */
export const noteRoom = () => { const notes = (S.control && S.control !== 'ok' ? 1 : 0) + (S.helper?.update ? 1 : 0) + (S.app?.update ? 1 : 0); document.body.style.setProperty('--notes', notes); return notes && notes * 72 + 24; };
export const deckScale = () => { const [w, tall] = deckSize(); return Math.max(0.25, Math.min(1.2, (innerWidth - widthOf('side') - 10 - 170) / w, (innerHeight - 122 - noteRoom()) / (tall + 23))); };
/** Asks for live pictures of the open page. */
export const look = () => post({ type: 'view', page: S.page, size: Math.round(139 * deckScale() * devicePixelRatio) });
export function show(id) {
  Object.assign(S, { page: id, menu: false, context: null, pageFind: '', sel: 0, mode: 'lib', frame: null, scene: null });
  look();
  render();
}

// ---- Hover texts. They appear at once for every element with data-tip.

const tip = document.createElement('div');
tip.className = 'tip';
document.body.append(tip);
let tipped = null;
function showTip(target, y) {
  const node = S.drag ? null : target?.closest?.('[data-tip]') || null;
  tipped = node;
  tip.classList.toggle('show', !!node);
  if (!node) return;
  tip.textContent = node.dataset.tip;
  const b = node.getBoundingClientRect(), w = tip.offsetWidth, below = b.bottom + 10 + tip.offsetHeight < innerHeight;
  if (b.height > innerHeight / 3) { // a tall edge like a pane border: the text goes beside it, at the height of the mouse
    tip.style.left = (b.left - w - 10 > 8 ? b.left - w - 10 : b.right + 10) + 'px';
    tip.style.top = Math.max(8, Math.min(innerHeight - tip.offsetHeight - 8, (y ?? b.top + b.height / 2) - tip.offsetHeight / 2)) + 'px';
    return;
  }
  tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, b.left + b.width / 2 - w / 2)) + 'px';
  tip.style.top = (below ? b.bottom + 10 : b.top - tip.offsetHeight - 10) + 'px';
}
addEventListener('pointerover', e => showTip(e.target, e.clientY));
addEventListener('focusin', e => showTip(e.target.matches(':focus-visible:not(textarea, input)') ? e.target : null)); // not over a field while the user writes
addEventListener('input', () => showTip(null));
addEventListener('pointerdown', () => showTip(null));
new MutationObserver(() => { if (tipped && !tipped.isConnected) showTip(null); }).observe(document.getElementById('app'), { childList: true, subtree: true });

// ---- Parts used by all views

export const cx = (...list) => list.filter(Boolean).join(' ');
const svg = (size, inner, width = 2.4) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
export const ICONS = {
  user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4.500 20c0-3.800 3.300-6 7.500-6s7.500 2.200 7.500 6"/></svg>',
  tidy: svg(22, '<path d="M4 6 H20 M8 10 H20 M8 14 H17 M4 18 H14"/>'), wrap: svg(22, '<path d="M4 6 H20 M4 12 H17 A3 3 0 0 1 17 18 H12 M14 15.500 L11.500 18 L14 20.500 M4 18 H8"/>'),
  book: svg(22, '<path d="M4 5.5 A2 2 0 0 1 6 3.5 H11 A1 1 0 0 1 12 4.5 V20 A1.5 1.5 0 0 0 10.5 18.5 H4 Z M20 5.5 A2 2 0 0 0 18 3.5 H13 A1 1 0 0 0 12 4.5 V20 A1.5 1.5 0 0 1 13.5 18.5 H20 Z"/>'),
  close: svg(20, '<path d="M5 5 L19 19 M19 5 L5 19"/>', 3), remove: svg(17, '<path d="M4 4 L20 20 M20 4 L4 20"/>', 3.4), add: svg(17, '<path d="M12 3 V21 M3 12 H21"/>', 3.4), plus: svg(28, '<path d="M12 3 V21 M3 12 H21"/>', 2.6),
  down: svg(20, '<path d="M5 8 L12 16 L19 8"/>', 3), back: svg(20, '<path d="M15 4 L7 12 L15 20"/>', 3), undo: svg(22, '<path d="M8.500 4.500 L4 9 L8.500 13.500 M4 9 H14.500 A5.500 5.500 0 0 1 14.500 20 H9"/>'),
  calendar: svg(22, '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10 H20.5 M8 3 V7 M16 3 V7"/>'),
  redo: svg(22, '<path d="M15.5 4.5 L20 9 L15.5 13.5 M20 9 H9.5 A5.5 5.5 0 0 0 9.5 20 H15"/>'), pen: svg(22, '<path d="M4 20 L5 15.5 L16 4.5 A2.1 2.1 0 0 1 19.5 8 L8.5 19 Z"/>'), trash: svg(20, '<path d="M4 7 H20 M9 7 V4 H15 V7 M6.5 7 L7.5 20 H16.5 L17.5 7"/>'),
  saveTo: svg(20, '<path d="M12 4 V15 M7 10 L12 15 L17 10 M4 19 H20"/>'), loadFrom: svg(20, '<path d="M12 15 V4 M7 9 L12 4 L17 9 M4 19 H20"/>'),
  sun: svg(20, '<circle cx="12" cy="12" r="4"/><path d="M12 2.500 V4.500 M12 19.500 V21.500 M2.500 12 H4.500 M19.500 12 H21.500 M5.300 5.300 L6.700 6.700 M17.300 17.300 L18.700 18.700 M18.700 5.300 L17.300 6.700 M6.700 17.300 L5.300 18.700"/>'),
  power: svg(20, '<path d="M12 3 V11"/><path d="M6.8 6.5 A8 8 0 1 0 17.2 6.5"/>'), grip: svg(14, '<circle cx="8" cy="5" r="1.3"/><circle cx="16" cy="5" r="1.3"/><circle cx="8" cy="12" r="1.3"/><circle cx="16" cy="12" r="1.3"/><circle cx="8" cy="19" r="1.3"/><circle cx="16" cy="19" r="1.3"/>', 2),
  copy: svg(20, '<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 5 A2 2 0 0 0 14 4 H6 A2 2 0 0 0 4 6 V14 A2 2 0 0 0 5 16"/>'), twice: svg(20, '<rect x="8" y="8" width="12.5" height="12.5" rx="3"/><path d="M16 5 A1.5 1.5 0 0 0 14.5 3.5 H6.5 A3 3 0 0 0 3.5 6.5 V14.5 A1.5 1.5 0 0 0 5 16"/><path d="M14.25 11.5 V17 M11.5 14.25 H17"/>'), paste: svg(20, '<rect x="5" y="5" width="14" height="16" rx="2.5"/><path d="M9 3 H15 V7 H9 Z"/>'),
  mine: svg(20, '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5 A7.5 7.5 0 0 1 19.5 20.5"/>', 3), spark: svg(19, '<path d="M9 3 L11.200 9.800 L18 12 L11.200 14.200 L9 21 L6.800 14.200 L0.500 12 L6.800 9.800 Z"/><path d="M19 2 L20 5 L23 6 L20 7 L19 10 L18 7 L15 6 L18 5 Z"/>', 0.1).replace('fill="none"', 'fill="currentColor"'), send: svg(24, '<path d="M12 20 V5 M5 12 L12 5 L19 12"/>', 3),
  gear: svg(24, '<circle cx="12" cy="12" r="3"/><path d="M19.400 15a1.650 1.650 0 0 0 .330 1.820l.060.060a2 2 0 0 1-2.830 2.830l-.060-.060a1.650 1.650 0 0 0-2.820 1.180V21a2 2 0 0 1-4 0v-.090A1.650 1.650 0 0 0 7.180 19.730l-.060.060a2 2 0 0 1-2.830-2.830l.060-.060A1.650 1.650 0 0 0 3.090 14H3a2 2 0 0 1 0-4h.090A1.650 1.650 0 0 0 4.270 7.180l-.060-.060a2 2 0 0 1 2.830-2.830l.060.060A1.650 1.650 0 0 0 10 3.090V3a2 2 0 0 1 4 0v.090a1.650 1.650 0 0 0 2.820 1.180l.060-.060a2 2 0 0 1 2.830 2.830l-.060.060A1.650 1.650 0 0 0 20.910 10H21a2 2 0 0 1 0 4h-.090a1.650 1.650 0 0 0-1.510 1z"/>', 2),
};
Object.assign(ICONS, {
  send: svg(24, '<path d="M12 20 V5 M5 12 L12 5 L19 12"/>', 3),
  next: svg(18, '<path d="M9 4 L17 12 L9 20"/>', 3), code: svg(20, '<path d="M8 6 L2.5 12 L8 18 M16 6 L21.5 12 L16 18"/>'), brush: svg(20, '<path d="M4 20 C4 16 5.5 14.5 8 14.5 A2.8 2.8 0 0 1 9.5 19 C8 20.5 6 20.5 4 20 Z M10 14 L19 4.5 A1.5 1.5 0 0 1 21 6.5 L12 16"/>'),
  home: svg(20, '<path d="M4 11 L12 4 L20 11 V20 H4 Z"/>'), lock: svg(20, '<rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11 V8 A4 4 0 0 1 16 8 V11"/>'), moon: svg(20, '<path d="M19.5 14.5 A8.5 8.5 0 1 1 10 4 A7 7 0 0 0 19.5 14.5 Z"/>'), game: svg(20, '<rect x="2.5" y="7" width="19" height="11" rx="5.5"/><path d="M8 10.5 V14.5 M6 12.5 H10 M15.5 12.5 H15.6"/>'),
  smile: svg(20, '<circle cx="12" cy="12" r="8.5"/><path d="M9 10h.01M15 10h.01M8.5 14.5a4.5 4.5 0 0 0 7 0"/>'), tap: svg(20, '<rect x="4" y="4" width="16" height="16" rx="4.5"/><circle cx="12" cy="12" r="2.5"/>'), save: svg(20, '<path d="M5.5 3.5 H15.5 L20.5 8.5 V18.5 A2 2 0 0 1 18.5 20.5 H5.5 A2 2 0 0 1 3.5 18.5 V5.5 A2 2 0 0 1 5.5 3.5 Z"/><path d="M8 3.5 V8 H14.5 V3.5"/><path d="M7.5 20.5 V14.5 A1 1 0 0 1 8.5 13.5 H15.5 A1 1 0 0 1 16.5 14.5 V20.5"/>'), app: svg(20, '<rect x="3" y="4.5" width="18" height="15" rx="3"/><path d="M3 9.5 H21"/>'), link: svg(20, '<path d="M10 14 A4 4 0 0 0 16 14 L19 11 A4 4 0 0 0 13 5 L12 6 M14 10 A4 4 0 0 0 8 10 L5 13 A4 4 0 0 0 11 19 L12 18"/>'),
  number: svg(20, '<path d="M4 18 L9 11 L13 14.5 L20 6"/>'), globe: svg(20, '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12 H20.5 M12 3.5 C7 9 7 15 12 20.5 C17 15 17 9 12 3.5"/>'), file: svg(20, '<path d="M6 3 H14 L19 8 V21 H6 Z M14 3 V8 H19"/>'), text: svg(20, '<path d="M5 6 H19 M12 6 V19"/>'),
});
Object.assign(ICONS, {
  sent: svg(20, '<path d="M12 19.500 V4.500 M5.500 11 L12 4.500 L18.500 11"/>'),
received: svg(20, '<path d="M12 4.500 V19.500 M5.500 13 L12 19.500 L18.500 13"/>'),
restart: svg(20, '<path d="M5.070 16 A8 8 0 1 0 6.340 6.340 L3.800 8.900 M3.800 3.800 V8.900 H8.900"/>'),
  miclevel: svg(20, '<clipPath id="miccap"><rect x="9" y="3" width="6" height="11" rx="3"/></clipPath><g clip-path="url(#miccap)"><rect class="level" x="9" y="3" width="6" height="11"/></g><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5 A6.5 6.5 0 0 0 18.5 11.5 M12 18 V21"/>'),
  mic: svg(20, '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5 A6.5 6.5 0 0 0 18.5 11.5 M12 18 V21"/>'), micoff: svg(20, '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5 A6.5 6.5 0 0 0 18.5 11.5 M12 18 V21 M4 3 L20 21"/>'), voice: svg(22, '<path d="M4 10 V14 M8 7 V17 M12 4 V20 M16 8 V16 M20 10.5 V13.5"/>', 2.6), check: svg(20, '<path d="M4.5 12.5 L10 18 L20 6.5"/>', 3),
  ask: svg(20, '<circle cx="12" cy="12" r="9"/><path d="M9.300 9.500 A2.800 2.800 0 1 1 12 13 V13.700 M12 16.900 V17"/>'), bolt: svg(20, '<path d="M13 3 L5 13.5 H11.5 L10.500 21 L19 10 H12.500 Z"/>'),
  keys: svg(20, '<rect x="2.500" y="6" width="19" height="12.500" rx="3"/><path d="M7.500 14.800 H16.500 M6.800 10.300 H6.900 M10.300 10.300 H10.400 M13.700 10.300 H13.800 M17.100 10.300 H17.200"/>'), sound: svg(20, '<path d="M4 9.500 V14.500 H7.500 L12 18.500 V5.500 L7.500 9.500 Z M15.500 9 A4.200 4.200 0 0 1 15.500 15 M18 6.500 A7.700 7.700 0 0 1 18 17.500"/>'), clock: svg(20, '<circle cx="12" cy="12" r="8.500"/><path d="M12 7.500 V12 L15 14"/>'),
  popout: svg(20, '<path d="M13 4.500 H19.500 V11 M19.500 4.500 L11.500 12.500 M9.500 6 H6.500 A2 2 0 0 0 4.500 8 V17.500 A2 2 0 0 0 6.500 19.500 H16 A2 2 0 0 0 18 17.500 V14.500"/>'),
  bell: svg(20, '<path d="M6 16.500 V11 A6 6 0 0 1 18 11 V16.500 L19.500 18 H4.500 Z M10.300 21 H13.700"/>'), mouse: svg(20, '<rect x="6.500" y="3" width="11" height="18" rx="5.500"/><path d="M12 7 V10.500"/>'), full: svg(20, '<path d="M4 9 V4 H9 M20 9 V4 H15 M4 15 V20 H9 M20 15 V20 H15"/>'), pin: svg(20, '<path d="M8.500 3.500 H15.500 M9.500 3.500 V9.500 L6.500 13.500 H17.500 L14.500 9.500 V3.500 M12 13.500 V20.500"/>'), popin: svg(20, '<path d="M11.500 6.500 V12.500 H17.500 M19.500 4.500 L11.500 12.500 M8 6 H6.500 A2 2 0 0 0 4.500 8 V17.500 A2 2 0 0 0 6.500 19.500 H16 A2 2 0 0 0 18 17.500 V16"/>'),
  play: svg(20, '<path d="M7 4.5 L19 12 L7 19.5 Z"/>'),
  image: svg(20, '<rect x="3" y="4.5" width="18" height="15" rx="3"/><circle cx="8.5" cy="10" r="1.5"/><path d="M4 17.5 L10 13 L13.5 15.5 L17 12 L21 15.5"/>'), graph: svg(20, '<path d="M3 17 L8 10 L12 14 L16 6 L21 12"/><path d="M3 21 H21"/>'), bar: svg(20, '<rect x="3" y="9" width="18" height="6" rx="3"/><path d="M6 12 H13" stroke-width="3.5"/>'), ring: svg(20, '<path d="M6 18.5 A9 9 0 1 1 18 18.5"/>'), rect: svg(20, '<rect x="4" y="4" width="16" height="16" rx="3"/>'), circle: svg(20, '<circle cx="12" cy="12" r="8.5"/>'),
  up: svg(20, '<path d="M5 16 L12 8 L19 16"/>', 3), grid: svg(20, '<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>'),
});
export const icon = name => h('span', { html: ICONS[name], style: 'display: flex' });
/** A round button that only shows an icon. The hover text says what it does. */
export const iconButton = (name, text, onClick, style = 'round', more) => h('button', { class: style, 'aria-label': text, 'data-tip': text, onClick, ...more }, icon(name));
/** Grey shimmering stand-ins while something loads: 'field' (label and box), 'row' (like a saved key) or 'line'. */
export const skeleton = (...kinds) => h('div', { class: 'skeletons', 'aria-busy': 'true', 'aria-label': t('Lädt …') }, kinds.map(kind => kind === 'field' ? h('div', { class: 'skel-field' }, h('i', { class: 'skel short' }), h('i', { class: 'skel box' }))
  : kind === 'row' ? h('i', { class: 'skel row' }) : h('i', { class: 'skel line' })));
/** A small turning ring with a text, for waiting on something. */
export const loading = text => h('p', { class: 'loading quiet small', role: 'status' }, h('i', { class: 'spinner', 'aria-hidden': 'true' }), text);
export const button = (text, onClick, style = 'wide soft', more) => h('button', { class: style, onClick, ...more }, text);

let fieldId = 0;
export const resetIds = () => { fieldId = 0; };
export const field = (label, control) => h('label', { class: 'field' }, label, control);
export const textField = (label, value, save, more) => field(label, h('input', { value: value ?? '', onInput: e => save(e.target.value), spellcheck: 'false', ...more }));
/** Saves when the field is left, because half a number or path is not valid. */
export const lateField = (label, value, save, more) => field(label, h('input', { value: value ?? '', onChange: e => save(e.target.value), onKeyDown: e => { if (e.key === 'Enter') e.target.blur(); }, spellcheck: 'false', ...more }));
/** Seconds a key can wait between two values. The first is the fastest the app allows, so the PC is not kept busy. */
export const EVERY = [0.5, 1, 2, 5, 10, 30, 60, 300, 900];
/** The colors of the whole app, the same in every color field. */
export const COLORS = ['#FF6B5E', '#FFD84D', '#4FD08A', '#2B62F0', '#FFFFFF'];
export const palette = () => S.config?.settings?.colors?.length ? S.config.settings.colors : COLORS;
export const setPalette = list => setting(s => { s.colors = list; });
export const secondsText = s => s >= 60 ? `${numberText(Math.round(s / 6) / 10)} min` : `${numberText(s)} s`;
/** A select for how often a value comes. '' stands for "as the block says" when base is given. */
/** A slider over the steps of EVERY. With base the key may have no own value, then it shows the base and offers a way back to it. */
export function everyField(label, value, save, base) {
  const shown = value || base || 1, list = [...new Set([...EVERY, shown])].sort((a, b) => a - b), at = list.indexOf(shown);
  return h('div', { class: 'field every' }, h('span', { class: 'rangehead' }, label, h('span', {}, secondsText(shown), base && !value ? t(' (Standard)') : '')),
    h('input', { type: 'range', min: 0, max: list.length - 1, step: 1, value: at, 'aria-label': label, 'aria-valuetext': secondsText(shown), onInput: e => save(Math.max(EVERY[0], list[Number(e.target.value)])) }),
    h('span', { class: 'ends' }, h('span', {}, secondsText(list[0])), base && value ? h('button', { class: 'link', onClick: () => save(undefined) }, t`Zurück zum Standard (${secondsText(base)})`) : null, h('span', {}, secondsText(list[list.length - 1]))));
}
export const numberText = number => String(number ?? '').replace('.', ['en', 'zh'].includes(language) ? '.' : ',');
/** With empty the field may be empty, which saves null. */
export const numberField = (label, value, save, empty) => lateField(label, numberText(value), text => {
  const number = Number(text.trim().replace(',', '.'));
  if (text.trim() !== '' && Number.isFinite(number)) save(number); else if (empty && text.trim() === '') save(null);
  render();
}, { inputmode: 'decimal', placeholder: empty ? t('aus') : undefined });
export const options = list => list.map(([value, name]) => Array.isArray(name) ? h('optgroup', { label: value }, options(name)) : h('option', { value }, name));
/** more: 'data-search' gives the list a search, for lists that grow with what the user makes. 'data-create' with onCreate adds an entry at its top that makes a new one, see popups.js. */
export const pickField = (label, value, list, save, more) => field(label, h('select', { value: value ?? '', onChange: e => save(e.target.value), ...more }, options(list)));
export const searchField = (label, value, list, save, more) => pickField(label, value, list, save, { 'data-search': true, ...more });
let appsAt = 0;
/** Asks for the programs with a window, for S.apps. */
export async function loadApps() {
  if (Date.now() - appsAt < 3000) return;
  appsAt = Date.now();
  set({ apps: await call('apps') });
}
export const rangeField = (label, value, min, max, save, suffix = '', step = 1) => h('label', { class: 'field' }, h('span', { class: 'rangehead' }, label, h('span', {}, `${value}${suffix}`)), h('input', { type: 'range', min, max, step, value, onInput: e => save(Number(e.target.value)) }));
export const switchField = (label, value, save) => h('button', { class: 'switch' + (value ? ' on' : ''), role: 'switch', 'aria-checked': String(!!value), onClick: () => save(!value) }, label, h('i'));

/** A big button with an icon, a name and an explanation. */
export const choice = (image, name, text, onClick, { on, more, badge, at } = {}) => h('button', { class: 'when' + (on ? ' on' : ''), 'data-at': at, 'aria-pressed': on === undefined ? undefined : String(!!on), onClick }, h('span', { class: 'ic', html: ICONS[image] }), h('span', {}, h('strong', {}, name), text && h('small', {}, text)), badge && h('span', { class: 'badge cut' }, badge), more && icon(more));

// ---- What was made by an AI

/** How the user writes times and dates: as in Windows, or as in the settings. */
const timePattern = () => ({ 24: 'HH:mm', 12: 'h:mm tt' })[S.config?.settings.hours] || S.clock?.time || 'HH:mm';
const inZone = () => ({ timeZone: S.config?.settings.zone || S.clock?.zone });
export const timeText = (date, pattern = timePattern()) => date.toLocaleTimeString('en-US', { ...inZone(), hour: /hh/i.test(pattern) ? '2-digit' : 'numeric', minute: '2-digit', hourCycle: pattern.includes('H') ? 'h23' : 'h12' });
export function dateText(date, pattern = S.config?.settings.dates) {
  if (!pattern || pattern === 'system') pattern = S.clock?.date || 'yyyy-MM-dd';
  const part = Object.fromEntries(new Intl.DateTimeFormat('en-US', { ...inZone(), year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date).map(p => [p.type, p.value]));
  return pattern.replace(/y+|M+|d+/g, x => { const value = part[{ y: 'year', M: 'month', d: 'day' }[x[0]]]; return x[0] === 'y' ? value.slice(x.length < 3 ? -2 : 0) : x.length > 1 ? value : String(Number(value)); });
}
const day = date => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
/** "Claude Code, heute 18:52" for keys, blocks, pages and designs made by an AI. */
export function madeBy({ by, at }) {
  if (!by) return '';
  const date = new Date(at), days = Math.round((day(new Date()) - day(date)) / 864e5), time = isNaN(date) ? '' : timeText(date), who = by === 'app' ? t('KI-Chat in der App') : by;
  return isNaN(date) ? who : `${who}, ${days === 0 ? t('heute') : days === 1 ? t('gestern') : date.toLocaleDateString(locale, { day: 'numeric', month: 'long' })} ${time}`;
}
/** The mark on a catalog tile of an own block. */
export const spark = thing => thing?.own && h('span', { class: 'spark mine', 'aria-hidden': 'true', html: ICONS.mine });
/** The list in the order of ids, what is not in there comes last. */
const inOrder = (list, ids, idOf) => { const at = x => { const i = ids.indexOf(idOf(x)); return i < 0 ? ids.length : i; }; return [...list].sort((a, b) => at(a) - at(b)); };
/** The built-in categories: stable German name and shown name. */
export const shippedGroups = () => new Map(S.library.filter(b => b.group).map(b => [b.group, b.category]));
/** The categories of the catalog in their order: group (id of an own one, stable German name of a built-in one) and shown name. */
export function groups() {
  const shipped = shippedGroups(), list = S.config.categories || [], gone = S.config.categoriesGone || [];
  const all = [...[...shipped].filter(([id]) => !gone.includes(id)).map(([id, name]) => [id, list.find(c => c.id === id)?.name || name]), ...list.filter(c => !shipped.has(c.id)).map(c => [c.id, c.name])];
  return inOrder(all, (S.config.catalogOrder || []).map(o => o.id), ([id]) => id);
}
/** What the catalog has in a category, in its order. An empty group has the blocks that are in none. */
export function blocksIn(group) {
  const known = new Set(groups().map(([id]) => id)), here = id => (known.has(id) ? id : '') === group;
  const list = [...S.config.blocks.filter(b => here(b.category)).map(b => ({ ...b, name: nameOf(b.code), own: true })), ...S.library.filter(b => !b.hidden && here(S.config.keyCategories?.[b.id] ?? b.group))];
  return inOrder(list, S.config.catalogOrder?.find(o => o.id === group)?.keys || [], b => b.id);
}
/** Drags a row of a list up or down, the others make room. move gets where it came from and where it goes. */
export function sortRows(e, from, move, row = e.currentTarget) {
  if (e.button !== 0) return;
  const rows = [...row.parentElement.children], startY = e.clientY;
  const step = row.offsetHeight + (rows[1] ? rows[1].offsetTop - rows[0].offsetTop - rows[0].offsetHeight : 0);
  const spots = rows.map(r => ({ top: r.offsetTop, height: r.offsetHeight })), mine = spots[from], middle = i => spots[i].top + spots[i].height / 2; // rows can be of different height
  let to = from, moving = false;
  row.setPointerCapture(e.pointerId);
  row.onpointermove = ev => {
    const dy = ev.clientY - startY;
    if (!moving && Math.abs(dy) < 4) return;
    if (!moving) { moving = true; row.classList.add('lifted'); rows.forEach(r => r !== row && r.classList.add('sliding')); }
    const top = row.offsetTop + dy, max = rows.length - 1;
    row.style.transform = `translateY(${Math.max(rows[0].offsetTop - row.offsetTop - 8, Math.min(spots[max].top + spots[max].height - mine.top - mine.height + 8, dy))}px) scale(1.02)`;
    to = from;
    while (to < max && top + mine.height > middle(to + 1)) to++;
    if (to === from) while (to > 0 && top < middle(to - 1)) to--;
    rows.forEach((r, i) => { if (r !== row) r.style.transform = i > from && i <= to ? `translateY(${-step}px)` : i < from && i >= to ? `translateY(${step}px)` : ''; });
  };
  row.onpointerup = row.onpointercancel = () => {
    row.onpointermove = row.onpointerup = row.onpointercancel = null;
    if (!moving) return;
    row.addEventListener('click', ev => ev.stopPropagation(), { capture: true, once: true });
    rows.forEach(r => { r.style.transform = ''; r.classList.remove('lifted', 'sliding'); });
    if (to !== from) move(from, to);
  };
}
