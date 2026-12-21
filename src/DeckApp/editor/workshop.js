// The block that is open in the editor: its code, the live preview and what the preview pretends.
import { openDocs } from './docs.js';
import { t } from './texts.js';
import { S, shippedBlock, spanOf, h, set, render, call, edit, toast, cx, fps, ownAction, ownBlock, ownSituation, codeOf, key, page, nameOf, numberText, button, icon, iconButton, options, WHENS, FIELDS, fieldOf } from './core.js';
import { saveSituation, loadSituations, watchSituations, pretendOf, openSituation } from './situations.js';
import { optionOf, read, setName, quote, stepCode } from './code.js';
import { sensorOf, scaleOf } from './blocks.js';
import { busyHere, NAME } from './ai.js';

// ---- Opening and changing. S.edit is { id, code, from, name, key }: code and name are those it was opened with, key is the place it was opened from.

const freeName = name => { const taken = S.config.blocks.map(b => nameOf(b.code)); for (let i = 1; ; i++) { const n = i > 1 ? `${name} ${i}` : name; if (!taken.includes(n)) return n; } };
const emptyCode = () => `key({\n  name: ${quote(freeName(t('Meine Taste')))},\n\n  // What you set on every key on its own\n  options: {\n  },\n\n  draw(g, o, value) {\n    g.rect(0, 0, 72, 72, '#1C1A2A');\n  },\n});\n`;
/** The code as it is now. An original that was not changed yet has no own block. */
/** Width and height of a block in units: 72 for each key. */
export const unitsOf = code => FIELDS[fieldOf(code)] || spanOf(code).map(n => n * 72);
/** A picture of a block over several keys keeps its shape. one is the width of a key. */
export const wideStyle = one => { const [w, h] = unitsOf(now()); return w === h ? undefined : `aspect-ratio: ${w} / ${h}; width: min(100%, ${Math.round(one * w / h)}px); height: auto; border-radius: ${Math.round(21 * 72 / w)}% / ${Math.round(21 * 72 / h)}%`; };
// While a key or action is open, changes are a draft in S.edit.draft. Only "Speichern" puts them into the setup.
export const now = () => S.edit.draft ?? opened()?.code ?? S.edit.code;
/** Whether the open key or action has changes that are not saved. */
export const unsaved = () => !!S.edit && S.edit.draft !== undefined && (S.edit.draft !== (opened()?.code ?? S.edit.code) || !!S.edit.made && 'category' in S.edit.made && S.edit.made.category !== opened()?.category);
/** What is saved of the open block or action. */
export const opened = () => S.edit.situation ? ownSituation(S.edit.id) : S.edit.action ? ownAction(S.edit.id) : ownBlock(S.edit.id);

/** Opens a block, or an empty one without an id. A built-in one becomes a copy with the first change. */
export function openBlock(id, number, view) {
  // a built-in key with several looks: only the one that is shown, so that the designer can read it
  const own = id && ownBlock(id), placed = number && page().keys[number], style = placed ? placed.style || 'standard' : undefined, looks = !own && id && shippedBlock(id, style)?.looks, code = looks ? looks[placed?.options?.look || 0] : id ? codeOf(id, style) : emptyCode();
  set({ edit: { id: own ? id : 'own' + Date.now(), code, from: own ? null : id, name: id ? nameOf(code) : '', key: number && { page: S.page, number } }, view: 'design', lower: view === 'code' ? 'code' : 'design', part: -1, guides: null, fresh: [], problem: null, seen: {}, sim: {}, menu: false, context: null });
  live();
  loadSituations();
}
let draftTag = '', draftTime = 0;
/** Changes the draft. Changes with the same tag one after the other are one step to undo. */
export function setCode(code, tag, made) {
  const e = S.edit, at = Date.now();
  if (code === now() && !made) return;
  if (!tag || tag !== draftTag || at - draftTime > 1500) (e.past ||= []).push(now());
  if (e.past.length > 100) e.past.shift();
  e.future = [];
  [draftTag, draftTime] = [tag, at];
  e.draft = code;
  if (made) e.made = { ...e.made, ...made };
  S.ran = null;
  render();
}
/** Puts the draft into the setup, as one step to undo there. */
export function saveDraft() {
  const e = S.edit;
  if (!unsaved()) return;
  const [code, made] = [e.draft, e.made];
  const copy = !e.action && !e.situation && !ownBlock(e.id) && e.from;
  if (e.situation) saveSituation(code); else if (e.action) saveAction(code, '', made); else saveBlock(code, '', made);
  Object.assign(e, { draft: undefined, made: undefined, past: [], future: [] });
  if (!copy) toast(t('Gespeichert.'), true);
}
function saveBlock(code, tag, made) {
  const e = S.edit;
  const fresh = !ownBlock(e.id);
  if (fresh && e.from && nameOf(code) === e.name) code = setName(code, freeName(t`${e.name} Kopie`));
  edit(c => {
    let block = c.blocks.find(b => b.id === e.id);
    if (!block) {
      c.blocks.push(block = { id: e.id, from: e.name || undefined });
      const key = e.key && c.pages.find(p => p.id === e.key.page)?.keys[e.key.number];
      if (key?.block === e.from) { key.block = e.id; if (!optionOf(code, 'look')) delete key.options?.look; }
    }
    Object.assign(block, { code }, made);
  }, tag);
  if (fresh && e.from) toast(t('Das ist jetzt deine eigene Kopie.'), true);
}
// ---- Own actions. S.edit has action: true for them, and place is the key and the press that shall get a new one.

const freeAction = (base = t('Meine Aktion')) => { const taken = S.config.actions.map(a => nameOf(a.code)); for (let i = 1; ; i++) { const n = i > 1 ? `${base} ${i}` : base; if (!taken.includes(n)) return n; } };
/** Opens an own action, or a new one without an id. start: the name of a new one, the steps it begins with, and assign(code, step), which puts it into the code of the editor it was opened from once it is saved. */
export function openAction(id, place, view, stack, start) {
  const code = id ? ownAction(id).code : `action({\n  name: ${quote(freeAction(start?.name || undefined))},\n\n  // What happens on press, one after the other\n  run: o => [${start?.steps?.length ? `\n${start.steps.map(s => `    ${stepCode(s)},\n`).join('')}  ` : ''}],\n});\n`;
  const prev = stack && S.edit ? { edit: S.edit, lower: S.lower, part: S.part, sim: S.sim } : null, back = !stack && S.mode === 'prefs' ? { mode: 'prefs', section: S.section } : null;
  set({ edit: { id: id || 'act' + Date.now(), action: true, code, place: id ? null : place, assign: start?.assign, prev, back }, view: 'design', lower: view === 'code' ? 'code' : 'steps', adding: false, part: -1, fresh: [], problem: null, plan: null, ran: null, seen: {}, sim: {}, menu: false, context: null });
  plan();
}
function saveAction(code, tag, made) {
  const e = S.edit;
  edit(c => {
    let action = c.actions.find(a => a.id === e.id);
    if (!action) {
      c.actions.push(action = { id: e.id });
      const key = e.place && c.pages.find(p => p.id === e.place.page)?.keys[e.place.number], step = { do: 'run', with: e.id };
      if (key) key[e.place.when] = e.place.at === undefined ? [step] : (key[e.place.when] || []).map((s, i) => i === e.place.at ? step : s);
    }
    Object.assign(action, { code }, made);
  }, tag);
  if (e.assign && e.prev) { // the key or action behind it gets the new one
    const b = e.prev.edit, before = b.draft ?? (b.action ? ownAction(b.id) : ownBlock(b.id))?.code ?? b.code;
    (b.past ||= []).push(before);
    Object.assign(b, { draft: e.assign(before, { do: 'run', with: e.id }), future: [] });
    e.assign = null;
  }
  S.ran = null;
}
export const keysWith = id => allPages(S.config).flatMap(p => Object.values(p.keys)).filter(k => runs(k, id)).length;
/** Where keys use something: per page, with the pages of other decks too, for the question before deleting. */
function usage(test) {
  const deckName = serial => S.decks?.find(d => d.serial === serial)?.model || serial;
  const pages = [...S.config.pages.map(p => [p.name, p]), ...Object.entries(S.config.decks || {}).flatMap(([serial, d]) => (d.pages || []).map(p => [`${p.name} (${deckName(serial)})`, p]))];
  return pages.map(([name, p]) => [name, Object.values(p.keys).filter(test).length]).filter(([, n]) => n > 0).map(([name, n]) => [name, n === 1 ? t('1 Taste') : t`${n} Tasten`]);
}
const allPages = c => [...c.pages, ...Object.values(c.decks || {}).flatMap(d => d.pages || [])];
const runs = (k, id) => WHENS.some(when => k[when]?.some(s => s.do === 'run' && s.with === id));

/** Asks first, and says which keys lose what. */
export function askDrop(id, action) {
  const list = usage(k => action ? runs(k, id) : k.block === id), name = action ? nameOf(ownAction(id)?.code || '') : nameOf(ownBlock(id)?.code || '');
  set({ ask: { title: action ? t`Aktion „${name}“ löschen?` : t`Taste „${name}“ löschen?`, danger: true, ok: t('Löschen'), list,
    text: !list.length ? (action ? t('Keine Taste benutzt diese Aktion.') : t('Sie liegt auf keinem Platz im Deck.')) : action ? t('Diese Tasten lösen sie dann nicht mehr aus:') : t('Diese Tasten werden dann leer:'),
    run: () => action ? dropAction(id) : dropBlock(id) } });
}

export function dropAction(id) {
  const used = keysWith(id);
  edit(c => {
    c.actions = c.actions.filter(a => a.id !== id);
    for (const k of allPages(c).flatMap(p => Object.values(p.keys))) for (const when of WHENS) if (k[when]) k[when] = k[when].filter(s => !(s.do === 'run' && s.with === id));
  });
  if (S.edit) set({ edit: null, ...(S.edit.prev ? { edit: S.edit.prev.edit, lower: S.edit.prev.lower } : S.edit.back || { mode: key() ? 'key' : 'lib' }) }); else render();
  toast(!used ? t('Aktion gelöscht.') : used === 1 ? t('Aktion gelöscht, eine Taste löst sie nicht mehr aus.') : t`Aktion gelöscht, ${used} Tasten lösen sie nicht mehr aus.`, true, true);
}
let planning = false;
/** Asks the app what the open action would do, whenever its code changed. */
async function plan() {
  if (planning) return;
  planning = true;
  let last = null;
  while (S.edit?.action) {
    const id = S.edit.id, code = now();
    if (code !== last) {
      last = code;
      try { const made = await call('actionTry', { text: id, code }); if (S.edit?.id === id) set({ plan: made, problem: made.problem || null }); } catch { last = null; }
    }
    await new Promise(done => setTimeout(done, 200));
  }
  planning = false;
}
/** Really does it. */
export async function runAction() {
  const id = S.edit.id;
  set({ ran: { busy: true } });
  let ran;
  try { ran = await call('actionRun', { text: id, code: now() }); } catch (e) { ran = { error: e.message }; }
  if (S.edit?.id !== id) return;
  const made = S.ran = { ...ran, at: S.ran?.at };
  if (S.lower === 'code' || !read(now())?.flow) toast(ran?.error || t('Erledigt.'), !ran?.error); else render();
  if (!ran?.error) setTimeout(() => { if (S.ran === made) set({ ran: null }); }, 6000);
}

/** Leaving asks first when there are changes. drop leaves without them. */
export function closeEditor(drop) {
  if (busyHere()) return toast(t`${NAME} arbeitet noch hieran. Warte kurz oder brich im Chat ab.`, true);
  const goal = S.leaving && drop && S.goal;
  S.goal = null;
  if (goal) { S.leaving = false; return goal(); } // it was left by going back or forward, see nav.js
  if (unsaved() && !drop) return set({ leaving: true });
  S.leaving = false;
  const { prev, back } = S.edit;
  if (prev) { // back to the editor this one was opened from, with its draft
    set({ edit: prev.edit, lower: prev.lower, part: prev.part, sim: prev.sim, problem: null, plan: null, ran: null, fresh: [], adding: false, tried: null });
    if (prev.edit.action) plan(); else if (!prev.edit.situation) live();
    return;
  }
  if (back) return set({ edit: null, part: -1, problem: null, fresh: [], ...back });
  const own = !S.edit.action && !S.edit.situation && ownBlock(S.edit.id), key = S.config.pages.find(p => p.id === S.page)?.keys[S.sel];
  set({ edit: null, part: -1, problem: null, fresh: [], mode: key ? 'key' : 'lib', category: own && !key ? t('Alle') : S.category });
}
export function dropBlock(id) {
  const used = allPages(S.config).flatMap(p => Object.values(p.keys)).filter(k => k.block === id).length;
  edit(c => { c.blocks = c.blocks.filter(b => b.id !== id); for (const p of allPages(c)) for (const [n, k] of Object.entries(p.keys)) if (k.block === id) delete p.keys[n]; });
  set({ edit: null, mode: 'lib', sel: 0, part: -1 });
  toast(!used ? t('Taste gelöscht.') : used === 1 ? t('Taste gelöscht, ein Platz ist jetzt leer.') : t`Taste gelöscht, ${used} Plätze sind jetzt leer.`, true, true);
}

// ---- Preview. It asks for the next picture when the last one is there, so a slow block only moves slowly.

const slot = () => `edit ${S.edit.id}`, pretend = () => S.sim.pc ? pretendOf(S.sim.pc) : undefined;
function simOf() {
  const { time, value, pc, ...sensors } = S.sim;
  return time === undefined && value === undefined && !Object.keys(sensors).length ? undefined : { sensors, time, value };
}
let running = false, last = '', drawnAt = 0; // when the real values were last shown next to the sliders
export const livePicture = () => h('img', { class: 'live', alt: '', draggable: 'false', src: last });
async function live() {
  if (running) return;
  running = true;
  watchSituations(() => S.edit && !S.edit.action && !S.edit.situation && usesPc());
  while (S.edit && !S.edit.action && !S.edit.situation) {
    let pause = 100;
    const started = performance.now();
    const id = S.edit.id, size = Math.round((document.querySelector('.live')?.clientWidth || 260) * devicePixelRatio * 72 / unitsOf(now())[0]);
    try {
      const [made] = await call('draw', { sketches: [{ code: now(), slot: slot(), sim: simOf(), pretend: pretend() }], size });
      if (S.edit?.id === id) {
        const image = `data:image/png;base64,${made.image}`;
        pause = Math.max(1, 1000 / fps() - (performance.now() - started)); // as often as the deck shows a moving key
        last = image;
        for (const node of document.querySelectorAll('.live')) node.src = image;
        const seen = { value: made.value, sensors: made.sensors || {} }, kind = x => JSON.stringify([typeof x.value, Object.keys(x.sensors || {})]), before = S.seen;
        S.seen = seen;
        if (made.problem?.text !== S.problem?.text || made.problem?.line !== S.problem?.line) set({ problem: made.problem || null }); else if (kind(before) !== kind(seen) || performance.now() - drawnAt > 500 && JSON.stringify(before) !== JSON.stringify(seen)) { drawnAt = performance.now(); render(); }
      }
    } catch { pause = 1000; }
    await new Promise(done => setTimeout(done, pause));
  }
  running = false; last = '';
}

/** Short, long and double presses on the big key, like on the deck. */
const press = when => call('press', { page: S.page, number: S.sel, slot: slot(), when, pretend: pretend() });
const waits = when => read(now())?.[when]?.length !== 0;
let timer, held = false, clicks = 0;
function down() { held = false; clearTimeout(timer); timer = setTimeout(() => { held = true; if (waits('hold')) press('hold'); }, 500); }
function up() {
  clearTimeout(timer);
  if (held && waits('hold')) return;
  if (!waits('double')) return press('press');
  if (++clicks === 2) { clicks = 0; return press('double'); }
  setTimeout(() => { if (clicks === 1) { clicks = 0; press('press'); } }, 300);
}
const turner = (when, name) => iconButton(when === 'left' ? 'undo' : 'redo', name, () => press(when), 'round soft');
export const bigKey = () => fieldOf(now()) === 'dial' ? h('div', { class: 'bigdial' }, turner('left', t('Nach links drehen')), bigOne(), turner('right', t('Nach rechts drehen'))) : bigOne();
const bigOne = () => h('button', { class: 'big', style: wideStyle(190), 'aria-label': t('Taste drücken'), 'data-tip': t('Drück drauf: kurz, lang oder doppelt'), onPointerDown: down, onPointerUp: up, onPointerLeave: () => clearTimeout(timer), onKeyDown: e => { if (e.key === 'Enter' && !e.repeat) press('press'); } }, livePicture());

// ---- What the block depends on, to try it out: a title, the control and next to it "Live", which takes the real value again

const clock = v => `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`;
const usesPc = () => !!read(now())?.watches || /\bpc\./.test(now());
export function simPanel() {
  const code = now(), made = read(code), sensors = Object.keys(S.seen.sensors || {}), value = S.seen.value, option = id => made?.options.find(o => o.id === id);
  const sim = (id, v) => { S.sim = { ...S.sim }; if (v === undefined) delete S.sim[id]; else S.sim[id] = v; render(); };
  /** control is pale while the real value counts. Using it ends that. */
  const row = (id, name, shown, control, more) => {
    const real = !(id in S.sim);
    return h('div', { class: cx('field simrow', real && 'real'), key: id }, h('span', { class: 'rangehead' }, name, shown !== undefined && h('span', {}, shown)),
      h('div', { class: 'simline' }, control, more, h('button', { class: cx('livebtn', real && 'on'), 'aria-pressed': String(real), 'aria-label': `${name}: ${t('Live')}`, 'data-tip': real ? t('Zeigt den echten Wert') : t('Wieder den echten Wert nehmen'), onClick: () => sim(id) }, h('i'), t('Live'))));
  };
  const slide = (id, name, min, max, at, shown, send = v => v) => row(id, name, shown,
    h('input', { type: 'range', 'aria-label': name, 'aria-valuetext': shown, min, max, step: max - min > 500 && id !== 'time' ? 10 : max - min > 20 ? 1 : 0.1, value: at, onInput: e => sim(id, send(Number(e.target.value))) }));
  const short = v => numberText(Math.round(v * 10) / 10);
  const list = sensors.map(id => {
    const s = sensorOf(id), own = option('max')?.value, max = own > 0 && made.options.some(o => o.kind === 'measure' && o.value === id) ? own * 1.1 : scaleOf(s?.unit), v = S.sim[id] ?? S.seen.sensors[id] ?? 0;
    return slide(id, s?.name || id, 0, Math.round(max), v, `${short(v)} ${s?.unit || ''}`);
  });
  if (/\btime\(/.test(code)) { const d = new Date(), v = S.sim.time ?? d.getHours() * 60 + d.getMinutes(); list.push(slide('time', t('Uhrzeit'), 0, 1439, v, clock(v))); }
  if (made?.reads && !sensors.length && !/\btime\(/.test(code)) {
    const shown = S.sim.value ?? value, plain = shown?.value ?? shown;
    if (typeof plain === 'number') list.push(slide('value', t('Gelesener Wert'), option('min')?.value ?? Math.min(0, plain, -10), option('max')?.value ?? Math.max(50, Math.ceil(plain * 1.5)), plain, short(plain), v => shown?.value !== undefined ? { ...shown, value: v } : v));
    else if (typeof plain === 'string') list.push(row('value', t('Gelesener Text'), undefined, h('input', { value: plain, 'aria-label': t('Gelesener Text'), spellcheck: 'false', onInput: e => sim('value', e.target.value) })));
  }
  if (usesPc()) {
    const all = S.situations || [], chosen = all.find(x => x.id === S.sim.pc);
    list.push(row('pc', t('Situation'), undefined,
      h('select', { value: chosen?.id || '', 'aria-label': t('Situation'), 'data-search': true, 'data-create': t('Neue Situation anlegen'), onCreate: e => openSituation(null, null, true, e.detail), onChange: e => sim('pc', e.target.value || undefined) },
        h('option', { value: '', 'data-title': true }, all.filter(x => x.holds).map(x => x.name).join(', ') || t('Keine')), options(all.map(x => [x.id, x.name]))),
      chosen && iconButton('pen', t('Situation bearbeiten'), () => openSituation(chosen.id, null, true), 'round small')));
  }
  return list.length > 0 && h('div', { class: 'sims' }, h('strong', {}, t('Situation testen')), list);
}

// ---- Text with colors. The colored text lies below a transparent text field.

const safe = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const PARTS = /(\/\/.*|\/\*.*)|('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`[^`]*`)|\b(const|let|function|return|if|else|for|of|in|while|new|null|true|false)\b|\b(\d+(?:\.\d+)?)\b|\b([a-zA-Z_]\w*)(?=\()/g;
export function tint(line) {
  let out = '', at = 0;
  for (const m of line.matchAll(PARTS)) { out += `${safe(line.slice(at, m.index))}<i class="${m[1] ? 'c' : m[2] ? 's' : m[3] ? 'k' : m[4] ? 'n' : 'f'}">${safe(m[0])}</i>`; at = m.index + m[0].length; }
  return out + safe(line.slice(at));
}
let painted = ['', ''];
function paper(code) {
  const bad = S.problem?.line || 0, id = `${code}\n${S.fresh}\n${bad}`;
  if (painted[0] !== id) painted = [id, code.split('\n').map((line, i) => `<span class="ln${S.fresh.includes(i) ? ' new' : ''}${bad === i + 1 ? ' bad' : ''}" data-n="${i + 1}">${tint(line) || ' '}</span>`).join('')];
  return painted[1];
}
const write = code => { S.fresh = []; setCode(code, 'code'); };
function typed(e) {
  if (e.key !== 'Tab' && e.key !== 'Enter' || e.ctrlKey || e.altKey) return;
  const box = e.target, { selectionStart: from, selectionEnd: to, value } = box;
  e.preventDefault();
  box.setRangeText(e.key === 'Tab' ? '  ' : '\n' + /^[ \t]*/.exec(value.slice(value.lastIndexOf('\n', from - 1) + 1, from))[0], from, to, 'end');
  write(box.value);
}
export const problemText = () => S.problem && `${S.problem.line ? t`Zeile ${S.problem.line}: ` : ''}${S.problem.text.replace(/[^.?!]$/, '$&.')}`;
const wraps = () => localStorage.getItem('deck.wrap') === '1';
export const codeBox = () => h('div', { class: cx('editor', wraps() && 'wrap') },
  h('div', { class: 'codebar' }, button([icon('book'), t('Anleitung')], openDocs, 'soft'), button([icon('tidy'), t('Formatieren')], () => { const tidy = pretty(now()); if (tidy !== now()) { S.fresh = []; setCode(tidy); toast(t('Der Code ist jetzt ordentlich eingerückt.'), true); } else toast(t('Der Code ist schon ordentlich.'), true); }, 'soft', { disabled: S.talk?.busy }),
    h('span', { class: 'space' }), button([icon('wrap'), t('Zeilen umbrechen')], () => { localStorage.setItem('deck.wrap', wraps() ? '0' : '1'); render(); }, cx('soft', wraps() && 'on'), { 'aria-pressed': String(wraps()) })),
  h('div', { class: 'sheet-code', key: S.edit.id }, h('div', { class: 'paper' }, h('div', { html: paper(now()) }), h('textarea', { id: 'code', 'aria-label': S.edit.action ? t('Code der Aktion') : t('Code der Taste'), value: now(), spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', readonly: S.talk?.busy || undefined, onInput: e => write(e.target.value), onKeyDown: typed }))),
  S.problem && h('div', { class: 'state no', role: 'status' }, `${problemText()} ${S.edit.action ? '' : t('Die Vorschau zeigt so lange die letzte Fassung, die ging.')}`));

/** The code indented by its brackets, without spaces at the line ends and without double empty lines. Texts and comments stay as they are. */
export function pretty(code) {
  const out = [];
  const open = []; // the line of every open bracket; brackets of one line indent once
  const depth = (n = open.length) => open.slice(0, n).filter((l, i, all) => l !== all[i - 1]).length;
  let quote = null, block = false, empty = 0, number = 0;
  for (const raw of code.replace(/\r/g, '').split('\n')) {
    number++;
    const inside = quote === '`' || block, line = inside ? raw.trimEnd() : raw.trim();
    if (!line) { if (++empty < 2 && out.length) out.push(''); continue; }
    empty = 0;
    let closers = 0, i = 0;
    if (!inside) while (/[)\]}]/.test(line[i] ?? '')) { closers++; i++; }
    out.push(inside ? line : '  '.repeat(depth(Math.max(0, open.length - closers))) + line);
    for (let k = 0; k < line.length; k++) {
      const c = line[k];
      if (block) { if (c === '*' && line[k + 1] === '/') { block = false; k++; } continue; }
      if (quote) { if (c === '\\') k++; else if (c === quote) quote = null; continue; }
      if (c === '/' && line[k + 1] === '/') break;
      if (c === '/' && line[k + 1] === '*') { block = true; k++; continue; }
      if (c === "'" || c === '"' || c === '`') quote = c;
      else if ('([{'.includes(c)) open.push(number);
      else if (')]}'.includes(c)) open.pop();
    }
    if (quote && quote !== '`') quote = null;
  }
  while (out.at(-1) === '') out.pop();
  return out.join('\n') + '\n';
}
