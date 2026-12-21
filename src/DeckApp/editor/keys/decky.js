key({
  name: 'Decky',

  options: {
    look: variant('Farbe', ['Violett', 'Beere', 'Minze', 'Ozean', 'Sonne', 'Koralle', 'Graphit', 'Eigene Farbe'], 0),
    color: color('Eigene Farbe', '#FF9F5A'),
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

// Decky: the face of the app as a buddy. It lives on a single key.
// Top, bottom and cheeks. The first is the color of the app, the others are berry, mint, ocean, sun, coral and graphite.
const LOOKS = [['#9B7BFF', '#6D3FE0', '#FF8FB0'], ['#FF86CF', '#C2348F', '#FFC2DE'], ['#74F0CA', '#1FA884', '#FF9CB8'], ['#74C8FF', '#2B6FE0', '#FF9CC0'], ['#FFD86B', '#E3961C', '#FF8F7A'], ['#FFA08A', '#E0533F', '#FFD0C2'], ['#9A96AE', '#504C66', '#FF9CB8']];
/** Decky's head is wide and flat on top, so the hats of the special days are larger and sit lower than on the round ones. */
const HAT = { y: 3, size: 1.22 };
const mine = () => LOOKS[me.look] || [opts.color, mix(opts.color, '#1B1030', 0.35), '#FF9CB8'];
/** The white of the eyes, under the pupils of face(). */
function eyes(t, o) {
  if (!o.angry && (o.sleep || o.happy || o.dizzy || o.hot || shut(t))) return;
  const lx = (o.look ?? look) * 1.3, ly = (o.down || 0) * 1.2, k = o.boo ? 1.3 : 1;
  for (const s of o.wink ? [-1] : [-1, 1]) g.ellipse(s * 10 + lx, -4 + ly, 6.4 * k, 7.4 * k, '#FFFFFF');
}
function monster(t, o) {
  const [top, low, cheek] = o.colors || mine(), squish = 1 + wave(t, 2.2, 0.015) + wave(t, 26, jolt * 0.06);
  if (!o.noFeet) for (const s of [-1, 1]) { const f = o.dance ? wave(t, 5.5, 3) * s : 0; g.rect(s * 10 - 5, 16 + f, 10, 9, low, 4.5); }
  g.push(0, 0, 0, squish, 2 - squish);
  g.rect(-24, -22, 48, 44, o.hot ? '#B83A5E' : low, 14);
  g.rect(-24, -22, 48, 40, o.hot ? '#F2849C' : top, 14);
  g.rect(-17, -18, 15, 4, '#FFFFFF45', 2);
  for (const s of [-1, 1]) g.ellipse(s * 15, 8, 4.6, 3, cheek);
  eyes(t, o); face(t, o, 10, 4, -4, 9);
  g.pop();
  for (const [x, y] of o.hands || [[-25, 9 + wave(t, 2.4, 1)], [25, 9 - wave(t, 2.4, 1)]]) paw(x, y, o);
}
function paw(x, y, o) { const [top, low] = o?.colors || mine(); g.ellipse(x, y, 4.6, 4.6, low); g.ellipse(x, y - 0.7, 3.6, 3.6, top); }
/** What it does when pressed: the first ones only Decky can do. */
const TOUCH = ['click', 'flip', 'rainbow', 'wink', 'heart', 'giggle'];
const OWN = {
  /** Goes down like a key on the deck and springs up again. */
  click(pose, body, a) {
    const down = ease(a / 0.1) * (1 - ease((a - 0.26) / 0.08)), air = clamp((a - 0.33) / 0.5, 0, 1), land = a > 0.83 ? sin((a - 0.83) / 0.17 * PI) : 0;
    body.sy *= 1 - down * 0.36 - land * 0.12; body.sx *= 1 + down * 0.14 + land * 0.07; pose.y += down * 9 + land * 3; body.up += sin(air * PI) * 15;
    pose.happy = a > 0.3; pose.mouth = a > 0.3 ? 'big' : 'flat';
    if (air > 0 && air < 1) pose.hands = [[-25, 9 - sin(air * PI) * 26], [25, 9 - sin(air * PI) * 26]];
    return () => { for (let i = 0; i < 2; i++) { const b = (a - 0.28 - i * 0.1) / 0.45; if (b > 0 && b < 1) g.arc(36, 64, 10 + ease(b) * 30, 2 + ease(b) * 6, 0, 360, '#FFFFFF' + alpha(1 - b), 2.6); } };
  },
  /** A somersault. */
  flip(pose, body, a) {
    const air = clamp((a - 0.12) / 0.6, 0, 1), crouch = a < 0.12 ? sin(a / 0.12 * PI) : a > 0.72 ? sin((a - 0.72) / 0.28 * PI) : 0;
    body.up += sin(air * PI) * 17; body.turn += ease(air) * 360; pose.size *= 1 - sin(air * PI) * 0.18;
    body.sy *= 1 - crouch * 0.2; body.sx *= 1 + crouch * 0.1; pose.y += crouch * 5; pose.happy = true; pose.mouth = 'big';
    if (a > 0.72) pose.hands = [[-25, -15], [25, -15]];
  },
  /** Runs through all its colors. */
  rainbow(pose, body, a, t) {
    const round = [0, 3, 2, 4, 5, 1].map(n => LOOKS[n]), at = a * 9, i = Math.floor(at), one = round[i % 6], two = round[(i + 1) % 6], // neighbours in the rainbow, or else it turns gray in between
      b = ease(Math.min(a, 1 - a) * 6);
    pose.colors = mine().map((own, n) => mix(own, mix(one[n], two[n], ease(at - i)), b));
    pose.happy = true; pose.mouth = 'big'; body.turn += wave(t, 7, 8 * b); body.up += abs(wave(t, 7, 5 * b)); pose.hands = [[-25, 9 - 22 * b + wave(t, 7, 4)], [25, 9 - 22 * b - wave(t, 7, 4)]];
    return () => { for (let n = 0; n < 7; n++) { const c = (a * 2 + n * 0.37) % 1, r = 2.2 * sin(c * PI) * b; g.ellipse(5 + n * 29 % 64, 10 + n * 17 % 34, r, r, LOOKS[n][0]); } };
  },
  /** Winks, with a little star. */
  wink(pose, body, a) {
    const b = ease(Math.min(a, 1 - a) * 7); pose.look = 0; pose.wink = a > 0.14 && a < 0.8; body.turn += b * 8; pose.hands[1] = [near(25, 24, b), near(9, -13, b)];
    return () => { const c = clamp((a - 0.18) / 0.4, 0, 1), r = sin(c * PI) * 10; if (r > 0.1) { g.push(58, 19 - c * 6, c * 90); g.shape([0, -r, r * 0.25, -r * 0.25, r, 0, r * 0.25, r * 0.25, 0, r, -r * 0.25, r * 0.25, -r, 0, -r * 0.25, -r * 0.25], '#FFFFFF'); g.pop(); } };
  },
};
