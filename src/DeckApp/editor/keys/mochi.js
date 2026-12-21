key({
  name: 'Mochi',

  options: {
    look: variant('Farbe', ['Reis', 'Erdbeere', 'Matcha', 'Taro', 'Mango', 'Schoko', 'Blaubeere', 'Sesam', 'Pfirsich', 'Eigene Farbe'], 0),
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

// Mochi: a soft dumpling in many flavors that lives on a single key.
// Body, shadow, feet, cheeks. The first is the color of the key, the others are mochi flavors: strawberry, matcha, taro, mango, chocolate, blueberry, sesame and peach.
const LOOKS = [['#FFF6F2', '#EBC9DA', '#F2C6D8', '#FF9CB8'], ['#FFC9D8', '#E597B0', '#F2A0B8', '#FF6F98'], ['#D3EBAE', '#A0C276', '#B5D48C', '#FF9C9C'], ['#DACAF5', '#B096DB', '#C5AEE8', '#FF8FC0'], ['#FFDF94', '#E3AF4E', '#F5C76C', '#FF9670'], ['#CFA283', '#9C6D4E', '#B07F5E', '#FF9A8A'], ['#BDD5FF', '#88A6E0', '#A3BEF0', '#FF9CC0'], ['#A5A1B4', '#757089', '#8A859C', '#FF9CB8'], ['#FFC7A3', '#E8966A', '#F5AE85', '#FF7F7F']];
const mine = () => LOOKS[me.look] || [opts.color, mix(opts.color, '#1F2A44', 0.25), mix(opts.color, '#1F2A44', 0.12), '#FF8FB0'];
function monster(t, o) {
  const [skin, shade, foot, cheek] = mine();
  if (!o.noFeet) for (const s of [-1, 1]) { const f = o.dance ? wave(t, 5.5, 3) * s : 0; g.rect(s * 9 - 5, 18 + f, 10, 9, INK, 4.5); g.rect(s * 9 - 3, 18 + f, 6, 7, foot, 3); }
  const c = o.hot ? '#FFD3C4' : skin; g.push(0, 1); const b = soft(23.5, 20, t, { wob: 0.02, wide: 0.06, flat: 0.95 });
  g.blob(grown(b, 2.5), INK); g.blob(b, o.hot ? '#F2A08E' : shade); g.push(0, -2.4, 0, 0.94, 0.9); g.blob(b, c); g.pop(); for (const s of [-1, 1]) g.ellipse(s * 16, 5, 4, 2.6, cheek); face(t, o, 9.5, 3.9, -2, 5); g.pop();
  for (const [x, y] of o.hands || [[-24, 9 + wave(t, 2.4, 1)], [24, 9 - wave(t, 2.4, 1)]]) nub(x, y, c, 4);
}
const paw = (x, y) => nub(x, y, mine()[0], 4);
/** What it does when pressed: the first ones only Mochi can do. */
const TOUCH = ['stretch', 'roll', 'pancake', 'puff', 'heart', 'kiss'];
const OWN = {
  /** Gets pulled long like dough and snaps back. */
  stretch(pose, body, a) {
    const b = a - 0.42, long = a < 0.42 ? ease(a / 0.42) * 0.38 : 0.38 * cos(b * 34) * Math.exp(-b * 8);
    body.sy *= 1 + long; body.sx *= 1 - long * 0.5; pose.y -= long * 22; pose.boo = a < 0.42; pose.happy = a > 0.6; pose.mouth = a < 0.6 ? 'o' : 'big';
    if (a < 0.42) pose.hands = [[-25 + ease(a / 0.42) * 9, 9 - ease(a / 0.42) * 33], [25 - ease(a / 0.42) * 9, 9 - ease(a / 0.42) * 33]];
  },
  /** Rolls away to the right and comes back in from the left. */
  roll(pose, body, a) {
    const out = clamp(a / 0.45, 0, 1), back = clamp((a - 0.45) / 0.45, 0, 1), b = 1 - (1 - back) ** 2;
    pose.x = a < 0.45 ? 36 + out * out * 68 : -32 + b * 68; body.turn = a < 0.45 ? out * out * 270 : (b - 1) * 270;
    pose.noFeet = a < 0.82; pose.happy = true; pose.mouth = 'big'; if (a > 0.06 && a < 0.84) pose.hands = [];
  },
  /** Plops flat on the ground and pops up again. */
  pancake(pose, body, a) {
    const flat = ease(a / 0.14) * (1 - ease((a - 0.5) / 0.08)) * 0.62, air = clamp((a - 0.56) / 0.3, 0, 1), land = a > 0.86 ? sin((a - 0.86) / 0.14 * PI) * 0.14 : 0;
    body.sy *= 1 - flat - land; body.sx *= 1 + flat * 0.42 + land * 0.5; pose.y += (flat + land) * 22; body.up += sin(air * PI) * 14; pose.noFeet = flat > 0.2;
    pose.mouth = a < 0.5 ? 'o' : 'big'; pose.happy = a > 0.5; if (flat > 0.2) pose.hands = [[-24, 4], [24, 4]]; else if (air > 0 && air < 1) pose.hands = [[-25, -14], [25, -14]];
  },
  /** Holds its breath until it has to let go. */
  puff(pose, body, a, t) {
    const full = ease(a / 0.5) * (1 - ease((a - 0.56) / 0.12)), out = clamp((a - 0.56) / 0.34, 0, 1);
    pose.size *= 1 + full * 0.24 - sin(out * PI) * 0.1; pose.x += wave(t, 44, full > 0.8 ? 1.2 : 0) + wave(t, 30, 2 * sin(out * PI)); pose.mouth = out > 0 ? 'o' : 'flat'; pose.down = 0.3; pose.happy = a > 0.8;
    return () => { if (out > 0 && out < 1) for (let i = 0; i < 4; i++) { const b = clamp(out * 1.5 - i * 0.14, 0, 1), s = i % 2 ? 1 : -1; if (b > 0 && b < 1) g.ellipse(36 + s * (6 + b * 26), 50 - b * (6 + i * 4), 3 + b * 4, 2.6 + b * 3.4, '#FFFFFF' + alpha(1 - b)); } };
  },
};
