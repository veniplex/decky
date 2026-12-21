// What Decky wants to change, or has changed, as a picture in the chat: a page, a key or a key group is drawn by the app like on the deck,
// an action and a situation are shown as what happens one after the other.
import { t } from './texts.js';
import { h, cx, shot, picture, shapeOf, shapePicture, originOf, cellsOf, kit, placeKind, fieldOf, codeOfKey, nameOf } from './core.js';
import { read } from './code.js';
import { scaleOf, sensorOf } from './blocks.js';
import { actionPicture } from './actions.js';
import { situationPicture } from './situations.js';
import { settingLines } from './pilot.js';
import { plain } from './ai.js';

/** What is kept of a changed setup to show it later: the pages with their keys, which of them are new, and the code that changed. */
export function viewOf({ pages = [], keys = [], blocks = [], actions = [], situations = [], settings }, next, open) {
  const codes = Object.fromEntries(blocks.filter(b => b.code).map(b => [b.id, b.code])), touched = new Set([...pages.map(p => p.id), ...keys.map(k => k.page || 'default')]);
  const uses = p => Object.values(p.keys).some(k => k.block in codes);
  if (!touched.size) { const p = next.pages.find(p => p.id === open && uses(p)) || next.pages.find(uses); if (p) touched.add(p.id); }
  const shown = next.pages.filter(p => touched.has(p.id)).slice(0, 3);
  return {
    codes, actions: actions.filter(a => a.code).map(a => a.code), situations: situations.filter(s => s.code).map(s => s.code), settings: (settings || []).map(o => ({ name: o.name, value: plain(o.value) })),
    pages: shown.map(p => ({ id: p.id, name: p.name, scene: !!p.scene, keys: Object.fromEntries(Object.entries(p.keys).map(([n, k]) => [n, { block: k.block, options: k.options }])),
      marks: [...new Set([...keys.filter(k => (k.page || 'default') === p.id).map(k => k.number), ...Object.keys(p.keys).map(Number).filter(n => p.keys[n].block in codes)])] })),
    alone: blocks.filter(b => b.code && !shown.some(p => Object.values(p.keys).some(k => k.block === b.id))).map(b => b.code).slice(0, 4),
  };
}

function pageView(p, codes, id) {
  const taken = new Set(), items = [], fields = [], { columns, rows } = kit(), at = n => `grid-area: ${Math.ceil(n / columns)} / ${(n - 1) % columns + 1}`;
  for (const n of Object.keys(p.keys).map(Number).sort((a, b) => a - b)) {
    if (taken.has(n)) continue;
    const k = p.keys[n], code = codes[k.block] ?? codeOfKey(k), shape = shapeOf(code), cells = cellsOf(n, shape), [x, y] = originOf(n, shape), many = shape.cells.length > 1;
    cells.forEach(c => taken.add(c));
    if (placeKind(n)) {
      if (code && placeKind(n) !== 'touch') fields.push(h('div', { key: n, class: cx('pv', fieldOf(code) === 'bar' ? 'info' : fieldOf(code), p.marks.includes(n) && 'new'), 'data-tip': nameOf(code) }, picture(shot(`${id} ${p.id} ${n}`, code, { key: k, size: 90 }).image)));
      continue;
    }
    if (!code) { items.push(h('div', { key: n, class: cx('pv none', p.marks.includes(n) && 'new'), style: at(n) }, '--')); continue; } // a sensor that is not there now
    const s = shot(`${id} ${p.id} ${n}`, code, { key: k, size: many ? 160 : 90 });
    items.push(h('div', { key: n, class: cx('pv', many && 'many', p.marks.includes(n) && 'new'), 'data-tip': nameOf(code), style: `grid-area: ${Math.max(0, y) + 1} / ${Math.max(0, x) + 1} / span ${shape.h} / span ${shape.w}` }, many ? shapePicture(shape, null, s.image, s.background) : picture(s.image)));
  }
  for (let n = 1; n <= columns * rows; n++) if (!taken.has(n)) items.push(h('div', { key: n, class: cx('pv free', p.marks.includes(n) && 'gone'), style: at(n) }));
  return h('div', { class: 'pvpage', key: p.id }, h('strong', { class: 'small' }, p.name), h('div', { class: 'pvgrid', style: `--columns: ${columns}; --rows: ${rows}`, role: 'img', 'aria-label': t`Vorschau der Seite „${p.name}“` }, items), fields.length > 0 && h('div', { class: 'pvfields' }, fields),
    p.scene && h('p', { class: 'quiet small' }, t('Das Bild hinter den Tasten siehst du erst auf dem Deck.')));
}

/** A key as it looks now, and with a high value when it shows a measured one. */
function keyView(code, id) {
  const made = read(code), shape = shapeOf(code), many = shape.cells.length > 1, measure = made?.options.find(o => o.kind === 'measure' && o.value), max = Number(made?.options.find(o => o.id === 'max')?.value) || scaleOf(sensorOf(measure?.value)?.unit);
  const one = (name, sim) => { const s = shot(`${id} ${name}`, code, { size: many ? 200 : 120, sim }); return h('figure', { class: cx('pvkey', many && 'many'), key: name }, many ? shapePicture(shape, null, s.image, s.background) : picture(s.image), name && h('figcaption', {}, name)); };
  return h('div', { class: 'pvkeys', role: 'img', 'aria-label': t`Vorschau von „${nameOf(code)}“` }, measure ? [one(t('Gerade jetzt')), one(t('Bei hohem Wert'), { sensors: { [measure.value]: Math.round(max * 0.95) } })] : one(''));
}

/** The picture of an entry of the chat. id is different for every entry. */
export function preview(e, id, situation) {
  if (e.code) return e.kind === 'action' ? actionPicture(e.code) : e.kind === 'situation' ? situationPicture(e.code, situation) : keyView(e.code, id);
  if (!e.view) return null;
  const { pages, codes, alone, actions, situations = [], settings = [] } = e.view;
  return [pages.map(p => pageView(p, codes, id)), alone.map((code, i) => keyView(code, `${id} a${i}`)), actions.map((code, i) => h('div', { class: 'pvpage', key: 'act' + i }, h('strong', { class: 'small' }, nameOf(code)), actionPicture(code))),
    situations.map((code, i) => h('div', { class: 'pvpage', key: 'sit' + i }, h('strong', { class: 'small' }, nameOf(code)), situationPicture(code))), settings.length > 0 && settingLines(settings)];
}
