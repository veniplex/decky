// The window for the categories of the catalog: make, rename, delete and sort them, and sort the keys in them.
// The built-in ones are only what the app starts with, they can be changed like own ones and brought back.
import { t } from './texts.js';
import { S, h, cx, set, edit, groups, shippedGroups, blocksIn, button, icon, iconButton, textField, sortRows, ICONS, shot, picture, shapeOf, shapePicture, spark } from './core.js';

const groupName = id => groups().find(([g]) => g === id)?.[1];
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
const freeName = (base, id) => { const taken = [t('Alle'), t('Ohne Kategorie'), ...groups().filter(([g]) => g !== id).map(([, name]) => name)]; for (let i = 1; ; i++) { const n = i > 1 ? `${base} ${i}` : base; if (!taken.some(x => same(x, n))) return n; } };
/** Makes a category and gives its id. Without a name the window opens, so it can get one. */
export function addCategory(name = '') {
  const id = 'category' + Date.now();
  edit(c => { (c.categories ||= []).push({ id, name: freeName(name.trim().slice(0, 30) || t('Neue Kategorie')) }); });
  if (!name.trim()) { set({ categories: true, group: id }); setTimeout(() => { const field = document.getElementById('catname'); field?.focus(); field?.select(); }, 60); }
  return id;
}
/** Opens the window, at a category if one is given. */
export const openCategories = group => set({ categories: true, menu: false, ...(typeof group === 'string' && { group }) });
function rename(id, name) {
  const shown = groupName(id);
  edit(c => { const list = c.categories ||= [], old = list.find(x => x.id === id); if (old) old.name = name; else list.push({ id, name }); }, 'category ' + id);
  if (S.category === shown) set({ category: name });
}
function drop(id) {
  const used = blocksIn(id), name = groupName(id);
  set({ ask: { title: t`Kategorie „${name}“ löschen?`, danger: true, ok: t('Löschen'), list: used.map(b => [b.name, '']),
    text: used.length ? t('Diese Tasten bleiben und stehen dann unter „Ohne Kategorie“:') : t('In dieser Kategorie ist keine Taste.'),
    run: () => {
      edit(c => {
        c.categories = c.categories?.filter(o => o.id !== id);
        c.catalogOrder = c.catalogOrder?.filter(o => o.id !== id);
        for (const b of c.blocks) if (b.category === id) delete b.category;
        for (const b in c.keyCategories) if (c.keyCategories[b] === id) c.keyCategories[b] = '';
        if (shippedGroups().has(id)) (c.categoriesGone ||= []).push(id);
      });
      if (S.edit?.made?.category === id) S.edit.made.category = undefined;
      if (S.category === name) S.category = t('Alle');
      set({ group: '' });
    } } });
}
/** Whether something about the built-in categories is different from how the app came. */
const changed = () => { const shipped = shippedGroups(); return S.config.categoriesGone?.length > 0 || Object.keys(S.config.keyCategories || {}).length > 0 || (S.config.categories || []).some(c => shipped.has(c.id)); };
const restore = () => set({ ask: { title: t('Mitgelieferte Kategorien zurückholen?'), ok: t('Zurückholen'), text: t('Gelöschte und umbenannte Kategorien der App sind dann wieder da, und ihre Tasten stehen wieder darin. Deine eigenen Kategorien und Tasten bleiben, wie sie sind.'),
  run: () => { const shipped = shippedGroups(); edit(c => { c.categories = c.categories?.filter(x => !shipped.has(x.id)); c.categoriesGone = []; c.keyCategories = {}; }); set({ category: t('Alle') }); } } });
const count = n => !n ? t('Keine Taste') : n === 1 ? t('1 Taste') : t`${n} Tasten`;

// ---- Order

const moved = (list, from, to) => { const all = [...list], [x] = all.splice(from, 1); all.splice(to, 0, x); return all; };
function moveGroup(from, to) {
  const ids = moved(groups().map(([id]) => id), from, to);
  edit(c => { const old = c.catalogOrder || [], of = id => old.find(o => o.id === id) || { id, keys: [] }; c.catalogOrder = [...old.filter(o => !o.id), ...ids.map(of)]; }, 'sort categories');
}
function moveBlock(group, from, to) {
  const keys = moved(blocksIn(group).map(b => b.id), from, to), ids = groups().map(([id]) => id);
  edit(c => {
    const list = c.catalogOrder ||= [];
    // a place in the list is also the place of the category, so all of them are in it
    for (const id of ['', ...ids]) if (!list.some(o => o.id === id)) list.push({ id, keys: [] });
    list.find(o => o.id === group).keys = keys;
  }, 'sort keys');
}
function assign(block, group) {
  const home = S.library.find(b => b.id === block)?.group;
  edit(c => {
    const b = c.blocks.find(x => x.id === block);
    if (b) { if (group) b.category = group; else delete b.category; }
    else if (group === home) delete c.keyCategories?.[block];
    else (c.keyCategories ||= {})[block] = group;
  });
}

/** Drags a key within its category, or onto another one. */
function dragBlock(e, block, from) {
  if (e.button !== 0) return;
  const cell = e.currentTarget, cells = [...cell.parentElement.children], box = cell.closest('.scroll'), [startX, startY, startTop] = [e.clientX, e.clientY, box.scrollTop];
  const places = cells.map(c => c.getBoundingClientRect()), home = places[from];
  let to = from, flying = null, target = null;
  const over = row => { if (row === target) return; target?.classList.remove('dropin'); target = row; target?.classList.add('dropin'); };
  cell.setPointerCapture(e.pointerId);
  cell.onpointermove = ev => {
    const dx = ev.clientX - startX, dy = ev.clientY - startY;
    if (!flying && Math.hypot(dx, dy) < 5) return;
    if (!flying) {
      flying = cell.cloneNode(true);
      flying.classList.add('flying');
      const { font, color } = getComputedStyle(cell); // outside of the page there are no styles to inherit
      Object.assign(flying.style, { font, color, left: home.x + 'px', top: home.y + 'px', width: home.width + 'px' });
      document.documentElement.append(flying);
      cell.classList.add('away');
      cells.forEach(c => c !== cell && c.classList.add('sliding'));
    }
    flying.style.transform = `translate(${dx}px, ${dy}px) scale(1.06)`;
    const row = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-group]');
    over(row && row.dataset.group !== S.group ? row : null);
    const scrolled = box.scrollTop - startTop, area = box.getBoundingClientRect(), inside = ev.clientX >= area.left && ev.clientX <= area.right;
    const far = p => Math.hypot(p.x - home.x - dx, p.y - home.y - dy - scrolled);
    to = inside ? places.reduce((best, p, i) => far(p) < far(places[best]) ? i : best, from) : from;
    cells.forEach((c, i) => {
      const at = i > from && i <= to ? i - 1 : i < from && i >= to ? i + 1 : i;
      if (c !== cell) c.style.transform = at === i ? '' : `translate(${places[at].x - places[i].x}px, ${places[at].y - places[i].y}px)`;
    });
  };
  const end = ok => {
    cell.onpointermove = cell.onpointerup = cell.onpointercancel = null;
    if (!flying) return;
    const group = target?.dataset.group;
    over(null);
    flying.remove();
    cells.forEach(c => { c.style.transform = ''; c.classList.remove('away', 'sliding'); });
    if (ok && group !== undefined) assign(block, group); else if (ok && to !== from) moveBlock(S.group, from, to);
  };
  cell.onpointerup = () => end(true);
  cell.onpointercancel = () => end(false);
}

// ---- The window

function tile(b, i) {
  const s = shot('tile ' + b.id, b.code, { size: 120 }), shape = shapeOf(b.code), many = shape?.cells.length > 1;
  return h('div', { key: b.id, class: 'cell sortcell', onPointerDown: e => dragBlock(e, b.id, i) },
    h('div', { class: cx('tile', many && 'many', !many && !s.image && 'waiting') }, many ? shapePicture(shape, null, s.image, s.background) : s.image && picture(s.image)), spark(b), h('span', { class: 'name' }, b.name));
}
export function categoriesBox() {
  const all = groups(), close = () => set({ categories: false });
  if (S.group && !all.some(([id]) => id === S.group)) S.group = '';
  const group = S.group ||= '', list = blocksIn(group), name = all.find(([id]) => id === group)?.[1] || '';
  const row = ([id, name], i) => h('button', { key: id, class: cx('row', id === group && 'on'), 'data-group': id, 'aria-label': name, onClick: () => set({ group: id }), onPointerDown: i === undefined ? undefined : e => sortRows(e, i, moveGroup) },
    h('span', {}, h('strong', { class: 'cut' }, name), h('span', { class: 'small quiet cut', style: 'display: block' }, count(blocksIn(id).length))), i !== undefined && h('span', { class: 'handle', html: ICONS.grip, 'data-tip': t('Ziehen zum Sortieren') }));
  return h('div', { class: 'scrim', key: 'categories', onPointerDown: e => { if (e.target === e.currentTarget) close(); } }, h('div', { class: 'pagesbox', role: 'dialog', 'aria-label': t('Kategorien verwalten') },
    h('div', { class: 'head' }, h('h1', {}, t('Kategorien verwalten')), iconButton('close', t('Schließen'), close, 'x')),
    h('div', { class: 'pagesgrid' },
      h('div', { class: 'pagelist' }, h('div', { class: 'scroll' }, h('div', { key: 'none' }, row(['', t('Ohne Kategorie')])), h('div', { key: 'sorted' }, all.map(row))),
        changed() && button(t('Mitgelieferte zurückholen'), restore), button([icon('add'), t('Neue Kategorie')], () => addCategory(), 'wide main')),
      h('div', { class: 'pageedit', key: 'group ' + group }, h('div', { class: 'body scroll' },
        group ? textField('Name', name, value => value.trim() && rename(group, value), { id: 'catname', maxlength: 30,
          onBlur: e => { if (!groupName(group)) return; const free = freeName(e.target.value.trim() || groupName(group), group); e.target.value = free; if (free !== groupName(group)) rename(group, free); }, onKeyDown: e => { if (e.key === 'Enter') e.target.blur(); } })
          : h('h3', {}, t('Ohne Kategorie')),
        h('p', { class: 'quiet small' }, list.length ? t('Zieh die Tasten in die Reihenfolge, die der Katalog zeigen soll, oder links auf eine andere Kategorie.') : t('Hier ist noch keine Taste. Öffne links eine andere Kategorie und zieh eine Taste von dort auf diese.')),
        list.length > 0 && h('div', { class: 'tiles' }, list.map(tile)),
        group && button([icon('trash'), t('Kategorie löschen')], () => drop(group), 'wide danger'))))));
}
