// A date field of the app: type the date, or pick it from a calendar in the look of the app, not the one of Windows.
import { S, h, cx, set, icon, iconButton, options } from './core.js';
import { t, locale } from './texts.js';

const two = n => String(n).padStart(2, '0');
const iso = (y, m, d) => `${y}-${two(m)}-${two(d)}`;
/** The order of day, month and year in the language of the app, and the separator between them. */
function pattern() {
  const parts = new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit', year: 'numeric' }).formatToParts(new Date(2000, 10, 22));
  return { order: parts.filter(p => p.type !== 'literal').map(p => p.type), sep: parts.find(p => p.type === 'literal')?.value || '.' };
}
const shown = value => { if (!value) return ''; const [y, m, d] = value.split('-'), { order, sep } = pattern(); return order.map(p => ({ day: d, month: m, year: y })[p]).join(sep); };
/** What was typed, as a real day between min and max, or null. */
function read(text, min, max) {
  const bits = text.trim().split(/\D+/).filter(Boolean);
  if (bits.length !== 3) return null;
  const got = Object.fromEntries(pattern().order.map((p, i) => [p, +bits[i]]));
  if (got.year < 100) got.year += got.year > new Date().getFullYear() % 100 ? 1900 : 2000;
  const day = new Date(got.year, got.month - 1, got.day);
  if (day.getMonth() !== got.month - 1 || day.getDate() !== got.day) return null;
  const value = iso(got.year, got.month, got.day);
  return value < min || value > max ? null : value;
}

let outside = null;
const close = () => { if (outside) removeEventListener('pointerdown', outside, true); outside = null; set({ datePick: null }); };
function open(id, value, button) {
  // A fixed box is placed relative to the nearest ancestor with a transform, such as an opening dialog, not to the window.
  let frame = button.parentElement; while (frame && frame !== document.body && getComputedStyle(frame).transform === 'none' && getComputedStyle(frame).filter === 'none') frame = frame.parentElement;
  const base = frame && frame !== document.body ? frame.getBoundingClientRect() : { left: 0, top: 0, bottom: innerHeight };
  const at = value ? new Date(value + 'T12:00') : new Date(), b = button.getBoundingClientRect(), W = 310, H = 330;
  const left = Math.max(8, Math.min(b.right - W, innerWidth - W - 8)), below = b.bottom + 6 + H < innerHeight;
  // Below the button when there is room, else above it, with its lower edge just over the button.
  set({ datePick: { id, y: at.getFullYear(), m: at.getMonth(), left: left - base.left, ...(below ? { top: b.bottom + 6 - base.top } : { bottom: base.bottom - b.top + 6 }) } });
  outside = e => { if (!e.target.closest('.calendar, .datefield .cal')) close(); };
  addEventListener('pointerdown', outside, true);
}

/** The field: text, a calendar button and, when something is in it, a button that clears it. */
export function dateField(id, label, value, save, { min = '1900-01-01', max = iso(new Date().getFullYear(), new Date().getMonth() + 1, new Date().getDate()) } = {}) {
  const { order, sep } = pattern(), hint = order.map(p => ({ day: t('TT'), month: t('MM'), year: t('JJJJ') })[p]).join(sep), pick = S.datePick?.id === id && S.datePick;
  return h('div', { class: 'field' }, label, h('div', { class: 'cleared' },
    h('div', { class: 'datefield' },
      h('input', { value: shown(value), placeholder: hint, 'aria-label': t('Geburtstag'), inputmode: 'numeric', spellcheck: 'false',
        onChange: e => { const text = e.target.value; if (!text.trim()) return save(undefined); const day = read(text, min, max); if (day) save(day); else e.target.value = shown(value); },
        onKeyDown: e => { if (e.key === 'Enter') e.target.blur(); } }),
      h('button', { class: cx('cal', pick && 'on'), 'aria-label': t('Kalender öffnen'), 'data-tip': t('Kalender öffnen'), 'aria-expanded': String(!!pick), onClick: e => pick ? close() : open(id, value, e.currentTarget) }, icon('calendar'))),
    value && iconButton('trash', t('Löschen'), () => { close(); save(undefined); }, 'round small')),
    pick && calendar(pick, value, save, min, max));
}

function calendar(pick, value, save, min, max) {
  const { y, m } = pick, first = new Date(y, m, 1), lead = (first.getDay() + 6) % 7, days = new Date(y, m + 1, 0).getDate(), today = new Date();
  const go = (year, month) => { const d = new Date(year, month, 1); set({ datePick: { ...pick, y: d.getFullYear(), m: d.getMonth() } }); };
  const names = new Intl.DateTimeFormat(locale, { month: 'long' }), weekday = new Intl.DateTimeFormat(locale, { weekday: 'narrow' });
  const lowYear = +min.slice(0, 4), highYear = +max.slice(0, 4);
  const cells = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  return h('div', { class: 'calendar', role: 'dialog', 'aria-label': t('Kalender'), style: `left: ${Math.round(pick.left)}px; ` + (pick.top !== undefined ? `top: ${Math.round(pick.top)}px` : `bottom: ${Math.round(pick.bottom)}px`), onKeyDown: e => { if (e.key === 'Escape') close(); } },
    h('div', { class: 'calhead' }, iconButton('back', t('Voriger Monat'), () => go(y, m - 1), 'round small', { disabled: y * 12 + m <= lowYear * 12 }),
      h('select', { value: String(m), 'aria-label': t('Monat'), onChange: e => go(y, +e.target.value) }, options(Array.from({ length: 12 }, (_, i) => [String(i), names.format(new Date(2000, i, 1))]))),
      h('select', { value: String(y), 'aria-label': t('Jahr'), onChange: e => go(+e.target.value, m) }, options(Array.from({ length: highYear - lowYear + 1 }, (_, i) => String(highYear - i)).map(v => [v, v]))),
      iconButton('back', t('Nächster Monat'), () => go(y, m + 1), 'round small next', { disabled: y * 12 + m >= highYear * 12 + 11 })),
    h('div', { class: 'calgrid' }, Array.from({ length: 7 }, (_, i) => h('small', {}, weekday.format(new Date(2024, 0, 1 + i)))),
      cells.map(d => { if (!d) return h('span'); const day = iso(y, m + 1, d), out = day < min || day > max;
        return h('button', { class: cx(day === value && 'on', day === iso(today.getFullYear(), today.getMonth() + 1, today.getDate()) && 'today'), disabled: out, onClick: () => { close(); save(day); } }, String(d)); })));
}
