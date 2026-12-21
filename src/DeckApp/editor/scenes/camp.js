// The four camp in a meadow: coffee in the morning, a barbecue during the day, a marshmallow at sunset and songs under the stars.

const bar = () => { const L = light(); return [L.c[3], L.dark > 0.3 ? '#FFF3C4' : '#20402A']; };

function paint(m, t) {
  const L = light(), P = L.part, C = L.c, fire = P === 'night' || P === 'evening'; g.fade(0, 0, m.w, m.y, C[0], C[1]);
  if (L.dark > 0.2) stars(m, t, 1, L.dark);
  const sx = P === 'morning' ? (m.clock ? mid(1) : at(0)) : P === 'evening' ? (m.clock ? at(m.c - 1) - 30 : at(0)) : m.clock ? at(0) - 4 : at(0), low = m.r < 3 ? 46 : m.y - 88;
  if (P === 'night') { if (!m.clock) moon(at(0), 32, 17, mix(C[0], C[1], 0.15)); } else sun(sx, P === 'day' ? (m.clock ? m.r > 3 ? 114 : 106 : 32) : low, P === 'day' ? 17 : 25, t, P === 'day' ? '#FFE36B' : P === 'morning' ? '#FFE9A8' : '#FFD07A');
  if (P === 'day' || P === 'morning') puffs(m, t, m.r > 3 ? 96 : m.clock ? 84 : 24, P === 'day' ? '#FFFFFFE0' : '#FFE8DCC0');
  for (let i = 0; i < m.c * 2; i++) {
    const x = i * (m.w / (m.c * 2 - 1)), h = (34 + i * 29 % 40) * m.r / 2.6;
    for (let k = 0; k < 3; k++) g.shape([x - h * 0.34 + k * 4, m.y - h * 0.3 * k, x + h * 0.34 - k * 4, m.y - h * 0.3 * k, x, m.y - h * 0.3 * k - h * 0.5], C[2]);
  }
  g.rect(0, m.y - 5 * m.r, m.w, 5 * m.r, C[2]); // bushes
  if (P === 'morning') for (let i = 0; i < 4; i++) g.ellipse(m.w * (i / 3) + wave(t + i * 2, 0.3, 24), m.y - 14 - i % 2 * 9, m.w * 0.24, 7, '#FFFFFF3C');
  clock(m, fire ? '#FFF3C4' : '#FFFFFF', fire ? '' : '#34508C');
  const s = (t % 11) / 0.9;
  if (P === 'night' && s < 1) g.line([m.w * (0.95 - s * 0.5), 8 + s * 40, m.w * (0.95 - s * 0.5) + 22, -2 + s * 40], '#FFFFFF' + alpha(1 - s), 2.4);
  g.rect(0, m.y - 2, m.w, m.h, C[3]); g.rect(0, m.y - 2, m.w, 4, C[4]);
  if (!fire) for (let i = 0; i < m.c * 2; i++) {
    const x = (i * 47 + 15) % m.w, y = m.y + 7 + i * 13 % Math.max(6, m.h - m.y - 8);
    g.ellipse(x, y, 2.6, 2.6, ['#FFFFFF', '#FFE066', '#FF8FC4'][i % 3]); g.ellipse(x, y, 1, 1, '#E3961C');
  }
  if (P === 'day') butterfly(m, t);
  const [px, ps] = m.P, fl = 1 + wave(t, 9, 0.05) + wave(t, 23, 0.04);
  if (P !== 'day') for (let i = 5; i; i--) g.ellipse(px, m.y - 14 * ps, i * 24 * ps * fl, i * 20 * ps * fl, '#FF9A3C' + (fire ? '10' : '0A'));
  if (P === 'day') bud('mochi', m.M, t, { happy: 1, hands: [[-24, 9], [20, 8]] }, () => { g.push(23, 0, 8); g.shape([-6, 2, 6, 2, 0, 18], INK); g.shape([-4, 3, 4, 3, 0, 14.5], '#E8B06A'); g.ellipse(0, -3, 8.4, 8.4, INK); g.ellipse(0, -3, 6.6, 6.6, '#FF9DC0'); g.ellipse(-2, -5.4, 2, 1.6, '#FFFFFFB0'); g.pop(); nub(20, 9, '#FFF6F2', 4); });
  else if (P === 'morning') bud('mochi', m.M, t, {
    sleep: t % 9 < 5, mouth: t % 9 > 5 && t % 9 < 6.6 ? 'o' : '', hands: t % 9 > 5 && t % 9 < 6.6 ? [[-24, -16], [24, -16]] : [[-24, 9], [24, 9]]
  });
  else bud('mochi', m.M, t, { look: 1, boo: 1, mouth: 'o', hands: [[-15, 10], [15, 10]] }, () => { const a = t * 0.7 % 1; g.ellipse(-19, -12 + a * 8, 2.2, 3.2, '#9FE0FF' + alpha(1 - a)); });
  if (m.c === 3) m = { ...m, T: [m.T[0], 33, 0.82] };
  cloud(m, t, P === 'night' ? '#544A9A' : P === 'evening' ? '#B0658F' : '#FFFFFF');
  if (m.c === 3) { const z = digits; write(z.slice(0, 2) + ':' + z.slice(2), at(2), 61, 17, fire ? '#FFF3C4' : '#34508C'); }
  bud('glibber', [m.G[0], m.G[1] + abs(wave(t, 3.5, 1.5)), m.G[2]], t, { happy: 1, look: -0.4 }, () => { g.push(2, 14, -24); g.ellipse(-7, 0, 12, 10, INK); g.ellipse(6, 0, 9, 8, INK); g.rect(8, -3, 26, 6, INK, 2); g.ellipse(-7, 0, 10, 8, '#E8973F'); g.ellipse(6, 0, 7, 6, '#E8973F'); g.rect(8, -1.4, 24, 2.8, '#8A5226', 1); g.ellipse(1, 0, 3, 3, INK); g.pop(); nub(-3 + wave(t, 7, 2), 14 + wave(t, 7, 3), '#5FF0C0', 4); nub(24, 3, '#5FF0C0', 4); });
  const [dx, dy, ds] = m.D; bud('decky', m.D, t, { look: 0.8, down: 0.5, hands: [[-25, 9], [24, 6]] });
  bud('tinte', [m.T[0] + wave(t, 1.7, 2), m.T[1], m.T[2]], t, { happy: 1, mouth: sin(t * 3.5) > 0 ? 'big' : 'o' }, P === 'day' ? () => { for (const q of [-1, 1]) { g.rect(q * 9 - 7.5, -7, 15, 11, '#FFFFFF', 4); g.rect(q * 9 - 6, -5.6, 12, 8.2, '#FF7A5C', 3); g.line([q * 9 - 3, -3.6, q * 9, -3.6], '#FFFFFFB0', 1.6); } g.line([-3, -4, 3, -4], '#FFFFFF', 2.4); } : undefined);
  for (let i = 0; i < 3; i++) {
    const a = (t * 0.22 + i / 3) % 1, x = m.G[0] - 10 + wave(a * 5 + i, 1, 9), y = m.G[1] - 26 * m.G[2] - a * 34; g.push(x, y, 0, 1.1);
    const q = ['#FF8FC4', '#6CC5FF', '#FFE066'][i] + alpha(1 - a); g.ellipse(-2, 4, 2.8, 2.2, q); g.line([0.5, 4, 0.5, -5, 5, -3.6], q, 1.8); g.pop();
  }
  if (P === 'day') { // a barbecue
    g.push(px, m.y, 0, ps);
    for (const q of [-1, 1]) g.line([q * 8, -18, q * 14, 1], INK, 4.4); g.line([0, -18, 0, 1], INK, 4);
    g.blob([-20, -27, 20, -27, 17, -15, 8, -9, -8, -9, -17, -15], INK);
    g.blob([-17.6, -25.4, 17.6, -25.4, 15, -16, 7, -11.4, -7, -11.4, -15, -16], '#E8503A'); g.rect(-21, -30, 42, 5, INK, 2.4);
    g.rect(-19, -28.6, 38, 2.2, '#C9D2E6', 1);
    for (const q of [-1, 0]) { g.push(q * 12 - 1, -32, -6); g.rect(-6.5, -3.2, 13, 6.4, INK, 3.2); g.rect(-5, -1.8, 10, 3.6, '#C9603A', 1.8); g.pop(); }
    for (let i = 0; i < 4; i++) {
      const a = (t * 0.3 + i / 4) % 1; g.ellipse(-10 + i * 7 + wave(a * 6 + i, 1, 4), -36 - a * 34, 2 + a * 5, 2 + a * 4, '#FFFFFF' + alpha(0.5 * (1 - a)));
    }
    g.pop();
    } else { const q = P === 'morning' ? 0.62 : 1; g.push(0, m.y * (1 - q), 0, 1, q);
  g.push(px, m.y, 0, ps); for (const q of [-1, 1]) g.line([-17, q * 3 + 2, 17, -q * 3 + 2], '#6B4226', 7);
  const f = (w, h, q) => g.blob([-w, -2, -w * 0.8, -h * 0.45, -w * 0.2 + wave(t, 7, 2), -h * 0.6, wave(t, 11, 3), -h * fl, w * 0.45, -h * 0.55, w * 0.9, -h * 0.4, w, -2, 0, 2], q);
  f(17, 46, '#FF6A2B'); f(12, 33, '#FFA62E'); f(6.5, 19, '#FFE27A');
  for (let i = 0; i < 6; i++) { const a = (t * 0.45 + i / 6) % 1; g.ellipse(-12 + i * 5 + wave(t + i, 3, 4), -30 - a * 44, 1.7 * (1 - a), 1.7 * (1 - a), '#FFC95E'); }
  g.pop();
    g.pop(); if (P === 'morning') { // the coffee pot over it
      g.push(px, m.y - 34 * ps, wave(t, 1.5, 2), ps); g.arc(11, -3, 7, 8, -80, 80, INK, 3); g.shape([-10, -12, 10, -12, 13, 9, -13, 9], INK);
      g.shape([-8, -10, 8, -10, 10.6, 7, -10.6, 7], '#5C8FE8'); g.shape([-9, -6, -19, -9, -10, 2], INK); g.rect(-8, -16, 16, 5, INK, 2);
      g.ellipse(0, -17, 2.6, 2.6, INK); g.rect(-6, -7, 3, 10, '#FFFFFF70', 1.5);
      for (let i = 0; i < 3; i++) {
        const a = (t * 0.4 + i / 3) % 1; g.curve([-18, -12 - a * 14, -18 + wave(a * 6, 1, 3), -18 - a * 14, -18, -24 - a * 14], '#FFFFFF' + alpha(0.7 * (1 - a)), 2.2);
      }
      g.pop(); } }
  const hx = dx + 24 * ds, hy = dy + 6 * ds, ex = px - 3 * ps, ey = m.y - 46 * ps + wave(t, 1.3, 2);
  if (P === 'morning') {
    const k = ds * (m.r < 3 ? 0.46 : 0.62); g.push(hx + (m.c === 3 ? -5 : 2) * ds, hy - 5 * ds, wave(t, 1.2, 3), k);
    g.arc(10, 1, 6, 6, -80, 80, INK, 4); g.rect(-10, -10, 20, 21, INK, 5); g.rect(-8, -8, 16, 17, '#FFF6F2', 3.6);
    g.ellipse(0, -7, 7.4, 2.6, '#8A5226'); g.push(0, 2, 0, 0.8); g.ellipse(-2.4, 0, 2.8, 2.8, '#FF4D6D'); g.ellipse(2.4, 0, 2.8, 2.8, '#FF4D6D');
    g.shape([-5, 1.2, 5, 1.2, 0, 6.6], '#FF4D6D'); g.pop();
    for (let i = 0; i < 2; i++) {
      const a = (t * 0.4 + i / 2) % 1;
      g.curve([-3 + i * 6, -12 - a * 8, -3 + i * 6 + wave(t + i, 2, 2), -17 - a * 8, -3 + i * 6, -22 - a * 8], '#FFFFFF' + alpha(0.8 * (1 - a)), 2);
    }
    g.pop();
  }
  else if (P === 'day') {
    const x = px - 4 * ps, y = m.y - 46 * ps + wave(t, 1.3, 2), w = Math.max(ps, 0.8); g.line([hx, hy, x, y], INK, 5 * w);
    g.line([hx, hy, x, y], '#C9D2E6', 2.6 * w); g.push(x, y, -28, w); g.rect(-11, -5, 22, 10, INK, 5); g.rect(-9.4, -3.4, 18.8, 6.8, '#D9693E', 3.4);
    for (const q of [-5, 0, 5]) g.line([q - 1, -2, q + 1, 2], '#8A3A1E', 1.4); g.pop();
  }
  else {
    g.line([hx - 8 * ds / 3, hy + 4, ex, ey], '#A97142', 2.6 * Math.max(ps, 0.8)); g.push(ex, ey, 18, Math.max(ps, 0.75));
    g.rect(-8, -6, 16, 12, INK, 5); g.rect(-6.4, -4.4, 12.8, 8.8, '#FFF6F2', 4); g.rect(-6.4, 1, 12.8, 3.4, '#E9B277', 2); g.pop();
  }
  g.ellipse(hx, hy, 4.6 * ds, 4.6 * ds, '#6D3FE0'); g.ellipse(hx, hy - 0.7 * ds, 3.6 * ds, 3.6 * ds, '#9B7BFF');
}
