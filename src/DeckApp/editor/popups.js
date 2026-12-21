// Lists and the color picker in the look of the app instead of those of Windows.
// They work on every <select> and <input type=color> of the page, so the code that makes them stays the same:
// a choice sets the value of the element and sends the usual input and change events. The color picker sends change only when it closes.

import { t } from './texts.js';
import { ICONS } from './core.js';

let open = null;

function close() {
  if (!open) return;
  const { target, last } = open;
  open.box.remove();
  open.watch?.disconnect();
  removeEventListener('pointerdown', outside, true);
  removeEventListener('keydown', keys, true);
  removeEventListener('resize', close);
  removeEventListener('wheel', wheel, true);
  open.target.focus({ preventScroll: true });
  open = null;
  // like the picker of Windows: input while choosing, change once it is closed
  if (last) { target.value = last; target.dispatchEvent(new Event('change', { bubbles: true })); }
}
/** Closes the open list or picker and tells whether there was one. */
export const closePopup = () => { const was = !!open; close(); return was; };
const outside = e => { if (open && !open.box.contains(e.target) && e.target !== open.target) close(); };
const wheel = e => { if (open && !open.box.contains(e.target)) close(); };
function keys(e) {
  if (!open) return;
  if (e.key === 'Escape') { e.preventDefault(); close(); return; }
  if (open.kind !== 'list') return;
  const items = [...open.box.querySelectorAll('.pick-item:not(:disabled)')], at = items.indexOf(document.activeElement);
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); items[Math.max(0, Math.min(items.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus(); }
}

/** Places the box under the element, or above it when there is no room below. */
function place(box, target, width) {
  const r = target.getBoundingClientRect(), room = innerHeight - r.bottom - 10;
  box.style.minWidth = `${Math.max(width ?? r.width, 160)}px`;
  box.style.left = `${Math.min(r.left, innerWidth - box.offsetWidth - 10)}px`;
  if (room < Math.min(box.scrollHeight, 320) && r.top > room) { box.style.bottom = `${innerHeight - r.top + 4}px`; box.style.maxHeight = `${r.top - 14}px`; }
  else { box.style.top = `${r.bottom + 4}px`; box.style.maxHeight = `${room}px`; }
}

function show(target, kind, fill, width) {
  close();
  const box = document.createElement('div');
  box.className = `pick pick-${kind}`;
  document.body.append(box);
  open = { box, target, kind };
  fill(box);
  place(box, target, width);
  addEventListener('pointerdown', outside, true);
  addEventListener('keydown', keys, true);
  addEventListener('resize', close);
  addEventListener('wheel', wheel, true);
}

function send(target, value) {
  target.value = value;
  target.dispatchEvent(new Event('input', { bubbles: true }));
  target.dispatchEvent(new Event('change', { bubbles: true }));
}

// ---- Lists

// data-search: the list has a search, as every list with more than 12 entries. data-free: a text that is not in the list can be taken too, {0} stands for it.
// data-image on an option: an SVG before its text. data-note: a small line below it. data-more: words that the search finds too.
// data-create: the first entry makes something new, it calls oncreate with the searched text as detail. An option with data-title is only the text of the closed list.
const folded = text => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
function fillList(select) {
  const all = () => [...select.options].filter(o => !o.dataset.title), searches = 'search' in select.dataset || all().length > 12;
  let field, list, make;
  const button = (text, run, more = '') => { const b = document.createElement('button'); b.type = 'button'; b.className = 'pick-item' + more; b.textContent = text; b.onclick = run; return b; };
  const item = option => {
    const b = button(option.textContent, () => { const again = option.value === select.value; close(); if (!again) send(select, option.value); }, option.value === select.value ? ' on' : '');
    if (option.dataset.image) { b.classList.add('pictured'); b.insertAdjacentHTML('afterbegin', option.dataset.image); } // only from the code of the app
    if (option.dataset.note) { const note = document.createElement('small'), text = document.createElement('span'); note.textContent = option.dataset.note; text.append(b.lastChild, note); b.append(text); }
    b.disabled = option.disabled;
    return b;
  };
  const take = text => { // the value needs an option, it goes again at once
    const option = new Option(text, text);
    close(); select.append(option); send(select, text); option.remove();
  };
  const fillItems = () => {
    const typed = field?.value.trim() || '', words = folded(typed).split(/\s+/).filter(Boolean), { free, create } = select.dataset;
    const fits = (option, group = '') => !option.dataset.title && words.every(w => folded(`${option.textContent} ${group} ${option.dataset.more || ''}`).includes(w));
    list.textContent = '';
    if (create) { const b = button(typed && !all().some(o => folded(o.textContent) === folded(typed)) ? `${create}: „${typed}“` : create, () => { close(); select.oncreate?.({ detail: typed }); }, ' add new'); b.insertAdjacentHTML('afterbegin', ICONS.add); make.replaceChildren(b); } // over the list, so it stays in sight
    for (const child of select.children) {
      if (child.tagName === 'OPTGROUP') {
        const found = [...child.children].filter(o => fits(o, child.label));
        if (!found.length) continue;
        const head = document.createElement('div');
        head.className = 'pick-head';
        head.textContent = child.label;
        list.append(head, ...found.map(o => { const b = item(o); b.classList.add('grouped'); return b; }));
      } else if (fits(child)) list.append(item(child));
    }
    if (free && typed && !all().some(o => folded(o.value) === folded(typed))) list.append(button(free.replace('{0}', typed), () => take(typed), ' add'));
    if (!list.children.length) { const p = document.createElement('p'); p.className = 'pick-none'; p.textContent = words.length ? t('Nichts gefunden') : free ? t('Tipp etwas ein.') : t('Noch nichts da'); list.append(p); }
  };
  return box => {
    const first = !list;
    if (first) {
      if (searches) {
        field = document.createElement('input');
        Object.assign(field, { className: 'pick-find', placeholder: t('Suchen'), spellcheck: false });
        field.setAttribute('aria-label', t('Suchen'));
        field.oninput = () => { fillItems(); list.scrollTop = 0; };
        field.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (field.value.trim()) (list.querySelector('.pick-item:not(:disabled)') || make.firstChild)?.click(); } };
        box.append(field);
      }
      box.append(make = document.createElement('div'), list = document.createElement('div'));
      make.className = 'pick-make';
      list.className = 'pick-items';
    }
    fillItems();
    if (first) requestAnimationFrame(() => { const on = list.querySelector('.on') || list.querySelector('.pick-item'); (field || on)?.focus({ preventScroll: true }); on?.scrollIntoView({ block: 'nearest' }); });
  };
}

function openList(select) {
  const fill = fillList(select);
  show(select, 'list', fill);
  // lists that load their entries when they open, such as the running programs
  open.watch = new MutationObserver(() => { fill(open.box); place(open.box, select); });
  open.watch.observe(select, { childList: true, subtree: true });
}

// a click on the label of a list opens it too, in the same look
addEventListener('click', e => {
  if (e.target.closest?.('select, .pick, button, input, textarea')) return; // they do something of their own
  const select = e.target.closest?.('label')?.querySelector('select');
  if (!select || select.disabled) return;
  e.preventDefault();
  if (open?.target !== select) { select.focus({ preventScroll: true }); openList(select); }
}, true);
addEventListener('mousedown', e => {
  const select = e.target.closest?.('select');
  if (!select || select.disabled || e.button !== 0) return;
  e.preventDefault();
  if (open?.target === select) close(); else { select.focus({ preventScroll: true }); openList(select); }
}, true);
addEventListener('keydown', e => {
  const select = e.target;
  if (select?.tagName === 'SELECT' && !open && (e.key === 'Enter' || e.key === ' ' || e.altKey && e.key === 'ArrowDown')) { e.preventDefault(); openList(select); }
}, true);

// ---- Colors

const hex = n => Math.round(n).toString(16).padStart(2, '0');
function toRgb(h, s, v) {
  const f = n => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return `#${hex(f(5) * 255)}${hex(f(3) * 255)}${hex(f(1) * 255)}`;
}
function toHsv(color) {
  const n = parseInt(color.slice(1, 7), 16) || 0, r = (n >> 16) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  const h = d === 0 ? 0 : max === r ? 60 * (((g - b) / d) % 6) : max === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
  return [(h + 360) % 360, max === 0 ? 0 : d / max, max];
}

function openColor(input) {
  let [hue, sat, val] = toHsv(input.value || '#6d3fe0');
  show(input, 'color', box => {
    box.innerHTML = '<div class="pick-sv"><i></i></div><div class="pick-hue"><i></i></div><div class="pick-row"><span class="pick-now"></span><input class="pick-hex" spellcheck="false" maxlength="7"></div>';
    const sv = box.querySelector('.pick-sv'), hueBar = box.querySelector('.pick-hue'), field = box.querySelector('.pick-hex'), now = box.querySelector('.pick-now');
    const paint = (live = true) => {
      const color = toRgb(hue, sat, val);
      sv.style.background = `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, ${toRgb(hue, 1, 1)})`;
      sv.firstChild.style.cssText = `left: ${sat * 100}%; top: ${(1 - val) * 100}%; background: ${color}`;
      hueBar.firstChild.style.left = `${hue / 360 * 100}%`;
      now.style.background = color;
      if (document.activeElement !== field) field.value = color.toUpperCase();
      if (live) { input.value = color; open.last = color; input.dispatchEvent(new Event('input', { bubbles: true })); }
    };
    const drag = (element, move) => element.addEventListener('pointerdown', e => {
      element.setPointerCapture(e.pointerId);
      const at = ev => { const r = element.getBoundingClientRect(); move(Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (ev.clientY - r.top) / r.height))); paint(); };
      at(e);
      element.onpointermove = at;
      element.onpointerup = () => { element.onpointermove = null; };
    });
    drag(sv, (x, y) => { sat = x; val = 1 - y; });
    drag(hueBar, x => { hue = x * 359.9; });
    field.oninput = () => { if (/^#[0-9a-f]{6}$/i.test(field.value)) { [hue, sat, val] = toHsv(field.value); paint(); } };
    paint(false);
  }, 236);
}

addEventListener('click', e => {
  const input = e.target.closest?.('input[type=color]') || e.target.closest?.('label')?.querySelector('input[type=color]');
  if (!input || input.disabled) return;
  e.preventDefault();
  if (open?.target === input) close(); else openColor(input);
}, true);
