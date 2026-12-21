key({
  name: 'Glibber',

  options: {
    look: variant('Farbe', ['Mint', 'Himbeere', 'Blaubeere', 'Zitrone', 'Traube', 'Orange', 'Limette', 'Kirsche', 'Cola', 'Eigene Farbe'], 0),
    color: color('Eigene Farbe', '#8FE3D0'),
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

// Glibber: a blob of see-through jelly for a single key. The bubbles in its belly show how hard the CPU works.
// Jelly, edge, shine. The first is the color of the key, the others taste of raspberry, blueberry, lemon, grape, orange, lime, cherry and cola.
const LOOKS = [['#5FF0C0', '#17B890', '#C8FFEA'], ['#FF8FC4', '#D23F88', '#FFDCEC'], ['#6CC5FF', '#2478CC', '#D3EEFF'], ['#FFE066', '#DB9A12', '#FFF7CC'], ['#B79BFF', '#6A45CC', '#E6DCFF'], ['#FFB05C', '#DB6A1C', '#FFE4C4'], ['#B8F25A', '#6CAE14', '#EEFFCB'], ['#FF7A86', '#C4263F', '#FFD0D4'], ['#C78F6A', '#7E4A2C', '#F2D3BD']];
const mine = () => LOOKS[me.look] || [opts.color, mix(opts.color, '#1F2A44', 0.35), mix(opts.color, '#FFFFFF', 0.6)];
function monster(t, o) {
  const c = o.hot ? ['#FF8A5C', '#E8483F', '#FFC2A0'] : mine();
  const hands = () => { for (const [x, y] of o.hands || []) nub(Math.sign(x) * Math.min(abs(x), o.far ? 32 : 25), y, c[0], 4.2); };
  if (!o.over) hands();
  g.push(0, 2); const b = soft(23, 24, t, { wob: 0.04, wide: 0.22, flat: 0.96 }); g.blob(grown(b, 2.5), INK); g.blob(b, c[1]); g.push(0, -2, 0, 0.9, 0.9); g.blob(b, c[0] + 'D0'); g.pop();
  for (let i = 0; i < 7; i++) { const a = (fizz + i / 7) % 1, r = 1.3 + i % 3 * 0.8; g.ellipse(-15 + i * 5 + wave(t + i, 2, 1.5), 19 - a * 36, r, r, '#FFFFFF80'); }
  g.curve([-15, -9, -11, -17, -4, -20], c[2], 4); g.ellipse(2, -20, 2, 1.7, c[2]); for (const s of [-1, 1]) g.ellipse(s * 15, 5, 3, 2, '#FF8FB0A0'); face(t, o, 9, 4.2, -2, 7); g.pop();
  if (o.over) hands();
}
const paw = (x, y) => nub(x, y, mine()[0], 4.2);
/** What it does when pressed: the first ones only Glibber can do. */
const TOUCH = ['melt', 'split', 'fizz', 'jiggle', 'heart', 'giggle'];
const OWN = {
  /** Melts to a puddle and pulls itself together again. */
  melt(pose, body, a) {
    const b = a - 0.72, m = a < 0.72 ? ease(a / 0.3) * (1 - ease((a - 0.5) / 0.22)) : -sin(b * 24) * Math.exp(-b * 9) * 0.3;
    body.sx *= 1 + m * 0.3; body.sy *= 1 - m * 0.64; pose.y += m * 16; pose.noFeet = true; pose.mouth = a < 0.6 ? 'o' : 'big'; pose.happy = a > 0.65; if (m > 0.2) pose.hands = [];
  },
  /** Comes apart into two small ones that hop about and join again. */
  split(pose, body, a, t) {
    const d = ease((a - 0.06) / 0.2) * (1 - ease((a - 0.72) / 0.14)), land = a > 0.84 ? sin((a - 0.84) / 0.16 * PI * 2) * 0.16 : 0;
    pose.happy = true; pose.mouth = 'big'; body.sx *= 1 + land; body.sy *= 1 - land; pose.y += land * 18;
    if (d > 0.01) { pose.hands = []; pose.copies = [-1, 1].map(s => [s * 17 * d, 10 * d - abs(sin(t * 8 + (s > 0 ? 1.3 : 0))) * 11 * d, 1 - 0.46 * d]); }
  },
  /** Bubbles over like lemonade. */
  fizz(pose, body, a, t) {
    const b = ease(Math.min(a, 1 - a) * 5); body.sx *= 1 + wave(t, 21, 0.04 * b); body.sy *= 1 + wave(t, 17, 0.05 * b); pose.mouth = 'o'; pose.happy = a > 0.7; pose.down = -0.6 * b;
    return () => { for (let i = 0; i < 11; i++) { const c = a * 1.9 - i * 0.085; if (c <= 0 || c >= 1) continue; const x = 36 + (i * 17 % 44 - 22) * (0.5 + c * 0.8) + wave(t + i, 5, 2), y = 46 - c * 44, r = 2.2 + i % 3 * 1.3; if (c < 0.88) { g.ellipse(x, y, r, r, mine()[2] + 'A0'); g.arc(x, y, r, r, 0, 360, '#FFFFFF', 1.2); } else for (let j = 0; j < 5; j++) { const way = j / 5 * PI * 2; g.ellipse(x + cos(way) * (r + 2), y + sin(way) * (r + 2), 0.9, 0.9, '#FFFFFF'); } } };
  },
  /** Wobbles like pudding. */
  jiggle(pose, body, a) { const s = sin(a * PI * 9) * (1 - a) * 0.24; jolt = Math.max(jolt, 1 - a); body.sx *= 1 + s; body.sy *= 1 - s; pose.y += s * 18; pose.happy = true; pose.mouth = 'big'; },
};
