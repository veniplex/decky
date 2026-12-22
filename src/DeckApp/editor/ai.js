// Help by an AI: Decky, its conversations, and the settings. The app talks to the provider, this page never sees the key.
import { t, language, LANGUAGES } from './texts.js';
import { S, h, set, render, sideDoc, ownBlock, ownAction, call, cx, edit, page, nameOf, setting, restart, skeleton, loading, toast, icon, ICONS, iconButton, button, lateField, pickField, switchField, copy, undo, lastStep, WHENS } from './core.js';
import { read, changedLines } from './code.js';
import { now, setCode, unsaved, closeEditor, openBlock, openAction } from './workshop.js';
import { openSituation, loadSituations } from './situations.js';
import { present, toBuild, letGo } from './pilot.js';
import { openLast, openChat, fold, mayFold, placeName } from './decky.js';
import { preview, viewOf } from './previews.js';
import { buddy } from './buddy.js';
import { readAlong, dictate, micPick, talkTo, voicePanel, speechReady, hurry, canTalk, chooseLanguage, voiceField } from './speech.js';

// ---- Decky, the helper of the whole app. It knows where the user is: at a key or an action in the editor, or at a page of the deck.
// There is one conversation, S.decky = { log, wish }, wherever the user goes. The app keeps the log, so it is still there after a restart. An entry of the log is { me, on }, { text }, { error } or { ask }.
// One that changes something has also what its preview shows: { code, kind, at, name, before } for an open key, action or situation, { view } for a page, see previews.js.
// Its state is 'open' while it waits for a yes (with the whole change of a page in { change }), then 'done', 'dropped', 'old' (a newer one took its place) or 'undone'.
// While it works, S.thinking is { place, round }: the place may be left, the answer still lands where it was asked.

export const NAME = 'Decky';
let rounds = 0; // answers of a stopped wish are ignored
export function place() {
  if (S.edit) { const kind = S.edit.situation ? 'situation' : S.edit.action ? 'action' : 'block'; return { id: kind + ':' + S.edit.id, kind, name: nameOf(now()) }; }
  const p = page();
  return { id: 'page:' + p.id, kind: 'page', name: p.name };
}
const talk = () => S.decky ||= { log: [], wish: '' };
const change = part => {
  Object.assign(talk(), part);
  if (part.log) call('talk', { text: JSON.stringify(part.log.filter(e => !e.error && !e.ask).slice(-200)) });
  render();
};
let fetching = null, early = { log: [], wish: '' }; // early: what is typed before the conversation is there
/** Brings back the conversation of before. */
const loadTalk = () => fetching ||= bringTalk();
async function bringTalk() {
  const { log, used } = await call('talks').catch(() => ({}));
  S.used ||= used;
  S.decky = { log: log || [], wish: early.wish };
  early = { log: [], wish: '' }; fetching = null;
  render();
}
const forget = () => { chatModel(''); S.decky = { log: [], wish: '' }; S.used = null; counting = null; later.length = 0; call('aiReset'); render(); };
/** Whether Decky still works on the open key or action, so it may not be closed yet. */
export const busyHere = () => !!S.edit && S.thinking?.place === place().id;

const waiting = log => log.find(e => e.state === 'open');
let lastAt = ''; // the place of the last wish
/** Sends a wish. Gives what Decky answers, or nothing when it was stopped or failed. */
async function ask(wish, spoken) {
  if (!spoken && wish === talk()?.wish) { hurry(); wish = talk().wish; } // what was dictated is still being shown
  wish = wish.trim();
  if (!S.decky) await loadTalk();
  const where = place(), { log } = talk();
  if (!wish || S.thinking) return;
  const round = ++rounds;
  S.thinking = { place: where.id, round, name: where.name, began: Date.now(), parts: [] };
  turn('think'); tick(); mayFold(); finished = false; later.length = 0;
  if (!S.voice) setTimeout(() => { if (S.thinking?.round === round && S.thinking.now !== 'write' && !talk().log.at(-1)?.ask) fold(); }, 2500); // a quick answer does not need that
  pop = { from: log.filter(e => !e.error).length };
  const box = sideDoc()?.getElementById('wish');
  if (box) { box.value = ''; grow(box); } // the page leaves a box alone while the user types in it
  change({ log: [...log.filter(e => !e.error), { me: wish, on: placeName(where) }], wish: '' });
  let answer;
  try { answer = await call('ai', { text: wish, code: where.kind === 'page' ? '' : now(), when: where.kind, place: where.id, on: !!waiting(log), spoken: spoken === true, model: modelNow() }); }
  catch (e) { answer = { error: e.message }; }
  if (S.thinking?.round !== round) return;
  if (spoken === true && answer.text) { // what was read aloud before a change stays to be read
    const { parts } = S.thinking;
    answer.text = [...(answer.text.startsWith(parts.at(-1) ?? '') ? parts.slice(0, -1) : parts), answer.text].filter(Boolean).join('\n');
  }
  S.thinking = null;
  const { text, code, error, change: proposal, accept } = answer, here = place().id === where.id, first = S.config.settings.aiAsk;
  let entry = error ? { error } : text ? { text } : null, tour, did = false;
  if (!error && (code || proposal || accept)) {
    entry = { text: text || t('Erledigt.') };
    const old = waiting(talk().log);
    if (accept) { if (old) { tour = take(old, true); did = old.state === 'done'; } }
    else {
      if (old) { old.state = 'old'; delete old.change; }
      if (code) Object.assign(entry, { code, kind: where.kind, at: where.id, name: where.name }); else Object.assign(entry, { change: proposal, view: viewOf(proposal, changed(copy(S.config), proposal), where.id.slice(5)) });
      entry.state = 'open';
      if (!first && (here || proposal)) { tour = take(entry); did = entry.state === 'done'; }
    }
  }
  if (entry && !error) { glad = entry; setTimeout(() => { if (glad === entry) { glad = null; render(); } }, 1800); }
  lastAt = where.id;
  setTimeout(grow);
  change({ wish: error && !talk().wish ? wish : talk().wish, log: [...talk().log.filter(e => !e.ask), ...(entry ? [entry] : [])] });
  settle(entry, tour, did, round);
  return error ? undefined : entry?.text;
}
let finished = false;
/** Decky is through. The chat comes back when there is something to read or to decide, else the button says that it is done. */
async function settle(entry, tour, did, round) {
  await tour?.catch(() => {});
  if (rounds !== round || !entry) return;
  const needed = entry.state === 'open';
  if (S.chat?.folded && (!did || S.voice || /[?？]\s*$/.test(entry.text || ''))) return openChat(false);
  if (S.chat?.open) return;
  if (needed) return openLast(false);
  finished = true; S.news = !!entry.text; // after a yes there is nothing new to read
  render();
  setTimeout(() => { if (rounds === round) { finished = false; render(); } }, 4000);
}
/** For the button: what Decky does now, as { mood, words }, or nothing. */
export function status() {
  if (S.decky?.log.at(-1)?.ask) return { mood: 'wave', words: t('Wartet auf dich') };
  if (S.thinking) return { mood: workMood(), words: workWords() };
  if (S.touring) return { mood: 'go', words: DOES.go[0] };
  return finished ? { mood: 'glad', words: t('Fertig!') } : null;
}
const steps = new WeakMap(); // which change of the setup an entry made, to know whether it is still the last one
/** Opens what a change belongs to, if it is not open. False when that does not work now. */
function reach({ at, name }) {
  if (place().id === at) return true;
  const id = at.slice(at.indexOf(':') + 1), kind = at.slice(0, at.indexOf(':'));
  if (kind === 'situation' || (kind === 'action' ? ownAction(id) : ownBlock(id))) {
    if (S.edit) { if (unsaved()) { closeEditor(); return false; } closeEditor(true); }
    if (kind === 'situation') openSituation(id, { mode: 'prefs', section: 'situations' }); else if (kind === 'action') openAction(id); else openBlock(id);
  }
  if (place().id === at) return true;
  toast(t`Dafür muss „${name}“ offen sein.`);
  return false;
}
/** Does what an entry of the log offers. Gives a promise for when the user has seen it. Quick when the user already said yes to it. */
function take(e, quick = false) {
  let tour = Promise.resolve();
  if (e.code) { if (!reach(e)) return; e.before = write(e.code); e.after = now(); }
  else {
    const { pages = [], keys = [], blocks = [], actions = [], situations = [], settings } = e.change, list = settings || [], rest = pages.length + keys.length + blocks.length + actions.length + situations.length > 0;
    if (!S.edit) S.building = toBuild(keys, keys[0]?.page || 'default');
    if (rest) { applyProposal(e.change); steps.set(e, lastStep()); if (situations.length) loadSituations(); }
    if (list.length) { // they count at once, like those the user changes
      const before = S.config.settings, next = Object.fromEntries(list.map(o => [o.name, plain(o.value)]));
      e.was = Object.fromEntries(list.map(o => [o.name, before[o.name] ?? null])); e.set = next;
      setting(x => Object.assign(x, next));
    }
    const shown = S.edit ? Promise.resolve() : present(e.change, list, quick);
    tour = shown;
    if (!S.edit) { fold(); S.touring = shown; shown.catch(() => {}).then(() => { if (S.touring === shown) { S.touring = null; render(); } }); }
    if (e.set?.language && e.set.language !== language) shown.finally(() => setTimeout(restart, 900));
    if (rest) toast(t`${NAME} hat etwas geändert.`, true, true); else toast(t`${NAME} hat die Einstellungen geändert.`, true);
  }
  e.state = 'done';
  delete e.change; // the preview does not need it, and it can be long
  return tour;
}
function decide(e, yes) {
  let tour;
  if (yes) { mayFold(); tour = take(e, true); } else { e.state = 'dropped'; delete e.change; }
  change({ log: talk().log });
  if (e.state === 'done') settle({}, tour, true, rounds);
}
const stillSet = e => Object.entries(e.set).every(([name, value]) => S.config.settings[name] === value);
const canTakeBack = e => e.set && !steps.has(e) ? stillSet(e) : e.before ? S.edit && place().id === e.at && (e.after === undefined || now() === e.after) : steps.has(e) && !S.edit && steps.get(e) === lastStep();
function takeBack(e) {
  if (e.before) { S.fresh = []; setCode(e.before); } else if (steps.has(e)) undo();
  if (e.set) setting(x => { for (const [name, value] of Object.entries(e.was)) if (value === null) delete x[name]; else x[name] = value; });
  e.state = 'undone';
  change({ log: talk().log });
}
const minute = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); };
/** Puts the new code into the block and marks what is new. Gives the code of before. */
function write(code) {
  const before = now();
  setCode(code, '', { by: 'app', at: minute() });
  S.fresh = changedLines(before, now());
  setTimeout(() => { const line = document.querySelector('.ln.new'); line?.closest('.sheet-code')?.scrollTo({ top: line.offsetTop - 80, behavior: 'smooth' }); }, 80);
  return before;
}
/** The app wants to read something for the AI. */
export const permission = ask => { if (!S.thinking) return; change({ log: [...talk().log, { ask }] }); if (!S.chat?.open) openLast(false); };
function allow(on) {
  call('aiAllow', { on });
  if (S.thinking) change({ log: talk().log.filter(e => !e.ask) });
}
/** The user speaks again while Decky answers. What it said so far stays, and true is given. Without an answer yet the wish is taken back, because it comes again together with what is said now. */
function cut() {
  const was = S.thinking, said = was?.now === 'write' ? toldOf(was) : '';
  stop();
  if (was) { const { log } = talk(); change({ log: said ? [...log, { text: said + ' …' }] : log.slice(0, log.findLastIndex(e => e.me)) }); }
  return !!said;
}
function stop() {
  const was = S.thinking;
  call('aiStop');
  letGo();
  S.thinking = null; rounds++;
  if (was) change({ log: talk().log.filter(e => !e.ask) });
}

// ---- What Decky does right now, as the app tells it. S.work is { mood, detail, lines, since }, the moods are the ones of buddy.js.

const DOES = {
  think: [t('Ich denke nach …'), t('Ich überlege mir was …'), t('Ich tüftle daran …')], search: [t('Ich schaue nach …'), t('Ich suche das Passende …')], read: [t('Ich schaue mir eine andere Taste an …')],
  code: [t('Ich schreibe den Code …'), t('Ich baue das für dich …'), t('Ich feile an den Details …')], test: [t('Ich probiere es aus …')], go: [t('Ich zeige dir, wo das ist …')], write: [t('Ich schreibe dir …')],
};
/** Everything Decky said so far for the wish it works on. */
const toldOf = work => work.parts.filter(Boolean).join('\n');
/** A request to the AI was counted. used is what the conversation cost altogether. */
export function spent({ used }) {
  const [input = 0, , output = 0] = S.used || [], from = counting?.now || [input, output];
  S.used = used;
  if (S.usage) loadUsage(); // the table is open
  const mine = counting = { now: from }, began = performance.now(), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const step = time => {
    if (counting !== mine) return;
    const part = calm ? 1 : Math.min(1, Math.max(0, (time - began) / 700)), eased = 1 - (1 - part) ** 3;
    if (part === 1) { counting = null; return render(); }
    mine.now = [used[0], used[2]].map((to, i) => Math.round(from[i] + (to - from[i]) * eased));
    sideDoc()?.querySelectorAll('.tokens b').forEach((b, i) => { b.firstChild.nodeValue = mine.now[i].toLocaleString(language); }); // without drawing the page again
    requestAnimationFrame(step);
  };
  render(); requestAnimationFrame(step);
}
let counting = null; // the numbers that run up right now
const withIdeas = () => S.config.settings.aiIdeas ?? true, withTokens = () => S.config.settings.aiTokens ?? true;
/** Under the text box: the tokens of this conversation and about what it cost, see Prices.cs. */
function tokenLine() {
  const [input = 0, cached = 0, output = 0, dollars = 0, missing = 0] = S.used || [], number = n => n.toLocaleString(language), shown = counting?.now || [input, output];
  const cost = dollars > 0 ? (dollars < 0.001 ? '< ' + usd(0.001, 3) : usd(dollars, dollars < 1 ? 3 : 2)) : !input && !output && !missing && usd(0, 2); // there from the start, so nothing jumps
  const told = t`Token: ${number(input)} Eingabe, ${number(output)} Ausgabe` + (cost ? `, ${dollars > 0 ? '≈ ' : ''}${cost}` : '');
  return h('button', { class: 'tokens', key: 'tokens', 'aria-label': `${told}. ${t('Verbrauch der letzten 30 Tage')}`, 'aria-haspopup': 'dialog', 'data-tip': t('Verbrauch der letzten 30 Tage'), onClick: openUsage },
    t('Token:'), icon('sent'), h('b', {}, number(shown[0])), icon('received'), h('b', {}, number(shown[1])), cost && h('span', { class: 'cost' }, (dollars > 0 ? '≈ ' : '') + cost));
}
const KIND = { chat: t('Chat'), heard: t('Diktat'), voice: t('Stimme') };
const loadUsage = async () => set({ usage: await call('usage') });
async function openUsage() { await loadUsage(); setTimeout(() => usageDoc()?.querySelector('.usagebox .x')?.focus()); }
const usageDoc = () => S.chat?.at === 'window' ? sideDoc() : document;
const closeUsage = () => { set({ usage: null }); sideDoc()?.querySelector('.tokens')?.focus(); };
/** What every model used in the last 30 days, over all conversations, see Usage.cs. It opens over the chat when that has its own window, else over the app. */
export function usageBox(at) {
  if (!S.usage || !S.chat?.open || (S.chat.at === 'window') !== (at === 'window')) return null;
  const list = S.usage, number = n => n.toLocaleString(language), cost = n => n > 0 && n < 0.01 ? '< ' + usd(0.01, 2) : usd(n, 2);
  const length = seconds => t`${(seconds / 60).toLocaleString(language, { maximumFractionDigits: seconds < 600 ? 1 : 0, minimumFractionDigits: seconds < 600 ? 1 : 0 })} Min.`;
  const amount = (tokens, seconds) => tokens ? number(tokens) : seconds ? length(seconds) : '–';
  return h('div', { class: 'scrim', key: 'usage', onPointerDown: e => { if (e.target === e.currentTarget) closeUsage(); }, onKeyDown: e => { if (e.key === 'Escape') { e.stopPropagation(); closeUsage(); } } },
    h('div', { class: 'usagebox', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'usagetitle' },
      h('div', { class: 'head' }, h('h2', { id: 'usagetitle' }, t('Verbrauch der letzten 30 Tage')), iconButton('close', t('Schließen'), closeUsage, 'x')),
      h('div', { class: 'scroll' }, list.length ? h('table', {},
        h('thead', {}, h('tr', {}, [t('Modell'), t('Eingabe'), t('Ausgabe'), t('Kosten')].map(name => h('th', { scope: 'col', key: name }, name)))),
        h('tbody', {}, list.map(m => h('tr', { key: m.kind + m.model }, h('th', { scope: 'row' }, m.model, h('small', {}, KIND[m.kind])),
          h('td', {}, amount(m.input, m.heard), m.cached > 0 && h('small', {}, t`${number(m.cached)} gecached`)), h('td', {}, amount(m.output, m.spoken)), h('td', {}, m.missing && !m.dollars ? '?' : cost(m.dollars))))),
        h('tfoot', {}, h('tr', {}, h('th', { scope: 'row', colspan: 3 }, t('Gesamt')), h('td', {}, cost(list.reduce((sum, m) => sum + m.dollars, 0))))))
        : h('p', { class: 'quiet' }, t('Noch nichts verbraucht.'))),
      list.length > 0 && h('p', { class: 'quiet small' }, [t('Die Kosten sind geschätzt, aus den Token und den Listenpreisen. Die Rechnung des Anbieters kann abweichen.'), list.some(m => m.missing) && t('Für manche Modelle fehlt der Preis, sie sind nicht mitgezählt.')].filter(Boolean).join(' '))));
}
const usd = (n, digits) => n.toLocaleString(language, { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: digits });
const LONG = 900, later = []; // every mood stays long enough to be seen, the next ones wait
let ticking = 0, glad = null, pop = null;
const turn = (mood, detail = '', lines = 0) => { S.work = { mood, detail, lines, since: Date.now() }; };
export function working({ what, detail, lines }) {
  if (!S.thinking) return;
  const was = S.thinking;
  if (what === 'write') { if (was.now !== 'write') was.parts.push(''); was.parts[was.parts.length - 1] = detail.trim(); } // it may say something before every tool it uses
  was.now = what;
  if (what === 'write') S.voice?.heard(toldOf(was));
  if (what !== 'write' && what !== 'think') fold();
  const last = later.at(-1) || S.work;
  if (last.mood === what) Object.assign(last, { detail: detail || last.detail, lines: Math.max(lines, last.lines) });
  else { later.push({ mood: what, detail, lines }); if (later.length > 2) later.shift(); }
  next(); render();
}
function next() {
  if (later.length && Date.now() - S.work.since >= LONG) { const { mood, detail, lines } = later.shift(); turn(mood, detail, lines); }
}
/** What Decky says about its work. It changes while it takes longer. */
export function workWords() { const words = DOES[S.work.mood]; return words[Math.floor((Date.now() - S.work.since) / 3600) % words.length]; }
export const workMood = () => S.work?.mood || 'think';
const tick = () => { ticking ||= setInterval(() => { if (!S.thinking) { clearInterval(ticking); ticking = 0; return; } next(); render(); }, 450); };
function workLine() {
  const { mood, detail, lines } = S.work, words = workWords(), own = mood === 'read' && S.config.blocks.find(b => b.id === detail);
  if (mood === 'write' && detail) return h('div', { class: 'said writing', key: 'work' }, buddy('write'), h('p', {}, detail));
  return h('div', { class: 'working typing', key: 'work' }, buddy(mood), h('span', { class: 'unseen', role: 'status' }, t`${NAME} denkt nach`), h('span', { 'aria-hidden': 'true' }, h('b', { key: words }, words),
    h('small', {}, [mood === 'code' && lines > 1 && t`${lines} Zeilen`, mood === 'read' ? own && nameOf(own.code) : mood === 'search' && detail, `${Math.round((Date.now() - S.thinking.began) / 1000)} s`].filter(Boolean).join(' · '))));
}

const ASK = {
  file: t('Darf die KI diese Datei lesen? Was darin steht, geht an deinen Anbieter.'), web: t('Darf die KI diese Adresse abrufen? Die Antwort geht an deinen Anbieter.'),
  program: t('Darf die KI das hier auf deinem PC ausführen? Was dabei herauskommt, geht an deinen Anbieter.'),
};
/** Before the first message: Decky waves in the middle and says hello in a speech bubble. The first sentence is its heading. */
function greeting(text, action) {
  const [, hello, rest] = text.match(/^(.*?[!！])\s*(.*)$/s) || [null, '', text], name = S.config.settings.name;
  return h('div', { class: 'greeting', key: 'greeting' }, h('div', { class: 'bubble' }, h('strong', {}, name ? hello.replace(/^([^,，]+)([,，])/, (_, hi, comma) => `${hi} ${name}${comma}`) : hello), h('p', {}, rest), action), buddy('wave'));
}
function setUp() {
  const go = () => set({ edit: null, mode: 'prefs', section: 'ai' });
  if (S.edit && unsaved()) { closeEditor(); S.goal = go; } else go();
}
/** Missing settings of the AI, or nothing when it can be used. */
const setupHint = () => S.aiState && !S.aiState.loading && !(S.aiState.ready && S.config.settings.aiModel) && h('div', { class: 'talk' }, greeting(t`Hi, ich bin ${NAME}! Damit ich dir helfen kann, brauche ich einmal einen Anbieter, seinen Schlüssel und ein Modell.`, button(t('KI einrichten'), setUp, 'wide main')));

function ideas(where) {
  if (where.kind === 'page') return Object.keys(page().keys).length ? [t('Füll die freien Plätze mit nützlichen Messwerten'), t('Mach daraus eine Seite fürs Zocken'), t('Ordne die Tasten schöner an')]
    : [t('Bau mir eine Seite fürs Zocken mit Discord, Lautstärke und CPU-Temperatur'), t('Mach eine Seite für Musik mit Pause, Weiter und Lautstärke'), t('Zeig mir hier, wie es meinem PC geht')];
  if (where.kind === 'situation') return [t('Nur abends ab 20 Uhr'), t('Nur solange Ton läuft'), t('Auch wenn es im Browser offen ist')];
  const code = now(), made = read(code), elements = (code.match(/\n {4}g\./g) || []).length;
  if (where.kind === 'action') return [t('Mach alles fürs Zocken bereit: Discord auf, Musik aus, Lautstärke auf 60'), t('Schalte beim Drücken zwischen laut und leise um'), t('Öffne morgens meine Nachrichtenseite und abends YouTube')];
  if (/\bhear:/.test(code)) return [t('Setz ihm eine coole Sonnenbrille auf, zum An- und Abschalten'), t('Lass ihn öfter von selbst winken'), t('Gib ihm einen anderen Hintergrund')];
  if (elements < 2) return [t('Zeig mir, wann es bei mir regnet'), t('Zeig die Temperatur der Grafikkarte als Thermometer'), t('Mach daraus eine breite Tastengruppe mit Uhr und Datum')];
  return made?.reads ? [t('Lass die Farbe wie Wasser steigen, je höher der Wert ist'), t('Lass sie wackeln und rot werden, wenn der Wert hoch ist'), t('Zeig nur die Zahl, so groß wie möglich')] : [t('Lass den Hintergrund langsam die Farbe wechseln'), t('Mach beim langen Drücken die Musik aus'), t('Gib mir eine Option für die Schriftgröße')];
}
/** Something Decky says, with the face next to it. */
const said = (body, style, mood = 'still') => h('div', { class: cx('said', style) }, buddy(mood), body);

const STATE = { done: [t('Übernommen'), 'check'], dropped: [t('Verworfen'), 'close'], old: [t('Durch einen neuen Vorschlag ersetzt'), 'next'], undone: [t('Rückgängig gemacht'), 'undo'] };
/** An answer of Decky: what it says, a preview of what it changes, and what the user can do with it. Older previews are folded, so the app does not draw them all. */
function answerOf(e, i, recent, style, mood) {
  const has = e.code || e.view, open = e.state === 'open', id = `talk ${i}`, shown = has && (open || recent || e.peek);
  return said(h('div', { class: 'it' }, h('p', {}, recent === 'last' ? readAlong(e.text) : e.text),
    shown && h('div', { class: cx('pvbox', open && 'open'), key: 'pv' }, open && h('strong', { class: 'small pvhead' }, t('Vorschau')), preview(e, id, e.kind === 'situation' && e.at ? e.at.slice(10) : undefined),
      open && h('div', { class: 'two' }, button(t('Verwerfen'), () => decide(e, false), undefined, { disabled: busy() }), button(t('Ja, übernehmen'), () => decide(e, true), 'wide main', { disabled: busy() }))),
    (has && !open || e.before) && h('div', { class: 'pvfoot', key: 'foot' },
      STATE[e.state] && h('span', { class: 'quiet small pvstate' }, icon(STATE[e.state][1]), STATE[e.state][0]),
      has && !shown && h('button', { class: 'link small', onClick: () => { e.peek = true; render(); } }, t('Vorschau ansehen')),
      (e.state === 'done' || !e.state) && canTakeBack(e) && h('button', { class: 'link small', disabled: busy(), onClick: () => takeBack(e) }, icon('undo'), e.state ? t('Rückgängig') : t('Zurück zur Fassung davor')))), style, mood);
}
/** Whether Decky asks first or changes at once: a small text with an icon, the list explains both. */
function modePick() {
  const first = !!S.config.settings.aiAsk, name = first ? t('Fragen') : t('Auto');
  return h('span', { class: 'modepick', key: 'mode', 'data-tip': t`Arbeitsweise: ${name}` }, icon(first ? 'ask' : 'bolt'), h('span', {}, name), icon('down'),
    h('select', { value: first ? 'ask' : 'auto', 'aria-label': t`Arbeitsweise: ${name}`, onChange: e => { const yes = e.target.value === 'ask'; setting(x => { x.aiAsk = yes; }); } },
      h('option', { value: 'ask', 'data-image': ICONS.ask, 'data-note': t('Du siehst erst eine Vorschau und entscheidest.') }, t('Fragen')),
      h('option', { value: 'auto', 'data-image': ICONS.bolt, 'data-note': t`${NAME} setzt es gleich um. Rückgängig geht immer.` }, t('Auto'))));
}
// The model of this chat. It is kept over a restart, and a new chat has the one from the settings again.
const PICKED = 'deck.model';
let picked = (() => { try { return JSON.parse(localStorage.getItem(PICKED)) || {}; } catch { return {}; } })();
const servedBy = () => [S.config.settings.aiProvider, S.config.settings.aiAddress || ''].join(' '); // a model only belongs to its provider
const modelNow = () => picked.model && picked.at === servedBy() ? picked.model : S.config.settings.aiModel;
function chatModel(model) {
  picked = model && model !== S.config.settings.aiModel ? { model, at: servedBy() } : {};
  if (picked.model) localStorage.setItem(PICKED, JSON.stringify(picked)); else localStorage.removeItem(PICKED);
}
function modelPick() {
  const standard = S.config.settings.aiModel, model = modelNow();
  if (!standard) return;
  const all = [...new Set([standard, model, ...(S.aiState?.models || [])])];
  return h('span', { class: cx('modepick modelpick', model !== standard && 'own'), key: 'model', 'data-tip': t`Modell: ${model}` }, h('span', {}, model), icon('down'),
    h('select', { value: model, 'aria-label': t`Modell: ${model}`, onChange: e => { chatModel(e.target.value); render(); } }, all.map(m => h('option', { value: m, key: m, 'data-note': m === standard ? t('Standard') : undefined }, m))));
}
/** What was said goes into the box at the cursor. More of the same turn takes the place of what is there of it, unless the user changed that. */
function heard(text, turn) {
  const mine = talk(), box = sideDoc()?.getElementById('wish'), value = box ? box.value : mine.wish;
  let from = box ? box.selectionStart : value.length, to = box ? box.selectionEnd : from;
  if (turn.put) {
    from = value.startsWith(turn.put, turn.at) ? turn.at : value.indexOf(turn.put);
    if (from < 0) return;
    to = from + turn.put.length;
  }
  const before = value.slice(0, from), after = value.slice(to), piece = text && (before && !/\s$/.test(before) ? ' ' : '') + text + (after && !/^\s/.test(after) ? ' ' : '');
  const moved = at => !turn.put || at >= to ? Math.max(at, to) + piece.length - (to - from) : Math.min(at, from + piece.length), cursor = box && [moved(box.selectionStart), moved(box.selectionEnd)];
  Object.assign(turn, { put: piece, at: from });
  mine.wish = before + piece + after;
  if (box) { box.value = mine.wish; grow(box); box.setSelectionRange(...cursor); }
  render();
}
/** The microphone is off and everything is written: it is sent now, if the user wants that. */
const saidAll = () => { const mine = talk(); if (S.config.settings.speechSend && !S.thinking && mine.wish.trim()) ask(mine.wish); };

/** The chat with Decky, which fills its window. */
export function chatPanel() {
  if (!S.aiState) queueMicrotask(() => { if (!S.aiState) loadState(); });
  if (!S.decky) queueMicrotask(loadTalk);
  const where = place(), mine = S.decky || early, { log, wish } = mine, byEnter = S.config.settings.aiEnter ?? true, isNew = i => pop && i >= pop.from, works = !!S.thinking;
  // in a conversation they are its last part and scroll with it, before one they are right over the box
  const suggested = style => withIdeas() && S.decky && !works && !S.voice && !setupHint() && h('div', { class: cx('ideas', style), key: 'ideas ' + where.id }, (liveIdeas(where, mine) || [0, 1, 2]).map(text => typeof text === 'number' ? h('i', { class: 'idea skeleton', key: 'i' + text }) : h('button', { key: text, onClick: () => ask(text) }, text)));
  return h('div', { class: 'chat', key: 'chat' },
    setupHint() || [h('div', { class: 'scroll talk', key: 'talk' },
      S.decky && !log.length && greeting(t`Hi, ich bin ${NAME}! Ich baue dir Tasten, ganze Seiten und Aktionen oder ändere, was schon da ist. Was hast du vor?`),
      log.map((e, i) => e.me ? h('p', { class: cx('me', isNew(i) && 'new') }, e.me) : e.error ? said(h('p', { class: 'error', role: 'alert' }, e.error))
        : e.ask ? said(h('div', { class: 'offer' }, h('p', {}, ASK[e.ask.source]), h('pre', {}, e.ask.where), h('div', { class: 'two' }, button(t('Nicht erlauben'), () => allow(false)), button(t('Erlauben'), () => allow(true), 'wide main'))))
          : answerOf(e, i, i === log.length - 1 ? 'last' : i >= log.length - 4, isNew(i) && 'new', e === glad ? 'glad' : i === log.length - 1 ? 'rest' : 'still')),
      works && !log.at(-1)?.ask && !(S.voice && toldOf(S.thinking)) && workLine(),
      works && S.voice && toldOf(S.thinking) && said(h('p', {}, readAlong(toldOf(S.thinking))), '', 'rest'),
      S.voice?.text && h('p', { class: 'me live', key: 'live' }, S.voice.text),
      log.length > 0 && suggested('in')),
    !log.length && suggested(),
    h('div', { class: 'saytop', key: 'top' }, modePick(), modelPick(), log.length > 0 && !works && !S.voice && h('button', { class: 'restart', key: 'restart', onClick: forget }, icon('restart'), t('Neuer Chat'))),
    S.voice ? voicePanel(stop) : h('div', { class: 'say', key: 'say' }, [h('div', { class: cx('saybox', speechReady() && 'hears'), key: 'box' }, h('textarea', { id: 'wish', rows: 1, 'aria-label': t('Dein Wunsch'), 'data-tip': byEnter ? t('Enter schickt ab, Umschalt+Enter macht eine neue Zeile') : t('Strg+Enter schickt ab'), placeholder: log.length ? t('Was soll anders sein?') : t('Beschreib es einfach'), value: wish, onInput: e => { const was = !mine.wish.trim(); mine.wish = e.target.value; grow(e.target); if (was === !!mine.wish.trim()) render(); }, onKeyDown: e => { if (e.key === 'Enter' && !e.isComposing && (e.ctrlKey || byEnter && !e.shiftKey)) { e.preventDefault(); ask(mine.wish); } } }),
        speechReady() && h('span', { class: 'mics', key: 'mics' }, S.mic ? iconButton('miclevel', t('Diktat beenden'), () => dictate(), 'x mic on', { key: 'mic', 'aria-pressed': 'true' }) : iconButton('mic', t('Sprechen statt tippen'), () => dictate(heard, saidAll), 'x mic', { key: 'mic' }), micPick())),
      works ? iconButton('close', t('Abbrechen'), stop, 'round', { key: 'stop' }) : !wish.trim() && canTalk() ? iconButton('voice', t`Mit ${NAME} reden`, () => talkTo(ask, cut), 'round main', { key: 'voice' })
        : iconButton('send', t('Abschicken'), () => ask(mine.wish), 'round main', { key: 'send' })]), withTokens() && tokenLine()]);
}
const busy = () => !!S.thinking;
/** The box for the wish grows with its text, up to a limit. */
export function grow(box = sideDoc()?.getElementById('wish')) { if (!box) return; box.style.height = 'auto'; box.style.height = Math.min(box.scrollHeight + 2, 220) + 'px'; }
/** Three ideas the AI thinks of for the place the user is at. null while they are being thought of.
 *  Every place keeps its own until it changes, or until an answer came there. Without an AI they are the built-in ones. */
function liveIdeas(where, talk) {
  if (!S.aiState || S.aiState.loading) return talk.ideasBy?.[where.id]?.ideas ?? null;
  if (!S.aiState?.ready || !S.config.settings.aiModel) return ideas(where);
  const at = talk.log.filter(e => !e.error && !e.ask).length, code = where.kind === 'page' ? '' : now(), kept = (talk.ideasBy ||= {})[where.id];
  const state = kept && code && unsaved() ? kept.state : code || JSON.stringify(page()); // not at every letter that is typed
  if (!kept || kept.state !== state || kept.at !== at && lastAt === where.id) {
    const mine = talk.ideasBy[where.id] = { state, at, ideas: null };
    const give = list => { if (talk.ideasBy[where.id] === mine) { mine.ideas = list?.length ? list : ideas(where); render(); } };
    call('aiIdeas', { when: where.kind, text: where.name, code }).then(give, () => give());
  }
  return talk.ideasBy[where.id].ideas;
}
/** Scrolls to the newest entry after something was added. What grows later is followed too, unless the user scrolled up to read. */
let shown = '', height = 0;
let growing = {};
export function scrollTalk() {
  const state = S.decky ? `${S.decky.log.length} ${!!S.thinking}` : '', box = sideDoc()?.querySelector('.chat > .talk');
  if (box && (state !== shown || box.scrollHeight !== height && box.scrollTop + box.clientHeight > height - 40)) box.scrollTop = box.scrollHeight;
  shown = state; height = box?.scrollHeight || 0;
  if (box && growing.box !== box) { // a preview gets its height only when its pictures are there
    growing.watch?.disconnect();
    growing = { box, watch: new (box.ownerDocument.defaultView.ResizeObserver)(() => { if (box.scrollHeight > height && box.scrollTop + box.clientHeight > height - 40) box.scrollTop = box.scrollHeight; height = box.scrollHeight; }) };
  }
  if (box?.lastElementChild) growing.watch.observe(box.lastElementChild);
}

// ---- Changes of connected programs

export const plain = text => { try { const v = JSON.parse(text); return typeof v === 'object' && v ? text : v; } catch { return text; } };
/** Puts a checked change into the config, as one step to undo. */
export const applyProposal = proposal => edit(c => { changed(c, proposal); });
/** Makes the change in the given config. */
function changed(c, { pages, actions, blocks, keys, situations = [], by, at }) {
  for (const { id, name, when, scene } of pages) {
    const old = c.pages.find(x => x.id === id);
    if (!old) c.pages.push({ id, name, when, scene, keys: {}, by, at }); else Object.assign(old, { name, when, scene }, scene !== old.scene && { by, at });
  }
  for (const { id, code } of blocks) {
    const old = c.blocks.find(b => b.id === id);
    if (!code) { // its keys are empty then
      c.blocks = c.blocks.filter(b => b.id !== id);
      for (const p of c.pages) for (const n of Object.keys(p.keys)) if (p.keys[n].block === id) delete p.keys[n];
    } else if (old) Object.assign(old, { code, by, at }); else c.blocks.push({ id, code, by, at });
  }
  for (const { id, code } of actions) {
    const old = c.actions.find(a => a.id === id);
    if (!code) {
      c.actions = c.actions.filter(a => a.id !== id);
      for (const k of c.pages.flatMap(p => Object.values(p.keys))) for (const when of WHENS) if (k[when]) k[when] = k[when].filter(s => !(s.do === 'run' && s.with === id));
    } else if (old) Object.assign(old, { code, by, at }); else c.actions.push({ id, code, by, at });
  }
  for (const { id, code } of situations) {
    const old = (c.situations ||= []).find(x => x.id === id);
    if (!code) {
      c.situations = c.situations.filter(x => x !== old);
      if (id.startsWith('sit')) for (const p of c.pages) if (p.when.situations) p.when.situations = p.when.situations.filter(x => x !== id); // a built-in one is still there
    } else if (old) Object.assign(old, { code, by, at }); else c.situations.push({ id, code, by, at });
  }
  for (const { page, number, block, options, press, hold, double } of keys) {
    const on = c.pages.find(p => p.id === (page || 'default'))?.keys;
    if (!on) continue;
    if (block) on[number] = { block, options: Object.fromEntries((options || []).map(o => [o.name, plain(o.value)])), press, hold, double }; else delete on[number];
  }
  return c;
}

// ---- Settings. S.aiState is { ready, saved, models, error }, models are loaded with the key and so check it as well.

const OTHER_KINDS = /embed|tts|whisper|image|dall-e|audio|realtime|moderation|transcribe|sora|veo|imagen|aqa|lyria/i;
let asked = 0;
async function loadState(more) {
  const mine = ++asked, { aiProvider: provider, aiAddress: address } = S.config.settings;
  set({ aiState: { ...S.aiState, loading: true } });
  const state = await call('aiState', { provider, address, ...more });
  if (mine !== asked) return;
  state.every = state.models;
  state.models = state.models?.filter(m => !OTHER_KINDS.test(m));
  S.aiState = state;
  render();
}

// The same for speech: S.speechState, with only the models that write down what is said. The keys are shared, so one for OpenAI counts for both.
const LISTENS = { openai: m => /whisper|transcribe/i.test(m) && !/diarize|live|realtime/i.test(m), groq: m => /whisper/i.test(m), google: m => /gemini/i.test(m) && !OTHER_KINDS.test(m) };
let heardAsked = 0;
async function loadSpeech(more) {
  const mine = ++heardAsked, { speechProvider: provider, speechAddress: address } = S.config.settings;
  set({ speechState: { ...S.speechState, loading: true } });
  const state = await call('aiState', { provider, address, ...more });
  if (mine !== heardAsked) return;
  state.every = state.models;
  if (LISTENS[provider]) state.models = state.models?.map(m => m.replace(/^models\//, '')).filter(LISTENS[provider]);
  S.speechState = state;
  if (more && S.config.settings.aiProvider === provider) loadState(); // the same key
  render();
}

const KEYS = { anthropic: 'platform.claude.com', openai: 'platform.openai.com', google: 'aistudio.google.com', groq: 'console.groq.com' };
const LISTENERS = [['', t('Aus')], ['openai', 'OpenAI'], ['groq', 'Groq'], ['google', 'Google (Gemini)'], ['other', t('Anderer')]];
const PROVIDERS = [['anthropic', 'Anthropic (Claude)'], ['openai', 'OpenAI (ChatGPT)'], ['google', 'Google (Gemini)'], ['other', t('Anderer')]];

/** The fields that let the app use a provider: its key and the model. */
const access = (kind, address, state, load, modelName, chosen, model) => [
  // the first answer of the app is still missing: grey stand-ins instead of fields that jump
  (kind !== 'other' || address) && state.saved === undefined && state.loading ? skeleton('row', 'field') :
  (kind !== 'other' || address) && (state.saved ? h('div', { class: 'saved' }, h('span', {}, h('strong', {}, t('API-Schlüssel')), h('small', {}, t('Verschlüsselt auf diesem PC gespeichert'))), iconButton('trash', t('Schlüssel löschen'), () => load({ key: '' }), 'x del'))
    : [h('form', { onSubmit: e => { e.preventDefault(); const input = e.target.querySelector('input'), value = input.value.trim(); if (value) load({ key: value }); input.value = ''; } }, h('label', { class: 'field' }, t('API-Schlüssel'), h('span', { class: 'line' }, h('input', { type: 'password', autocomplete: 'off', spellcheck: 'false' }), h('button', {}, t('Speichern'))))),
      h('p', { class: 'quiet small' }, KEYS[kind] ? t`Den bekommst du unter ${KEYS[kind]}. Abgerechnet wird dort nach Verbrauch, ein normales Abo zählt nicht.` : t('Wenn dein Dienst keinen braucht, lass das Feld leer.'))]),
  state.loading && state.saved !== undefined && loading(t('Fragt den Anbieter …')), state.error && h('p', { class: 'error small', role: 'alert' }, state.error),
  state.ready && !state.loading && (state.models?.length ? pickField(modelName, chosen || '', [...(chosen ? [] : [['', t('Bitte wählen')]]), ...(chosen && !state.models.includes(chosen) ? [[chosen, chosen]] : []), ...state.models.map(m => [m, m])], model) : lateField(modelName, chosen, model)),
];
/** Talking with Decky: who writes down what is said, and the voice that answers. */
export function speechFields() {
  const s = S.config.settings, state = S.speechState || {};
  if (s.speechProvider && !S.speechState) queueMicrotask(() => { if (!S.speechState) loadSpeech(); });
  const choose = part => { setting(x => Object.assign(x, part, { speechModel: undefined })); S.speechState = null; if (S.config.settings.speechProvider) loadSpeech(); else render(); };
  return [h('h3', { class: 'subhead', id: 'speech' }, t('Sprechen')),
    h('p', { class: 'quiet small' }, t`Das Mikrofon im Textfeld schreibt auf, was du sagst. Mit dem Knopf daneben redest du richtig mit ${NAME}, und ${NAME} antwortet mit Stimme.`), !speechReady() && h('p', { class: 'quiet small' }, t('Beides erscheint im Chat, sobald hier ein Modell ausgewählt ist.')),
    pickField(t('Spracheingabe über'), s.speechProvider || '', LISTENERS, speechProvider => choose({ speechProvider })),
    s.speechProvider && [
      h('p', { class: 'quiet small' }, t('Deine Aufnahmen gehen nur an diesen Anbieter und werden auf dem PC nicht gespeichert.')),
      s.speechProvider === 'other' && [lateField(t('Adresse'), s.speechAddress, v => choose({ speechAddress: v.trim() || undefined }), { placeholder: 'https://…/v1' }), h('p', { class: 'quiet small' }, t('Geht mit jedem Dienst, der Sprache wie OpenAI aufschreibt, auch mit einem auf deinem PC.'))],
      access(s.speechProvider, s.speechAddress, state, loadSpeech, t('Modell für Sprache'), s.speechModel, v => setting(x => { x.speechModel = v.trim() || undefined; })),
      pickField(t('Sprache beim Reden'), s.speechLanguage || '', [['', t`Wie die App (${LANGUAGES[language]})`], ...Object.entries(LANGUAGES)], chooseLanguage),
      switchField(t('Gesprochenes sofort abschicken'), !!s.speechSend, on => setting(x => { x.speechSend = on; })),
      voiceField(s.speechProvider === 'openai' && state.saved || s.aiProvider === 'openai' && S.aiState?.saved),
      s.speechProvider === 'openai' && pickField(t('Mitschreiben im Sprachmodus'), s.speechLive || '', [['', EARS], ['same', t('Wie das Modell für Sprache')], ...offered(m => /transcribe|whisper/i.test(m) && !/diarize/i.test(m), EARS, s.speechLive)], v => setting(x => { x.speechLive = v || undefined; })),
      (s.speechVoice || '').startsWith('openai:') && pickField(t('Modell für die Stimme'), s.speechMouth || '', [['', MOUTH], ...offered(m => /tts|realtime/i.test(m) && !/transcribe|whisper/i.test(m), MOUTH, s.speechMouth)], v => setting(x => { x.speechMouth = v || undefined; }))]];
}
/** The standard models of voice mode, the same as Live.Ears and Live.Mouth. */
const EARS = 'gpt-live-transcribe', MOUTH = 'gpt-realtime-2.1-mini';
/** The models of OpenAI that fit, from the list of whichever field has its key, and the chosen one even if it is not there. */
function offered(fits, standard, chosen) {
  const s = S.config.settings, all = (s.speechProvider === 'openai' && S.speechState?.every) || (s.aiProvider === 'openai' && S.aiState?.every) || [];
  return [...new Set([...all.filter(fits), ...(chosen && chosen !== 'same' ? [chosen] : [])])].filter(m => m !== standard).sort().map(m => [m, m]);
}

/** The settings of the AI. Brief leaves out the chat details and the talking, for the guide of the first start. */
export function aiFields(brief) {
  const s = S.config.settings, state = S.aiState || {};
  if (s.ai && !S.aiState) queueMicrotask(() => loadState());
  const choose = part => { setting(x => Object.assign(x, part, { aiModel: undefined })); S.aiState = null; loadState(); };
  const model = value => setting(x => { x.aiModel = value.trim() || undefined; });
  return [h('p', {}, t`Der Knopf oben rechts öffnet ${NAME}. Du sagst, was du haben willst, und ${NAME} baut es: eine Seite, eine Taste oder eine Aktion, je nachdem, wo du gerade bist.`), switchField(t('KI benutzen'), s.ai, on => setting(x => { x.ai = on; })), s.ai && [
    pickField(t('Anbieter'), s.aiProvider, PROVIDERS, aiProvider => choose({ aiProvider })),
    s.aiProvider === 'other' && [lateField(t('Adresse'), s.aiAddress, v => choose({ aiAddress: v.trim() || undefined }), { placeholder: 'https://…/v1' }), h('p', { class: 'quiet small' }, t('Geht mit jedem Dienst, der wie OpenAI angesprochen wird, auch mit einem auf deinem PC.'))],
    access(s.aiProvider, s.aiAddress, state, loadState, t('Modell'), s.aiModel, model),
    !brief && [switchField(t('Vorschläge im Chat'), withIdeas(), on => setting(x => { x.aiIdeas = on; })), h('p', { class: 'quiet small' }, t`Drei Ideen, was du ${NAME} als Nächstes sagen kannst. Jedes Mal, wenn neue entstehen, kostet das ein paar Token.`),
    switchField(t('Token-Verbrauch anzeigen'), withTokens(), on => setting(x => { x.aiTokens = on; })), h('p', { class: 'quiet small' }, t('Steht im Chat unter dem Textfeld.')),
    switchField(t('Mit Enter abschicken'), s.aiEnter ?? true, on => setting(x => { x.aiEnter = on; })), h('p', { class: 'quiet small' }, s.aiEnter ?? true ? t('Umschalt+Enter macht eine neue Zeile. Strg+Enter schickt auch ab.') : t('Enter macht eine neue Zeile. Strg+Enter schickt ab.')),
    speechFields()],
  ]];
}

/** Access for other AI programs. */
export function mcpFields() {
  const on = S.config.settings.mcp, copyText = async (text, name) => { await call('copy', { text }); toast(t`${name} kopiert`, true); };
  const row = (name, text, secret) => h('div', { class: 'saved' }, h('span', {}, h('strong', {}, name), h('small', { class: 'cut' }, secret ? '••••••••••••' : text)), iconButton('copy', t`${name} kopieren`, () => secret ? call('mcpCopy', {}).then(() => toast(t`${name} kopiert`, true)) : copyText(text, name), 'x'));
  return [h('p', {}, t('Programme wie Claude Code oder Codex können dein Deck per MCP einrichten.')),
    switchField(t('Verbindung erlauben'), on, async yes => { setting(x => { x.mcp = yes; }); }),
    on && !S.mcp ? skeleton('row', 'row') : on && [S.mcp?.error ? h('p', { class: 'error small', role: 'alert' }, S.mcp.error) : [row(t('Adresse'), S.mcp?.address || ''), row(t('Zugangsschlüssel'), '', true)],
      h('p', { class: 'quiet small' }, t('Trag beides in dem Programm ein, den Zugangsschlüssel als „Bearer“-Token. Wer ihn hat, kann Tasten ändern, Dateien lesen und Programme starten. Nur Programme auf diesem PC kommen heran.')),
      button(t('Neuen Zugangsschlüssel erstellen'), async () => { await call('mcpRenew'); toast(t('Der alte Zugangsschlüssel gilt nicht mehr.'), true); })]];
}
