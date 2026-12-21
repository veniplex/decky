// ---- What the pages with all four buddies share: the buddies, where they stand on each deck, and the light of the day.
// Library.cs puts it together with the file of a page, which has paint(m, t) and the color of the touch strip and the info bar.

const sin = Math.sin, cos = Math.cos, abs = Math.abs, PI = Math.PI, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), wave = (t, speed, size = 1) => sin(t * speed) * size;
const ease = v => { const x = clamp(v, 0, 1); return x * x * (3 - 2 * x); }, alpha = v => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, '0');
const INK = '#1F2A44';
const mix = (a, b, k) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');

deck.gap = 6; // less than there really is between two keys, so that faces stay whole
/** The middle of a key and the line between two keys, counted from 0 in either direction. */
const at = n => n * 78 + 36, mid = n => n * 78 - 3;

let hour = 0, digits = '';
function draw(t, dt, pc) { tell(pc); paint(M, t); }
function strip(t, dt, pc, w, h) {
  tell(pc);
  const [back, ink] = bar();
  g.rect(0, 0, w, h, back);
  if (ink) write(digits.slice(0, 2) + ':' + digits.slice(2), w / 2, h / 2, h * 0.62, ink);
}
const tell = pc => { hour = pc.hour + pc.minute / 60; digits = [pc.hour, pc.minute].map(n => String(n).padStart(2, '0')).join(''); };
const write = (text, x, y, size, color, edge) => {
  if (edge) for (let i = 0; i < 8; i++) g.text(text, x + cos(i * PI / 4) * size * 0.06, y + sin(i * PI / 4) * size * 0.06, size, edge, 'center', 0, 'black');
  g.text(text, x, y, size, color, 'center', 0, 'black');
};

// ---- The buddies, simpler than on a key of their own

const shut = t => t % 4.3 < 0.14;
const grown = (p, k) => {
  const q = []; for (let i = 0; i < p.length; i += 2) { const l = Math.hypot(p[i], p[i + 1]) || 1; q.push(p[i] * (1 + k / l), p[i + 1] * (1 + k / l)); } return q;
};
const soft = (rx, ry, t, o) => {
  const p = [], n = 14;
  for (let i = 0; i < n; i++) {
    const a = i / n * PI * 2, r = 1 + wave(t * 2.2 + i * 1.9, 1, o.wob);
    p.push(cos(a) * rx * r * (1 + Math.max(0, sin(a)) * o.wide), Math.min(sin(a) * ry * r, ry * o.flat));
  }
  return p;
};
const nub = (x, y, col, r = 5) => { g.ellipse(x, y, r + 2, r + 1.2, INK); g.ellipse(x, y, r, r - 0.8, col); };
function face(t, o, d, r, y, my) { const lx = (o.look || 0) * 2.6, ly = (o.down || 0) * 2.4, x = lx * 0.5;
  for (const s of [-1, 1]) { const ex = s * d + lx, px = s * d + lx * 0.4, k = o.boo ? 1.35 : 1;
    if (o.sleep) g.arc(px, y, r, r * 0.7, 15, 165, INK, 2.4); else if (o.happy) g.arc(px, y + r * 0.5, r, r, 200, 340, INK, 2.8);
    else if (shut(t)) g.line([px - r, y, px + r, y], INK, 2.4);
    else {
      g.ellipse(ex, y + ly, r * 0.85 * k, r * 1.2 * k, INK); g.ellipse(ex + r * 0.28, y + ly - r * 0.5, r * 0.32, r * 0.36, '#FFFFFF');
      g.ellipse(ex - r * 0.3, y + ly + r * 0.5, r * 0.16, r * 0.18, '#FFFFFF');
    }
    if (o.stern) g.line([s * d - s * r * 1.2, y - r * 1.6, s * d + s * r * 1.2, y - r * 2.1], INK, 2.4); }
  if (o.mouth === 'o') g.ellipse(x, my, 2.5, 2.8, INK); else if (o.mouth === 'big') { g.ellipse(x, my + 1, 4.4, 4.6, INK); g.ellipse(x, my + 3, 2.8, 2, '#FF6B7E'); }
  else if (o.mouth === 'sulk') g.arc(x, my + 3.4, 3.8, 3.8, 200, 340, INK, 2.4);
  else if (o.mouth === 'flat') g.line([x - 3.4, my, x + 3.4, my], INK, 2.2); else g.arc(x, my - 3, 3.8, 3.8, 20, 160, INK, 2.2); }
const B = {
  decky(t, o) { const [top, low, cheek] = ['#9B7BFF', '#6D3FE0', '#FF8FB0'], q = 1 + wave(t, 2.2, 0.015);
    if (!o.noFeet) for (const s of [-1, 1]) g.rect(s * 10 - 5, 16, 10, 9, low, 4.5);
    g.push(0, 0, 0, q, 2 - q); g.rect(-24, -22, 48, 44, low, 14); g.rect(-24, -22, 48, 40, top, 14); g.rect(-17, -18, 15, 4, '#FFFFFF45', 2);
    for (const s of [-1, 1]) g.ellipse(s * 15, 8, 4.6, 3, cheek);
    if (!(o.sleep || o.happy || shut(t))) for (const s of [-1, 1]) g.ellipse(s * 10 + (o.look || 0) * 1.3, -4 + (o.down || 0) * 1.2, 6.4 * (o.boo ? 1.3 : 1), 7.4 * (o.boo ? 1.3 : 1), '#FFFFFF');
    face(t, o, 10, 4, -4, 9); g.pop();
    for (const [x, y] of o.hands || [[-25, 9 + wave(t, 2.4)], [25, 9 - wave(t, 2.4)]]) { g.ellipse(x, y, 4.6, 4.6, low); g.ellipse(x, y - 0.7, 3.6, 3.6, top); } },
  mochi(t, o) { const [skin, shade, foot, cheek] = ['#FFF6F2', '#EBC9DA', '#F2C6D8', '#FF9CB8'];
    if (!o.noFeet) for (const s of [-1, 1]) { g.rect(s * 9 - 5, 18, 10, 9, INK, 4.5); g.rect(s * 9 - 3, 18, 6, 7, foot, 3); }
    g.push(0, 1); const b = soft(23.5, 20, t, { wob: 0.02, wide: 0.06, flat: 0.95 }); g.blob(grown(b, 2.5), INK); g.blob(b, shade);
    g.push(0, -2.4, 0, 0.94, 0.9); g.blob(b, skin); g.pop();
    for (const s of [-1, 1]) g.ellipse(s * 16, 5, 4, 2.6, cheek); face(t, o, 9.5, 3.9, -2, 5); g.pop();
    for (const [x, y] of o.hands || [[-24, 9 + wave(t, 2.4)], [24, 9 - wave(t, 2.4)]]) nub(x, y, skin, 4); },
  glibber(t, o) { const m = ['#5FF0C0', '#17B890', '#C8FFEA'];
    g.push(0, 2); const b = soft(23, 24, t, { wob: 0.04, wide: 0.22, flat: 0.96 }); g.blob(grown(b, 2.5), INK); g.blob(b, m[1]);
    g.push(0, -2, 0, 0.9, 0.9); g.blob(b, m[0] + 'D0'); g.pop();
    for (let i = 0; i < 7; i++) { const a = (t * 0.12 + i / 7) % 1, r = 1.3 + i % 3 * 0.8; g.ellipse(-15 + i * 5 + wave(t + i, 2, 1.5), 19 - a * 36, r, r, '#FFFFFF80'); }
    g.curve([-15, -9, -11, -17, -4, -20], m[2], 4); g.ellipse(2, -20, 2, 1.7, m[2]);
    for (const s of [-1, 1]) g.ellipse(s * 15, 5, 3, 2, '#FF8FB0A0'); face(t, o, 9, 4.2, -2, 7); g.pop();
    for (const [x, y] of o.hands || []) nub(x, y, m[0], 4.2); },
  tinte(t, o) { const e = '#4FE3FF', d = '#15131F'; for (const [x, y] of o.hands || []) g.ellipse(x, y, 5, 4.6, d);
    if (!o.sleep) for (let i = 0; i < 3; i++) { const a = (t * 0.4 + i / 3) % 1; g.ellipse(wave(t + i * 2, 1, 14), -28 - a * 12, 3.2 * (1 - a), 3.2 * (1 - a), d); }
    const b = soft(23.5, 23, t, { wob: 0.035, wide: 0.16, flat: 0.98 }); g.push(0, 2); g.blob(grown(b, 1.6), e + '70'); g.blob(b, d);
    g.shape([-9, -18, 9, -18, wave(t, 2, 4), -32], d); g.curve([-16, -8, -12, -16, -5, -19], '#FFFFFF50', 3.4);
    const lx = (o.look || 0) * 3;
    for (const s of [-1, 1]) {
      const x = s * 9 + lx, y = -2 + (o.down || 0) * 3; if (o.sleep || shut(t) && !o.happy) g.rect(x - 5, y, 10, 3, e, 1.5);
      else if (o.happy) g.arc(x, y + 2, 4.6, 5, 200, 340, e, 3.4); else { g.ellipse(x, y, 6.5, 8.5, e + '40'); g.ellipse(x, y, 4.6, 6.6, e); }
    }
    if (o.mouth === 'big' || o.mouth === 'o') g.ellipse(lx * 0.5, 10, o.mouth === 'o' ? 2.2 : 4, o.mouth === 'o' ? 2.4 : 3.4, e); g.pop(); } };
const box = (x, y, w, h, col, r = 3, e = 2) => { g.rect(x - e, y - e, w + e * 2, h + e * 2, INK, r + e); g.rect(x, y, w, h, col, r); };

// ---- Who stands where: x, y and size of Decky, Mochi, Glibber and Tinte, x and size of the thing next to Decky, and the keys of the four digits

const PLACES = {
  '3x2': { c: 3, r: 2, D: [mid(1), 62, 2.6], M: [174, 0, 0.74], G: [211, 0, 0.74], T: [at(2), 44, 0.95], P: [mid(1) + 56, 0.62] },
  '5x3': { c: 5, r: 3, D: [mid(2), 136, 3.2], M: [at(0), 0, 1.2], G: [at(4), 0, 1.2], T: [at(2) - 4, 0, 1.05], P: [at(3), 1.25], clock: [0, 1, 3, 4] },
  '4x2': { c: 4, r: 2, D: [mid(2), 62, 2.6], M: [at(0), 0, 1.2], G: [at(3), 0, 1.1], T: [at(3), 30, 0.85], P: [mid(2) + 54, 0.62] },
  '8x4': { c: 8, r: 4, D: [mid(4), 210, 4.4], M: [mid(1), 0, 2.3], G: [mid(7), 0, 2.3], T: [mid(4), 0, 2.2], P: [at(5) + 24, 1.5], clock: [1, 2, 5, 6] },
  '9x4': { c: 9, r: 4, D: [mid(5), 210, 4.4], M: [mid(1) + 20, 0, 2.4], G: [mid(8), 0, 2.3], T: [mid(5), 0, 2.2], P: [at(6) + 24, 1.5], clock: [2, 3, 6, 7] } };
const M = PLACES[deck.columns + 'x' + deck.rows];
[M.w, M.h] = [deck.width, deck.height];
M.y = Math.min(M.D[1] + 25 * M.D[2], M.h - 5); // the ground
M.head = M.D[1] - 22 * M.D[2];
for (const who of 'MG') M[who][1] = M.y - 25 * M[who][2];
if (M.r < 3) M.cloud = true; else M.T[1] = M.head - 23 * M.T[2]; // Tinte floats on a cloud or sits on Decky's head

/** A buddy at its place, in what it does and with what it holds or wears. Each one moves at a time of its own. */
const bud = (who, [x, y, s], t, o = {}, front) => { g.push(x, y, 0, s); B[who](t + { decky: 0, mochi: 1.3, glibber: 2.6, tinte: 3.4 }[who], o); front && front(); g.pop(); };
const stars = (m, t, n = 1, light = 1) => { for (let i = 0; i < m.w / 6 * n; i++) { const r = 0.7 + abs(wave(t + i, 1.1, 0.9)); g.ellipse(i * 97.3 % m.w, i * 53.7 % (m.y * 0.75), r, r, '#FFF3C4' + alpha(light)); } };
const moon = (x, y, r, sky) => {
  g.ellipse(x, y, r * 1.6, r * 1.6, '#FFF3C414'); g.ellipse(x, y, r, r, '#FFF0BD'); g.ellipse(x + r * 0.45, y - r * 0.2, r * 0.85, r * 0.85, sky);
};
const cloud = (m, t, col) => {
  if (!m.cloud) return; const [x, y, s] = m.T, b = y + 21 * s;
  for (const [d, r] of [[-22, 9], [-8, 12], [8, 12], [22, 9]]) g.ellipse(x + d, b + 3 + wave(t, 1, 0.6), r * 1.2, r * 0.8, col);
};
const snore = (x, y, t, s) => {
  for (let i = 0; i < 3; i++) {
    const a = (t * 0.3 + i / 3) % 1; write('z', x + (a * 18 + wave(a, 8, 2)) * s, y - a * 24 * s, (9 + a * 9) * s, '#FFFFFF' + alpha(1 - a));
  }
};

// ---- The time of day: colors flow from one to the next, what the buddies do changes at once

// Sky above and below, trees, meadow, its edge, far towers, wall, its edge, stones, ground of the castle
const LIGHT = { night: ['#0F0D33', '#3A2A78', '#1B1748', '#1E3B3A', '#2F5A4C', '#33245F', '#4B3F88', '#7A6CC4', '#5A4E9C', '#2C2058'],
  morning: ['#7C8FE8', '#FFC59B', '#6F6BA8', '#6FA877', '#A5CF8B', '#B58BB5', '#C9A3B8', '#F0CFCF', '#D9B6C4', '#8E6E93'],
  day: ['#4FB4F5', '#C9EEFF', '#4E9E78', '#7CCB6A', '#A9E08A', '#8FA9CF', '#B9BFD6', '#E4E8F4', '#CDD2E4', '#7FB86B'],
  evening: ['#3B2478', '#FF8A5C', '#4A2A66', '#5E6B4C', '#96905A', '#6B3A78', '#8A5A94', '#C98AA8', '#9C6AA2', '#4F2F62'] };
const HOURS = [[0, 'night'], [5, 'night'], [7, 'morning'], [8.5, 'morning'], [10.5, 'day'], [16.5, 'day'], [18.5, 'evening'], [19.5, 'evening'], [21.5, 'night'], [24, 'night']];
const light = () => { const h = hour, i = HOURS.findIndex(x => x[0] > h), [from, p] = HOURS[i - 1], [to, q] = HOURS[i], k = (h - from) / (to - from);
  return { part: h < 5 || h >= 21 ? 'night' : h < 10 ? 'morning' : h < 17 ? 'day' : 'evening', c: LIGHT[p].map((v, n) => mix(v, LIGHT[q][n], k)), dark: h < 6 ? 1 : h < 8 ? 1 - (h - 6) / 2 : h < 18 ? 0 : h < 21 ? (h - 18) / 3 : 1 };
};
const sun = (x, y, r, t, col) => {
  g.push(x, y, t * 4);
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * PI * 2;
    g.shape([cos(a - 0.13) * r * 1.25, sin(a - 0.13) * r * 1.25, cos(a + 0.13) * r * 1.25, sin(a + 0.13) * r * 1.25, cos(a) * r * 1.75, sin(a) * r * 1.75], col + 'B0');
  }
  g.pop(); g.ellipse(x, y, r * 1.15, r * 1.15, '#FFFFFF40'); g.ellipse(x, y, r, r, col);
};
const puffs = (m, t, y, col) => {
  for (let i = 0; i < Math.ceil(m.c / 2); i++) {
    const x = (i * 190 + t * 5 + 60) % (m.w + 100) - 50, q = y + i % 2 * 16;
    for (const [d, k] of [[-14, 8], [0, 13], [14, 9]]) g.ellipse(x + d, q - (k - 8), k * 1.25, k, col);
  }
};
const butterfly = (m, t) => {
  for (let i = 0; i < Math.ceil(m.c / 2); i++) {
    const x = (i * 143 + 60 + wave(t + i * 2, 0.4, 40) + m.w) % m.w, y = m.y - 44 - i * 23 % 30 + wave(t + i, 1.3, 12), f = abs(wave(t + i, 9)) * 0.8 + 0.2;
    g.push(x, y, wave(t + i, 1, 20));
    for (const q of [-1, 1]) {
      g.ellipse(q * 3 * f, -1.5, 3.4 * f, 4, ['#FF8FC4', '#FFE066', '#FFFFFF'][i % 3]);
      g.ellipse(q * 2.6 * f, 2.6, 2.4 * f, 2.6, ['#FF6FAE', '#FFC93C', '#D8E6FF'][i % 3]);
    }
    g.rect(-0.7, -4, 1.4, 8, INK, 0.7); g.pop();
  }
};
const clock = (m, col, edge) => { if (m.clock) [...digits].forEach((z, i) => write(z, at(m.clock[i]), 36, 56, col, edge)); };
