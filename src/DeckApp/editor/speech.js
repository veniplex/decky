// Talking instead of typing: records what the user says, the app has it written down by the provider chosen in the settings, see Speech.cs.
// In voice mode Decky answers with a voice. The microphone is only on while the user sees it: after a click on it, and in voice mode.
import { t, language } from './texts.js';
import { S, h, set, render, sideDoc, call, toast, cx, icon, iconButton, button, setting } from './core.js';

export const speechReady = () => !!(S.config.settings.speechProvider && S.config.settings.speechModel);
/** Voice mode needs somebody who writes down what is said and a voice for the answer. */
export const canTalk = () => speechReady() && ((S.config.settings.speechVoice || '').startsWith('openai:') || !!voiceOf());

// ---- Which microphone. Kept by the page, because the names the browser gives them only count on this PC.

const KEPT = 'deck.mic';
const chosenMic = () => { try { return JSON.parse(localStorage.getItem(KEPT)) || {}; } catch { return {}; } };
async function loadMics() {
  const list = async () => (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput' && !['default', 'communications'].includes(d.deviceId));
  try {
    let found = await list();
    if (!found.length || found.some(d => !d.label)) { (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks().forEach(track => track.stop()); found = await list(); } // the names are only told after the microphone was used once
    S.mics = found.map(d => ({ id: d.deviceId, name: d.label }));
    render();
  } catch (e) { toast(problemOf(e)); }
}
/** The small arrow next to the microphone with the list of all of them. */
export function micPick() {
  const { id = '', name } = chosenMic(), all = S.mics || (id ? [{ id, name }] : []);
  return h('span', { class: 'micpick', key: 'pick', 'data-tip': name ? t`Mikrofon: ${name}` : t('Mikrofon auswählen') }, icon('down'),
    h('select', { value: id, 'aria-label': t('Mikrofon auswählen'), onMouseDown: loadMics, onKeyDown: e => { if (['Enter', ' ', 'ArrowDown'].includes(e.key)) loadMics(); }, onChange: e => { const mic = (S.mics || []).find(m => m.id === e.target.value); if (mic) localStorage.setItem(KEPT, JSON.stringify(mic)); else localStorage.removeItem(KEPT); render(); } },
      h('option', { value: '' }, t('Standardmikrofon von Windows')), all.map(m => h('option', { value: m.id, key: m.id }, m.name)), id && !all.some(m => m.id === id) && h('option', { value: id }, t`${name} (nicht da)`)));
}

// ---- Listening

const RATE = 24000, PIECE = 50; // ms of sound in one piece, see mic.js
/** Finds out from the loudness of every piece when somebody begins to speak and when they stop. Microphones differ a lot and raise the noise of the room
 *  in a pause by themselves, so nothing is compared with a fixed loudness but with the quietest moment of the last seconds and the loudest of what was said.
 *  pause is how long it has to be quiet, loud that Decky speaks, which the microphone may hear a little. Gives 'begin', 'end' or nothing. */
export function listener() {
  const recent = [];
  let row = [], on = false, quiet = 0, peak = 0, length = 0;
  return (level, pause, loud) => {
    if (level > 0.00005) recent.push(level); // nothing at all only means that the microphone still starts
    if (recent.length > 50) recent.shift();
    const room = recent.length ? Math.min(...recent) : 0, speaks = level > Math.max(loud ? 0.006 : 0.002, room * (loud ? 3.5 : 2.5), on ? peak * 0.2 : 0);
    if (!on) {
      row = [...row.slice(-5), speaks];
      if (recent.length < 4 || row.filter(Boolean).length < 4) return;
      [on, quiet, peak, length] = [true, 0, level, 0];
      return 'begin';
    }
    length += PIECE;
    if (speaks) { quiet = 0; peak = Math.max(level, peak * 0.98); } else quiet += PIECE;
    if (quiet < pause && length < 60000) return;
    [on, row] = [false, []];
    return 'end';
  };
}
/** Opens the microphone. take gets every piece, until the function this gives is called. */
async function openMic(take) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { ...(chosenMic().id && { deviceId: { ideal: chosenMic().id } }), echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  const context = new AudioContext({ sampleRate: RATE });
  try {
    await context.audioWorklet.addModule('mic.js');
    const node = new AudioWorkletNode(context, 'mic', { numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' });
    node.port.onmessage = ({ data }) => take(data.piece, data.level);
    context.createMediaStreamSource(stream).connect(node);
  } catch (e) { stream.getTracks().forEach(track => track.stop()); context.close(); throw e; }
  let open = true;
  return () => { if (!open) return; open = false; stream.getTracks().forEach(track => track.stop()); context.close(); };
}
function base64(bytes) {
  let text = '';
  for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(text);
}
const bytesOf = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));
const soundOf = piece => base64(new Uint8Array(piece.buffer));
/** The pieces as a WAV file in base64, which every provider takes. */
function toWav(pieces) {
  const size = pieces.length * 2400, bytes = new Uint8Array(44 + size), view = new DataView(bytes.buffer), word = (at, text) => [...text].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  word(0, 'RIFF'); view.setUint32(4, 36 + size, true); word(8, 'WAVEfmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, RATE, true); view.setUint32(28, RATE * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true); word(36, 'data'); view.setUint32(40, size, true);
  pieces.forEach((piece, i) => bytes.set(new Uint8Array(piece.buffer), 44 + i * 2400));
  return base64(bytes);
}
/** Shows how loud it is, without drawing the page again. */
const levels = [];
function showLevel(level) {
  levels.push(Math.min(1, level * 7));
  if (levels.length > 48) levels.shift();
  const doc = sideDoc();
  if (!doc) return;
  doc.querySelector('.mics .mic.on')?.style.setProperty('--level', Math.min(1, Math.sqrt(Math.max(0, level - 0.002) * 7)).toFixed(2)); // the root, so a quiet voice is seen too
  doc.querySelectorAll('.wave i').forEach((bar, i, all) => { bar.style.height = `${3 + Math.round((levels[levels.length - all.length + i] || 0) * (all.length > 30 ? 25 : 17))}px`; });
}
const problemOf = e => e.name === 'NotAllowedError' ? t('Windows lässt die App nicht ans Mikrofon. Erlaub es in den Windows-Einstellungen unter Datenschutz, Mikrofon.')
  : e.name === 'NotFoundError' ? t('Es ist kein Mikrofon da.') : e.name === 'NotReadableError' ? t('Das Mikrofon lässt sich gerade nicht benutzen, vielleicht hat es ein anderes Programm.') : e.message;

// ---- Writing down what is said. In voice mode OpenAI does it while the user speaks, otherwise the chosen model gets every turn as a recording once it is over.

let ears = null, mouth = null; // what hears the lines of the app, see Live.cs
export const heardLive = message => ears?.hear(message);
export const voiceLive = message => mouth?.hear(message);

/** Writes down one turn after the other. show is called with the turn whenever there is more of its text. The lines have to be open.
 *  canLive: the turns may go over the live line, which writes faster but costs about four times what the chosen model does. */
function writer(show, canLive = true) {
  const turns = [];
  let live = canLive && S.config.settings.speechProvider === 'openai' && S.config.settings.speechLive !== 'same';
  const mine = {
    get live() { return live; },
    begin(pieces) {
      const turn = { pieces: [...pieces], text: '' };
      turns.push(turn);
      if (live) pieces.forEach(piece => call('liveSound', { text: soundOf(piece) }));
      return turn;
    },
    add(turn, piece) { turn.pieces.push(piece); if (live) call('liveSound', { text: soundOf(piece) }); },
    /** Gives the whole text of a turn that is over. */
    async end(turn) {
      if (live) {
        call('liveEnd');
        const text = await new Promise(done => { turn.done = done; if (turn.final) done(turn.text); setTimeout(() => done(turn.text || undefined), 4000); });
        if (text !== undefined) return text;
      }
      const { text, error } = await call('speech', { text: toWav(turn.pieces) });
      if (error) throw new Error(error);
      return text;
    },
    hear({ turn: number, text, final, failed, closed }) {
      if (closed) { live = false; turns.forEach(turn => turn.done?.()); return; }
      const turn = turns[number - 1];
      if (!turn) return;
      if (failed) { turn.done?.(); return; }
      turn.text = text.trim();
      if (final) { turn.final = true; turn.done?.(turn.text); }
      show(turn);
    },
    close() { if (ears === mine) ears = null; },
  };
  return ears = mine;
}

// ---- The microphone in the text box. The box stays as it is: what is said goes in at the cursor after every pause, written down by the chosen model.

let drop = null; // what ends it
/** Shows a text word by word, quickly, also a long one. The user can go on at once: hurry shows the rest. */
async function typed(text, take) {
  const words = text.match(/\S+\s*/g) || [], step = Math.ceil(words.length / 30), rest = matchMedia('(prefers-reduced-motion: reduce)').matches ? [] : words;
  let over = false;
  const all = hurry = () => { if (!over) { over = true; take(text); } };
  for (let i = step; i < rest.length && !over; i += step) { take(words.slice(0, i).join('').trimEnd()); await new Promise(done => setTimeout(done, 30)); }
  all();
}
export let hurry = () => {};
/** How long it has to be quiet until a recording is sent. The longer somebody talks without a break, the shorter a gap is enough, so the text does not wait for the end. */
const gap = turn => { const long = (turn?.pieces.length || 0) * PIECE; return long < 6000 ? 700 : long < 15000 ? 350 : 150; };
/** Writes down what is said. take gets the text of a turn again whenever more of it is shown, over is called when it is off and all is written. */
export async function dictate(take, over) {
  if (!speechReady() || S.voice) return;
  if (S.mic) return dropMic(); // the button ends it too
  mouth?.close(); levels.length = 0;
  const mine = S.mic = {}, on = () => S.mic === mine, hear = listener(), writes = writer(() => {}, false), before = [];
  let close = null, turn = null, quiet = Date.now(), done = Promise.resolve();
  const ended = now => { // the texts go in in the order they were said
    const text = writes.end(now).catch(e => { toast(problemOf(e)); });
    done = done.then(async () => { const said = await text; if (said) await typed(said, part => take(part, now)); });
  };
  drop = () => { close?.(); if (turn) ended(turn); turn = null; writes.close(); done.then(over); };
  render();
  try {
    close = await openMic((piece, level) => {
      if (!on()) return;
      showLevel(level);
      const what = hear(level, gap(turn));
      if (turn) { writes.add(turn, piece); if (what === 'end') { const now = turn; turn = null; ended(now); } return; }
      before.push(piece);
      if (before.length > 12) before.shift();
      if (what === 'begin') { turn = writes.begin(before); before.length = 0; quiet = Date.now(); }
      else if (Date.now() - quiet > 60000) dropMic();
    });
    if (!on()) close();
  } catch (e) { close?.(); if (on()) { dropMic(); toast(problemOf(e)); } }
}
export function dropMic() { if (!S.mic) return; S.mic = null; drop?.(); drop = null; render(); }
const waves = count => h('span', { class: 'wave', 'aria-hidden': 'true' }, Array.from({ length: count }, (_, i) => h('i', { key: i })));

// ---- The voice of Decky

const OPENAI = ['alloy', 'ash', 'ballad', 'cedar', 'coral', 'echo', 'marin', 'sage', 'shimmer', 'verse'];
const NO_VOICE = t('Windows hat noch keine Stimme für deine Sprache. Du kannst sie in den Windows-Einstellungen unter Spracherkennung kostenlos hinzufügen.');
const windowsVoices = () => speechSynthesis.getVoices().filter(v => v.localService);
/** The language the user talks in. */
const spoken = () => S.config.settings.speechLanguage || language;
const speaks = voice => voice.lang.toLowerCase().replace('_', '-').startsWith({ no: 'nb' }[spoken()] || spoken());
/** A voice of Windows speaks only its own language, so it is chosen anew. */
export const chooseLanguage = id => setting(x => { x.speechLanguage = id || undefined; if (x.speechVoice?.startsWith('win:')) x.speechVoice = undefined; });
const SAMPLE = 'Hallo, ich bin Decky! So klinge ich.';
const sample = async () => spoken() === language ? t('Hallo, ich bin Decky! So klinge ich.') : spoken() === 'de' ? SAMPLE : (await import(`./languages/${spoken()}.json`, { with: { type: 'json' } })).default[SAMPLE] || SAMPLE;
speechSynthesis.addEventListener?.('voiceschanged', () => { if (S.config) render(); });
/** The voice of Windows that is chosen, or the first one for the language. */
const voiceOf = () => { const all = windowsVoices(), voice = S.config.settings.speechVoice; return all.find(v => 'win:' + v.name === voice) || all.find(speaks); };
const openAiVoice = () => { const voice = S.config.settings.speechVoice || ''; return voice.startsWith('openai:') ? voice.slice(7) : ''; };
/** A tts model reads every sentence as a whole, without the live line. */
const reads = () => /tts/i.test(S.config.settings.speechMouth || ''), lineVoice = () => reads() ? '' : openAiVoice();
/** How fast Decky speaks. 1 is how the voice speaks by itself, the app has the same standard in Live.cs. */
const speedOf = () => S.config.settings.speechSpeed || 1.2;
const words = text => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Cuts the first whole sentence off a text that is still being written, or gives nothing yet. Very short ones go together with the next. */
export function sentenceOf(text) {
  for (const found of text.matchAll(/[.!?…:]["“”»)]*\s|\n/g)) { const end = found.index + found[0].length; if (end >= 18) return text.slice(0, end); }
}
const clean = text => text.replace(/[*_`#]/g, '').trimStart(), REAL = /[\p{L}\p{N}]/u;
const count = text => text.split(/\s+/).filter(word => REAL.test(word)).length;
/** The text of an answer while it is read aloud: what was not said yet is pale. */
export function readAlong(text) {
  const said = S.voice?.reads?.(text);
  if (said === undefined || said === null) return text;
  let n = 0;
  return text.split(/(\s+)/).filter(Boolean).map(word => /^\s/.test(word) ? word : h('span', { class: cx('word', (REAL.test(word) ? n++ : n) < said && 'on') }, word));
}
/** Reads aloud, sentence by sentence while the text still grows. changed is called when it begins and when it is silent again, moved when a word more was said. */
function speaker(changed, moved) {
  const voice = openAiVoice(), chosen = voice ? null : voiceOf(), playing = new Set(), speed = speedOf();
  if (!voice && !chosen) throw new Error(NO_VOICE);
  const context = voice ? new AudioContext({ sampleRate: RATE }) : null, time = () => context ? context.currentTime : 0;
  if (context) { const still = new ConstantSourceNode(context, { offset: 0.0001 }); still.connect(context.destination); still.start(); } // headphones that fall asleep in a silence would swallow the first words
  let lines = [], queue = [], busy = null; // the sentences of the answer, those that wait for their sound, and the one whose sound is being made
  let number = 0, group = 0, until = 0, last = '', at = 0, whole = true, told = '', was = false, since = 0, silent = 0, shown = 0, slow = reads();
  const isOver = line => line.over || line.done && time() >= line.start + line.length;
  /** How many words of the answer were said. */
  const said = () => {
    let n = 0;
    for (const line of lines) {
      if (line.group !== group) continue;
      if (isOver(line)) { n = line.base + count(line.text); continue; }
      if (line.start === null) break;
      const part = context ? (time() - line.start) / (line.done ? line.length : Math.max(line.length, line.text.length * 0.07 / speed)) * line.text.length : line.char;
      return part <= 0 ? n : line.base + count(line.text.slice(0, Math.ceil(part) + 1));
    }
    return n;
  };
  const check = () => {
    const now = !!busy || queue.length > 0 || lines.some(line => !isOver(line));
    if (now !== was) { was = now; if (now) since = Date.now(); else silent = Date.now(); changed(now); }
    if (busy) consider();
    const n = said();
    if (n !== shown) { shown = n; moved?.(); }
  };
  const timer = setInterval(check, 60);
  const play = (line, buffer) => {
    const source = context.createBufferSource();
    source.buffer = buffer; source.connect(context.destination); playing.add(source); source.onended = () => playing.delete(source);
    until = Math.max(until, time() + 0.08); line.start ??= until; source.start(until); until += buffer.duration; line.length += buffer.duration;
  };
  const release = line => { line.live = true; line.held.forEach(buffer => play(line, buffer)); line.held = []; };
  /** The voice sometimes leaves words out. So a sentence only begins at once when it is its turn and its first words are right, otherwise there is time to wait for all of it. */
  const consider = () => {
    if (busy.live || !busy.held.length || until - time() > 0.25) return;
    const want = words(busy.text).split(' ').slice(0, 3), got = words(busy.heard).split(' ');
    if (want.every((word, i) => got[i] === word)) release(busy);
  };
  const share = line => { const got = new Set(words(line.heard).split(' ')), want = words(line.text).split(' ').filter(word => !/\d/.test(word)); return !got.has('') && want.length ? want.filter(word => got.has(word)).length / want.length : 1; };
  const order = line => { Object.assign(line, { id: ++number, held: [], heard: '' }); call('liveSay', { number: line.id, text: line.text }); };
  const finish = line => { if (!line.live) release(line); line.done = true; if (line.start === null) line.over = true; if (busy === line) busy = null; pump(); check(); };
  const fetchWhole = async line => {
    try {
      const { audio, error } = await call('say', { text: line.text, key: voice });
      if (busy !== line) return;
      if (error) throw new Error(error);
      const buffer = await context.decodeAudioData(bytesOf(audio).buffer);
      if (busy === line) { line.held = [buffer]; finish(line); }
    } catch (e) { mine.hush(); toast(e.message); }
  };
  const pump = () => { if (busy || !queue.length) return; busy = queue.shift(); if (slow) fetchWhole(busy); else order(busy); };
  const say = (text, base) => {
    if (!words(text)) return;
    const line = { text: text.trim(), base, group, start: null, length: 0, char: 0, tries: 0, held: [], heard: '' };
    told += ' ' + text; lines.push(line);
    if (voice) { queue.push(line); pump(); return check(); }
    const utterance = new SpeechSynthesisUtterance(line.text);
    [utterance.voice, utterance.lang, utterance.rate] = [chosen, chosen.lang, speed];
    utterance.onstart = () => { line.start = 0; };
    utterance.onboundary = e => { line.start = 0; line.char = e.charIndex + 1; };
    utterance.onend = utterance.onerror = () => { line.over = true; check(); };
    speechSynthesis.speak(utterance); check();
  };
  const mine = {
    get active() { return was; },
    /** Decky only just began. The microphone needs a moment until it no longer hears the speakers. */
    get early() { return was && Date.now() - since < 1500; },
    /** Whether these words are only what the microphone hears of Decky. The last one may still be cut off, unless it is the end. */
    echoes(text, end) {
      if (!was && Date.now() - silent > 2500) return false;
      const all = ` ${words(told)} `, heard = words(text).split(' '), has = list => all.includes(` ${list.join(' ')} `);
      if (has(heard) || !end && all.includes(` ${heard.join(' ')}`)) return true;
      const enough = Math.ceil(heard.length * 0.75); // one word or two may be misheard
      return enough >= 4 && heard.some((_, i) => i + enough <= heard.length && has(heard.slice(i, i + enough)));
    },
    /** text is all there is so far. A text that does not go on from the one before is a new one. */
    feed(text, end) {
      text = clean(text);
      if (!text.startsWith(last.trimEnd())) { say(last.slice(at), count(last.slice(0, at))); at = 0; group++; }
      last = text; whole = !!end;
      const next = part => { say(part, count(text.slice(0, at))); at += part.length; };
      for (let part; (part = sentenceOf(text.slice(at)));) next(part);
      if (end) next(text.slice(at));
    },
    /** How many words of this text were said already, or nothing when it is not being read. */
    reads(text) { return last && (!whole || was) && clean(text).startsWith(last.trimEnd()) ? said() : null; },
    fresh() { told = last = ''; at = 0; lines = lines.filter(line => !isOver(line)); group++; },
    hush() {
      last = ''; at = until = 0; whole = true; lines = []; queue = []; busy = null;
      if (voice) { playing.forEach(source => source.stop()); playing.clear(); call('liveHush'); } else speechSynthesis.cancel();
      check();
    },
    hear({ sentence, audio, text, done, failed, closed }) {
      if (closed) { slow = true; if (busy?.live) finish(busy); else if (busy) { busy.held = []; fetchWhole(busy); } return; }
      const line = busy;
      if (!line || sentence !== line.id) return;
      if (text) line.heard += text;
      if (audio) {
        const sound = new Int16Array(bytesOf(audio).buffer), buffer = context.createBuffer(1, sound.length, RATE);
        buffer.copyToChannel(Float32Array.from(sound, v => v / 32768), 0);
        if (line.live) play(line, buffer); else line.held.push(buffer);
      }
      if (!done) return consider();
      const right = failed ? 0 : share(line);
      if (right < 0.8) {
        call('liveMissed', { number: Math.round(right * 100) });
        if (!line.live && line.tries++ < 2) return order(line);
        if (failed) toast(t('Die Stimme ließ sich nicht abspielen.'));
      }
      finish(line);
    },
    close() { if (was) mine.hush(); clearInterval(timer); if (mouth === mine) mouth = null; context?.close(); },
  };
  return mouth = mine;
}
async function tryVoice() {
  if (S.voice || S.mic) return;
  mouth?.close();
  try {
    const text = await sample(), talks = speaker(on => { if (!on) setTimeout(() => { if (mouth === talks && !talks.active) { talks.close(); call('liveClose'); } }, 200); });
    call('liveOpen', { on: false, key: lineVoice() });
    talks.feed(text, true);
  } catch (e) { toast(e.message); }
}

// ---- Voice mode. The microphone stays on all the time: a pause sends what was said, and speaking again interrupts Decky, whatever it does.
// S.voice is { hears, writes, asks, speaks, muted, text }, where text is what was understood so far of what the user says now.

/** ask sends a wish and gives what Decky answers, or nothing when it failed. cut stops it, and gives whether there was already a part of the answer. */
export async function talkTo(ask, cut) {
  if (!canTalk() || S.voice) return;
  dropMic(); mouth?.close(); levels.length = 0;
  const mine = S.voice = { text: '' }, on = () => S.voice === mine, show = part => { Object.assign(mine, part); if (on()) render(); }, hear = listener(), before = [];
  let close = null, talks = null, turn = null, asked = 0, wish = '', held = [], quiet = Date.now();
  const join = list => list.filter(Boolean).join(' ');
  const locked = () => !!S.thinking && !!sideDoc()?.querySelector('.offer pre'); // a question about files and programs needs a click
  /** It is really the user who speaks, so Decky listens. */
  const sure = now => {
    if (now.sure) return;
    now.sure = true;
    if (talks.active) talks.hush();
    if (mine.asks) { asked++; mine.asks = false; if (!cut()) held.unshift(wish); }
    show({ hears: now === turn });
  };
  const writes = writer(now => {
    if (!on() || now.over || !words(now.text)) return;
    if (!now.sure && !talks.echoes(now.text) && !locked() && (!talks.early || words(now.text).includes(' '))) sure(now);
    if (now.sure) show({ text: join([...held, now.text]) });
  });
  const send = async () => {
    wish = join(held); held = [];
    const number = ++asked;
    talks.fresh(); show({ asks: true, hears: false, text: '' });
    const answer = await ask(wish, true);
    if (!on() || number !== asked) return;
    show({ asks: false }); quiet = Date.now();
    if (answer === undefined) return endTalk();
    talks.feed(answer, true);
  };
  const ended = async now => {
    show({ hears: false, writes: true });
    let text = '';
    try { text = await writes.end(now); } catch (e) { if (on()) { toast(problemOf(e)); endTalk(); } return; }
    if (!on()) return;
    now.over = true; mine.writes = false; quiet = Date.now();
    if (words(text) && !talks.echoes(text, true) && !locked()) { sure(now); held.push(text); }
    if (turn) return show({ text: join(held) }); // the user already goes on
    if (held.length) return send();
    show({ text: '' });
  };
  endTalk.now = () => { close?.(); writes.close(); talks?.close(); call('liveClose'); };
  mine.hush = () => talks.hush();
  /** No sound goes out while it is muted. What was said up to then counts as said, Decky goes on talking. */
  mine.mute = muted => {
    show({ muted }); before.length = 0;
    if (muted && turn) { const now = turn; turn = null; ended(now); }
  };
  mine.reads = text => talks?.reads(text);
  mine.heard = text => { if (mine.asks) talks.feed(text); };
  try {
    talks = speaker(speaks => { quiet = Date.now(); show({ speaks }); }, render);
    render();
    call('liveOpen', { on: writes.live, key: lineVoice() });
    close = await openMic((piece, level) => {
      if (!on()) return;
      if (mine.muted) { showLevel(0); hear(0, 1000); return; } // the listener hears the silence, so it is ready again
      showLevel(level);
      const what = hear(level, !writes.live ? 1000 : /[.!?…]["“”)]*$/.test(turn?.text || '') ? 700 : 1100, talks.active);
      if (turn) {
        writes.add(turn, piece);
        if (!writes.live && !turn.sure && turn.pieces.length > 20 && !locked()) sure(turn); // nobody tells the words yet, so half a second of speaking counts
        if (what === 'end') { const now = turn; turn = null; ended(now); }
        return;
      }
      before.push(piece);
      if (before.length > 12) before.shift();
      if (what === 'begin') { turn = writes.begin(before); before.length = 0; if (!talks.active && !mine.asks) show({ hears: true }); }
      else if (!mine.asks && !mine.speaks && !mine.writes && Date.now() - quiet > 60000) { toast(t('Ich habe eine Weile nichts gehört, deshalb ist das Mikrofon jetzt aus.'), true); endTalk(); }
    });
    if (!on()) close();
  } catch (e) { if (on()) { toast(problemOf(e)); endTalk(); } }
}
export function endTalk() { if (!S.voice) return; S.voice = null; endTalk.now?.(); endTalk.now = null; render(); }
/** Takes the place of the text box in voice mode: the conversation itself is in the chat. */
export function voicePanel(stop) {
  const { asks, muted, mute } = S.voice;
  return h('div', { class: 'say talking', key: 'say' }, iconButton(muted ? 'micoff' : 'mic', muted ? t('Mikrofon wieder an') : t('Mikrofon stumm'), () => mute(!muted), cx('x', muted && 'muted'), { key: 'mute', 'aria-pressed': String(!!muted) }),
    h('div', { class: 'micbar', role: 'status', 'aria-label': muted ? t('Stumm') : t('Ich höre zu …'), key: 'bar' }, waves(36)),
    iconButton('close', t('Beenden'), () => { if (asks) stop(); endTalk(); }, 'round main', { key: 'end' }));
}
/** Nothing listens or talks once the chat is out of sight. */
export function checkTalk() { if (S.voice && !sideDoc()?.querySelector('.talking')) endTalk(); if (S.mic && !sideDoc()?.querySelector('.mic.on')) dropMic(); }
/** Ends both, for a window that closes. */
export const quiet = () => { endTalk(); dropMic(); };

// ---- Settings

/** The list of voices, and a button to hear the chosen one. */
export function voiceField(openAi) {
  const voice = S.config.settings.speechVoice || '', mine = windowsVoices().filter(speaks), rest = windowsVoices().filter(v => !speaks(v)), entry = v => h('option', { value: 'win:' + v.name }, v.name.replace(/^Microsoft /, ''));
  return [h('div', { class: 'field', key: 'voice' }, t('Stimme von Decky'), h('div', { class: 'pickrow' },
    h('select', { value: voice, 'aria-label': t('Stimme von Decky'), onChange: e => { const v = e.target.value; setting(x => { x.speechVoice = v || undefined; }); } }, h('option', { value: '' }, t('Die von Windows')),
      [...mine, ...rest].length > 0 && h('optgroup', { label: t('Windows, kostenlos') }, [...mine, ...rest].map(entry)), (openAi || voice.startsWith('openai:')) && h('optgroup', { label: t('OpenAI, mit deinem Schlüssel') }, OPENAI.map(v => h('option', { value: 'openai:' + v }, v[0].toUpperCase() + v.slice(1))))),
    iconButton('play', t('Anhören'), tryVoice, 'round small')),
    !voice && !mine.length && [h('p', { class: 'quiet small', key: 'none' }, NO_VOICE, ' ', t('Bis dahin fehlt der Sprachmodus im Chat.')), button(t('Windows-Einstellungen öffnen'), () => call('voices'), 'wide', { key: 'open' })]),
    h('label', { class: 'field', key: 'speed' }, t('Sprechtempo'), h('select', { value: String(speedOf()), onChange: e => { const speed = +e.target.value; setting(x => { x.speechSpeed = speed; }); } },
      [[0.85, t('Langsam')], [1, t('Normal')], [1.2, t('Zügig')], [1.35, t('Schnell')], [1.5, t('Sehr schnell')]].map(([speed, name]) => h('option', { value: String(speed) }, name))))];
}
