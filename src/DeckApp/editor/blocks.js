// What a press can do, pages that draw themselves and what is known about sensors.
import { t } from './texts.js';
import { S, ownAction, nameOf } from './core.js';
import { quote } from './code.js';

export const COLORS = { Koralle: '#FF6B5E', Rot: '#E0342B', Orange: '#FFA63D', Sonne: '#FFD84D', Grün: '#4FD08A', Blau: '#2B62F0', Violett: '#6D3FE0', Rosa: '#FF9CCD', Nacht: '#48425E', Dunkel: '#1C1A2A', Weiß: '#FFFFFF' };

// ---- Sensors

const SCALE = { '%': 100, '°': 100, RPM: 3000, W: 300, MHz: 6000, V: 2, GB: 32, ms: 60, Mbit: 100 };
/** A ping has its address in the id, such as "ping:heise.de". Just "ping" goes to the usual one. */
export const PING = 'ping:1.1.1.1';
export const sensorKind = id => String(id ?? '').startsWith('ping:') ? 'ping' : id;
export const pingTo = id => sensorKind(id) === 'ping' ? (id === 'ping' ? PING : id).slice(5) : null;
export const sensorOf = id => S.sensors.find(s => s.id === sensorKind(id));
export const scaleOf = unit => SCALE[unit] || 100;
/** All sensors for a list to choose from. id is the one that is chosen now. */
export const sensorList = (id, kind = sensorKind(id)) => [...(!kind || sensorOf(kind) ? [] : [[kind, t('Gerade nicht verfügbar')]]), ...Object.entries(Object.groupBy(S.sensors, s => s.group)).map(([group, list]) => [group, list.map(s => [s.id, s.name])])];

// ---- Pages that draw themselves

// The time as four large digits in the middle of any deck
const DIGITS = color => `  const two = n => String(n).padStart(2, '0'), time = two(pc.hour) + two(pc.minute), { columns, rows } = deck, wide = columns > 3;
  [...time].forEach((digit, i) => { const k = keyArea(wide ? Math.floor((rows - 1) / 2) * columns + Math.ceil((columns - 4) / 2) + i + 1 : (i >> 1) * columns + i % 2 + 1); g.text(digit, k.x + (i < 2 ? 30 : 42), k.y + 36, 62, '${color}'); });`;
const WAVES = `draw(t, dt, pc) {
  g.rect(0, 0, deck.width, deck.height, '#0B1030');
  const layers = [['#1B2A6B', 122, 16, 0.5], ['#2B62F0', 87, 13, 0.8], ['#6D3FE0', 52, 10, 1.1]], floor = deck.height + 8;
  for (const [color, height, size, speed] of layers) {
    const water = [0, floor];
    for (let x = 0; x <= deck.width; x += 12) water.push(x, deck.height - height + Math.sin(x / 60 + t * speed) * size);
    water.push(deck.width, floor);
    g.shape(water, color);
  }
${DIGITS('#FFFFFF')}
}`, CLOCK = `draw(t, dt, pc) {
  g.rect(0, 0, deck.width, deck.height, '#000000');
${DIGITS('#F3EFE8')}
}`;
// How they were written when there was only one size of deck
const WAVES_BEFORE = `draw(t, dt, pc) {
  g.rect(0, 0, 480, 272, '#0B1030');
  const layers = [['#1B2A6B', 150, 16, 0.5], ['#2B62F0', 185, 13, 0.8], ['#6D3FE0', 220, 10, 1.1]];
  for (const [color, height, size, speed] of layers) {
    const water = [0, 280];
    for (let x = 0; x <= 480; x += 12) water.push(x, height + Math.sin(x / 60 + t * speed) * size);
    water.push(480, 280);
    g.shape(water, color);
  }
  const two = n => String(n).padStart(2, '0'), time = two(pc.hour) + two(pc.minute);
  [7, 8, 9, 10].forEach((n, i) => { const k = keyArea(n); g.text(time[i], k.x + (i < 2 ? 30 : 42), k.y + 36, 62, '#FFFFFF'); });
}`, CLOCK_BEFORE = `draw(t, dt, pc) {
  g.rect(0, 0, 480, 272, '#000000');
  const two = n => String(n).padStart(2, '0'), time = two(pc.hour) + two(pc.minute);
  [7, 8, 9, 10].forEach((n, i) => { const k = keyArea(n); g.text(time[i], k.x + (i < 2 ? 30 : 42), k.y + 36, 62, '#F3EFE8'); });
}`;
export const SCENES = { camp: 'camp', castle: 'castle', bed: 'bed', plug: 'plug', waves: `function ${WAVES}\n`, clock: `function ${CLOCK}\n`, black: "function draw() {\n  g.rect(0, 0, deck.width, deck.height, '#000000');\n}\n" };
const BEFORE = { waves: `function ${WAVES_BEFORE}`, clock: `function ${CLOCK_BEFORE}`, black: "function draw() {\n  g.rect(0, 0, 480, 272, '#000000');\n}" };
/** The scene with the buddies that suits a page which comes by itself. */
export const SCENE_FOR = { idle: 'camp', locked: 'castle', asleep: 'bed', off: 'bed', quit: 'plug' };
export const pictureScene = name => `function draw() {\n  g.image(${quote(name)}, 0, 0, deck.width, deck.height);\n}\n`;
export const sceneKind = scene => !scene ? 'keys' : [SCENES, BEFORE].flatMap(Object.entries).find(([, code]) => code.trim() === scene.trim())?.[0] || (/^function draw\(\) \{\n  g\.image\('((?:[^'\\]|\\.)*)', 0, 0, (?:480, 272|deck\.width, deck\.height)\);\n\}\s*$/.test(scene) ? 'picture' : 'own');

// ---- Actions

// Groups with an id that own actions can be in as well. Then: id, name, what the step does, its value when chosen, the input it needs
const GROUPED = [
  ['programs', t('Programme und Webseiten'), [['open', t('Programm oder Datei öffnen'), 'open', '', 'path'], ['url', t('Webseite öffnen'), 'open', 'https://', 'url'], ['focus', t('Offenes Programm nach vorne holen'), 'focus', '', 'app'], ['close', t('Programm schließen'), 'close', '', 'app']]],
  ['input', t('Tastatur und Maus'), [['keys', t('Hotkey drücken'), 'keys', '', 'keys'], ['sequence', t('Mehrere Hotkeys nacheinander'), 'sequence', '', 'sequence'], ['hold', t('Hotkey gedrückt halten'), 'hold', '', 'hold'], ['type', t('Text tippen'), 'type', '', 'text'], ['click', t('Maus klicken oder scrollen'), 'click', 'left', 'click'],
    ['mute', t('Discord-Hotkey: Mikrofon'), 'discord', 'mute', 'discord'], ['deafen', t('Discord-Hotkey: Ton'), 'discord', 'deafen', 'discord']]],
  ['sound', t('Ton und Musik'), [['play', t('Wiedergabe und Pause'), 'media', 'play'], ['next', t('Nächster Titel'), 'media', 'next'], ['previous', t('Voriger Titel'), 'media', 'previous'],
    ['louder', t('Lauter'), 'volume', '+6', 'amount'], ['quieter', t('Leiser'), 'volume', '-6', 'amount'], ['level', t('Lautstärke festlegen'), 'volume', '40', 'percent'], ['silent', t('PC stumm schalten und wieder an'), 'volume', 'mute'], ['mic', t('Mikrofon stumm schalten und wieder an'), 'mic', 'toggle'],
    ['miclouder', t('Mikrofon lauter'), 'mic', '+5', 'by'], ['micquieter', t('Mikrofon leiser'), 'mic', '-5', 'by']]],
  ['deck', t('Deck und PC'), [['page', t('Seite wechseln'), 'page', 'default', 'page'], ['timer', t('Timer stellen'), 'timer', '300', 'timer'], ['notify', t('Meldung zeigen'), 'notify', '', 'message'], ['power', t('PC sperren, neu starten oder ausschalten'), 'power', 'lock', 'power'],
    ['brighter', t('Deck heller'), 'brightness', '+10', 'by'], ['darker', t('Deck dunkler'), 'brightness', '-10', 'by'], ['bright', t('Helligkeit des Decks festlegen'), 'brightness', '60', 'light'], ['lights', t('Deck dunkel schalten und wieder an'), 'brightness', 'toggle']]],
  ['expert', t('Für Fortgeschrittene'), [['script', t('Skript ausführen'), 'script', '', 'script'], ['request', t('Webadresse im Hintergrund aufrufen'), 'request', 'https://', 'url']]],
].map(([group, title, list]) => [group, title, list.map(([id, name, what, value, input]) => ({ id, name, what, value, input }))]);
export const ACTIONS = GROUPED.flatMap(g => g[2]);
export const WAIT = { id: 'wait', name: t('Warten'), what: 'wait', value: '1', input: 'seconds' };
/** Steps that only make sense between others. */
const BETWEEN = [WAIT, { id: 'only', name: t('Nur weiter bei einer Situation'), what: 'only', value: 'game', input: 'only' }, { id: 'repeat', name: t('Alles davor wiederholen'), what: 'repeat', value: '2', input: 'times' }];
const named = list => list.map(a => [a.id, a.name]);
/** The groups an action can be in: those the user made, then the built-in ones. */
export const actionGroups = () => [...(S.config.actionCategories || []).map(c => [c.id, c.name]), ...GROUPED.map(([id, title]) => [id, title])];
/** The own actions of a group. An empty one has those that are in none. */
export const actionsIn = group => { const known = new Set(actionGroups().map(([id]) => id)); return S.config.actions.filter(a => (known.has(a.category) ? a.category : '') === group); };
export const shippedIn = group => GROUPED.find(g => g[0] === group)?.[2] || [];
const ownIn = (group, except) => actionsIn(group).filter(a => a.id !== except).map(a => ['run:' + a.id, nameOf(a.code)]);
const grouped = (shipped, between, except) => [[t('Eigene Aktionen'), ownIn('', except)], ...actionGroups().map(([id, title]) => [title, [...ownIn(id, except), ...shipped(id)]]), ...between ? [[t('Ablauf steuern'), named(BETWEEN)]] : []].filter(([, list]) => list.length);
/** All actions for a list to pick from, in their groups. between: also the steps that steer the ones after them. */
export const actionList = (between, except) => grouped(id => named(shippedIn(id)), between, except);
/** A new step for an entry of the list. */
export function stepFor(id) {
  if (id.startsWith('run:')) return { do: 'run', with: id.slice(4) };
  const a = [...ACTIONS, ...BETWEEN].find(x => x.id === id);
  return { do: a.what, with: a.value };
}
export function actionOf(step) {
  if (step.do === 'run') { const own = ownAction(step.with); return { id: 'run:' + step.with, name: own ? nameOf(own.code) : t('Gelöschte Aktion'), what: 'run', value: step.with, input: 'options' }; }
  const between = BETWEEN.find(a => a.what === step.do);
  if (between) return between;
  if (step.do === 'open') return ACTIONS.find(a => a.id === (/^https?:/i.test(step.with) ? 'url' : 'open'));
  if (step.do === 'mic') return ACTIONS.find(a => a.id === ({ '+': 'miclouder', '-': 'micquieter' }[step.with[0]] || 'mic'));
  if (step.do === 'brightness') return ACTIONS.find(a => a.id === ({ '+': 'brighter', '-': 'darker', t: 'lights' }[step.with[0]] || 'bright'));
  if (step.do === 'volume') { const id = step.with === 'mute' ? 'silent' : { '+': 'louder', '-': 'quieter' }[step.with[0]] || 'level'; return ACTIONS.find(a => a.id === id); }
  return ACTIONS.find(a => a.what === step.do && a.value === step.with) || ACTIONS.find(a => a.what === step.do && a.input) || ACTIONS[0];
}

/** The building blocks of an own action, in groups. A block with several things it can do has a second list for that. */
const FAMILIES = { discord: t('Discord-Hotkey'), media: t('Musik und Video steuern'), volume: t('Lautstärke') };
/** except: the id of the open action, which can not be a step of itself. */
export const blockList = except => grouped(id => { const list = shippedIn(id); return [...named(list.filter(a => !FAMILIES[a.what])), ...Object.entries(FAMILIES).filter(([what]) => list.some(a => a.what === what))]; }, true, except);
export const kindsOf = what => FAMILIES[what] ? named(ACTIONS.filter(a => a.what === what)) : [];
/** What a step is called when its exact kind is chosen next to it. */
export const familyName = step => FAMILIES[step.do] || actionOf(step).name;
const ACTION_ICONS = { open: 'app', url: 'globe', focus: 'app', close: 'remove', type: 'text', click: 'mouse', mute: 'mic', deafen: 'sound', mic: 'mic', miclouder: 'mic', micquieter: 'mic', brighter: 'sun', darker: 'sun', bright: 'sun', lights: 'sun', play: 'play', next: 'next', previous: 'back', page: 'grid', timer: 'clock', wait: 'clock', notify: 'bell', power: 'power', script: 'code', request: 'link', only: 'ask', repeat: 'restart', keys: 'keys', sequence: 'keys', hold: 'keys' };
export const actionIcon = id => id.startsWith('run:') ? 'mine' : ACTION_ICONS[id] || 'sound';
/** The entry of blockList, or the own action, that a step is. */
export const blockOf = step => FAMILIES[step.do] ? step.do : actionOf(step).id;
/** A new step for an entry of blockList. */
export const stepOf = id => stepFor(kindsOf(id)[0]?.[0] || id);

export const MODIFIERS = ['Ctrl', 'Shift', 'Alt', 'Win'];
/** Keys for signs, what is on them depends on the keyboard, see Hotkey.Signs. */
const SIGNS = { 186: 'Oem1', 187: 'Oemplus', 188: 'Oemcomma', 189: 'OemMinus', 190: 'OemPeriod', 191: 'Oem2', 192: 'Oem3', 219: 'Oem4', 220: 'Oem5', 221: 'Oem6', 222: 'Oem7', 223: 'Oem8', 226: 'Oem102' };
/** Name of a pressed key as the app expects it, or an empty text for Ctrl and the like alone. */
export function shortcut(e, held = []) {
  const fixed = { ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Backspace: 'Back', PageUp: 'PageUp', PageDown: 'PageDown', NumpadAdd: 'Add', NumpadSubtract: 'Subtract', NumpadMultiply: 'Multiply', NumpadDivide: 'Divide', NumpadDecimal: 'Decimal', NumpadEnter: 'Enter', AudioVolumeMute: 'VolumeMute', AudioVolumeUp: 'VolumeUp', AudioVolumeDown: 'VolumeDown', MediaTrackNext: 'MediaNextTrack', MediaTrackPrevious: 'MediaPreviousTrack', MediaPlayPause: 'MediaPlayPause', MediaStop: 'MediaStop', ScrollLock: 'Scroll', ContextMenu: 'Apps', CapsLock: 'CapsLock', NumLock: 'NumLock' };
  // The letter comes from e.key, because Y and Z sit in other places on a German keyboard.
  const name = /^Key/.test(e.code) && /^[a-z]$/i.test(e.key) ? e.key.toUpperCase() : /^(Key|Digit)/.test(e.code) ? e.code.slice(-1) : /^Numpad\d/.test(e.code) ? e.code.replace('Numpad', 'NumPad') : fixed[e.code] || (/^(F\d+|Space|Enter|Tab|Escape|Home|End|Insert|Delete|Pause|PrintScreen)$/.test(e.code) ? e.code : SIGNS[e.keyCode] || '');
  return name && [...MODIFIERS.filter(m => held.includes(m) || e[{ Ctrl: 'ctrlKey', Shift: 'shiftKey', Alt: 'altKey', Win: 'metaKey' }[m]]), name].join('+');
}
