// The field for shortcuts: click it and press the keys, or put them together from a list.
import { t } from './texts.js';
import { S, h, set, cx, icon, iconButton, searchField } from './core.js';
import { shortcut, MODIFIERS } from './blocks.js';

const range = (n, make) => Array.from({ length: n }, (_, i) => make(i));
const NAMES = { Ctrl: t('Strg'), Space: t('Leertaste'), Enter: 'Enter', Back: t('Rücktaste'), Escape: 'Esc', Delete: t('Entf'), Insert: t('Einfg'), Home: t('Pos1'), End: t('Ende'), PageUp: t('Bild auf'), PageDown: t('Bild ab'), Up: '↑', Down: '↓', Left: '←', Right: '→',
  PrintScreen: t('Druck'), Pause: 'Pause', CapsLock: t('Feststelltaste'), Apps: t('Menütaste'), Add: 'Num +', Subtract: 'Num -', Multiply: 'Num *', Divide: 'Num /', Decimal: 'Num ,',
  MediaPlayPause: t('Wiedergabe'), MediaNextTrack: t('Nächster Titel'), MediaPreviousTrack: t('Voriger Titel'), VolumeUp: t('Lauter'), VolumeDown: t('Leiser'), VolumeMute: t('Ton aus') };
const ALIASES = { strg: 'Ctrl', umschalt: 'Shift' };
/** One key as it is written in "Ctrl+Shift+M", in the spelling of the lists below. */
const clean = name => ALIASES[name.toLowerCase()] || [...MODIFIERS, ...Object.keys(NAMES)].find(x => x.toLowerCase() === name.toLowerCase()) || (name.length === 1 || /^f\d+$/i.test(name) ? name.toUpperCase() : name);
const nameOf = key => NAMES[key] || S.signs?.[key] || key.replace(/^NumPad/, 'Num ');
const split = keys => keys.split('+').map(x => clean(x.trim())).filter(Boolean);
const caps = keys => h('span', { class: 'caps' }, keys.map(key => h('kbd', {}, nameOf(key))));
const keyList = () => {
  const named = list => list.map(key => [key, nameOf(key)]);
  return [[t('Extratasten, die kein anderes Programm stören'), named(range(12, i => `F${i + 13}`))], [t('Buchstaben und Ziffern'), named([...range(26, i => String.fromCharCode(65 + i)), ...range(10, String)])], [t('F-Tasten'), named(range(12, i => `F${i + 1}`))],
    [t('Weitere Tasten'), named(['Space', 'Enter', 'Tab', 'Escape', 'Back', 'Delete', 'Insert', 'Home', 'End', 'PageUp', 'PageDown', 'Up', 'Down', 'Left', 'Right', 'PrintScreen', 'Pause', 'CapsLock', 'Apps', ...Object.keys(S.signs || {})])],
    [t('Ziffernblock'), named([...range(10, i => `NumPad${i}`), 'Add', 'Subtract', 'Multiply', 'Divide', 'Decimal'])], [t('Medien'), named(['MediaPlayPause', 'MediaNextTrack', 'MediaPreviousTrack', 'VolumeUp', 'VolumeDown', 'VolumeMute'])]];
};

let stop = () => {};
/** Waits for a shortcut, whatever has the focus. Esc, a click somewhere else and leaving the window cancel it. */
function record(id, take) {
  stop();
  let held = [];
  const events = { keydown: down, keyup: up, pointerdown: e => { if (!e.target.closest?.('.keysbox.on')) stop(); }, blur: e => { if (e.target === window) stop(); } };
  stop = () => {
    for (const [name, run] of Object.entries(events)) removeEventListener(name, run, true);
    stop = () => {};
    if (S.recording === id) set({ recording: '', held: [] });
  };
  for (const [name, run] of Object.entries(events)) addEventListener(name, run, true);
  set({ recording: id, held, building: '' });

  const modifier = e => ({ Control: 'Ctrl', Shift: 'Shift', Alt: 'Alt', AltGraph: 'Alt', Meta: 'Win' })[e.key];
  const finish = keys => { stop(); take(keys); };
  function mine(e) {
    if (S.recording !== id) { stop(); return false; } // another key or page was opened
    e.preventDefault(); e.stopImmediatePropagation();
    return true;
  }
  function down(e) {
    if (!mine(e) || e.repeat) return;
    if (e.key === 'Escape' && !held.length) return stop();
    const pressed = modifier(e), keys = !pressed && shortcut(e, held);
    if (keys) return finish(keys);
    if (pressed && !held.includes(pressed)) set({ held: held = MODIFIERS.filter(m => m === pressed || held.includes(m)) });
  }
  function up(e) {
    if (!mine(e)) return;
    if (e.key === 'PrintScreen') finish(shortcut(e, held)); // Windows only tells that it was let go
    else if (modifier(e) && held.length) finish(held.join('+')); // only Ctrl and the like
  }
}

/** many: several shortcuts with commas between them. */
export function keysInput(label, value, id, save, many) {
  id = `${id} ${S.page} ${S.sel}`;
  const on = S.recording === id, building = S.building === id, all = many ? value.split(',').map(x => x.trim()).filter(Boolean) : [value].filter(Boolean);
  const take = keys => save(many ? [...all, keys].join(', ') : keys);
  return h('div', { class: 'field keysfield' }, label,
    many && all.length > 0 && h('div', { class: 'chips' }, all.map((keys, i) => h('span', { class: 'chip tag' }, caps(split(keys)), iconButton('remove', t('Entfernen'), () => save(all.filter((_, j) => j !== i).join(', ')), 'x')))),
    h('div', { class: 'line' },
      h('button', { class: cx('keysbox', on && 'on'), 'aria-label': many ? t('Hotkey dazu') : label, 'aria-pressed': String(on), 'data-tip': !on && !many && value && t('Klicken und Tasten drücken'), onClick: () => on ? stop() : record(id, take) },
        on ? S.held?.length ? [caps(S.held), '+ …'] : t('Jetzt drücken …') : !many && value ? caps(split(value)) : t('Klicken und Tasten drücken')),
      h('button', { class: building ? 'on' : '', 'aria-expanded': String(building), onClick: () => { stop(); set({ building: building ? '' : id, built: many ? [] : split(value) }); } }, t('Aus Liste'))),
    on && h('p', { class: 'quiet small', role: 'status' }, t('Esc bricht ab.')),
    building && builder(many, take));
}
function builder(many, take) {
  const built = S.built || [], key = built.find(x => !MODIFIERS.includes(x)) || '';
  const change = (mods, name) => {
    const keys = [...MODIFIERS.filter(m => mods.includes(m)), name].filter(Boolean);
    set({ built: keys });
    if (!many && keys.length) take(keys.join('+'));
  };
  return h('div', { class: 'keysbuild' }, h('div', { class: 'chips' }, MODIFIERS.map(m => h('button', { class: cx('chip', built.includes(m) && 'on'), 'aria-pressed': String(built.includes(m)), onClick: () => change(built.includes(m) ? built.filter(x => x !== m) : [...built, m], key) }, nameOf(m)))),
    searchField(t('Taste'), key, [['', t('Keine')], ...key && !keyList().some(([, list]) => list.some(([k]) => k === key)) ? [[key, nameOf(key)]] : [], ...keyList()], name => change(built, name)),
    h('p', { class: 'quiet small' }, t('F13 bis F24 fehlen auf normalen Tastaturen. Darum reagiert kein anderes Programm darauf, gut zum Beispiel für Discord.')),
    many && h('button', { class: 'pill main', disabled: !built.length, onClick: () => { take(built.join('+')); set({ built: [] }); } }, icon('add'), t('Hinzufügen')));
}
