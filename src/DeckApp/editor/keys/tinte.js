key({
  name: 'Tinte',

  options: {
    look: variant('Farbe', ['Schwarz', 'Königsblau', 'Bordeaux', 'Flaschengrün', 'Violett', 'Petrol', 'Rost', 'Pflaume', 'Schiefer', 'Eigene Farbe'], 0),
    color: color('Eigene Farbe', '#3A2A6E'),
    hat: variant('Hut', ['Nur an Feiertagen', 'Partyhut', 'Hexenhut', 'Santa-Hut'], 0),
    back: check('Hintergrund', true),
    game: check('Spielt bei Spielen mit', true),
    video: check('Schaut Videos mit', true),
    music: check('Tanzt zu Musik', true),
    work: check('Arbeitet mit', true),
    chat: check('Redet bei Chats mit', true),
    rest: check('Macht Pause und schläft', true),
    lock: check('Sitzt hinter Gittern, wenn der PC gesperrt ist', true),
    keys: check('Reagiert auf gedrückte Tasten', true),
    alarm: check('Warnt bei zu hohen Messwerten', true),
    alarm_limits: limits('Messwerte', 'cpu.temp 90; gpu.temp 90'),
    days: check('Feiert Feiertage mit', true),
    days_xmas: check('Weihnachten', true),
    days_halloween: check('Halloween', true),
    days_newyear: check('Silvester', true),
    days_birthday: check('Dein Geburtstag', true),
    friends: check('Spielt mit anderen Buddies', true),
  },

  draw(g, o, value, t, dt, pc) { paint(t, dt, pc, o); },

  // How it reacts by itself when pressed or when another one does something. What the key triggers goes in press, hold and double.
  touch: () => poke(),
  // When the key is dragged off the deck to delete it, it gets scared.
  leave: (o, value, on) => { afraid = on; },
  hear: (what, from, mine) => listen(what, from, mine),
});

// Tinte: a black drop for a single key. The color of its eyes shows what it is doing.
// The first is the color of the key, the others are inks: royal blue, bordeaux, bottle green, violet, petrol, rust, plum and slate.
const LOOKS = ['#15131F', '#1C2F8A', '#7D1636', '#12563A', '#4C1E8C', '#0B5668', '#83380F', '#6B1768', '#3D4A5E'];
const mine = () => LOOKS[me.look] || opts.color;
const GLOW = { stand: '#4DE8FF', video: '#FFD84D', music: '#B48CFF', game: '#6DFF8A', work: '#3FE0A0', create: '#FF9CCD', chat: '#8FA0FF', rest: '#FFB05C', sleep: '#5F7FB8', locked: '#FFD84D', alarm: '#FF5A3D', xmas: '#6DFF8A', halloween: '#FF9A3D', newyear: '#FFD84D', birthday: '#FF9CCD' };
const glow = (t, kind = shownMood()) => kind === 'video' ? flicker(t) : GLOW[kind];
/** It is dark itself, so its rooms are light and have the color of its eyes. */
function room(kind, t, pc) {
  if (kind === 'locked') return ROOMS.locked();
  const c = glow(t, kind);
  g.rect(0, 0, 72, 72, kind === 'sleep' ? '#3A4670' : '#F4F2FA'); g.fade(0, 0, 72, 72, c + '40', c + 'C0');
}
function monster(t, o) {
  const c = o.angry ? '#FF4A3D' : act && !o.hot ? '#FF7AD9' : glow(t), dark = mine(); 
  for (const [x, y] of o.hands || []) g.ellipse(Math.sign(x) * Math.min(abs(x), o.far ? 32 : 25), y, 5, 4.6, dark);
  if (!o.sleep) for (let i = 0; i < 3; i++) { const a = (t * 0.4 + i / 3) % 1; g.ellipse(wave(t + i * 2, 1, 14), -28 - a * 12, 3.2 * (1 - a), 3.2 * (1 - a), dark); }
  g.push(0, 2); g.blob(soft(23.5, 23, t, { wob: o.hot ? 0.07 : 0.035, wide: 0.16, flat: 0.98 }), dark); g.shape([-9, -18, 9, -18, wave(t, 2, 4) + jolt * wave(t, 18, 6), -32], dark); g.curve([-16, -8, -12, -16, -5, -19], '#FFFFFF50', 3.4);
  const lx = (o.look ?? look) * 3, ly = (o.down || 0) * 3;
  for (const s of [-1, 1]) { const x = s * 9 + lx, y = -2 + ly;
    if (o.sleep || shut(t) && !o.happy) g.rect(x - 5, y, 10, 3, c, 1.5); else if (act && act.kind === 'heart') heart(x, y - 2, 1.2, c); else if (o.happy) g.arc(x, y + 2, 4.6, 5, 200, 340, c, 3.4);
    else if (o.dizzy) for (let i = 0; i < 2; i++) g.arc(x, y, 2 + i * 3, 2 + i * 3, t * 400 + i * 120, t * 400 + i * 120 + 250, c, 2); else if (o.hot) g.shape([x - s * 6, y - 1, x + s * 6, y - 7, x + s * 5, y + 5, x - s * 4, y + 5], c); 
    else { const k = o.boo ? 1.35 : 1; g.ellipse(x, y, 6.5 * k, 8.5 * k, c + '40'); g.ellipse(x, y, 4.6 * k, 6.6 * k, c); } }
  if (o.plaster) plaster(lx * 0.5, 10); else if (o.mouth === 'big' || o.mouth === 'o') g.ellipse(lx * 0.5, 10, o.mouth === 'o' ? 2.2 : 4, o.mouth === 'o' ? 2.4 : 3.4, c); else if (o.mouth === 'chew') g.ellipse(lx * 0.5, 10, 3 + wave(t, 11, 1), 1.6 + wave(t, 11, 0.8), c);
  g.pop();
  if (o.over) for (const [x, y] of o.hands) { g.ellipse(x, y, 6, 5.4, c); g.ellipse(x, y, 4.6, 4, dark); } // or the black hands would not show on the black body
}
const paw = (x, y) => g.ellipse(x, y, 5, 4.6, mine());
/** What it does when pressed: the first ones only Tinte can do. */
const TOUCH = ['splash', 'dive', 'doodle', 'boo', 'spin', 'giggle'];
/** Ink has to show on the light rooms and without a background. */
const ink2 = t => opts.back ? mine() : glow(t);
const OWN = {
  /** Sprays ink all over the picture, and it runs down. */
  splash(pose, body, a, t) {
    const crouch = a < 0.1 ? sin(a / 0.1 * PI) : 0, air = clamp((a - 0.1) / 0.24, 0, 1);
    body.sy *= 1 - crouch * 0.25; body.sx *= 1 + crouch * 0.12; pose.y += crouch * 6; body.up += sin(air * PI) * 13; pose.boo = a > 0.3 && a < 0.55; pose.happy = a < 0.3 || a > 0.6; pose.mouth = pose.boo ? 'o' : 'big';
    if (air > 0 && air < 1) pose.hands = [[-25, -15], [25, -15]];
    return () => { for (let i = 0; i < 7; i++) {
      const x = [9, 61, 22, 50, 5, 67, 36][i], y = [14, 11, 5, 24, 44, 46, 10][i], b = ease((a - 0.14 - i * 0.012) / 0.07), gone = clamp((a - 0.66 - i * 0.02) / 0.2, 0, 1), r = (i % 3 * 1.6 + 4) * b * (1 - gone), run = clamp((a - 0.25) / 0.5, 0, 1) * (8 + i * 5 % 9), c = ink2(t);
      if (r < 0.2) continue;
      g.ellipse(x, y, r, r, c); for (let j = 0; j < 5; j++) { const way = j * 1.26 + i; g.ellipse(x + cos(way) * r * 1.25, y + sin(way) * r * 1.25, r * 0.3, r * 0.3, c); }
      g.line([x, y, x, y + run], c, r * 0.5); g.ellipse(x, y + run, r * 0.4, r * 0.5, c);
    } };
  },
  /** Sinks into a puddle, has a look around and comes up again. */
  dive(pose, body, a, t) {
    const d = ease(a / 0.2) * (1 - ease((a - 0.72) / 0.1)), way = clamp((a - 0.2) / 0.5, 0, 1), air = clamp((a - 0.8) / 0.2, 0, 1);
    body.sy *= 1 - d * 0.9; body.sx *= 1 + d * 0.15; pose.y += d * 22; pose.x += sin(way * PI * 2) * 13; body.up += sin(air * PI) * 11; pose.noFeet = true; pose.happy = a > 0.74; if (d > 0.2) pose.hands = []; else if (air > 0) pose.hands = [[-25, -14], [25, -14]];
    return () => { if (d > 0.9) { const up = ease(Math.min(way * 6, (1 - way) * 6)) * 8, c = glow(t); g.ellipse(pose.x, 63 - up * 0.5, 11, 2 + up, mine()); for (const s of [-1, 1]) g.ellipse(pose.x + s * 4.5 + cos(way * PI * 2) * 2, 62 - up * 0.8, 2.2, sin(t * 2.4) > 0.93 ? 0.6 : 3 * up / 8, c); } };
  },
  /** Draws a heart into the air with its finger. */
  doodle(pose, body, a, t) {
    const at = b => { const w = b * PI * 2; return [53 + 0.62 * 16 * sin(w) ** 3, 17 - 0.62 * (13 * cos(w) - 5 * cos(2 * w) - 2 * cos(3 * w) - cos(4 * w))]; }, done = clamp((a - 0.1) / 0.5, 0, 1), [x, y] = at(done), b = ease(Math.min(a * 8, (0.72 - a) * 10));
    pose.x -= 6 * ease(Math.min(a, 1 - a) * 6); pose.hands[1] = [near(25, x - pose.x, b), near(9, y - pose.y + 3, b)]; pose.far = true; pose.look = a < 0.7 ? 0.8 : 0; pose.down = a < 0.7 ? -0.5 : 0; pose.happy = a > 0.7;
    return () => { if (done <= 0) return; const gone = clamp((a - 0.82) / 0.18, 0, 1), line = []; for (let i = 0; i <= 26 * done; i++) line.push(...at(i / 26)); line.push(x, y); g.push(0, -gone * 8); if (a > 0.62) g.shape(line, '#FF4D6D' + alpha(Math.min((a - 0.62) * 9, 1 - gone))); if (line.length > 3) g.line(line, ink2(t) + alpha(1 - gone), 2.6); g.pop(); };
  },
};
