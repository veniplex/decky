// Situations at the PC, such as a game or music: the list in the settings and their own editor. Keys ask for them with pc.is(…), pages can come with them.
import { t } from './texts.js';
import { S, h, set, render, call, edit, toast, cx, button, icon, iconButton, nameOf, sortRows, ICONS, ownSituation, numberText, options, loadApps } from './core.js';
import { read, setMember, conditionCode, quote } from './code.js';
import { sensorList, sensorOf, sensorKind, PING } from './blocks.js';
import { pingField } from './actions.js';
import { now, setCode, codeBox, closeEditor } from './workshop.js';
import { sheetFrame, adderRow, onlyCode, pill } from './sheet.js';

// ---- What the app knows about them: S.situations is the list from the app, [{ id, code, own, shipped, name, holds, pretend, problem }]

let loading = null;
/** Asks the app for all situations and whether they hold now. */
export function loadSituations() {
  loading ||= call('situations').then(list => { loading = null; if (JSON.stringify(list) !== JSON.stringify(S.situations)) set({ situations: list }); }, () => { loading = null; });
  return loading;
}
const watched = new Set();
/** Keeps the list fresh while it is shown. shown tells whether it still is. */
export async function watchSituations(shown, who = 'editor') {
  if (watched.has(who)) return;
  watched.add(who);
  while (shown()) { await loadSituations(); await new Promise(done => setTimeout(done, 1500)); }
  watched.delete(who);
}
const watch = () => watchSituations(() => S.mode === 'prefs' && S.section === 'situations' && !S.edit, 'list');
export const situationName = id => { if (!S.situations) queueMicrotask(loadSituations); return S.situations?.find(s => s.id === id)?.name || id; };
/** What the preview pretends for a situation. */
export const pretendOf = id => { const s = S.situations?.find(x => x.id === id); return s && { ...s.pretend, situations: [s.id], situationNames: [s.name] }; };

const ICON_OF = { game: 'game', video: 'play', music: 'play', code: 'code', write: 'text', read: 'file', create: 'brush', chat: 'send', web: 'globe', hot: 'graph', break: 'moon', away: 'moon', night: 'moon', muted: 'remove', locked: 'lock', asleep: 'moon' };

// ---- The list in the settings

export function situationFields() {
  if (!S.situations) loadSituations();
  watch();
  const list = S.situations || [], own = list.filter(s => s.own), shipped = list.filter(s => !s.own);
  const move = (from, to) => edit(c => { const [x] = c.situations.splice(from, 1); c.situations.splice(to, 0, x); }, 'sort situations');
  const row = (s, i) => h('button', { key: s.id, class: 'row sitrow', 'data-at': 'situation:' + s.id, 'aria-label': s.name, onClick: () => openSituation(s.id, { mode: 'prefs', section: 'situations' }), onPointerDown: i === undefined ? undefined : e => sortRows(e, i, move) },
    h('span', { class: 'ic', html: ICONS[ICON_OF[s.id] || 'app'] }),
    h('span', {}, h('strong', { class: 'cut' }, s.name), h('span', { class: 'small quiet cut', style: 'display: block' }, s.problem ? t('Der Code hat einen Fehler') : s.own && s.shipped ? t('Eingebaut, von dir geändert') : s.own ? t('Eigene Situation') : t('Eingebaut'))),
    h('i', { class: cx('dot', s.holds && 'on'), 'data-tip': s.holds ? t('Trifft gerade zu') : t('Trifft gerade nicht zu') }),
    i !== undefined && h('span', { class: 'handle', html: ICONS.grip, 'data-tip': t('Ziehen zum Sortieren') }));
  return [h('p', { class: 'quiet small' }, t('Was gerade am PC los ist. Du legst fest, woran die App es erkennt, zum Beispiel an einem Programm oder einer Webseite.')),
    button([icon('add'), t('Neue Situation')], () => openSituation(null, { mode: 'prefs', section: 'situations' }), 'wide main'),
    own.length > 0 && h('div', { class: 'group' }, h('strong', {}, t('Deine')), h('div', { class: 'sortlist' }, own.map(row))),
    h('div', { class: 'group' }, h('strong', {}, t('Eingebaut')), h('p', { class: 'quiet small' }, t('Ändern kannst du sie auch: Dann gilt deine Fassung, die eingebaute bleibt im Hintergrund.')), h('div', {}, shipped.map(s => row(s)))),
    !S.situations && h('p', { class: 'loading quiet small' }, t('Lädt …'))];
}

// ---- Opening, saving, deleting. S.edit has situation: true, back is where the editor goes when it closes, prev an editor it was opened from.

const freeName = (base = t('Meine Situation')) => { const taken = (S.situations || []).map(s => s.name); for (let i = 1; ; i++) { const n = i > 1 ? `${base} ${i}` : base; if (!taken.includes(n)) return n; } };
const emptyCode = name => `situation({\n  name: ${quote(freeName(name || undefined))},\n\n  // How it is recognized: in any(…) one of the lists is enough, in a list everything must hold\n  when: [],\n\n  // What the editor preview pretends to show a key in this situation\n  pretend: {},\n});\n`;
/** Opens a situation, or a new one without an id. From another editor that one waits until this one closes. */
export function openSituation(id, back, stack, name) {
  const shipped = id && S.situations?.find(s => s.id === id), code = id ? ownSituation(id)?.code ?? shipped?.code ?? '' : emptyCode(name);
  const prev = stack && S.edit ? { edit: S.edit, lower: S.lower, part: S.part, sim: S.sim } : null;
  set({ edit: { id: id || 'sit' + Date.now(), situation: true, code, back, prev, shipped: !!shipped?.shipped }, view: 'design', lower: 'when', part: -1, fresh: [], problem: null, seen: {}, sim: {}, menu: false, context: null, tried: null, adding: false });
  tryLoop();
  loadApps();
}
export function saveSituation(code) {
  const e = S.edit;
  edit(c => {
    c.situations ||= [];
    let s = c.situations.find(x => x.id === e.id);
    if (!s) c.situations.push(s = { id: e.id });
    s.code = code;
  });
  loadSituations();
}
const pagesWith = id => S.config.pages.filter(p => p.when.situations?.includes(id));
function askDrop() {
  const e = S.edit, shipped = e.shipped, name = nameOf(now()), pages = pagesWith(e.id);
  set({ ask: shipped ? { title: t`„${name}“ zurücksetzen?`, text: t('Deine Änderungen gehen verloren, es gilt wieder die eingebaute Fassung.'), ok: t('Zurücksetzen'), danger: true, run: drop }
    : { title: t`Situation „${name}“ löschen?`, danger: true, ok: t('Löschen'), list: pages.map(p => [p.name, t('Seite')]), text: pages.length ? t('Diese Seiten erscheinen dann nicht mehr von selbst damit:') : t('Tasten, die im Code danach fragen, sehen sie dann nie mehr.'), run: drop } });
}
function drop() {
  const e = S.edit;
  edit(c => { c.situations = (c.situations || []).filter(s => s.id !== e.id); if (!e.shipped) for (const p of c.pages) if (p.when.situations) p.when.situations = p.when.situations.filter(x => x !== e.id); });
  e.draft = undefined;
  loadSituations();
  closeEditor(true);
  toast(e.shipped ? t('Zurückgesetzt.') : t('Situation gelöscht.'), true, true);
}

// ---- Trying it: the app says, about once a second, whether it holds and which condition does.

let trying = false;
async function tryLoop() {
  if (trying) return;
  trying = true;
  while (S.edit?.situation) {
    const id = S.edit.id;
    try {
      const made = await call('situationTry', { code: now() });
      if (S.edit?.id === id) { const problem = made.problem ? { text: made.problem, line: made.line } : null; if (JSON.stringify([made, problem]) !== JSON.stringify([S.tried, S.problem])) set({ tried: made, problem }); }
    } catch { }
    await new Promise(done => { wake = done; setTimeout(done, 1000); });
  }
  trying = false;
}
let wake = () => {}; // looks again at once

// ---- The conditions as fields. A situation has ways: one of them is enough, and within a way everything must hold.

const minutes = text => { const [hh, mm] = String(text).split(':').map(Number); return (hh || 0) * 60 + (mm || 0); };
const NEW = { front: [], visible: [], running: [], folder: [], site: [], siteOpen: [], title: [], fullscreen: [], between: ['22:00', '06:00'], idle: [300], sound: [], above: ['cpu.load', 80], below: ['cpu.load', 20], muted: [], talking: [], locked: [], asleep: [] };
const NAMES = { front: t('Programm im Vordergrund'), visible: t('Programm mit offenem Fenster'), running: t('Laufendes Programm'), folder: t('Ordner des Programms'), site: t('Webseite im Vordergrund'), siteOpen: t('Webseite irgendwo offen'), title: t('Fenstertitel'),
  fullscreen: t('Vollbild'), between: t('Uhrzeit'), idle: t('Keine Eingabe'), sound: t('Ton'), above: t('Messwert'), below: t('Messwert'), muted: t('Discord-Mikrofon'), talking: t('Im Gespräch'), locked: t('PC gesperrt'), asleep: t('PC geht schlafen') };
const IS = [t('ist'), t('ist nicht')], HAS = [t('enthält'), t('enthält nicht')], YES = [t('ja'), t('nein')];
/** How it must be, and the opposite. */
const VERBS = { front: IS, visible: IS, running: IS, folder: HAS, site: IS, siteOpen: IS, title: HAS, fullscreen: [t('an'), t('aus')], between: [t('zwischen'), t('nicht zwischen')], idle: [t('länger als'), t('nicht länger als')], sound: [t('läuft'), t('läuft nicht')], above: [t('über'), t('nicht über')], below: [t('unter'), t('nicht unter')], muted: [t('aus'), t('an')], talking: YES, locked: YES, asleep: YES };
const KIND_ICONS = { front: 'app', visible: 'app', running: 'app', folder: 'file', site: 'globe', siteOpen: 'globe', title: 'text', fullscreen: 'full', between: 'clock', idle: 'mouse', sound: 'sound', above: 'graph', below: 'graph', muted: 'mic', talking: 'send', locked: 'lock', asleep: 'moon' };
const GROUPS = [[t('Programme und Webseiten'), ['front', 'visible', 'running', 'folder', 'site', 'siteOpen', 'title']], [t('Was gerade los ist'), ['fullscreen', 'sound', 'between', 'idle', 'above']], [t('PC und Discord'), ['talking', 'muted', 'locked', 'asleep']]];
/** Kinds with a list of names: what adds one, and a hint. */
const LISTS = {
  front: [t('Programm hinzufügen …')], visible: [t('Programm hinzufügen …')], running: [t('Programm hinzufügen …')],
  folder: [t('Ordner hinzufügen …'), t('Es reicht ein Teil des Pfads, zum Beispiel steamapps.')],
  site: [t('Webseite hinzufügen …'), t('Gesucht wird im Titel des Tabs, zum Beispiel Netflix.')], siteOpen: [t('Webseite hinzufügen …'), t('Gesucht wird im Titel des Tabs, der in einem Browserfenster gerade zu sehen ist.')],
  title: [t('Text hinzufügen …'), t('Gilt für das Fenster im Vordergrund, egal welches Programm.')],
};
const APPS = ['front', 'visible', 'running'], SITES = ['Netflix', 'YouTube', 'Twitch', 'Disney+', 'Prime Video', 'Spotify', 'YouTube Music', 'SoundCloud', 'GitHub', 'Wikipedia', 'WhatsApp', 'Discord', 'Gmail', 'Google Docs', 'Notion', 'Reddit', 'Instagram', 'Amazon'];
const FOLDERS = ['steamapps', 'Epic Games', 'XboxGames', 'GOG Games', 'Riot Games', 'EA Games'];
/** What the preview pretends, made from the first way, so a key looks in the designer as it would then. */
function pretendFor(ways) {
  const p = {}, LOADS = { 'cpu.load': 'cpu', 'gpu.load': 'gpu', 'ram.load': 'ram' };
  for (const c of (ways[0] || []).filter(c => !c.not)) {
    const [a, b] = c.args;
    if (c.do === 'front' && a) p.app = String(a).toLowerCase().replace(/\.exe$|\*$/, '');
    else if (c.do === 'site') p.app ??= 'chrome';
    else if (c.do === 'fullscreen') p.fullscreen = true;
    else if (c.do === 'between') { const m = minutes(a) + 1; Object.assign(p, { hour: Math.floor(m / 60) % 24, minute: m % 60 }); }
    else if (c.do === 'idle') p.idle = Number(a) + 60;
    else if (c.do === 'sound') Object.assign(p, { playing: true, sound: 0.4 });
    else if ((c.do === 'above' || c.do === 'below') && LOADS[a]) p[LOADS[a]] = Math.max(0, Math.min(100, Number(b) + (c.do === 'above' ? 5 : -5)));
    else if (['muted', 'talking', 'locked', 'asleep'].includes(c.do)) p[c.do] = true;
  }
  const text = Object.entries(p).map(([k, v]) => `${k}: ${quote(v)}`).join(', ');
  return text ? `{ ${text} }` : '{}';
}
function writeWays(ways, tag) {
  ways = ways.filter(w => w.length);
  const one = w => `[${w.map(conditionCode).join(', ')}]`, code = setMember(now(), 'when', ways.length > 1 ? `any(\n${ways.map(w => `    ${one(w)},\n`).join('')}  )` : one(ways[0] || []));
  // a built-in one keeps what it pretends, that is more than its conditions say
  setCode(S.edit.shipped ? code : setMember(code, 'pretend', pretendFor(ways)), tag || 'when');
  S.tried &&= { ...S.tried, parts: null, holds: undefined }; // they belong to the conditions of before
  wake();
}

/** What the app sees there right now. */
function realOf(c, x, part) {
  const pc = x?.pc, f = x?.front;
  if (!pc) return '';
  switch (c.do) {
    case 'front': return t`Zuletzt vorne: ${f?.app || t('nichts')}`;
    case 'folder': return t`Zuletzt vorne: ${f?.path || t('nichts')}`;
    case 'site': return f?.web ? t`Zuletzt vorne: „${f.title}“` : t('Zuletzt war kein Browser vorne');
    case 'title': return t`Zuletzt vorne: „${f?.title || ''}“`;
    case 'fullscreen': return f?.fullscreen ? t`${f.app} füllt den Bildschirm` : t`${f?.app || t('nichts')} füllt den Bildschirm nicht`;
    case 'between': return t`Jetzt: ${String(pc.hour).padStart(2, '0')}:${String(pc.minute).padStart(2, '0')}`;
    case 'idle': return pc.idle < 60 ? t`Jetzt: ${Math.round(pc.idle)} s` : t`Jetzt: ${Math.round(pc.idle / 60)} min`;
    case 'sound': return pc.playing ? t('Gerade läuft Ton') : t('Gerade ist es still');
    case 'above': case 'below': return part?.value === null || part?.value === undefined || Number.isNaN(part.value) ? t('Gerade kein Wert') : t`Jetzt: ${numberText(Math.round(part.value * 10) / 10)} ${sensorOf(c.args[0])?.unit || ''}`;
    default: return '';
  }
}
/** A list that only adds something: it stands on its first entry. */
export const adder = (text, list, add, more) => h('select', { class: 'adder', 'aria-label': text, value: '', 'data-search': true, ...more, onChange: e => { const v = e.target.value; e.target.value = ''; if (v) add(v); } }, h('option', { value: '', 'data-title': true }, text), options(list));

function conditionRow(c, i, at, ways) {
  const change = part => writeWays(ways.map((w, j) => j === at ? w.map((x, k) => k === i ? { ...x, ...part } : x) : w)), put = args => change({ args }), [a, b] = c.args, part = S.tried?.parts?.[at]?.[i], list = LISTS[c.do], id = `${S.edit.id} ${at} ${i}`, measure = ['above', 'below'].includes(c.do);
  const addName = name => { name = name.trim(); if (APPS.includes(c.do) && !/\.exe$|\*$/i.test(name)) name += '.exe'; if (name && !c.args.some(x => x.toLowerCase() === name.toLowerCase())) put([...c.args, name]); };
  const taken = name => c.args.some(x => x.toLowerCase().replace(/\.exe$/, '') === name.toLowerCase().replace(/\.exe$/, ''));
  const offers = !list ? [] : APPS.includes(c.do) ? [[t('Gerade offen'), S.apps.filter(x => !taken(x.name)).map(x => [x.name, x.name])]] : (c.do === 'folder' ? FOLDERS : c.do === 'title' ? [] : SITES).filter(x => !taken(x)).map(x => [x, x]);
  const many = c.args.length > 10 && !S.allNames?.[id], names = many ? c.args.slice(0, 8) : c.args;
  const verbs = (measure ? ['above', 'below'] : [c.do]).flatMap(k => [[k, VERBS[k][0]], (!measure || c.not && c.do === k) && ['!' + k, VERBS[k][1]]]).filter(Boolean);
  const verb = h('select', { class: 'verb', 'aria-label': t('Wie es sein muss'), value: (c.not ? '!' : '') + c.do, onChange: e => change({ not: e.target.value[0] === '!', do: e.target.value.replace('!', '') }) }, options(verbs));
  const number = (value, name, save, more) => h('input', { type: 'number', value, 'aria-label': name, onChange: e => save(Number(e.target.value) || 0), ...more });
  const fields = {
    between: () => [verb, h('input', { type: 'time', value: a, 'aria-label': t('Von'), onChange: e => put([e.target.value, b]) }), t('und'), h('input', { type: 'time', value: b, 'aria-label': t('Bis'), onChange: e => put([a, e.target.value]) })],
    idle: () => [verb, number(Math.round(a / 60), t('Minuten'), v => put([Math.max(1, v) * 60]), { min: 1, max: 600 }), t('Minuten')],
    above: () => [h('select', { class: 'sensor', 'aria-label': t('Messwert'), 'data-search': true, value: sensorKind(a), onChange: e => put([e.target.value === 'ping' ? PING : e.target.value, b]) }, options(sensorList(a))), verb, h('span', { class: 'unit' }, number(b, t('Grenze'), v => put([a, v])), h('span', {}, sensorOf(a)?.unit || ''))],
  };
  fields.below = fields.above;
  const real = realOf(c, S.tried, part), name = list ? h('select', { class: 'plain', 'aria-label': t('Art der Bedingung'), value: c.do, onChange: e => change({ do: e.target.value }) }, options(Object.keys(LISTS).map(k => [k, NAMES[k]]))) : h('b', {}, NAMES[c.do]);
  return h('div', { class: 'steprow', key: id + c.do.replace('below', 'above') }, h('span', { class: 'ic', html: ICONS[KIND_ICONS[c.do]] }),
    h('div', { class: 'rowbody' }, name, fields[c.do]?.() || verb,
      list && [names.map((x, k) => [k > 0 && h('span', { class: 'small quiet', key: 'or ' + x }, t('oder')), h('span', { class: 'chip tag', key: x }, x, h('button', { class: 'tagx', 'aria-label': t`${x} entfernen`, 'data-tip': t`${x} entfernen`, onClick: () => put(c.args.filter(y => y !== x)) }, icon('remove')))]),
        many && h('button', { class: 'chip', key: 'more', onClick: () => set({ allNames: { ...S.allNames, [id]: true } }) }, t`${c.args.length - names.length} weitere`),
        adder(list[0], offers, addName, { 'data-free': t('„{0}“ hinzufügen'), 'data-tip': list[1], onPointerDown: APPS.includes(c.do) ? loadApps : undefined })]),
    pill(part?.holds, t('Stimmt'), t('Stimmt nicht')),
    iconButton('trash', t('Bedingung löschen'), () => writeWays(ways.map((w, j) => j === at ? w.filter((_, k) => k !== i) : w)), 'x del'),
    measure && pingField(a, id => put([id, b])), real && h('p', { class: 'rownote quiet small cut', 'data-tip': real }, real));
}

/** The conditions as one sentence: one of them is enough, or all must hold. One of them can also be several that must hold together. */
function conditionsPanel() {
  const made = read(now()), ways = made?.when;
  if (!ways) return onlyCode(made ? t('Diese Situation ist im Code geschrieben und lässt sich hier nicht zusammenklicken.') : t('Der Code ist gerade nicht lesbar, wahrscheinlich fehlt eine Klammer oder ein Anführungszeichen.'));
  const any = ways.length > 1 || (S.edit.any ?? !(ways[0]?.length > 1)), fresh = kind => ({ do: kind, args: NEW[kind] }), kindList = GROUPS.map(([name, kinds]) => [name, kinds.map(k => [k, NAMES[k]])]), iconOf = k => KIND_ICONS[k];
  const choose = one => { S.edit.any = one; if (ways.length) writeWays(one ? ways.flat().map(c => [c]) : [ways.flat()]); render(); };
  return h('div', { class: 'col', key: 'when' },
    h('div', { class: 'sentence' }, t`${made.name || t('Situation')} ist aktiv, wenn`, h('select', { class: 'verb', 'aria-label': t('Wie viele Bedingungen stimmen müssen'), value: any ? 'any' : 'all', onChange: e => choose(e.target.value === 'any') }, options([['any', t('eine davon')], ['all', t('alles davon')]])), t('stimmt:'),
      h('span', { class: 'space' }), pill(S.problem ? false : S.tried?.holds, t('Gerade aktiv'), t('Gerade nicht aktiv'))),
    !any ? (ways[0] || []).map((c, i) => [i > 0 && h('div', { class: 'mid', key: 'and' + i }, t('und')), conditionRow(c, i, 0, ways)])
      : ways.map((way, at) => [at > 0 && h('div', { class: 'mid', key: 'or' + at }, t('oder')),
        h('div', { class: cx('cway', way.length > 1 && 'both', way.length > 1 && S.tried?.parts?.[at]?.every(x => x.holds) && 'yes'), key: 'way' + at }, way.map((c, i) => [i > 0 && h('div', { class: 'mid', key: 'and' + i }, t('und gleichzeitig')), conditionRow(c, i, at, ways)]),
          adderRow('way' + at, t('und gleichzeitig …'), kindList, iconOf, kind => writeWays(ways.map((w, j) => j === at ? [...w, fresh(kind)] : w)), { link: true }))]),
    adderRow('new', t('Bedingung hinzufügen'), kindList, iconOf, kind => writeWays(any || !ways.length ? [...ways, [fresh(kind)]] : [[...ways[0], fresh(kind)]])),
    S.problem && ways.length > 0 && h('p', { class: 'error small', role: 'alert', key: 'problem' }, S.problem.text));
}
/** One condition as a short sentence. */
function describe(c) {
  const [a, b] = c.args, few = c.args.slice(0, 3).join(', ') + (c.args.length > 3 ? ' …' : '') || '…', verb = VERBS[c.do][c.not ? 1 : 0];
  if (c.do === 'above' || c.do === 'below') return `${sensorOf(a)?.name || a} ${verb} ${numberText(b)} ${sensorOf(a)?.unit || ''}`;
  return [NAMES[c.do], verb, LISTS[c.do] ? few : c.do === 'between' ? `${a} ${t('und')} ${b}` : c.do === 'idle' ? `${Math.round(a / 60)} min` : ''].filter(Boolean).join(' ');
}

const truths = new Map(); // by the code, { made, at, busy }
/** Whether a situation holds now, asked again every few seconds while it is shown. */
function truthOf(code) {
  const x = truths.get(code) || {};
  if (!x.busy && !(Date.now() - x.at < 2500)) {
    x.busy = true; truths.set(code, x);
    call('situationTry', { code }).then(made => { x.made = made; }, () => {}).finally(() => { x.busy = false; x.at = Date.now(); render(); setTimeout(render, 2600); });
  }
  return x.made;
}
/** How a situation is recognized and what reacts to it, from top to bottom, for the chat. */
export function situationPicture(code, id) {
  const made = read(code), ways = made?.when, now = truthOf(code), name = made?.name || nameOf(code);
  const asks = [...S.config.blocks, ...S.library].filter(b => [name, id].some(x => x && b.code.includes(`pc.is(${quote(x)}`))).map(b => b.id), keys = S.config.pages.flatMap(p => Object.values(p.keys)).filter(k => asks.includes(k.block)).length, pages = pagesWith(id).map(p => p.name);
  const node = (holds, title, more) => h('div', { class: cx('node', holds && 'yes') }, h('span', { class: 'nodehead' }, h('i', { class: cx('dot', holds && 'on') }), h('strong', {}, title)), more && h('small', {}, more));
  return h('div', { class: 'flowpic' },
    ways ? h('div', { class: 'ways' }, ways.map((way, at) => [at > 0 && h('span', { class: 'small quiet', key: 'or' + at }, t('oder')), h('div', { class: 'way', key: at }, way.map((c, i) => [i > 0 && h('span', { class: 'small quiet' }, t('und')), node(now?.parts?.[at]?.[i]?.holds, describe(c))]))])) : h('p', { class: 'quiet small' }, t('Woran sie erkannt wird, steht im Code.')),
    h('div', { class: 'arrow' }), node(now?.holds, name, now?.problem || (now?.holds ? t('Trifft gerade zu') : t('Trifft gerade nicht zu'))), h('div', { class: 'arrow' }),
    h('div', { class: 'node' }, h('strong', {}, t('Darauf reagieren')), h('small', {}, [pages.length && t`Seiten: ${pages.join(', ')}`, keys && t`Tasten: ${keys}`].filter(Boolean).join(' · ') || t('Noch nichts. Wähl sie bei einer Seite aus oder frag in einer Taste danach.'))));
}

export function situationEditor() {
  const e = S.edit, own = ownSituation(e.id);
  return sheetFrame({ own, title: t('Name der Situation'), drop: [e.shipped ? t('Auf die eingebaute Fassung zurücksetzen') : t('Situation löschen'), askDrop], extra: e.shipped && h('small', { class: 'cut' }, own ? t('Eingebaut, von dir geändert') : t('Eingebaut')) },
    [['when', 'brush', t('Designer'), conditionsPanel], ['code', 'code', t('Code'), codeBox]]);
}
