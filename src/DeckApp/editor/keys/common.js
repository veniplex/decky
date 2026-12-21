// ---- What all buddies share: when they do what, how they change from one thing to the next, and how they react to each other and to the keys.
// The file of a buddy has its options, its colors (mine) and its body (monster). Library.cs puts both together.

const sin = Math.sin, cos = Math.cos, abs = Math.abs, PI = Math.PI, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), wave = (t, speed, size = 1) => sin(t * speed) * size;
const near = (a, b, share) => a + (b - a) * share, ease = v => { const x = clamp(v, 0, 1); return x * x * (3 - 2 * x); };
const alpha = v => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, '0'), some = list => list[Math.floor(Math.random() * list.length)];
const INK = '#1F2A44';

/** Seconds something has to last before the buddy joins in, so that it does not change its mind all the time. */
const PATIENCE = 3;
/** Seconds one thing takes to turn into the next, and after how long it does the same thing in another way. */
const CHANGE = 1.8, VARIETY = 300;
/** So many presses in so many seconds are too much: it leaves in a rage and stays away for about GONE seconds. */
const ENOUGH = 10, WITHIN = 14, GONE = 60;

let opts = {}, afraid = false, mood = '', version = 0, want = '', wantSince = 0, change = null, quiet = 99, act = null, pokes = [], now = 0;
let blink = 2, look = 0, lookTo = 0, nextLook = 1, idea = 0, nextIdea = 15, hello = 2.5, load = 0, fizz = 0, jolt = 0;
let teased = [], gone = 0, dent = 0, hit = -9, bag = [], bagOf = null, lastTouch = '';
let later = [], turnTo = null, nextFun = -1, flagged = null, flaggedSince = 0, watched = '', alarmed = false, nextCheck = 0;
const warned = new Map(); // when it last warned of a sensor

// ---- What to do

/** The situations are in the settings under "Situationen", where you can change them or add own ones. */
function wanted(t, pc) {
  const plays = quiet < 10, working = ['work', 'code', 'write', 'read'].some(kind => pc.is(kind));
  if (opts.rest && (pc.is('asleep') || pc.is('away') && !plays)) return 'sleep';
  if (opts.lock && pc.is('locked')) return 'locked';
  if (flagged) return 'alarm';
  if (opts.game && pc.is('game')) return 'game';
  if (opts.video && pc.is('video') && plays) return 'video';
  if (day?.feast && day.now) return day.kind; // in the first minutes of every hour even during work
  if (opts.music && pc.is('music') && plays) return 'music';
  if (opts.rest && pc.is('break') && !plays) return 'rest';
  if (opts.chat && (pc.is('chat') || pc.talking && pc.idle > 30)) return 'chat';
  if (opts.work && pc.is('create')) return 'create';
  if (opts.work && working) return 'work';
  if (opts.music && plays && pc.open.includes('music')) return 'music';
  return day?.feast ? day.kind : 'stand';
}
/** Special days: what it wears, from when to when, and on which of these days it celebrates as well. */
const DAYS = { birthday: { hat: 'party' }, newyear: { hat: 'party', from: 1231, to: 101, feast: [1231, 101] }, xmas: { hat: 'santa', from: 1201, to: 1226, feast: [1224, 1225, 1226] }, halloween: { hat: 'witch', from: 1024, to: 1031, feast: [1031] } };
let day = null, nextDay = 0;
function special(t) {
  if (t < nextDay) return;
  const d = new Date(), today = (d.getMonth() + 1) * 100 + d.getDate(), leap = new Date(d.getFullYear(), 1, 29).getMonth() === 1;
  nextDay = t + 20;
  const born = Number(user.birthday.slice(-5).replace('-', '')), mine = born === 229 && !leap ? 228 : born;
  const is = (kind, x) => opts.days && opts['days_' + kind] && (kind === 'birthday' ? today === mine : x.from > x.to ? today >= x.from || today <= x.to : today >= x.from && today <= x.to);
  const [kind, x] = Object.entries(DAYS).find(([kind, x]) => is(kind, x)) || [];
  day = kind ? { kind, hat: x.hat, feast: !x.feast || x.feast.includes(today), now: d.getMinutes() < 5 } : null;
}
/** Which way of doing it: buddies on one page count on, so each has another one, and all go on to the next after a while. The picture in the catalog always shows the first. */
function pick(kind) {
  const place = me.friends.filter(f => f.key < me.key).length, turn = Math.floor(Date.now() / 1000 / VARIETY);
  return !me.key ? 0 : (turn + place + kind.length) % SCENES[kind].length;
}
/** Measured values above their limit in the options. It asks for help for a while, then now and then again. */
function watch(t) {
  if (t < nextCheck && watched === opts.alarm_limits && alarmed === opts.alarm) return;
  [nextCheck, watched, alarmed] = [t + 1, opts.alarm_limits, opts.alarm];
  const high = opts.alarm ? exceeded(opts.alarm_limits) : [], same = flagged && high.find(x => x.id === flagged.id);
  if (same) flagged = same; // its value goes on
  if (flagged && (t - flaggedSince > 15 || !same && t - flaggedSince > 5)) flagged = null;
  for (const [id, at] of warned) if (t - at > 35 && !high.some(x => x.id === id)) warned.delete(id);
  const next = !flagged && high.find(x => !(t - warned.get(x.id) < 75));
  if (next) { flagged = next; flaggedSince = t; warned.set(next.id, t); }
}
function decide(t, pc) {
  watch(t);
  special(t);
  const next = wanted(t, pc);
  if (next !== want) { want = next; wantSince = t; }
  if (!mood) { mood = want; version = pick(mood); return; }
  if (change) return;
  const hurry = want === 'locked' || want === 'sleep' || want === 'alarm', way = pick(mood);
  if (want !== mood ? t - wantSince < (hurry ? 0.5 : PATIENCE) : way === version || mood === 'alarm') return;
  change = { from: t, mood, version };
  if (want !== mood && (mood === 'locked' || mood === 'sleep') && want !== 'locked' && want !== 'sleep') hello = 2.5 + CHANGE;
  version = want === mood ? way : pick(want);
  mood = want;
}

// ---- What it does when pressed, and the others on the page. tell() reaches listen() in all of them.

const LENGTH = { click: 1.5, flip: 1.5, rainbow: 2.6, wink: 1.8, stretch: 1.9, roll: 2.2, pancake: 2, puff: 2.2, melt: 2.4, split: 2.8, fizz: 2.4, splash: 2.8, dive: 2.8, doodle: 2.8, tickle: 1.6, dizzy: 3.2, hey: 1.5, turnover: 2.2, rage: 4.2, back: 3 };
const start = (kind, length = LENGTH[kind] || 1.8, more) => { if (!gone && act?.kind !== 'rage') act = { kind, from: now, length, ...more }; }, after = (seconds, run) => later.push([now + seconds, run]);
const lookAt = (f, seconds = 2.5) => { turnTo = { x: clamp(f.dx, -1, 1), y: clamp(f.dy, -1, 1), until: now + seconds }; };
const beside = () => me.friends.filter(f => abs(f.dx) < 2 && abs(f.dy) < 2), away = () => mood === 'sleep' || mood === 'locked';
const ANSWER = { heart: 'aww', kiss: 'aww', giggle: 'giggle', spin: 'cheer', squash: 'giggle', boo: 'fright', melt: 'worry', dizzy: 'worry', cheer: 'cheer', wake: 'wave', tickle: 'giggle',
  click: 'hop', flip: 'cheer', rainbow: 'cheer', wink: 'giggle', stretch: 'fright', roll: 'spin', pancake: 'giggle', puff: 'fright', split: 'fright', fizz: 'giggle', jiggle: 'giggle', splash: 'fright', dive: 'worry', doodle: 'aww', rage: 'fright', back: 'wave' };

/** While it is busy it only does small things. Otherwise each buddy has its own ones, see TOUCH in its file. */
const BUSY = { game: ['hey', 'cheer', 'giggle'], video: ['hey', 'heart', 'giggle'], work: ['hey', 'heart', 'giggle'], alarm: ['worry'], sleep: ['wake', 'turnover'], locked: ['rattle'] };
/** One after the other in a random order, so nothing comes twice in a row. */
function nextTouch(list) {
  if (bagOf !== list || !bag.length) {
    [bagOf, bag] = [list, list.map(x => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1])];
    if (bag.length > 1 && bag[0] === lastTouch) bag.push(bag.shift());
  }
  return lastTouch = bag.shift();
}
/** Every press dents it at once. The third quick one tickles, the fifth makes it dizzy. */
function poke() {
  if (gone || act?.kind === 'rage') return; // nobody there, or on the way out
  [jolt, dent, hit] = [1, 1, now];
  const share = act ? (now - act.from) / act.length : 1;
  teased = teased.filter(p => now - p < WITHIN).concat(now);
  if (teased.length >= ENOUGH && mood !== 'locked' && mood !== 'alarm') {
    [teased, pokes, later, turnTo] = [[], [], [], null];
    start('rage');
    if (opts.friends) tell('rage');
    return;
  }
  if (act?.kind === 'dizzy' && share < 0.8) return;
  pokes = pokes.filter(p => now - p < 2.5).concat(now);
  const many = mood === 'locked' ? 0 : pokes.length;
  if (many === 2 && share < 0.5) return; // goes on with what it has just begun
  if (many >= 5) pokes = [];
  start(many >= 5 ? 'dizzy' : many >= 3 ? mood === 'sleep' ? 'fright' : 'tickle' : nextTouch(BUSY[mood] || TOUCH));
  turnTo = null;
  if (opts.friends) tell(act.kind);
}
/** What another one on the page just did, or which key was pressed. */
function listen(what, from, mine) {
  if (gone) return;
  const far = Math.max(abs(from.dx), abs(from.dy)), [kind, more, value] = what.split(' ');
  if (kind === 'press') { if (opts.keys && !away()) pressed(more, value || '', from); return; }
  if (!opts.friends || mood === 'locked') return;
  if (mood === 'sleep') { if (kind === 'boo' && far < 2) after(0.3, () => start('wake')); return; }
  if (kind === 'ball') { lookAt(from, 1.5); if (mine) start('catch', 1.1, { friend: from, count: Number(more) }); return; }
  if (kind === 'ola') return after(far * 0.18, () => start('hop', 0.8));
  if (kind === 'wave') { lookAt(from); if (mine) after(0.7, () => start('wave')); return; }
  lookAt(from);
  if (ANSWER[kind] && act?.kind !== 'catch' && Math.random() < (me.friends.length > 3 ? 0.75 : 1)) after(0.2 + far * 0.15 + Math.random() * 0.2, () => start(ANSWER[kind], 1.5));
}
/** A key was pressed. What is switched off and on shows in switched(). */
function pressed(what, value, from) {
  if (what === 'discord' || what === 'mic' || what === 'volume' && value === 'mute') return lookAt(from, 1);
  lookAt(from, 1.6);
  if (what === 'power') start('wave', 2);
  else if (what === 'media') start(value === 'play' ? 'hop' : 'spin', 1);
  else start('point', 1.4, { friend: from });
}
let before = null;
/** Covers its mouth when the microphone goes off and its ears when the sound does. */
function switched(pc) {
  const is = { mouth: pc.muted || pc.micOff, ears: pc.deafened || pc.silent }, was = before;
  before = is;
  if (!was || !opts.keys || away()) return;
  if (is.ears !== was.ears) start(is.ears ? 'ears' : 'freed', is.ears ? 2 : 1.2);
  else if (is.mouth !== was.mouth) start(is.mouth ? 'hush' : 'freed', is.mouth ? 2 : 1.2);
}
function toss(count, last) {
  const next = beside(), friend = some(next.length > 1 ? next.filter(f => f.key !== last) : next);
  if (!friend) return;
  start('throw', 0.7, { friend }); lookAt(friend, 1.2); tell('ball ' + count, friend.key);
}
/** Now and then one starts something with the others by itself. */
function fun(t) {
  const first = nextFun < 0;
  nextFun = t + (14 + Math.random() * 22) * Math.max(1, me.friends.length / 2);
  if (first || gone || !opts.friends || !me.friends.length || act || change || away() || mood === 'alarm') return;
  const friend = some(me.friends), dice = Math.random();
  if (!['stand', 'rest', 'music', 'chat', ...Object.keys(DAYS)].includes(mood) || dice < 0.15) return lookAt(friend);
  if (dice < 0.4) { start('wave'); lookAt(friend); tell('wave', friend.key); }
  else if (dice < 0.7 && beside().length) toss(1);
  else if (dice < 0.85) { start('hop', 0.8); tell('ola'); }
  else { start('kiss'); lookAt(friend); tell('kiss'); }
}

// ---- Small things to draw

function heart(x, y, s, color = '#FF4D6D') { g.push(x, y, 0, s); g.ellipse(-2.6, 0, 3, 3, color); g.ellipse(2.6, 0, 3, 3, color); g.shape([-5.3, 1.4, 5.3, 1.4, 0, 7.5], color); g.pop(); }
function snore(x, y, t, s = 1) { for (let i = 0; i < 3; i++) { const a = (t * 0.45 + i / 3) % 1; g.text('z', x + (a * 16 + wave(a, 8, 2)) * s, y - a * 22 * s, (9 + a * 8) * s, '#FFFFFF' + alpha(1 - a)); } }
function note(x, y, s, color) { g.push(x, y, 0, s); g.ellipse(-2, 4, 2.8, 2.2, color); g.line([0.5, 4, 0.5, -5, 5, -3.6], color, 1.8); g.pop(); }
function ball(dx, dy, b) { g.push(36 + dx * 96 * b, 11 + dy * 90 * b - sin(clamp(b, 0, 1) * PI) * (dy ? 0 : 5), b * 300); g.ellipse(0, 0, 8, 8, INK); g.ellipse(0, 0, 6.2, 6.2, '#FF5A4D'); g.arc(0, 0, 3.4, 6.2, 90, 270, '#FFFFFF', 2); g.pop(); }
function stars(t) { for (let i = 0; i < 8; i++) { const r = 0.6 + abs(wave(t + i, 1.3, 0.5)); g.ellipse(5 + i * 37 % 64, 4 + i * 23 % 30, r, r, '#FFF3C4'); } }
/** A rounded box with a dark edge. */
function box(x, y, w, h, color, round = 3, edge = 2) { g.rect(x - edge, y - edge, w + edge * 2, h + edge * 2, INK, round + edge); g.rect(x, y, w, h, color, round); }
function bubble(x, y, rx, ry, tail, s = 1) { g.push(x, y, 0, s); g.shape([-5, ry - 4, 5, ry - 4, tail, ry + 9], INK); g.ellipse(0, 0, rx + 1.8, ry + 1.8, INK); g.ellipse(0, 0, rx, ry, '#FFFFFF'); g.shape([-3, ry - 4, 3, ry - 4, tail * 0.8, ry + 5], '#FFFFFF'); g.pop(); }
function snow(t) { for (let i = 0; i < 12; i++) { const a = (t * 0.12 + i * 0.37) % 1, r = 1.4 + i % 3 * 0.4; g.ellipse((i * 23 + 4 + wave(t + i, 1.2, 4)) % 74, a * 70, r, r, '#FFFFFFD8'); } }
function fireworks(t) {
  for (let i = 0; i < 3; i++) {
    const a = (t * 0.55 + i / 3) % 1, x = [14, 57, 36][i], y = [17, 13, 9][i], color = LIGHTS[(i + Math.floor(t * 0.55 + i / 3)) % 5];
    if (a < 0.3) g.ellipse(x, 70 - ease(a / 0.3) * (70 - y), 1.4, 2.6, color);
    else for (let j = 0; j < 9; j++) { const b = (a - 0.3) / 0.7, r = ease(b) * 15, way = j / 9 * PI * 2; g.ellipse(x + cos(way) * r, y + sin(way) * r + b * b * 5, 1.9 - b, 1.9 - b, color + alpha(1.4 - b * 1.4)); }
  }
}
function fir(x, y, s, t) {
  g.push(x, y, 0, s); g.rect(-2, 0, 4, 6, '#7A4A2E');
  for (let i = 0; i < 3; i++) g.shape([-13 + i * 3, 1 - i * 8, 13 - i * 3, 1 - i * 8, 0, -13 - i * 8], i % 2 ? '#2F8F5B' : '#267A4D');
  for (let i = 0; i < 6; i++) g.ellipse([-7, 5, -3, 7, -1, 2][i], [-2, -4, -9, -1, -17, -13][i], 1.6, 1.6, LIGHTS[(i + Math.floor(t * 2)) % 5]);
  g.ellipse(0, -29, 2.8, 2.8, '#FFD84D'); g.pop();
}
const night = pc => pc.hour >= 21 || pc.hour < 6;
const floor = (top, bottom, ground) => { g.fade(0, 0, 72, 60, top, bottom); g.rect(0, 58, 72, 14, ground); };
const LIGHTS = ['#FF6B5E', '#FFD84D', '#4FD08A', '#6CBBFF', '#FF9CCD'], SCREEN = ['#6CBBFF', '#FFD84D', '#FF9CCD', '#8FF0C0'], flicker = t => SCREEN[Math.floor(t * 0.9) % 4];

// ---- The rooms behind it

const ROOMS = {
  stand(t, pc) {
    if (night(pc)) { floor('#1B1B4B', '#3B3580', '#2C2A5E'); stars(t); g.ellipse(60, 12, 6, 6, '#FFF3C4'); return; }
    const x = t * 3 % 100 - 14;
    floor('#7CC9FF', '#D4F0FF', '#7ED38F'); g.ellipse(60, 11, 6, 6, '#FFE27A'); g.ellipse(x, 14, 8, 4, '#FFFFFF'); g.ellipse(x + 6, 11, 6, 5, '#FFFFFF');
  },
  video(t) {
    g.rect(0, 0, 72, 72, '#1D1638'); g.shape([72, 10, 72, 52, 0, 72, 0, 0], flicker(t) + '30');
    for (let i = 0; i < 4; i++) g.rect(-6 + i * 22, 30, 19, 34, '#8E2C43', 7);
  },
  music(t) { floor(['#6D3FE0', '#D8438F', '#2B62F0'][Math.floor(t / 2) % 3], '#1F1640', '#15102B'); },
  game(t) { g.fade(0, 0, 72, 72, '#1A1040', '#3A1E78'); for (let i = 0; i < 5; i++) g.rect(i * 16, 2, 11, 3, LIGHTS[(i + Math.floor(t * 4)) % 5], 1); },
  work() { floor('#F2C48D', '#FFE7C2', '#A86B45'); for (let i = 0; i < 9; i++) g.rect(3 + i * 7.5, 4 + i * 5 % 4, 6, 14, ['#C64A63', '#2B62F0', '#4FA36B', '#8A5AC7'][i % 4], 1); g.rect(0, 18, 72, 3, '#8A5A3C'); },
  create() { floor('#5B6FA8', '#9FB4DE', '#8A5A3C'); g.rect(5, 6, 13, 10, INK, 1); g.rect(6.4, 7.4, 10.2, 7.2, '#FFD84D'); g.rect(23, 4, 11, 13, INK, 1); g.rect(24.4, 5.4, 8.2, 10.2, '#FF9CCD'); },
  chat() { floor('#8FA0FF', '#D3DAFF', '#5865F2'); },
  rest() { floor('#FFC58A', '#FFE3C2', '#E39A6B'); g.ellipse(14, 14, 7, 7, '#FFF3C4'); g.rect(48, 6, 20, 22, '#FFFFFF', 2); g.rect(50, 8, 16, 18, '#9BD8FF', 1); g.rect(57, 8, 2, 18, '#FFFFFF'); },
  sleep(t) { g.fade(0, 0, 72, 72, '#12123A', '#322C6E'); stars(t); g.ellipse(13, 13, 7, 7, '#FFF3C4'); g.ellipse(16, 11, 6, 6, '#17163F'); },
  locked() {
    g.rect(0, 0, 72, 72, '#7E88A3');
    for (let y = 0; y < 6; y++) for (let x = 0; x < 4; x++) g.rect(x * 22 - y % 2 * 11 + 1, y * 12 + 1, 20, 10, (x * 3 + y * 5) % 4 ? '#929CB6' : '#A1ABC3', 1.5);
    for (let i = 0; i < 4; i++) g.line([53 + i * 3, 21, 53 + i * 3, 29], '#F3F5FA', 1.3); g.line([51, 28, 64, 22], '#F3F5FA', 1.3); // the days so far
  },
  alarm(t) { floor(sin(t * 6) > 0 ? '#FF6A4D' : '#E8483F', '#FFC08A', '#A63A34'); },
  xmas(t) { floor('#16245A', '#4A6AB0', '#F4F8FF'); fir(10, 58, 0.95, t); fir(65, 60, 0.75, t + 1); snow(t); },
  halloween(t) {
    floor('#2A1548', '#E8702A', '#1C1026'); g.ellipse(55, 15, 10, 10, '#FFE6A0');
    for (let i = 0; i < 3; i++) { const x = (t * (7 + i * 3) + i * 31) % 96 - 12, y = 9 + i * 9 + wave(t + i, 2, 3), w = 3 + wave(t + i, 14, 3); g.shape([x - 8, y - w, x, y + 2, x + 8, y - w, x + 4, y + 2, x, y + 5, x - 4, y + 2], '#160B28'); }
  },
  newyear(t) { floor('#0C0E33', '#2C2A6E', '#15132F'); fireworks(t); },
  birthday(t) { floor('#FF9CC4', '#FFE3EE', '#D9689A'); for (let i = 0; i < 7; i++) { const y = 4 - abs(i - 3) * 0.8; g.shape([i * 11 - 2, y, i * 11 + 8, y, i * 11 + 3, y + 9 + wave(t + i, 2)], LIGHTS[i % 5]); } },
};
/** Without a background it stands in the dark, with a few lights that fit what it does. */
function dark(kind, t, pc) {
  g.rect(0, 0, 72, 72, '#000000');
  if (kind === 'sleep' || kind === 'stand' && night(pc)) stars(t);
  if (kind === 'music') for (let i = 0; i < 6; i++) { const tall = 3 + abs(wave(t + i * 0.7, 6, 8)); g.rect(3 + i * 12, 72 - tall, 6, tall, LIGHTS[i % 5] + '99', 2); }
  if (kind === 'game') for (let i = 0; i < 5; i++) g.rect(i * 16, 2, 11, 3, LIGHTS[(i + Math.floor(t * 4)) % 5], 1);
  if (kind === 'video') g.shape([72, 10, 72, 52, 0, 72, 0, 0], flicker(t) + '28');
  if (kind === 'xmas') snow(t);
  if (kind === 'newyear' || kind === 'birthday') fireworks(t);
  if (kind === 'halloween') g.ellipse(36, 44, 36, 28, '#FF7A1F2A');
}
const back = (kind, t, pc) => opts.back ? (typeof room === 'function' ? room : (k, ...more) => ROOMS[k](...more))(kind, t, pc) : dark(kind, t, pc);

// ---- What it does: for each situation several ways with the pose, what it wears and what lies in front. All buddies have the same.

const REST = { x: 36, y: 41, size: 1, lean: 0, down: 0 };
const idle = t => [[-25, 9 + wave(t, 2.4, 1)], [25, 9 - wave(t, 2.4, 1)]];
/** Now and then, for a second, a hand goes to the mouth. */
const bite = (t, speed = 2) => sin(t * speed) > 0.2;

/** Where the tip of the pen is. It writes line by line over the whole sheet, then a new one comes. */
const LINES = [[13, 59], [13, 53], [13, 46]], LINE = 2, BREAK = 0.35, TURN = 1.4, lineY = i => 56.5 + i * 5.6;
const letters = (i, x) => sin(x * 1.25 + i) * 1.3 + sin(x * 0.55 + i * 2) * 0.6, gap = (i, x) => sin(x * 0.42 + i * 1.7) > 0.93;
function writing(t) {
  const a = t % (3 * LINE + TURN), i = Math.min(2, Math.floor(a / LINE)), b = (a - i * LINE) / (LINE - BREAK), [from, to] = LINES[i], turn = clamp((a - 3 * LINE) / TURN, 0, 1);
  if (b < 1) { const x = from + (to - from) * b; return { x, y: lineY(i) + (gap(i, x) ? -1.6 : letters(i, x)), i, turn }; }
  const next = (i + 1) % 3, c = ease(i < 2 ? (a - i * LINE - LINE + BREAK) / BREAK : (a - 3 * LINE + BREAK) / (TURN + BREAK));
  return { x: near(to, LINES[next][0], c), y: near(lineY(i), lineY(next), c) - sin(c * PI) * 5, i, turn, full: true };
}
function sheet(t) {
  const p = writing(t), out = ease(p.turn * 2), fresh = p.turn > 0.5;
  g.push(fresh ? 0 : -80 * out, fresh ? 26 * (1 - ease(p.turn * 2 - 1)) : 0);
  g.rect(8, 51, 56, 23, '#FFFFFF', 2.5);
  if (!fresh) for (let i = 0; i <= p.i; i++) {
    const [from, to] = LINES[i], end = i < p.i || p.full ? to : p.x;
    let word = [];
    for (let x = from; x <= end + 0.01; x += 0.9) { if (gap(i, x)) { if (word.length > 2) g.line(word, '#5868A0', 1.5); word = []; } else word.push(x, lineY(i) + letters(i, x)); }
    if (i === p.i && !p.full && word.length && !gap(i, end)) word.push(end, lineY(i) + letters(i, end));
    if (word.length > 2) g.line(word, '#5868A0', 1.5);
  }
  g.pop();
  g.line([p.x + 0.8, p.y - 1.6, p.x + 8, p.y - 15], INK, 5); g.line([p.x + 1.6, p.y - 3.2, p.x + 8, p.y - 15], '#FF7A3D', 3); g.line([p.x, p.y, p.x + 0.8, p.y - 1.6], INK, 1.6);
  if (holding()) paw(p.x + 4.5, p.y - 8.5); // over the sheet, which would hide it
}
// The painter: one motif after the other, stroke by stroke. A stroke has the middle and the size of the place the brush sweeps over, its color, and what is there after a share of it.
const PAINTING = 40, CANVAS = [43, 10], STROKE = 5.4;
const pine = (x, y, size, k) => { g.rect(x - 0.7, y - 2, 1.4, 2 * k, '#7A4327'); for (let i = 0; i < 3; i++) { const b = clamp(k * 3 - i, 0, 1), w = (3.4 - i * 0.8) * size * b, up = y - 1.5 - i * 2.4 * size; g.shape([x - w, up, x + w, up, x, up - 4 * size * b], '#2F7D55'); } };
const hill = (points, x, y, k, color) => g.shape(points.map((v, i) => i % 2 ? y - v * k : x + v), color);
const MOTIFS = [
  [ // mountains with happy little trees
    [12, 7, 9, 5, '#9AD7FF', k => g.rect(0, 0, 24, 15 * k, '#9AD7FF')],
    [18, 5, 2, 2, '#FFD84D', k => g.ellipse(18.5, 5, 3 * k, 3 * k, '#FFD84D')],
    [10, 10, 6, 3, '#7C86B8', k => { hill([0, 0, 7, 11, 12, 4, 16, 8, 22, 0], 0, 15, k, '#7C86B8'); if (k > 0.6) hill([4.8, 7.5, 7, 11, 8.6, 8.7, 7, 7.6], 0, 15, k, '#FFFFFF'); }],
    [12, 18, 9, 3, '#6CC08B', k => g.rect(0, 14.5, 24 * k, 8.5, '#6CC08B')],
    [5, 15, 2, 4, '#2F7D55', k => pine(5, 20, 1.1, k)],
    [18, 16, 3, 4, '#2F7D55', k => { pine(20, 21, 1.2, clamp(k * 2, 0, 1)); pine(15.5, 19, 0.8, clamp(k * 2 - 1, 0, 1)); }],
  ],
  [ // a sunset at the sea
    [12, 4, 9, 3, '#FF9A6B', k => g.rect(0, 0, 24, 8 * k, '#FF9A6B')],
    [12, 10, 9, 3, '#FFC97A', k => g.rect(0, 7.5, 24, 7 * k, '#FFC97A')],
    [12, 11, 3, 3, '#FF5A4D', k => g.ellipse(12, 13, 5 * k, 5 * k, '#FF5A4D')],
    [12, 18, 9, 3, '#3F6FD0', k => g.rect(0, 14, 24, 9 * k, '#3F6FD0')],
    [12, 18, 3, 3, '#FFC97A', k => { for (let i = 0; i < 4; i++) { const w = (5 - i) * clamp(k * 4 - i, 0, 1); g.rect(12 - w, 15.4 + i * 1.9, w * 2, 0.9, '#FFC97A'); } }],
    [5, 13, 3, 4, '#FFFFFF', k => { g.shape([5.4, 15, 5.4, 15 - 8 * k, 5.4 + 4.6 * k, 15], '#FFFFFF'); g.shape([2, 15.6, 9.6, 15.6, 8, 15.6 + 2.4 * k, 3.4, 15.6 + 2.4 * k], '#7A4327'); }],
  ],
  [ // itself
    [12, 11, 9, 8, '#FFD3E8', k => g.rect(0, 0, 24 * k, 23, '#FFD3E8')],
    [12, 20, 9, 2, '#6D8BFF', k => g.rect(0, 23 - 5 * k, 24, 5 * k, '#6D8BFF')],
    [12, 12, 6, 6, '', (k, t) => { g.push(12, 13, 0, 0.36 * k, 0.36 * k); monster(t, { ...REST, look: 0, happy: true }); g.pop(); }],
    [4, 5, 2, 2, '#FF4D6D', k => heart(4, 5, k * 0.45)],
    [20, 6, 2, 2, '#FF4D6D', k => heart(20, 6, k * 0.45)],
    [18, 20, 3, 1, '#FFFFFF', k => g.line([15, 20.6, 15 + 3 * k, 19.6, 15 + 6 * k, 20.8], '#FFFFFF', 1)],
  ],
  [ // a night with a moon
    [12, 8, 9, 6, '#2A2F6B', k => g.rect(0, 0, 24, 17 * k, '#2A2F6B')],
    [17, 6, 2, 2, '#FFF3C4', k => { g.ellipse(17, 6, 3.6 * k, 3.6 * k, '#FFF3C4'); g.ellipse(15.4, 5, 3 * k, 3 * k, '#2A2F6B'); }],
    [7, 5, 5, 3, '#FFFFFF', k => [[3, 3], [8, 6], [11, 2.4], [5, 9], [21, 11], [13, 9]].forEach(([x, y], i) => { if (k * 6 > i) g.ellipse(x, y, 0.7, 0.7, '#FFFFFF'); })],
    [12, 18, 9, 3, '#3E8E7E', k => g.rect(0, 16, 24 * k, 7, '#3E8E7E')],
    [7, 15, 3, 3, '#D9483B', k => { g.rect(4, 19 - 5 * k, 7, 5 * k, '#C98A5A'); g.shape([3, 14.4, 12, 14.4, 7.5, 14.4 - 4 * k], '#D9483B'); }],
    [8, 17, 1, 1, '#FFD84D', k => g.rect(6.2, 15.6, 2.6 * k, 2.4 * k, '#FFD84D')],
  ],
];
/** What is on the canvas now and where the brush is. In the end it looks at its work for a while. */
function painting(t) {
  const at = t % PAINTING, motif = MOTIFS[Math.floor(t / PAINTING) % MOTIFS.length], i = Math.min(Math.floor(at / STROKE), motif.length), a = at / STROKE - i, stroke = motif[i];
  const [x, y, w, h, color] = stroke || [17, 27, 0, 0, motif[5][4]], b = ease(a * 5), [x0, y0] = i ? motif[i - 1] : [17, 27], done = ease((a - 0.12) / 0.8);
  const tip = [CANVAS[0] + near(x0, x, b) + wave(t, 7, w * 0.8 * b), CANVAS[1] + near(y0, y, b) + (stroke ? near(-h, h, done) * 0.8 * b : 0)];
  return { motif, i, done, tip, color: color || [mine()].flat()[0], proud: !stroke, hand: [41 + (tip[0] - 55) * 0.3, 43 + (tip[1] - 22) * 0.45], slide: ease(1 - at / 0.5) + ease((at - PAINTING + 0.5) / 0.5) };
}
/** The easel with the canvas, the palette and the brush. */
function easel(t) {
  const p = painting(t), [x, y] = CANVAS;
  for (const [color, w] of [[INK, 4.6], ['#B9794A', 2.2]]) { g.line([51, 34, 46, 71], color, w); g.line([61, 34, 67, 71], color, w); }
  g.push(x + p.slide * 40, y);
  box(0, 0, 24, 23, '#FFFFFF', 1, 1.8);
  p.motif.forEach((s, i) => { if (i < p.i) s[5](1, t); else if (i === p.i && p.done > 0) s[5](p.done, t); });
  g.pop();
  g.rect(x - 2, y + 24, 28, 5, INK, 2); g.rect(x - 0.6, y + 25.3, 25.2, 2.4, '#B9794A', 1);
  g.push(12, 61, -14); g.ellipse(0, 0, 11, 7.6, INK); g.ellipse(0, 0, 9.4, 6, '#D9A36B'); for (let i = 0; i < 5; i++) g.ellipse(-6 + i * 3, -2.4 + abs(i - 2) * 1.1, 1.7, 1.4, LIGHTS[i]); g.pop();
  if (holding()) paw(13, 63);
  const [hx, hy] = p.hand, [tx, ty] = p.tip, l = Math.hypot(tx - hx, ty - hy), ux = (tx - hx) / l, uy = (ty - hy) / l;
  g.line([hx - ux * 6, hy - uy * 6, tx - ux * 3, ty - uy * 3], INK, 3.6); g.line([hx - ux * 6, hy - uy * 6, tx - ux * 4, ty - uy * 4], '#E8BE6A', 1.8); g.line([tx - ux * 3, ty - uy * 3, tx, ty], INK, 4); g.line([tx - ux * 2.6, ty - uy * 2.6, tx, ty], p.color, 2.6);
  if (holding()) paw(hx, hy);
}
const PAINTER = { wear: 'curls', pose: t => { const p = painting(t); return { x: 23, y: 45, size: 0.8, look: 0.5, down: p.proud ? -0.3 : (p.tip[1] - 26) / 20, happy: p.proud, lean: p.proud ? wave(t, 3, 3) : 0, hands: [[-14, 22], [(p.hand[0] - 23) / 0.74, (p.hand[1] - 45) / 0.74]] }; }, front: t => easel(t) };
/** Every few seconds it tries to pull the bars apart. */
const heave = t => { const a = (t % 5 - 3) / 2; return a > 0 ? sin(a * PI) * 5 : 0; };
const SCENES = {
  stand: [
    { pose: t => idea === 1 ? { happy: true, hands: [[-25, 8], [27, -18 + wave(t, 11, 5)]] } : idea === 2 ? { mouth: 'o', hands: [[-24, -2], [24, -2]], down: -1 } : idea === 3 ? { happy: true, dance: 5 } : {},
      front: t => { if (idea === 2) { const a = t * 0.5 % 1; g.ellipse(36 + a * 18, 44 - a * 30, 3 + a * 4, 3 + a * 4, '#FFFFFF70'); } } },
    { pose: t => ({ look: wave(t, 0.8), down: -0.7, happy: idea === 3 }), front: t => { const x = 36 + wave(t, 0.8, 24), y = 12 + wave(t, 2.1, 5), w = 1.5 + abs(wave(t, 13, 3)); for (const s of [-1, 1]) { g.ellipse(x + s * w, y - 1.5, w, 3.4, '#FF9CCD'); g.ellipse(x + s * w, y + 2, w * 0.8, 2.2, '#FFD84D'); } g.line([x, y - 3, x, y + 4], INK, 1.6); } },
    { pose: t => ({ happy: idea > 1, y: 43, hands: [[-25, 9], [23, -4 + wave(t, 1.4, 2)]] }), front: t => { const x = 57 + wave(t, 1.1, 3), y = 15 + wave(t, 1.4, 2); g.curve([x, y + 10, x + 2, y + 18, 58, 40 + wave(t, 1.4, 2)], '#FFFFFFB0', 1.2); g.ellipse(x, y, 8, 9.5, '#FF6B7E'); g.shape([x - 2.5, y + 12, x + 2.5, y + 12, x, y + 8], '#FF6B7E'); g.ellipse(x - 3, y - 4, 1.8, 2.6, '#FFFFFF90'); } },
    PAINTER,
  ],
  create: [PAINTER],
  video: [
    { pose: t => ({ x: 30, y: 38, look: 1, mouth: 'chew', noFeet: true, hands: [[-20, 18], bite(t) ? [6, 11] : [16, 16]] }),
      front: () => { box(39, 46, 20, 24, '#FFFFFF', 2, 1.5); for (let i = 0; i < 3; i++) g.rect(41 + i * 7, 46, 3.4, 24, '#E0342B'); for (let i = 0; i < 5; i++) g.ellipse(40.5 + i * 4.4, 44 - i % 2 * 2.5, 3.2, 3, i % 2 ? '#FFF6D0' : '#FFE08A'); } },
    { pose: t => ({ x: 32, y: 38, look: 0.8, mouth: 'chew', noFeet: true, hands: [[-18, 18], bite(t, 1.7) ? [5, 10] : [13, 17]] }),
      front: t => { if (bite(t, 1.7)) g.shape([38, 47, 46, 50, 39, 54], '#FFC23D'); box(22, 58, 42, 14, '#E0482B', 3, 1.5); for (let i = 0; i < 5; i++) g.shape([24 + i * 6, 58, 32 + i * 6, 58, 29 + i * 6 + i % 2 * 2, 49], i % 2 ? '#FFC23D' : '#FFAE1F'); g.ellipse(58, 58, 5, 3, '#8A2A16'); } },
    { pose: t => ({ x: 31, y: 38, look: bite(t, 1.3) ? 0.6 : 1, down: bite(t, 1.3) ? 0.6 : 0, mouth: bite(t, 1.3) ? 'o' : 'smile', noFeet: true, hands: [[-20, 18], [12, 18]] }),
      front: t => { const up = ease(wave(t, 1.3, 4) + 0.2) * 5; g.line([50, 50 - up, 47, 38 - up, 41, 39 - up], '#FFFFFF', 2.6); g.shape([41, 50 - up, 60, 50 - up, 57, 74, 44, 74], INK); g.shape([43, 52 - up, 58, 52 - up, 55.5, 74, 45.5, 74], '#E0342B'); g.rect(40, 48 - up, 21, 4, '#FFFFFF', 2); g.ellipse(50.5, 62 - up, 4.5, 4.5, '#FFFFFF'); } },
    { wear: 'cinema', pose: t => ({ x: 34, y: 37, look: 0.7, noFeet: true, mouth: sin(t * 0.7) > 0.6 ? 'big' : sin(t * 0.7) < -0.6 ? 'o' : 'smile', hands: [[-21, 17], bite(t, 1.2) ? [8, 12] : [20, 17]] }),
      front: t => { g.push(bite(t, 1.2) ? 43 : 55, bite(t, 1.2) ? 46 : 52, -25); g.rect(-4, -8, 8, 10, '#6B3A2A', 1); g.line([-4, -3, 4, -3], '#4E2618', 1); g.rect(-5, -1, 10, 11, '#6D3FE0', 1); g.pop(); for (const x of [10, 62]) { g.ellipse(x, 66, 9, 9, '#120D26'); g.rect(x - 12, 68, 24, 8, '#120D26', 4); } } },
  ],
  music: [
    { wear: 'phones', pose: t => ({ happy: true, dance: 9, hands: sin(t * 5.5) > 0 ? [[-25, -16], [25, 10]] : [[-25, 10], [25, -16]] }), front: t => notes(t) },
    { pose: t => { const g = strum(t); return { y: g.y, lean: g.lean, happy: sin(t * 0.7) > -0.4, look: 0.5, down: 0.5, mouth: sin(t * 2.75) > 0 ? 'big' : 'smile', hands: [[-8, 24 + g.hit], [17 + g.fret * 0.9, 12]] }; },
      front: t => { guitar(t); notes(t, 2); } },
    { wear: 'phones', pose: t => ({ y: 35, down: 0.7, dance: 4, happy: sin(t) > 0.4, hands: [[-15 + wave(t, 9, 3), 19], [15, 19 - abs(wave(t, 5.5, 4))]] }),
      front: t => { box(6, 56, 60, 18, '#2E2A44', 3, 1.5); for (const x of [20, 52]) { g.ellipse(x, 62, 9, 6, '#0E0C18'); g.ellipse(x, 62, 3, 2, x > 30 ? '#FF6B5E' : '#4FD08A'); g.line([x, 62, x + cos(t * 5) * 8, 62 + sin(t * 5) * 5], '#FFFFFF80', 1.2); } for (let i = 0; i < 3; i++) g.rect(33 + i * 3, 66 - abs(wave(t + i, 7, 6)), 2, 6, LIGHTS[i]); } },
    { pose: t => ({ dance: 5, mouth: sin(t * 4) > -0.2 ? 'big' : 'o', happy: sin(t * 0.8) > 0, look: 0.3, hands: [[-26, -6 + wave(t, 3, 6)], [14, 17]] }),
      front: t => { g.push(45 + wave(t, 5.5, 1), 52, -32); g.rect(-3, -2, 6, 16, INK, 2); g.ellipse(0, -5, 6.4, 6.4, INK); g.ellipse(0, -5, 4.8, 4.8, '#C9D3E6'); g.line([-4, -3, 4, -3], INK, 1.4); if (holding()) paw(0, 6); g.pop(); notes(t, 2); } },
  ],
  game: [
    { wear: 'phones', pose: t => ({ y: 36, down: 0.8, look: wave(t, 3, 0.6), mouth: sin(t * 0.9) > 0.5 ? 'big' : 'flat', lean: wave(t, 1.7, 7), hands: [[-9, 17 + wave(t, 15, 1)], [9, 17 - wave(t, 15, 1)]] }),
      front: t => { g.push(36, 56, wave(t, 1.7, 7)); box(-14.5, -4.5, 29, 11, '#F3EFE8', 5, 1.6); g.line([-10, 1, -5, 1], INK, 2); g.line([-7.5, -1.5, -7.5, 3.5], INK, 2); g.ellipse(6, 2.5, 1.8, 1.8, '#FF6B5E'); g.ellipse(10, -0.5, 1.8, 1.8, '#2B62F0'); g.pop(); } },
    { pose: t => ({ y: 35, look: wave(t, 1.6, 0.8), lean: wave(t, 1.6, 9), mouth: sin(t * 1.1) > 0.4 ? 'big' : 'flat', hands: [[-13, 18 - wave(t, 1.6, 5)], [13, 18 + wave(t, 1.6, 5)]] }),
      front: t => { g.push(36, 57, wave(t, 1.6, 28)); g.arc(0, 0, 14, 14, 0, 360, INK, 7); g.arc(0, 0, 14, 14, 0, 360, '#4A4560', 3.6); g.line([-13, 0, 13, 0], '#4A4560', 4); g.line([0, 0, 0, 13], '#4A4560', 4); g.ellipse(0, 0, 4, 4, '#FF6B5E'); g.pop(); } },
    { wear: 'goggles', pose: t => ({ y: 42, lean: wave(t, 1.3, 8), mouth: sin(t * 1.3) > 0 ? 'big' : 'o', hands: [[-25 + wave(t, 2.7, 5), -8 + wave(t, 3.1, 9)], [25 + wave(t, 2.3, 5), -8 - wave(t, 2.9, 9)]] }),
      front: t => { for (let i = 0; i < 3; i++) { const a = (t * 0.5 + i / 3) % 1; g.push(10 + i * 26, 20 + wave(a, 6, 5), a * 180, 0.6 + a * 0.6); g.rect(-3.5, -3.5, 7, 7, LIGHTS[i] + alpha(1.2 - a), 1.5); g.pop(); } } },
    { pose: t => ({ y: 34, down: 0.7, look: wave(t, 4, 0.7), mouth: sin(t * 1.4) > 0.5 ? 'big' : 'smile', hands: [[-13 + wave(t, 6, 2), 14], [13, 18 + (sin(t * 17) > 0 ? 1.5 : 0)]] }),
      front: t => { g.shape([2, 74, 8, 57, 64, 57, 70, 74], INK); g.shape([5, 74, 10, 59, 62, 59, 67, 74], '#6D3FE0'); g.line([22, 64, 22 + wave(t, 6, 4), 53], '#C9D3E6', 3); g.ellipse(22 + wave(t, 6, 4), 51, 4.6, 4.6, '#FF5A4D'); g.ellipse(45, 64, 3.6, 2.6, '#FFD84D'); g.ellipse(54, 64, 3.6, 2.6, '#4FD08A'); } },
  ],
  work: [
    { pose: t => ({ y: 35, look: wave(t, 1.7, 0.7), down: 0.8, happy: sin(t * 0.4) > 0.75, hands: [[-11, 19 + wave(t, 17, 1.5)], [11, 19 - wave(t, 17, 1.5)]] }),
      front: () => { box(17, 51, 38, 17, '#C9D3E6', 2); g.ellipse(36, 59.5, 3.4, 3.4, '#FFFFFF'); g.rect(9, 69, 54, 4, '#8FA3C8', 1); } },
    { pose: t => { const p = writing(t); return { y: 32, down: 1, look: (p.x - 36) / 22, hands: [[-27, 27 - 16 * sin(p.turn * PI)], [(p.x - 31.5) / 0.93, (p.y - 40.5) / 0.93]] }; },
      front: t => sheet(t) },
    { wear: 'glasses', pose: t => ({ y: 37, look: wave(t, 1.3), down: 1, hands: [[-15, 20], [15, 20]] }),
      front: t => { g.shape([36, 70, 13, 65, 13, 48, 36, 53], INK); g.shape([36, 70, 59, 65, 59, 48, 36, 53], INK); g.shape([34.5, 67.5, 15, 63, 15, 50.5, 34.5, 55], '#D9483B'); g.shape([37.5, 67.5, 57, 63, 57, 50.5, 37.5, 55], '#D9483B'); const a = t % 5 / 0.7; if (a < 1) { const x = 36 + cos(a * PI) * 19; g.shape([36, 53, x, 47 - sin(a * PI) * 6, x, 50, 36, 56], '#FFFFFF'); } } },
    { pose: t => ({ x: 26, look: 1, happy: sin(t * 0.6) > 0.5, hands: [[-24, 8], [20, -4 + wave(t, 2, 5)]] }),
      front: t => { box(47, 12, 24, 36, '#FFFFFF', 2, 1.6); for (let i = 0; i < 3; i++) { const tall = 8 + i * 7 + wave(t + i, 1.5, 2); g.rect(50 + i * 6.5, 45 - tall, 5, tall, LIGHTS[i + 1], 1); } g.line([54, 50, 50, 68], '#8A5A3C', 2.6); g.line([64, 50, 68, 68], '#8A5A3C', 2.6); } },
  ],
  chat: [
    { pose: (t, pc) => ({ x: 30, y: 43, look: 1, mouth: !pc.muted && sin(t * 7) > 0 ? 'o' : 'smile', hands: [[-24, 8], [24, 2 + wave(t, 4, 4)]] }),
      front: t => { bubble(54, 15, 14, 9, -9, clamp(t % 4 * 5, 0.1, 1)); for (let i = 0; i < 3; i++) g.ellipse(48 + i * 6, 15 + wave(t - i * 0.2, 8, 1.5), 2, 2, '#5865F2'); } },
    { pose: t => ({ y: 38, down: 1, look: 0.2, happy: sin(t * 0.9) > 0.5, hands: [[-9, 18], [9 + wave(t, 13, 1.5), 17 + wave(t, 17, 1)]] }),
      front: t => { box(28, 48, 16, 23, '#2E2A44', 3, 1.5); g.rect(30, 51, 12, 17, '#D3DAFF', 1); for (let i = 0; i < 3; i++) g.rect(i % 2 ? 34 : 31, 52 + i * 5, 7, 3.4, i % 2 ? '#5865F2' : '#FFFFFF', 1.5); const a = t * 0.6 % 1; heart(54 + wave(a, 6, 3), 44 - a * 30, 1.1, '#FF4D6D' + alpha(1.3 - a)); } },
    { wear: 'headset', pose: (t, pc) => ({ look: wave(t, 0.9, 0.8), mouth: !pc.muted && sin(t * 8) > -0.3 ? sin(t * 5) > 0 ? 'big' : 'o' : 'smile', happy: sin(t * 0.7) > 0.5, lean: wave(t, 2, 3), hands: [[-25, -1 + wave(t, 4, 6)], [25, -1 - wave(t, 3.4, 6)]] }),
      front: t => { for (let i = 0; i < 3; i++) { const a = (t * 1.2 + i / 3) % 1; g.arc(58, 50, 4 + a * 12, 4 + a * 12, -40, 40, '#FFFFFF' + alpha(0.9 - a), 2); } } },
  ],
  rest: [
    { pose: t => ({ y: 42, happy: bite(t, 0.9), mouth: bite(t, 0.9) ? 'o' : 'smile', hands: [[-25, 11], [13, 14 - ease(wave(t, 0.9, 4)) * 4]] }),
      front: t => { const y = 52 - ease(wave(t, 0.9, 4)) * 4; g.arc(59, y + 4, 4, 4, -90, 90, INK, 3); box(43, y - 2, 15, 13, '#FFFFFF', 3, 1.6); heart(50.5, y + 2, 0.7); for (let i = 0; i < 2; i++) { const a = (t * 0.4 + i / 2) % 1; g.curve([47 + i * 6, y - 5 - a * 8, 49 + i * 6 + wave(t, 2, 2), y - 10 - a * 10, 47 + i * 6, y - 15 - a * 12], '#FFFFFF' + alpha(0.9 - a), 2); } } },
    { pose: t => ({ down: 0.5 + wave(t, 3, 0.5), look: 0.8, hands: [[-25, 9], [24, -4 + wave(t, 3, 2)]] }),
      front: t => { const y = 50 + wave(t, 3, 15); g.line([59, 37 + wave(t, 3, 2), 59, y], '#FFFFFF', 1.2); g.ellipse(59, y, 6.6, 6.6, INK); g.ellipse(59, y, 5.2, 5.2, '#2B62F0'); g.ellipse(59, y, 2.2, 2.2, '#FFD84D'); } },
    { pose: t => ({ mouth: 'kiss', look: wave(t, 0.5), happy: t % 4 > 3.5, hands: idle(t) }),
      front: t => { const a = t % 4; if (a < 3.5) { const r = 2 + ease(a / 3.5) * 10; g.ellipse(36, 49, r, r, '#FF9CCDE0'); g.ellipse(36 - r * 0.35, 49 - r * 0.4, r * 0.25, r * 0.2, '#FFFFFFB0'); } else for (let i = 0; i < 7; i++) { const b = i / 7 * PI * 2, r = 9 + (a - 3.5) * 22; g.ellipse(36 + cos(b) * r, 49 + sin(b) * r, 1.8, 1.8, '#FF9CCD'); } } },
  ],
  sleep: [
    { wear: 'cap', pose: t => ({ sleep: true, y: 45 + wave(t, 1.5, 0.8), mouth: 'o', noFeet: true, breathe: wave(t, 1.5, 0.03), hands: [[-18, 14], [18, 14]] }),
      front: t => { g.blob([2, 74, 4, 56, 36, 53 + wave(t, 1.5), 68, 56, 70, 74], '#FF9CCD'); for (const x of [16, 36, 56]) g.ellipse(x, 64, 2.6, 2.6, '#FFD3E8'); snore(44, 24, t); } },
    { pose: t => ({ sleep: true, y: 33 + wave(t, 1.1, 2), size: 0.86, lean: wave(t, 1.1, 5), mouth: 'o', noFeet: true, breathe: wave(t, 1.5, 0.03), hands: [[-16, 15], [16, 15]] }),
      front: t => { const y = 58 + wave(t, 1.1, 2); for (const [x, r] of [[14, 9], [28, 11], [44, 11], [58, 9]]) g.ellipse(x, y + 2, r, r * 0.8, '#E9E4F5'); g.rect(10, y, 52, 10, '#E9E4F5', 5); snore(46, 22, t); } },
    { wear: 'cap', pose: t => ({ sleep: true, y: 47 + wave(t, 1.5, 0.8), mouth: 'smile', noFeet: true, breathe: wave(t, 1.5, 0.03), hands: [[-18, 14], [18, 14]] }),
      front: t => { g.blob([2, 74, 4, 58, 36, 56 + wave(t, 1.5), 68, 58, 70, 74], '#6D8BFF'); const a = t * 0.22 % 1, x = -8 + a * 88, y = 17 - abs(sin(a * PI * 3)) * 9; for (const [dx, dy] of [[-4, 0], [0, -2.5], [4, 0], [0, 2]]) g.ellipse(x + dx, y + dy, 4.4, 4, '#FFFFFF'); g.ellipse(x + 8, y - 1, 3, 2.6, INK); for (const dx of [-3, 3]) g.line([x + dx, y + 4, x + dx, y + 8], INK, 1.6); } },
  ],
  locked: [
    { wear: 'convict', pose: t => { const pull = heave(t); return { y: 42, size: 0.9, look: pull ? 0 : wave(t, 0.9), mouth: pull ? 'sulk' : 'flat', lean: pull ? wave(t, 30, 1.5) : 0, hands: [[-20 - pull, 4], [20 + pull, 4]] }; },
      front: t => { const hold = bars(t, heave(t)); hold?.(-1); hold?.(1); } },
    { pose: t => ({ y: 42, size: 0.9, look: wave(t, 2.2), happy: sin(t * 0.8) > 0.3, mouth: 'smile', hands: [[-20, 4], [wave(t, 2.2, 22), 15]] }),
      front: t => {
        const hold = bars(t), x = 36 + wave(t, 2.2, 23), hit = [5, 24, 48, 67].some(b => abs(b - x) < 4);
        g.push(x, 53, cos(t * 2.2) * 14); g.arc(6.5, 1, 4, 4, -90, 90, INK, 4); g.arc(6.5, 1, 4, 4, -90, 90, '#DDE3EE', 1.8); box(-6, -5, 12, 12, '#DDE3EE', 2, 1.6); g.rect(-6, -3, 12, 2, '#9AA5BD'); g.pop();
        hold?.(-1); if (holding()) paw(x, 57);
        if (hit) for (const s of [-1, 0, 1]) g.line([x + s * 5, 44, x + s * 9, 39 - (s ? 0 : 2)], '#FFD84D', 2);
      } },
    { pose: t => ({ y: 43, size: 0.9, happy: true, lean: wave(t, 1.8, 6), hands: [[-13 + wave(t, 1.8, 3), 11], [13 + wave(t, 1.8, 3), 11]] }),
      front: t => { const x = 36 + wave(t, 1.8, 3); box(x - 10, 47, 20, 6, '#DDE3EE', 2, 1.6); for (let i = 0; i < 5; i++) g.rect(x - 8.4 + i * 3.6, 49, 2, 2.4, INK); if (holding()) for (const s of [-1, 1]) paw(x + s * 11, 52); notes(t, 2); bars(t); } },
  ],
  xmas: [
    { pose: t => ({ y: 37, happy: sin(t * 0.8) > -0.3, dance: 3, hands: [[-15, 15], [15, 15]] }),
      front: t => { g.push(36, 59, wave(t, 5.5, 3)); box(-12, -9, 24, 19, '#E0342B', 2); g.rect(-2, -9, 4, 19, '#FFD84D'); g.rect(-12, -2, 24, 4, '#FFD84D'); for (const s of [-1, 1]) { g.ellipse(s * 5, -12, 5.2, 3.6, INK); g.ellipse(s * 5, -12, 3.6, 2.1, '#FFD84D'); } g.pop(); } },
    { pose: t => ({ x: 30, look: 0.8, mouth: bite(t, 1.4) ? 'chew' : 'smile', happy: sin(t * 0.6) > 0.4, hands: [[-24, 8], [23, 6 + wave(t, 1.4, 2)]] }),
      front: t => { const y = wave(t, 1.4, 2); for (const [color, w] of [[INK, 8], ['#FFFFFF', 5]]) { g.line([55, 66 + y, 55, 38 + y], color, w); g.arc(60, 38 + y, 5, 6, 180, 360, color, w); g.line([65, 38 + y, 65, 41 + y], color, w); } for (let i = 0; i < 4; i++) g.line([53, 63 - i * 7 + y, 57, 60 - i * 7 + y], '#E0342B', 3); } },
    { pose: t => ({ x: 27, look: 1, down: -0.4, happy: sin(t * 0.7) > 0.5, hands: [[-24, 8], [21, -8 + wave(t, 1.6, 5)]] }),
      front: t => { fir(58, 62, 1.1, t); const y = 34 + wave(t, 1.6, 5); g.ellipse(48, y, 4.6, 4.6, INK); g.ellipse(48, y, 3.2, 3.2, '#FFD84D'); } },
  ],
  halloween: [
    { pose: t => ({ y: 35, look: wave(t, 0.8), happy: sin(t * 0.9) > 0.3, hands: [[-16, 17], [16, 17]] }),
      front: t => { const on = sin(t * 9) + sin(t * 5.3) > -0.6 ? '#FFE27A' : '#FFB13D', parts = [[27, 9], [45, 9], [36, 10]]; g.rect(34.5, 47.5, 3, 4, '#4FA36B', 1); for (const [x, r] of parts) g.ellipse(x, 60, r + 1.5, 11.5, INK); for (const [x, r] of parts) g.ellipse(x, 60, r, 10, x === 36 ? '#FF8A2B' : '#F2741A'); g.shape([26, 59, 33, 59, 29.5, 53], on); g.shape([39, 59, 46, 59, 42.5, 53], on); g.shape([25, 62, 30, 64, 33, 62, 36, 64, 39, 62, 42, 64, 47, 62, 42, 68, 30, 68], on); } },
    { pose: t => { const boo = t % 5 > 3.4; return { x: 27, look: 1, boo, mouth: boo ? 'big' : 'smile', hands: boo ? [[-24, -12], [23, -10]] : [[-24, 8], [24, 8]] }; },
      front: t => { const x = 57 + (t % 5 > 3.4 ? wave(t, 30, 1) : 0), y = 33 + wave(t, 1.8, 4); for (const [e, color] of [[1.6, INK], [0, '#FFFFFF']]) { g.ellipse(x, y, 10 + e, 11 + e, color); g.rect(x - 10 - e, y, 20 + e * 2, 13 + e, color); for (let i = 0; i < 3; i++) g.ellipse(x - 6.6 + i * 6.6, y + 13, 3.4 + e, 3.4 + e + wave(t + i, 5), color); } g.ellipse(x - 4, y, 1.9, 2.8, INK); g.ellipse(x + 3, y, 1.9, 2.8, INK); g.ellipse(x - 0.5, y + 6, 2, 2.4, INK); } },
  ],
  newyear: [
    { pose: t => ({ x: 33, happy: sin(t * 0.7) > -0.2, mouth: 'big', look: 0.6, hands: [[-25, -10 + wave(t, 5, 4)], [23, -8 + wave(t, 4, 3)]] }),
      front: t => { const y = 33 + wave(t, 4, 3); g.line([56, y + 2, 61, y - 14], '#C9D3E6', 1.8); for (let i = 0; i < 10; i++) { const a = i * 0.63 + t * 7, r = 4 + abs(wave(t * 3 + i * 2.1, 5, 7)); g.line([61, y - 15, 61 + cos(a) * r, y - 15 + sin(a) * r], i % 2 ? '#FFF3C4' : '#FFD84D', 1.2); } g.ellipse(61, y - 15, 2.6, 2.6, '#FFFFFF'); } },
    { pose: t => ({ x: 32, look: 0.8, happy: bite(t, 0.8), mouth: bite(t, 0.8) ? 'o' : 'smile', hands: [[-24, 8], [23, 5 + wave(t, 1.6, 2)]] }),
      front: t => { g.push(57, 44 + wave(t, 1.6, 2), wave(t, 1.6, 6)); g.line([0, 8, 0, 18], '#E6F2FF', 2); g.line([-5, 19, 5, 19], '#E6F2FF', 2.4); g.shape([-6, -13, 6, -13, 4, 7, -4, 7], INK); g.shape([-4.6, -12, 4.6, -12, 2.8, 6, -2.8, 6], '#E6F2FF'); g.shape([-4.2, -7, 4.2, -7, 2.8, 6, -2.8, 6], '#FFD84D'); for (let i = 0; i < 3; i++) g.ellipse(wave(t + i, 3, 1.6), 5 - (t * 0.7 + i / 3) % 1 * 11, 0.9, 0.9, '#FFFFFF'); g.pop(); } },
  ],
  birthday: [
    { pose: t => ({ y: 49, size: 0.84, happy: true, mouth: 'big', dance: 4, hands: [[-25, -8 + wave(t, 6, 5)], [25, -8 - wave(t, 6, 5)]] }),
      front: t => { bubble(36, 13, 33, 10, 2); g.text(user.name && t % 5 > 2.5 ? user.name + '!' : 'Alles Gute', 36, 13.5, 14, '#D8438F', 'center', 56, 'narrow'); } },
    { pose: t => ({ y: 34, happy: sin(t * 0.8) > 0, mouth: bite(t, 0.9) ? 'o' : 'smile', down: 0.5, hands: [[-21, 17], [21, 17]] }),
      front: t => { box(17, 57, 38, 15, '#8A5A3C', 3, 1.6); g.rect(17, 57, 38, 5, '#FFFFFF', 2); for (let i = 0; i < 5; i++) g.ellipse(21 + i * 7.5, 62, 2.6, 2.6 + i % 2 * 1.4, '#FFFFFF'); for (let i = 0; i < 3; i++) { const x = 26 + i * 10; g.rect(x - 1.5, 48, 3, 9, LIGHTS[i + 1], 1); g.ellipse(x, 45, 2, 3.4 + wave(t + i, 11, 0.6), '#FFB13D'); g.ellipse(x, 45.6, 1, 1.8, '#FFF3C4'); } } },
    { pose: t => ({ x: 31, happy: idea > 0, look: 0.6, dance: 3, hands: [[-25, 8], [23, -2 + wave(t, 1.3, 2)]] }),
      front: t => { for (let i = 0; i < 3; i++) { const x = [50, 62, 57][i] + wave(t + i, 1.1, 2), y = [17, 15, 25][i] + wave(t + i, 1.5, 1.5); g.curve([x, y + 8, x, y + 14, 55, 42 + wave(t, 1.3, 2)], '#FFFFFFB0', 1); g.ellipse(x, y, 7, 8.5, LIGHTS[i * 2]); g.ellipse(x - 2.4, y - 3, 1.6, 2.4, '#FFFFFF90'); } } },
  ],
  alarm: [
    { pose: t => ({ x: 33, y: 49, size: 0.84, mouth: 'big', boo: sin(t * 3) > 0, hands: [[-25, 2 + wave(t, 14, 5)], [23, -7 + wave(t, 9, 3)]] }),
      front: t => { const s = wave(t, 9, 3); g.line([62, 60, 62, 4], INK, 4); g.line([62, 60, 62, 4], '#E8BE6A', 2); g.shape([61, 4, 61, 25, 32, 24 + s, 4, 26 - s, 4, 5 - s, 32, 3 + s], INK); g.shape([60, 6, 60, 23, 32, 22 + s, 6, 24 - s, 6, 7 - s, 32, 5 + s], '#FFFFFF'); g.text(flagName(), 33, 14.5, 15, '#E0342B', 'center', 48, 'narrow'); } },
    { pose: t => ({ x: 24, y: 50, size: 0.8, look: 1, mouth: 'big', lean: -4, hands: [[-24, 4 + wave(t, 14, 4)], [20, 6]] }),
      front: t => { const s = 1 + abs(wave(t, 8, 0.08)); g.push(49, 54, -22, s); g.rect(-5, 0, 6, 10, INK, 2); g.rect(-11, -4.5, 9, 9, INK, 3); g.shape([-5, -5, 11, -11, 11, 11, -5, 5], INK); g.shape([-4, -3, 10, -8, 10, 8, -4, 3], '#FFD84D'); g.rect(-9, -2.5, 6, 5, '#FF6B5E', 1.5); g.ellipse(11, 0, 4.4, 11, INK); g.ellipse(11, 0, 2.6, 8.6, '#FFF3C4'); g.pop(); bubble(37, 13, 31, 10, 14); g.text(flagName() + '!', 37, 13.5, 14, '#E0342B', 'center', 52, 'narrow'); } },
    { pose: t => ({ y: 49, size: 0.84, hot: true, mouth: 'big', dance: 4, hands: [[-25, -12 + wave(t, 15, 5)], [25, -12 - wave(t, 15, 5)]] }),
      front: t => { bubble(36, 13, 31, 10, 2); g.text(flagName() + '!', 36, 13.5, 14, '#E0342B', 'center', 52, 'narrow'); for (let i = 0; i < 3; i++) { const a = (t * 1.1 + i / 3) % 1; g.ellipse([12, 60, 20][i], 34 + a * 24, 2, 3.2, '#8FD3FF'); } } },
  ],
};
/** Its paws are on what it plays with, and not in the air for something else. */
const holding = () => !change && !act && (away() || hello <= 0);
/** One beat of the guitar: the body swings, one paw strums and the other one changes the chord every second bar. */
const strum = t => ({ y: 35 - abs(wave(t, 5.5, 2)), lean: wave(t, 2.75, 5), hit: wave(t, 11, 4.5), fret: [0, 6, 3, 8][Math.floor(t / 1.15) % 4] });
/** Lies across the belly, with the neck up to the right. */
function guitar(t) {
  const { y, lean, hit, fret } = strum(t), wood = '#F2A04A';
  g.push(33, y + 21, -27 + lean * 0.5);
  g.rect(8, -3.6, 27, 7.2, INK, 2); g.rect(33, -5, 10, 10, INK, 3);
  for (const [grow, color] of [[1.8, INK], [0, '#B9612A']]) { g.ellipse(-8, 0, 12 + grow, 11.5 + grow, color); g.ellipse(6, 0, 9 + grow, 9 + grow, color); }
  g.ellipse(-8, -0.8, 10.6, 10, wood); g.ellipse(6, -0.8, 7.8, 7.6, wood);
  g.rect(6, -2, 28, 4, '#7A4327'); g.rect(34.5, -3.4, 7, 6.8, '#9A5A34', 2);
  for (let i = 0; i < 4; i++) g.line([15 + i * 5, -2, 15 + i * 5, 2], '#F3EFE8', 0.9);
  g.ellipse(-1, 0, 3.4, 3.4, INK); g.rect(-13, -4, 3, 8, '#7A4327', 1);
  for (const s of [-1, 1]) g.line([-11.5, s, 35, s], '#FFFFFFC0', 0.7);
  if (holding()) { paw(17 + fret, 2.5); paw(-2, hit); }
  g.pop();
}
/** The bars of the cell, bent apart in the middle, where it looks through. */
function bars(t, pull = 0) {
  const shake = act?.kind === 'rattle' ? wave(t, 42, 1.6) : 0;
  for (const y of [2, 65]) { g.rect(-2, y - 1.5, 76, 8, INK); g.rect(-2, y, 76, 5, '#8E99B3'); }
  for (const [x, bend] of [[5, 0], [24, -7 - pull], [48, 7 + pull], [67, 0]]) {
    const way = [-6, 8, 22, 36, 50, 64, 78].flatMap(y => [x + shake + bend * Math.exp(-(((y - 38) / 17) ** 2)), y]);
    g.curve(way, INK, 7.4); g.curve(way, '#B4BED3', 4.4); g.curve(way.map((v, i) => i % 2 ? v : v - 1), '#E4E9F3', 1.2);
  }
  if (!change && (!act || act.kind === 'rattle')) return s => paw(36 + s * (19 + pull) + shake, 45);
}
function notes(t, count = 3) { for (let i = 0; i < count; i++) { const a = (t * 0.5 + i / count) % 1; note((count > 2 ? 8 : 6) + i * (count > 2 ? 27 : 56) + wave(a, 6, 3), 30 - a * 30, 1.1, ['#FFD84D', '#8FF0C0', '#FF9CCD'][i] + alpha(1.5 - a)); } }
let shownFlag = '';
const flagName = () => shownFlag = flagged ? `${flagged.name} ${Math.round(flagged.value)}${/^[%°]$/.test(flagged.unit) ? flagged.unit : ''}` : shownFlag || 'CPU';

// ---- What it can wear. It goes on and off from above.

const WEAR = {
  phones: () => { g.arc(0, -2, 25, 22, 195, 345, INK, 5); g.rect(-29, -10, 9, 15, '#FF4D6D', 4); g.rect(20, -10, 9, 15, '#FF4D6D', 4); },
  headset: () => { g.arc(0, -2, 25, 22, 195, 345, INK, 4); g.rect(-29, -9, 8, 13, '#5865F2', 4); g.rect(21, -9, 8, 13, '#5865F2', 4); g.curve([25, 3, 21, 14, 11, 13], INK, 2.6); g.ellipse(10, 13, 3, 2.4, INK); },
  glasses: o => { for (const s of [-1, 1]) g.arc(s * 9 + (o.look ?? look) * 1.5, -0.5 + (o.down || 0), 8, 8, 0, 360, '#E8BE6A', 2); g.line([-1, -0.5, 1, -0.5], '#E8BE6A', 2); },
  cinema: () => { g.rect(-21, -9, 42, 15, '#FFFFFF', 3); g.rect(-18, -6.5, 15, 10, '#E0342B', 2); g.rect(3, -6.5, 15, 10, '#2B8AF0', 2); g.line([-15, 1, -11, -4], '#FFFFFF80', 2); g.line([6, 1, 10, -4], '#FFFFFF80', 2); },
  goggles: (o, t) => { g.line([-25, -3, 25, -3], INK, 6); g.rect(-21, -11, 42, 18, INK, 6); g.rect(-18.5, -8.5, 37, 13, '#4A4560', 4); g.rect(-14, -5, 28, 5, LIGHTS[Math.floor(t * 3) % 5], 2.5); },
  cap: (o, t) => {
    const swing = wave(t, 1.5, 1.2), hood = [-20, -12, -19, -23, -9, -31, 5, -33, 17, -28, 25, -18, 29 + swing, -6, 24 + swing, -5, 19, -13, 0, -15];
    g.blob(grown(hood, 2.2), INK); g.blob(hood, '#6D8BFF');
    g.curve([-8, -29, -5, -23, -6, -17], '#9DB2FF', 3); g.curve([7, -31, 11, -24, 10, -17], '#9DB2FF', 3);
    g.curve([-20, -13, 0, -18, 20, -13], INK, 9.6); g.curve([-20, -13, 0, -18, 20, -13], '#FFFFFF', 6);
    g.ellipse(27 + swing, -4, 6, 6, INK); g.ellipse(27 + swing, -4, 4.4, 4.4, '#FFFFFF');
  },
  curls: () => {
    const locks = []; for (let i = 0; i < 11; i++) { const a = PI * (0.93 + i / 10 * 1.14); locks.push([cos(a) * 25, -6 + sin(a) * 20, i % 2 ? 6.6 : 7.4]); }
    for (const [grow, color] of [[2, INK], [0, '#8A4B2A']]) { for (const [x, y, r] of locks) g.ellipse(x, y, r + grow, r + grow, color); g.ellipse(0, -23, 17 + grow, 9 + grow, color); }
    for (const [x, y, r] of locks) g.arc(x, y, r * 0.5, r * 0.5, 150, 400, '#B87344', 1.8);
  },
  convict: () => { g.rect(-20, -32, 40, 19, INK, 6); g.rect(-18, -30, 36, 15, '#FFFFFF', 4.5); for (const x of [-13, -4, 5, 14]) g.rect(x - 2.2, -30, 4.4, 15, INK); g.rect(-22, -18, 44, 6, INK, 3); g.rect(-20, -16.6, 40, 3.2, '#FFFFFF', 1.6); },
  santa: (o, t) => { g.push(0, -17, wave(t, 2, 4)); g.shape([-16, 0, 16, 0, 12 + wave(t, 2, 3), -20], INK); g.shape([-13, 0, 13, 0, 11 + wave(t, 2, 3), -17], '#E0342B'); g.line([-14, 0, 14, 0], '#FFFFFF', 6); g.ellipse(13 + wave(t, 2, 3), -17, 4, 4, '#FFFFFF'); g.pop(); },
  witch: (o, t) => { g.push(0, -16, -5 + wave(t, 1.6, 2)); g.ellipse(0, 0, 25, 5, INK); g.ellipse(0, -0.6, 23, 3.4, '#4B2A85'); g.shape([-13, 0, 13, 0, 8, -12, 12 + wave(t, 1.6, 2), -22, -1, -17], INK); g.shape([-11, -1.5, 11, -1.5, 6, -12, 9 + wave(t, 1.6, 2), -19.5, 0, -15.5], '#4B2A85'); g.line([-10.5, -3.6, 10.2, -3.6], '#FF8A2B', 3.6); g.pop(); },
  party: (o, t) => { g.push(0, -17, 5 + wave(t, 2, 3)); g.shape([-12, 1, 12, 1, 0, -22], INK); g.shape([-9.6, -0.6, 9.6, -0.6, 0, -19], '#2B8AF0'); g.line([-6.4, -6, 8.4, -2.6], '#FFD84D', 2.6); g.line([-3.4, -12, 4.6, -9.6], '#FF6B7E', 2.4); for (let i = 0; i < 6; i++) g.ellipse(cos(i * 1.05) * 3.2, -21 + sin(i * 1.05) * 3.2, 2, 2, LIGHTS[i % 5]); g.pop(); },
};
/** The hats of the option, in its order. The first is the one of a special day. */
const HATS = ['', 'party', 'witch', 'santa'];
const HEAD = ['cap', 'convict', 'curls'];

// ---- The face, for the light ones

/** What it is seen doing: on the way to the next thing first still the old one. */
const shownMood = () => change && now - change.from < CHANGE * 0.45 ? change.mood : mood;
const shut = t => t > blink && t < blink + 0.14;
/** The edge of a soft body. */
function soft(rx, ry, t, o) { const p = [], n = 14; for (let i = 0; i < n; i++) { const a = i / n * PI * 2, r = 1 + wave(t * 2.2 + i * 1.9, 1, o.wob) + wave(t * 26 + i * 2.4, 1, jolt * 0.07); p.push(cos(a) * rx * r * (1 + Math.max(0, sin(a)) * o.wide), Math.min(sin(a) * ry * r, ry * o.flat)); } return p; }
const grown = (p, k) => { const q = []; for (let i = 0; i < p.length; i += 2) { const l = Math.hypot(p[i], p[i + 1]) || 1; q.push(p[i] * (1 + k / l), p[i + 1] * (1 + k / l)); } return q; };
const nub = (x, y, color, r = 5) => { g.ellipse(x, y, r + 2, r + 1.2, INK); g.ellipse(x, y, r, r - 0.8, color); };
function plaster(x, y) { g.push(x, y, -8); g.rect(-8, -3, 16, 6, '#FFB07A', 3); g.rect(-3, -3, 6, 6, '#FFD2B0', 1); g.pop(); }
/** Eyes d from the middle at y with the size r, and the mouth at my. */
function face(t, o, d, r, y, my) {
  const lx = (o.look ?? look) * 2.6, ly = (o.down || 0) * 2.4, x = lx * 0.5;
  for (const s of [-1, 1]) {
    const ex = s * d + lx, px = s * d + lx * 0.4, k = o.boo ? 1.35 : 1;
    if (o.angry) { g.ellipse(ex, y + 1, r * 0.8, r * 0.95, INK); g.ellipse(ex + r * 0.25, y - r * 0.1, r * 0.28, r * 0.3, '#FFFFFF'); g.line([ex - s * r * 1.1, y - r * 0.5, ex + s * r * 1.3, y - r * 1.6], INK, 2.8); }
    else if (o.sleep) g.arc(px, y, r, r * 0.7, 15, 165, INK, 2.4);
    else if (o.happy || o.wink && s > 0) g.arc(px, y + r * 0.5, r, r, 200, 340, INK, 2.8);
    else if (o.dizzy) for (let i = 0; i < 2; i++) g.arc(px, y, 1.8 + i * 2.6, 1.8 + i * 2.6, t * 400 + i * 120, t * 400 + i * 120 + 250, INK, 1.7);
    else if (o.hot) g.line([px + s * r, y - r * 0.8, px - s * r * 0.5, y, px + s * r, y + r * 0.8], INK, 2.6);
    else if (shut(t)) g.line([px - r, y, px + r, y], INK, 2.4);
    else { g.ellipse(ex, y + ly, r * 0.85 * k, r * 1.2 * k, INK); g.ellipse(ex + r * 0.28, y + ly - r * 0.5, r * 0.32, r * 0.36, '#FFFFFF'); g.ellipse(ex - r * 0.3, y + ly + r * 0.5, r * 0.16, r * 0.18, '#FFFFFF'); }
  }
  if (o.plaster) plaster(x, my);
  else if (o.mouth === 'o') g.ellipse(x, my, 2.5, 2.8, INK);
  else if (o.mouth === 'big') { g.ellipse(x, my + 1, 4.4, 4.6, INK); g.ellipse(x, my + 3, 2.8, 2, '#FF6B7E'); }
  else if (o.mouth === 'chew') g.ellipse(x, my, 3.4 + wave(t, 11, 0.9), 2 + wave(t, 11, 1), INK);
  else if (o.mouth === 'sulk') g.arc(x, my + 3.4, 3.8, 3.8, 200, 340, INK, 2.4);
  else if (o.mouth === 'flat') g.line([x - 3.4, my, x + 3.4, my], INK, 2.2);
  else if (o.mouth === 'kiss') g.ellipse(x, my, 2.2, 2.4, '#FF4D6D');
  else g.arc(x, my - 3, 3.8, 3.8, 20, 160, INK, 2.2);
}

// ---- From one thing to the next: it takes off what it wears, walks over to the next scene and puts on what it needs there

const step = t => ({ ...REST, y: 42 - abs(wave(t, 9, 3)), look: 0.9, lean: 3 + wave(t, 9, 4), dance: 0.01, walk: true, hands: [[-24, 8 + wave(t, 9, 5)], [24, 8 - wave(t, 9, 5)]] });
/** A pose between two others. What cannot be halfway changes in the middle. */
function between(a, b, share, t) {
  const made = { ...(share < 0.5 ? a : b) }, ha = a.hands || idle(t), hb = b.hands || idle(t);
  for (const name of ['x', 'y', 'size', 'lean', 'down']) made[name] = near(a[name] ?? REST[name], b[name] ?? REST[name], share);
  made.look = near(a.look ?? look, b.look ?? look, share);
  made.hands = ha.map(([x, y], i) => [near(x, hb[i][0], share), near(y, hb[i][1], share)]);
  return made;
}
const UP = [[-19, -15], [19, -15]];
const poseOf = (s, t, pc) => ({ ...REST, ...s.pose(t, pc) });

function paint(t, dt, pc, o) {
  opts = o;
  t += me.key * 1.37; // or else they all breathe in step
  now = t;
  for (const [at, run] of later.filter(l => l[0] <= t)) run();
  later = later.filter(l => l[0] > t);
  if (act?.kind === 'catch' && t - act.from >= act.length) { const { count, friend } = act; act = null; if (count < 6) toss(count + 1, friend.key); else { start('cheer'); tell('cheer'); } }
  if (t > nextFun) fun(t);
  load = near(load, pc.cpu, Math.min(1, dt * 2)); fizz += dt * (0.12 + load * 0.011); jolt = Math.max(0, jolt - dt * 0.9); dent = Math.max(0, dent - dt * 5);
  quiet = pc.playing ? 0 : quiet + dt; hello = Math.max(0, hello - dt);
  switched(pc);
  decide(t, pc);
  if (t > blink + 0.14) blink = t + 1.5 + Math.random() * 4;
  if (t > nextLook) { lookTo = Math.random() * 2 - 1; nextLook = t + 1 + Math.random() * 3; }
  look = near(look, lookTo, Math.min(1, dt * 7));
  if (t > nextIdea) { idea = idea ? 0 : 1 + Math.floor(Math.random() * 3); nextIdea = t + (idea ? 5 : 8 + Math.random() * 12); }

  if (act?.kind === 'rage' && t - act.from >= act.length) { act = null; gone = Date.now() + GONE * (800 + Math.random() * 400); }
  if (gone && (Date.now() > gone || mood === 'alarm')) { gone = 0; hello = 0; start('back'); if (opts.friends) tell('back'); } // a warning is more important than its pride
  if (gone) { change = null; return back(mood, t, pc); }

  const scene = SCENES[mood][version] || SCENES[mood][0];
  let pose = poseOf(scene, t, pc), wears = scene.wear, lift = 0, pan = 1, old = null;
  if (change) {
    const a = (t - change.from) / CHANGE;
    if (a >= 1) change = null;
    else {
      old = SCENES[change.mood][change.version] || SCENES[change.mood][0];
      pan = ease((a - 0.22) / 0.48);
      if (a < 0.22) { const b = ease(a / 0.22); pose = between(poseOf(old, t, pc), step(t), b, t); wears = old.wear; lift = b * 45; if (wears) pose.hands = UP; }
      else if (a < 0.7) { pose = step(t); wears = null; }
      else { const b = ease((a - 0.7) / 0.3); pose = between(step(t), pose, b, t); lift = (1 - ease((a - 0.7) / 0.22)) * 45; if (wears && a < 0.94) pose.hands = UP; }
    }
  }
  if (hello > 0 && !change && !away() && mood !== 'alarm') Object.assign(pose, { happy: true, hands: [pose.hands?.[0] || [-25, 8], [27, -17 + wave(t, 12, 5)]] });
  if (turnTo && t > turnTo.until) turnTo = null;
  if (turnTo && !pose.sleep) { pose.look = look = near(look, turnTo.x, Math.min(1, dt * 12)); pose.down = turnTo.y; pose.lean = (pose.lean || 0) + turnTo.x * 5; }

  const breath = pose.breathe || wave(t, 2.2, 0.015), body = { sx: 1 - breath, sy: 1 + breath, turn: (pose.lean || 0) + (pose.dance ? wave(t, 5.5, pose.dance) : 0), up: pose.dance && !pose.walk ? abs(wave(t, 5.5, 4)) : 0 };
  let extra = null, aside = 0;
  if (act && (OWN[act.kind] || act.kind === 'rage' || act.kind === 'back')) { // it puts away what it holds and comes to the middle
    const a = (t - act.from) / act.length;
    aside = act.kind === 'rage' ? ease(a * 9) : act.kind === 'back' ? ease((1 - a) * 7) : ease(Math.min(a, 1 - a) * 7);
    for (const name of ['x', 'y', 'size', 'down']) pose[name] = near(pose[name], REST[name], aside);
    pose.hands = (pose.hands || idle(t)).map(([x, y], i) => [near(x, idle(t)[i][0], aside), near(y, idle(t)[i][1], aside)]);
    body.turn *= 1 - aside; body.up *= 1 - aside;
    if (aside > 0.5) { pose.noFeet = false; pose.mouth = 'smile'; }
  }
  if (act) { const a = (t - act.from) / act.length; if (a >= 1) act = null; else extra = (OWN[act.kind] || ACTS[act.kind])?.(pose, body, a, t); }
  if (dent) { body.sy *= 1 - dent * 0.18; body.sx *= 1 + dent * 0.1; pose.y += dent * 4; }
  if (afraid) {
    Object.assign(pose, { boo: true, happy: false, sleep: false, dizzy: false, mouth: 'o', hands: [[-22, -14], [22, -14]] });
    pose.x += wave(t, 48, 2.4); body.turn = wave(t, 31, 3); body.up = 2;
    extra = () => { g.text('!', 60, 14 + wave(t, 9, 1.5), 20, '#FFFFFF'); g.text('!', 12, 18 - wave(t, 9, 1.5), 14, '#FFFFFF'); };
  }
  if (opts.keys && (pc.muted || pc.micOff) && !pose.sleep && !pose.over) pose.plaster = true;
  if (opts.keys && pc.deafened && !wears && !change) wears = 'phones';

  if (old) { g.push(-72 * pan, 0); back(change.mood, t, pc); g.pop(); g.push(72 * (1 - pan), 0); back(mood, t, pc); g.pop(); } else back(mood, t, pc);
  for (const [dx, dy, size] of pose.copies || [[0, 0, 1]]) {
    if (!pose.noFeet && opts.back) g.ellipse(pose.x + dx, 67, Math.max(4, 20 - body.up * 0.5) * size, 3, '#00000030');
    g.push(pose.x + dx, pose.y + dy - body.up, body.turn, pose.size * body.sx * size, pose.size * body.sy * size); g.push(0, 0, 0, 0.93);
    monster(t, pose);
    const hat = HATS[opts.hat] || day?.hat;
    if (hat && !HEAD.includes(wears)) { const fit = typeof HAT === 'object' ? HAT : { y: 0, size: 1 }; g.push(0, fit.y, 0, fit.size, fit.size); WEAR[hat](pose, t); g.pop(); }
    if (wears) { g.push(0, -lift); WEAR[wears](pose, t); g.pop(); }
    g.pop(); g.pop();
  }
  if (old) { g.push(-72 * pan, 0); old.front?.(t, pc); g.pop(); }
  g.push(72 * (1 - pan), aside * 80); scene.front?.(t, pc); g.pop();
  extra?.();
  const b = (t - hit) / 0.4;
  if (b < 1) for (let i = 0; i < 7; i++) { const way = PI * (1 + i / 6), from = 27 + ease(b) * 7, to = from + 5 * (1 - b); g.line([pose.x + cos(way) * from, 42 + sin(way) * from, pose.x + cos(way) * to, 42 + sin(way) * to], '#FFFFFF' + alpha(1.2 - b), 2.4); }
}

// ---- Short reactions. Each changes the pose and the body, a goes from 0 to 1, and may give something to draw on top.

const bounce = a => abs(sin(a * PI * 3)) * (1 - a);
const ACTS = {
  heart(pose, body, a) { pose.happy = true; body.up += bounce(a) * 12; return () => { for (let i = 0; i < 5; i++) { const b = clamp(a * 1.5 - i * 0.1, 0, 1); if (b > 0 && b < 1) heart(10 + i * 13 + wave(b, 7, 3), 40 - b * 38, 1.4); } }; },
  giggle(pose, body, a, t) { pose.happy = true; pose.mouth = 'big'; body.turn += wave(t, 38, 5 * (1 - a)); },
  spin(pose, body, a) { pose.happy = true; body.sx *= cos(a * PI * 6); },
  boo(pose, body, a) { pose.boo = a < 0.6; pose.mouth = 'big'; pose.size *= 1 + 0.35 * sin(clamp(a * 1.6, 0, 1) * PI); pose.hands = [[-25, -14], [25, -14]]; },
  kiss(pose, body, a) { pose.happy = true; pose.mouth = 'kiss'; return () => heart(36 + a * 6, 48 - a * 34, 1 + a * 3.5, '#FF4D6D' + alpha(1.3 - a)); },
  /** Squirms and laughs until it cries. */
  tickle(pose, body, a, t) { const b = 1 - a * a; Object.assign(pose, { sleep: false, happy: true, mouth: 'big', hands: [[-13 + wave(t, 23, 4), 12 + wave(t, 19, 3)], [13 + wave(t, 21, 4), 12 - wave(t, 25, 3)]] }); body.turn += wave(t, 27, 10 * b); pose.x += wave(t, 19, 3 * b); body.up += abs(wave(t, 15, 4 * b)); return () => { for (const s of [-1, 1]) for (let i = 0; i < 2; i++) { const c = (a * 3 + i / 2) % 1; g.ellipse(pose.x + s * (17 + c * 13), 33 - sin(c * PI) * 7 + c * 12, 1.8, 2.6, '#8FD3FF' + alpha(1.6 - c * 1.6)); } }; },
  /** Had enough: turns red, stamps its feet, steams and stomps off. Then its place is empty for a while. */
  rage(pose, body, a, t) {
    const b = ease(a * 8), go = clamp((a - 0.55) / 0.43, 0, 1), stamp = abs(sin(t * 13));
    Object.assign(pose, { angry: true, hot: true, happy: false, sleep: false, boo: false, down: 0, look: go > 0 ? 1 : 0, mouth: a < 0.5 && sin(t * 9) > 0 ? 'big' : 'sulk', hands: go > 0 ? [[-24, 8 + wave(t, 13, 6)], [24, 8 - wave(t, 13, 6)]] : [[-25, -4 - stamp * 10], [25, -14 + stamp * 10]] });
    body.up += stamp * (go > 0 ? 5 : 4) * b; body.turn += go > 0 ? 7 + wave(t, 13, 5) : wave(t, 40, 2.5); pose.x += go * go * 82 + go * 6;
    return () => {
      for (let i = 0; i < 6; i++) { const c = (t * 1.5 + i / 6) % 1, s = i % 2 ? 1 : -1; g.ellipse(pose.x + s * (15 + c * 15), 26 - c * 20, 2 + c * 4, 1.8 + c * 3.4, '#FFFFFF' + alpha((1 - c) * b)); }
      if (go === 0) { g.push(59, 17, wave(t, 9, 8), b * (1 + abs(wave(t, 9, 0.12)))); for (const s of [-1, 1]) for (const u of [-1, 1]) g.curve([s * 7, u * 2.4, s * 2.6, u * 2.6, s * 2.4, u * 7], '#FF3B30', 2.8); g.pop(); }
    };
  },
  /** Comes in again, as if nothing had happened, and makes up. */
  back(pose, body, a, t) {
    const way = ease(a / 0.45), walks = a < 0.45, there = clamp((a - 0.45) / 0.55, 0, 1);
    if (walks) pose.x = -36 + way * 72;
    Object.assign(pose, { sleep: false, happy: !walks, look: walks ? 1 : 0, mouth: 'smile', hands: walks ? [[-24, 8 + wave(t, 9, 5)], [24, 8 - wave(t, 9, 5)]] : [[-25, 8], [27, -17 + wave(t, 12, 5) ]] });
    if (walks) { body.up += abs(wave(t, 9, 4)); body.turn += wave(t, 9, 4); } else body.up += bounce(there) * 6;
    if (a > 0.9) pose.hands = pose.hands.map(([x, y], i) => [near(x, idle(t)[i][0], (a - 0.9) * 10), near(y, idle(t)[i][1], (a - 0.9) * 10)]);
    return () => { if (there > 0 && there < 1) heart(14, 30 - there * 18, 0.6 + there, '#FF4D6D' + alpha(1.5 - there * 1.5)); };
  },
  /** Looks up from what it does and waves for a moment. */
  hey(pose, body, a, t) { const b = ease(Math.min(a, 1 - a) * 6), hands = [...(pose.hands || idle(t))]; hands[1] = [near(hands[1][0], 27, b), near(hands[1][1], -16 + wave(t, 14, 5), b)]; Object.assign(pose, { hands, look: near(pose.look ?? look, 0, b), down: near(pose.down, 0, b), happy: a > 0.25 && a < 0.8, mouth: 'smile' }); body.up += bounce(a) * 3; },
  /** Turns over in its sleep. */
  turnover(pose, body, a, t) { pose.mouth = 'chew'; body.turn += sin(a * PI * 2) * 13; pose.x += sin(a * PI * 2) * 5; body.sy *= 1 - sin(a * PI) * 0.08; },
  /** Nobody gets past the guard. */
  /** Shakes the bars. */
  rattle(pose, body, a, t) { Object.assign(pose, { look: 0, down: 0, happy: false, angry: a < 0.8, mouth: a < 0.8 ? 'big' : 'sulk', hands: [[-20, 4], [20, 4]] }); pose.x += wave(t, 42, 1.6); return () => { if (a < 0.8) g.text('!', 60, 16, 20, '#FFD84D'); }; },
  aww(pose, body, a, t) { pose.happy = true; body.turn += wave(t, 6, 4); return () => { for (let i = 0; i < 2; i++) { const b = clamp(a * 1.3 - i * 0.25, 0, 1); if (b > 0 && b < 1) heart(20 + i * 32, 26 - b * 20, 1.2); } }; },
  cheer(pose, body, a, t) { pose.happy = true; pose.mouth = 'big'; body.up += abs(sin(a * PI * 4)) * 7; pose.hands = [[-25, -17 + wave(t, 16, 3)], [25, -17 - wave(t, 16, 3)]]; },
  fright(pose, body, a, t) { pose.sleep = false; pose.boo = true; pose.mouth = 'o'; body.up += sin(clamp(a * 4, 0, 1) * PI) * 13; pose.x += wave(t, 45, 2.2 * (1 - a)); pose.hands = [[-22, -14], [22, -14]]; return () => g.text('!', 60, 14, 20, '#FFFFFF'); },
  worry(pose, body, a, t) { pose.mouth = 'o'; pose.hands = [[-12, 14], [12, 14]]; return () => g.text('?', 60, 14 + wave(t, 4, 2), 18, '#FFFFFF'); },
  wave(pose, body, a, t) { pose.happy = true; pose.hands = [[-25, 8], [27, -17 + wave(t, 14, 6)]]; },
  hop(pose, body, a) { pose.happy = true; body.up += sin(a * PI) * 15; pose.hands = [[-25, -18], [25, -18]]; },
  /** The hands over the mouth, with wide eyes. */
  hush(pose, body, a, t) { const b = ease(Math.min(a * 5, (1 - a) * 5)); Object.assign(pose, { over: true, happy: false, boo: a < 0.6, mouth: 'flat', down: 0, look: 0, hands: [[near(-25, -5, b), near(9, 8, b)], [near(25, 5, b), near(9, 8, b)]] }); body.turn += wave(t, 30, 2 * (1 - a)); },
  ears(pose, body, a, t) { const b = ease(Math.min(a * 5, (1 - a) * 5)); Object.assign(pose, { over: true, happy: true, mouth: 'flat', hands: [[near(-25, -22, b), near(9, -4, b)], [near(25, 22, b), near(9, -4, b)]] }); body.turn += wave(t, 8, 5 * b); },
  freed(pose, body, a) { pose.happy = true; pose.mouth = 'big'; pose.over = true; body.up += sin(a * PI) * 8; pose.hands = [[-26, -14], [26, -14]]; },
  /** Points to the key that was pressed. */
  point(pose, body, a, t) { const { dx, dy } = act.friend, b = ease(Math.min(a * 5, (1 - a) * 5)), s = dx < 0 ? 0 : 1, to = dx ? [Math.sign(dx) * 30, clamp(dy, -1, 1) * 15] : [12, dy < 0 ? -29 : 25], hands = [...(pose.hands || idle(t))]; hands[s] = [near(hands[s][0], to[0] + wave(t, 12, 1.5), b), near(hands[s][1], to[1], b)]; pose.hands = hands; pose.mouth = 'o'; pose.far = true; },
  throw(pose, body, a, t) { pose.mouth = 'smile'; return carry(pose, t, true); },
  catch(pose, body, a, t) { pose.mouth = 'o'; return carry(pose, t, false); },
  wake(pose, body, a, t) { Object.assign(pose, { sleep: false, mouth: 'flat' }); body.turn += wave(t, 20, 2); return () => g.text('hm?', 56, 14, 13, '#FFFFFF'); },
  dizzy(pose, body, a, t) { Object.assign(pose, { sleep: false, dizzy: true, happy: false, mouth: 'o' }); body.turn += wave(t, 5, 12); return () => { for (let i = 0; i < 4; i++) { const b = t * 4 + i * PI / 2; g.push(36 + cos(b) * 24, 10 + sin(b) * 5, t * 200); g.shape([0, -4, 1.2, -1.2, 4, 0, 1.2, 1.2, 0, 4, -1.2, 1.2, -4, 0, -1.2, -1.2], '#FFD84D'); g.pop(); } }; },
};
function carry(pose, t, out) {
  const { dx, dy } = act.friend, b = clamp((t - act.from) / 0.6, 0, 1);
  pose.hands = [[-15, -21], [15, -21]]; pose.y += 5; pose.happy = !out && b === 1;
  return () => { if (!out) ball(dx, dy, 1 - b); else if (b < 1) ball(dx, dy, b); };
}
