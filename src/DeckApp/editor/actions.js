// Own actions: the fields of a step, for keys as well, and the editor for an own action with its views Ablauf, Code and KI.
import { t } from './texts.js';
import { S, h, options, set, render, call, edit, cx, icon, iconButton, button, ownAction, actionOptions, pickField, textField, lateField, numberField, rangeField, switchField, numberText, searchField, loadApps, sortRows, ICONS } from './core.js';
import { read, optionOf, setOption, setFlow, quote, SECOND } from './code.js';
import { sensorList, sensorKind, sensorOf, scaleOf, pingTo, PING, actionList, kindsOf, familyName, actionIcon, actionOf, stepFor, actionGroups } from './blocks.js';
import { loadSituations, situationName, adder } from './situations.js';
import { addOption, dropOption, renameOption, freeId, unquote } from './parts.js';
import { now, setCode, openAction, askDrop, runAction, codeBox, problemText } from './workshop.js';
import { swatches, pictures } from './designer.js';
import { icons } from './icons.js';
import { keysInput } from './hotkey.js';
import { sheetFrame, adderRow, onlyCode, pill } from './sheet.js';

// ---- Fields

/** Where a ping goes, for the sensors that are one. */
export const pingField = (id, save) => pingTo(id) !== null && h('div', { class: 'group' }, lateField(t('Ping-Ziel'), pingTo(id), v => { v = v.trim().replace(/^\w+:\/\//, '').replace(/[/?#].*$/, ''); v && v !== pingTo(id) ? save('ping:' + v) : render(); }, { placeholder: '1.1.1.1', maxlength: 253 }),
  h('p', { class: 'quiet small' }, t('Eine Webseite wie heise.de oder eine IP-Adresse, zum Beispiel die von deinem Router oder Spielserver.')));
/** Picks a sensor, and the address when it is a ping. more are choices that come before the sensors. */
export const measureField = (label, id, save, more = [], list = id) => [searchField(label, sensorKind(id), [...more, ...sensorList(list)], v => save(v === 'ping' ? PING : v)), pingField(id, save)];

/** A program, file or folder: typed, or chosen in the window of Windows. */
const pathField = (label, value, save, pick) => h('label', { class: 'field' }, label, h('span', { class: 'line' }, h('input', { value, spellcheck: 'false', onChange: e => save(e.target.value.trim().replace(/^"|"$/g, '')) }),
  h('button', { onClick: async e => { e.preventDefault(); const path = await call(pick); if (path) save(path); } }, t('Wählen'))));

/** Sensors, each with a limit. The option keeps them as text: 'cpu.temp 90; gpu.load 95'. */
function limitsField(x, save) {
  const list = String(x.value || '').split(';').map(part => /^\s*(.*\S)\s+(-?[\d.]+)\s*$/.exec(part)).filter(Boolean).map(([, id, limit]) => ({ id, limit: Number(limit) }));
  const write = list => save(list.map(({ id, limit }) => `${id} ${limit}`).join('; ')), put = (i, part) => write(list.map((y, j) => j === i ? { ...y, ...part } : y));
  const idOf = v => v === 'ping' ? PING : v, usual = id => { const unit = sensorOf(id)?.unit; return unit === '%' || unit === '°' ? 90 : Math.round(scaleOf(unit) * 0.9 * 10) / 10; };
  const free = groups => groups.map(([name, all]) => [name, Array.isArray(all) ? all.filter(([id]) => id === 'ping' || !list.some(y => y.id === id)) : all]).filter(([, all]) => all.length);
  return h('div', { class: 'group' }, h('strong', {}, x.label), h('div', { class: 'steprows limits' }, list.map((y, i) => h('div', { class: 'steprow', key: i + y.id },
    h('select', { class: 'sensor', 'aria-label': t('Messwert'), 'data-search': true, value: sensorKind(y.id), onChange: e => { const id = idOf(e.target.value); put(i, { id, ...(sensorOf(id)?.unit !== sensorOf(y.id)?.unit && { limit: usual(id) }) }); } }, options(sensorList(y.id))),
    h('span', { class: 'rowbody' }, t('über'), h('span', { class: 'unit' }, h('input', { type: 'number', step: 'any', value: y.limit, 'aria-label': t('Grenze'), onChange: e => e.target.value === '' ? render() : put(i, { limit: Number(e.target.value) }) }), h('span', {}, sensorOf(y.id)?.unit || ''))),
    iconButton('trash', t('Messwert entfernen'), () => write(list.filter((_, j) => j !== i)), 'x del'), pingField(y.id, id => put(i, { id })))),
    adder(t('Messwert hinzufügen …'), free(sensorList('')), v => write([...list, { id: idOf(v), limit: usual(v) }]))));
}

let typing = null, asked = 0;
/** A place for the weather. Typing searches it, and only a place that was found is taken. */
export function placeField(x, save) {
  const here = () => `${S.page} ${S.sel} ${S.edit?.id ?? ''} ${x.id}`, id = here(), mine = typing?.id === id ? typing : null, shown = String(x.value || '').replace(/ \(-?[\d.]+, *-?[\d.]+\)$/, '');
  const take = found => { typing = null; asked++; if (here() === id) save(found ? found.value : ''); render(); };
  const search = async text => {
    const nth = ++asked;
    const found = text.trim().length < 2 ? [] : await call('places', { text });
    if (nth === asked && typing?.id === id) { Object.assign(typing, { found, done: text }); render(); }
    return found;
  };
  const finish = async text => { // left or Enter: the first one found
    if (typing?.id !== id) return;
    if (!text.trim()) return take(null);
    const found = typing.done === text ? typing.found : await search(text);
    if (found?.length) take(found[0]); else render();
  };
  return h('div', { class: 'group placefield' }, h('label', { class: 'field' }, x.label, h('input', { value: mine?.text ?? shown, spellcheck: 'false', autocomplete: 'off', maxlength: 80, placeholder: S.mode === 'key' && String(S.config.settings.place || '').replace(/ \(.*/, '') || t('Stadt suchen'),
      onInput: e => { const text = e.target.value; typing = { ...mine, id, text }; clearTimeout(placeField.wait); placeField.wait = setTimeout(() => search(text), 250); render(); },
      onKeyDown: e => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(placeField.wait); finish(e.target.value); } else if (e.key === 'Escape' && mine) { typing = null; asked++; e.target.value = shown; render(); } },
      onBlur: e => { clearTimeout(placeField.wait); finish(e.target.value); } })),
    mine?.found?.length > 0 && h('div', { class: 'places', role: 'listbox' }, mine.found.map(f => h('button', { class: 'pick-item', role: 'option', key: f.value, onPointerDown: e => e.preventDefault(), onClick: () => take(f) }, f.name, h('small', {}, f.note)))),
    mine?.done && mine.done === mine.text && mine.done.trim().length > 1 && !mine.found?.length && h('p', { class: 'small quiet', role: 'status' }, mine.found ? t`Den Ort „${mine.done}“ kenne ich nicht.` : t('Die Suche nach Orten antwortet gerade nicht.')),
    h('p', { class: 'small quiet' }, t('Wetterdaten von'), ' ', h('button', { class: 'link', onClick: () => call('appPage', { text: 'https://open-meteo.com/' }) }, 'Open-Meteo.com')));
}

/** The field for an option of a block or an own action. special has fields that look different in one place. */
export function optionField(x, save, special = {}) {
  if (special[x.kind]) return special[x.kind](x);
  switch (x.kind) {
    case 'text': return textField(x.label, x.value, save);
    case 'number': return numberField(x.label, x.value, save, true);
    case 'color': return h('div', { class: 'group' }, h('strong', {}, x.label), swatches(x.value || '#2B62F0', save));
    case 'check': return switchField(x.label, x.value, save);
    case 'choice': return pickField(x.label, x.value, x.list.map(v => [v, String(v)]), v => save(x.list.find(y => String(y) === String(v))));
    case 'range': return rangeField(x.label, x.value ?? x.min, x.min, x.max, v => save(v), x.unit, x.step);
    case 'variant': return pickField(x.label, x.value, x.list.map((name, i) => [i, name]), v => save(Number(v)));
    case 'picture': return h('div', { class: 'group' }, h('strong', {}, x.label), pictures(x.value, save));
    case 'icon': return h('div', { class: 'group' }, h('strong', {}, x.label), icons(x.value, save));
    case 'path': return pathField(x.label, x.value, save, 'pickProgram');
    case 'folder': return pathField(x.label, x.value, save, 'pickFolder');
    case 'place': return placeField(x, save);
    case 'limits': return limitsField(x, save);
    case 'measure': return measureField(x.label, x.value, save);
    default: return h('div', { class: 'group' }, h('strong', {}, x.label), h('p', { class: 'quiet small' }, t('Diese Option wird im Code ausgerechnet.')));
  }
}

/** What a step needs to know. save gets a new value for "with", put a changed step. */
export function stepInput(step, id, save, put) {
  const value = step.with || '', late = (label, more) => lateField(label, value, v => save(v.trim()), more);
  /** The second value of the step, see SECOND in code.js. */
  const second = step.options?.[SECOND[step.do]], setSecond = v => { const { options: _, ...rest } = step; put?.(v === '' || v === undefined ? rest : { ...rest, options: { [SECOND[step.do]]: v } }, 'second'); };
  const number = v => Math.max(0, Number(String(v).replace(',', '.')) || 0), unit = (label, name, value, save, more) => h('div', { class: 'field' }, label, h('div', { class: 'unit' }, h('input', { type: 'number', min: 0, value, 'aria-label': label, onChange: e => save(e.target.value), ...more }), h('span', {}, name)));
  const longText = (label, more) => h('label', { class: 'field' }, label, h('textarea', { value, rows: 3, spellcheck: 'false', onChange: e => save(e.target.value), ...more }));
  switch (actionOf(step).input) {
    case 'options': return put && runFields(step, put);
    case 'path': return [pathField(t('Programm oder Datei'), value, save, 'pickProgram'),
      put && lateField(t('Startparameter (optional)'), second ?? '', v => setSecond(v.trim()))];
    case 'url': return late(t('Adresse'));
    case 'page': return searchField(t('Seite'), value, [...S.config.pages.map(p => [p.id, p.name]), ['@back', t('Zurück zur letzten Seite')], ['@next', t('Nächste in der Liste')], ['@previous', t('Vorige in der Liste')]], v => save(v));
    case 'discord': return [put && keysInput(t('Hotkey'), second || DISCORD_KEYS[value], id, v => setSecond(v && v !== DISCORD_KEYS[value] ? v : undefined)), h('p', { class: 'quiet small' }, t('So verbindest du ihn: Nimm in Discord unter „Tastenkombinationen“ eine auf und drück dabei diese Taste am Deck.'))];
    case 'percent': return rangeField(t('Lautstärke'), Number(value) || 0, 0, 100, v => save(String(v), true), ' %');
    case 'light': return rangeField(t('Helligkeit'), Number(value) || 0, 0, 100, v => save(String(v), true), ' %');
    case 'by': return rangeField(t('Schritt'), Math.max(1, Math.abs(Number(value)) || 5), 1, 50, v => save(value[0] + v, true), ' %');
    case 'amount': return rangeField(value[0] === '-' ? t('Um so viel leiser') : t('Um so viel lauter'), Math.max(2, Math.floor(Math.abs(Number(value)) / 2) * 2), 2, 50, v => save(value[0] + v, true), ' %', 2) // one press of the volume key is 2 percent;
    case 'seconds': return [unit(t('Dauer'), t('Sekunden'), value, v => Number(v) >= 0 && v !== '' ? save(v) : render(), { step: 0.1 })];
    case 'keys': return keysInput(t('Hotkey'), value, id, save);
    case 'sequence': return [keysInput(t('Tasten'), value, id, save, true), put && unit(t('Pause dazwischen'), 'ms', second ?? 50, v => setSecond(number(v)))];
    case 'hold': return [keysInput(t('Tasten'), value, id, save, true),
      put && pickField(t('Wie lange'), second ? 'time' : 'press', [['press', t('Solange ich die Taste am Deck halte')], ['time', t('Für eine feste Zeit')]], v => setSecond(v === 'time' ? 2 : undefined)),
      put && second ? unit(t('Dauer'), t('Sekunden'), second, v => setSecond(number(v) || 1), { step: 0.1 }) : h('p', { class: 'quiet small' }, t('Reagiert die Taste auch auf langes oder doppeltes Drücken, leg das Halten auf „Lange drücken“.'))];
    case 'text': return longText(t('Text, der getippt wird'));
    case 'message': return textField(t('Text der Meldung'), value, v => save(v, true));
    case 'click': return pickField(t('Was genau'), value, CLICKS, v => save(v));
    case 'power': return pickField(t('Was genau'), value, POWERS, v => save(v));
    case 'app': return searchField(t('Programm'), value, [['', t('Auswählen …')], ...value ? [[value, value]] : [], [t('Gerade offen'), S.apps.filter(a => a.name.toLowerCase() !== value.toLowerCase()).map(a => [a.name, a.name])]], v => v && save(/\.exe$/i.test(v) ? v : v + '.exe'), { 'data-free': t('„{0}“ nehmen'), onPointerDown: loadApps });
    case 'script': return [put && pickField(t('Sprache'), second ?? 'powershell', [['powershell', 'PowerShell'], ['cmd', t('Eingabeaufforderung (cmd)')], ['python', 'Python']], v => setSecond(v === 'powershell' ? undefined : v)),
      longText(t('Skript'), { class: 'script', rows: 6, placeholder: second === 'python' ? "print('Hello')" : second === 'cmd' ? 'echo Hello' : 'Get-Process' }), h('p', { class: 'quiet small' }, t('Läuft ohne Fenster. Der nächste Schritt wartet, bis es fertig ist.'))];
    case 'timer': { const all = number(value); return [h('div', { class: 'grid2' }, unit(t('Minuten'), 'min', Math.floor(all / 60), v => save(String(Math.round(number(v)) * 60 + all % 60))), unit(t('Sekunden'), 's', all % 60, v => save(String(Math.floor(all / 60) * 60 + number(v))))),
      put && lateField(t('Text, wenn er abläuft'), second ?? '', v => setSecond(v.trim()), { placeholder: t('Der Timer ist abgelaufen.') }), h('p', { class: 'quiet small' }, t('Meldet sich mit Ton. Die nächsten Schritte laufen sofort weiter.'))]; }
    case 'times': return [unit(t('Durchläufe insgesamt'), t('mal'), value, v => save(String(Math.min(1000, Math.max(1, Math.round(number(v))))))), h('p', { class: 'quiet small' }, t('Wiederholt alle Schritte, die darüber stehen.'))];
    case 'only': if (!S.situations) loadSituations(); return [searchField(t('Situation'), value, (S.situations || [{ id: value, name: value }]).map(s => [s.id, s.name]), v => save(v)),
      put && pickField(t('Weiter geht es, wenn sie'), second === false ? 'no' : 'yes', [['yes', t('zutrifft')], ['no', t('nicht zutrifft')]], v => setSecond(v === 'no' ? false : undefined))];
  }
  return null;
}
/** As in Discord.cs. */
const DISCORD_KEYS = { mute: 'F13', deafen: 'F14' };
const CLICKS = [['left', t('Linksklick')], ['right', t('Rechtsklick')], ['middle', t('Mittlere Maustaste')], ['double', t('Doppelklick')], ['up', t('Nach oben scrollen')], ['down', t('Nach unten scrollen')]];
const POWERS = [['lock', t('Sperren')], ['sleep', t('Energie sparen')], ['restart', t('Neu starten')], ['shutdown', t('Herunterfahren')]];
/** The options of an own action for one key, and the way to its editor. */
function runFields(step, put) {
  const own = ownAction(step.with);
  if (!own) return h('p', { class: 'error small' }, t('Diese eigene Aktion gibt es nicht mehr. Such eine andere aus.'));
  const save = (x, value) => {
    const all = { ...step.options, [x.id]: value };
    if (JSON.stringify(optionOf(own.code, x.id)?.value) === JSON.stringify(value)) delete all[x.id]; // as in the action
    const { options: _, ...rest } = step;
    put(Object.keys(all).length ? { ...rest, options: all } : rest, x.id);
  };
  return h('div', { class: 'runs' }, actionOptions(step).map(x => optionField(x, v => save(x, v))), h('button', { class: 'link', onClick: () => openAction(own.id, null, null, !!S.edit) }, icon('pen'), t('Aktion bearbeiten')));
}

// ---- Ablauf: steps to click together

const LABELS = { path: t('Programm oder Datei'), url: t('Adresse'), percent: t('Lautstärke'), seconds: t('Sekunden'), keys: t('Hotkey'), sequence: t('Tasten'), hold: t('Tasten'), text: 'Text', message: t('Meldung'), app: t('Programm'), timer: t('Timer in Sekunden'), times: t('Durchläufe') };
const NUMBERS = ['percent', 'seconds', 'timer', 'times'];
const optionIn = text => /^o\.(\w+)$/.exec(text || '')?.[1];
/** A plain value as it is written in the code, or undefined. */
const valueOf = text => text === undefined ? undefined : unquote(text) ?? (/^-?\d+(\.\d+)?$/.test(text) ? Number(text) : { true: true, false: false }[text]);
/** A step of the code as the fields know it. */
const plainStep = (s, code = now()) => { const id = optionIn(s.args[0]), second = SECOND[s.do] && valueOf(s.args[1]); return { ...(second !== undefined && { options: { [SECOND[s.do]]: second } }), do: s.do, with: String((id ? optionOf(code, id)?.value : unquote(s.args[0]) ?? s.args[0]) ?? '') }; };
const writeFlow = (steps, tag, code = now()) => setCode(setFlow(code, steps), tag);
/** Levels and seconds are numbers, everything else is a text. */
const literal = step => NUMBERS.includes(actionOf(step).input) && /^\d+(\.\d+)?$/.test(step.with) ? String(Number(step.with)) : quote(String(step.with));
const argsOf = step => { const second = step.options?.[SECOND[step.do]]; return { do: step.do, args: [literal(step), ...second === undefined ? [] : [quote(second)]] }; };

function stepRow(s, i, all) {
  const put = made => { const { args } = argsOf(made); change({ args: [bound ? s.args[0] : args[0], ...args.slice(1)] }, 'second'); };
  const step = plainStep(s), own = actionOf(step), kinds = kindsOf(step.do), bound = optionIn(s.args[0]), label = LABELS[own.input], isNumber = NUMBERS.includes(own.input), change = (part, tag, code) => writeFlow(all.map((x, j) => j === i ? { ...x, ...part } : x), tag && tag + i, code);
  const save = (v, tag) => bound ? setCode(setOption(now(), bound, isNumber ? Number(v) : v), tag && bound) : change({ args: [literal({ ...step, with: v }), ...s.args.slice(1)] }, tag);
  const perKey = () => {
    if (bound) { // the last value takes its place, the option goes when nothing else uses it
      const code = setFlow(now(), all.map((x, j) => j === i ? { ...x, args: [literal(step), ...s.args.slice(1)] } : x));
      return setCode(new RegExp(`\\bo\\.${bound}\\b`).test(code) ? code : dropOption(code, bound));
    }
    const id = freeId(now(), { path: 'program', url: 'address', percent: 'level', seconds: 'seconds', keys: 'keys', app: 'program', timer: 'seconds', times: 'times' }[own.input] || 'text');
    change({ args: ['o.' + id, ...s.args.slice(1)] }, '', addOption(now(), id, `${isNumber ? 'number' : 'text'}(${quote(label)}, ${literal(step)})`));
  };
  const fields = own.input === 'options' ? [] : [stepInput(step, 'flow' + i, save, put)].flat(Infinity).filter(Boolean), hints = fields.filter(x => x.tag === 'p'), inputs = fields.filter(x => x.tag !== 'p');
  const first = inputs.length && !isBig(inputs[0]) ? bare(inputs.shift()) : null, ran = S.ran, at = ran?.at ?? -1;
  return h('div', { class: cx('steprow', ran?.busy && at === i && 'run', ran?.error && at === i && 'bad'), key: i + s.do },
    h('button', { class: 'rowgrip', 'aria-label': t`Schritt ${i + 1} verschieben`, 'data-tip': t('Ziehen zum Sortieren'), html: ICONS.grip, onPointerDown: e => sortRows(e, i, (from, to) => moveStep(all, from, to), e.currentTarget.parentElement),
      onKeyDown: e => { const to = i + ({ ArrowUp: -1, ArrowDown: 1 }[e.key] || 0); if (to !== i) { e.preventDefault(); if (all[to]) { moveStep(all, i, to); setTimeout(() => document.querySelectorAll('.steprow .rowgrip')[to]?.focus()); } } } }),
    h('span', { class: 'ic', html: ICONS[actionIcon(own.id)] }),
    h('div', { class: 'rowbody' }, h('b', {}, kinds.length ? familyName(step) : own.name), kinds.length > 0 && bare(pickField(t('Was genau'), own.id, kinds, id => change(argsOf(stepFor(id))))), first,
      own.id.startsWith('run:') && ownAction(step.with) && iconButton('pen', t('Aktion bearbeiten'), () => openAction(step.with, null, null, true), 'x')),
    ran && at > i && pill(true, t('Erledigt')), ran?.error && at === i && pill(false, '', t('Fehler'), 'bad'),
    label && iconButton('tap', t('Auf jeder Taste einstellbar'), perKey, cx('x perkey', bound && 'on'), { role: 'switch', 'aria-checked': String(!!bound) }),
    iconButton('trash', t('Schritt löschen'), () => writeFlow(all.filter((_, j) => j !== i)), 'x del'),
    inputs.length > 0 && h('div', { class: cx('rowmore', inputs.some(isBig) && 'full') }, inputs),
    hints.length > 0 && h('div', { class: 'rownote' }, hints), s.args.length > 1 && !step.options && h('p', { class: 'rownote quiet small' }, t('Weitere Angaben dazu stehen im Code.')),
    ran?.error && at === i && h('p', { class: 'rownote error small', role: 'alert' }, ran.error));
}
function moveStep(all, from, to) { const list = [...all], [one] = list.splice(from, 1); list.splice(to, 0, one); writeFlow(list); }
const parts = x => (x.kids || []).flatMap(k => [k, ...parts(k)]), isBig = x => x.props.class === 'field keysfield' || parts(x).some(k => k.tag === 'textarea');
/** A field without its label, for a place where it is clear. The label stays for screen readers. */
function bare(x) {
  if (x.props.class === 'grid2') return h('div', { class: 'bare' }, x.kids.map(bare));
  const [head, ...rest] = x.kids, slide = head.props?.class === 'rangehead', name = slide ? head.kids[0].text : head.text, control = rest.flatMap(k => [k, ...parts(k)]).find(k => ['input', 'select'].includes(k.tag));
  if (control) control.props = { 'aria-label': name, ...control.props };
  return h('div', { class: cx('bare', slide && 'slide', rest[0]?.props?.class === 'line' && 'long', control?.tag === 'input' && rest[0] === control && !slide && 'long') }, rest, slide && head.kids[1]);
}

function flowView() {
  const made = read(now()), steps = made?.flow;
  if (!steps) return onlyCode(made ? t('Diese Aktion ist im Code geschrieben. Das macht sie beim Drücken:') : t('Der Code ist gerade nicht lesbar, wahrscheinlich fehlt eine Klammer oder ein Anführungszeichen.'), made && actionPicture(now()));
  const add = step => writeFlow([...read(now()).flow, argsOf(step)]);
  return h('div', { class: 'col', key: 'flow' }, h('p', { class: 'sentence' }, t('Beim Drücken passiert nacheinander:')),
    steps.length > 0 && h('div', { class: 'steprows', key: 'rows' }, steps.map(stepRow)),
    adderRow('step', t('Schritt hinzufügen'), actionList(true, S.edit.id), actionIcon, id => add(stepFor(id)), { make: t('Neue Aktion anlegen'), onMake: name => openAction(null, null, null, true, { name, assign: (code, step) => setFlow(code, [...read(code)?.flow || [], argsOf(step)]) }) }),
    S.problem && !S.ran?.busy && steps.length > 0 && h('p', { class: 'error small', role: 'alert', key: 'problem' }, problemText()), optionList(made));
}
const KIND_NAMES = { text: 'Text', number: t('Zahl'), color: t('Farbe'), check: t('Häkchen'), choice: t('Auswahl'), range: t('Schieber'), measure: t('Messwert'), picture: t('Bild'), variant: t('Varianten'), code: t('Im Code') };
const optionList = made => made?.options.length > 0 && h('div', { class: 'group' }, h('strong', {}, t('Optionen auf jeder Taste')), made.options.map(o => h('div', { class: 'opt', key: o.id }, h('input', { 'aria-label': t('Name der Option'), value: o.label, disabled: !o.call, onInput: e => setCode(renameOption(now(), o.id, e.target.value), 'rename' + o.id) }), h('small', {}, KIND_NAMES[o.kind] || o.kind),
  o.call && iconButton('remove', t('Nicht mehr einstellbar'), () => setCode(dropOption(now(), o.id)), 'x'))));

// ---- What it would do, and doing it

function detail(step) {
  const { input } = actionOf(step);
  if (input === 'page') return S.config.pages.find(p => p.id === step.with)?.name || { '@back': t('Zurück zur letzten Seite'), '@next': t('Nächste in der Liste'), '@previous': t('Vorige in der Liste') }[step.with] || step.with;
  if (input === 'discord') return step.options?.keys || DISCORD_KEYS[step.with];
  if (input === 'percent' || input === 'light') return /^\d/.test(step.with) ? `${step.with} %` : step.with;
  if (input === 'seconds') return `${numberText(step.with)} s`;
  if (input === 'timer') return `${Math.floor(step.with / 60)}:${String(Math.round(step.with % 60)).padStart(2, '0')} min`;
  if (input === 'times') return t`${step.with} mal insgesamt`;
  if (input === 'only') return step.options?.is === false ? t`Nicht: ${situationName(step.with)}` : situationName(step.with);
  if (input === 'click' || input === 'power') return (input === 'click' ? CLICKS : POWERS).find(x => x[0] === step.with)?.[1] || '';
  if (input === 'hold') return `${step.with}, ${step.options?.seconds ? `${numberText(step.options.seconds)} s` : t('solange du drückst')}`;
  if (input === 'script') return step.with.trim().split('\n')[0];
  return input === 'options' ? '' : input ? step.with : '';
}
const READS = { web: t('Fragt diese Adresse ab'), file: t('Liest diese Datei'), program: t('Startet dieses Programm und liest, was es ausgibt') };
const planned = new Map(); // what an action written as code would do, by its code
function planOf(code) {
  if (!planned.has(code)) { planned.set(code, null); call('actionTry', { text: 'preview', code }).then(made => { planned.set(code, made); render(); }, () => {}); }
  return planned.get(code);
}
/** What an action does, from top to bottom, for the chat. */
export function actionPicture(code) {
  const flow = read(code)?.flow, plan = !flow && planOf(code), steps = flow ? flow.map(s => plainStep(s, code)) : plan?.steps || [];
  if (!S.situations && steps.some(s => s.do === 'only')) queueMicrotask(loadSituations);
  const node = (name, more, style) => h('li', { class: cx('node', style) }, h('strong', {}, name), more && h('small', {}, more));
  return [h('ol', { class: 'flowpic' }, node(t('Taste gedrückt'), '', 'start'),
    steps.map(s => [node(actionOf(s).name, detail(s), s.do === 'only' && 'ask'), s.do === 'only' && h('li', { class: 'side' }, t('Sonst ist hier Schluss'))]), plan?.reads && node(READS[plan.reads.do], plan.reads.with)),
    !flow && h('p', { class: 'quiet small' }, plan?.reads ? t('Was danach kommt, hängt von der Antwort ab und zeigt sich erst beim Ausführen.') : t('Das würde es jetzt gerade tun. Im Code kann mehr stehen.'))];
}
// ---- The editor

/** Makes a category for own actions and gives its id. */
export function addActionCategory(name) {
  const id = 'actions' + Date.now(), taken = actionGroups().map(([, n]) => n.toLowerCase()), base = name?.trim().slice(0, 30) || t('Neue Kategorie');
  let free = base;
  for (let i = 2; taken.includes(free.toLowerCase()); i++) free = `${base} ${i}`;
  edit(c => { (c.actionCategories ||= []).push({ id, name: free }); });
  return id;
}
function categoryPick() {
  const made = S.edit.made, at = made && 'category' in made ? made.category : ownAction(S.edit.id)?.category, choose = category => setCode(now(), 'category', { category: category || undefined });
  return h('div', { class: 'barpick', 'data-tip': t('In welcher Kategorie die Aktion in den Listen steht.') }, h('span', { class: 'small quiet' }, t('Kategorie')),
    h('span', { class: 'pickpen' }, h('select', { 'aria-label': t('Kategorie der Aktion'), 'data-search': true, 'data-create': t('Neue Kategorie anlegen'), value: at || '', onChange: e => choose(e.target.value), onCreate: e => choose(addActionCategory(e.detail)) },
      [['', t('Eigene Aktionen')], ...actionGroups()].map(([v, name]) => h('option', { value: v, selected: (at || '') === v }, name)))));
}
export function actionEditor() {
  const e = S.edit, own = ownAction(e.id);
  const { plan, ran, problem } = S, nothing = !plan || !plan.steps.length && !plan.reads;
  return sheetFrame({ own, title: t('Name der Aktion'), extra: categoryPick(), drop: [t('Aktion löschen'), () => askDrop(e.id, true)],
    run: button([icon('play'), ran?.busy ? t('Läuft …') : t('Testen')], runAction, 'pill', { disabled: !!problem || ran?.busy || nothing, 'data-tip': t('Macht es wirklich, auf diesem PC') }) },
    [['steps', 'brush', t('Designer'), flowView], ['code', 'code', t('Code'), codeBox]]);
}
