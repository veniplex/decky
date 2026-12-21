// The castle is shut: Decky guards the gate as a knight, Mochi and Glibber wear pots, Tinte is the dragon. The torches burn from the evening on.

const bar = () => { const L = light(); return [L.c[9], L.part === 'day' ? '#20402A' : '#FFFFFF']; };

const pot = (q, l, d) => {
  g.push(0, 0, d * 4); g.rect(d * 18 - (d < 0 ? 17 : 0), -22, 17, 6, INK, 3); g.rect(-21, -31, 42, 20, INK, 6); g.rect(-18.6, -28.6, 37.2, 15, q, 4);
  g.rect(-15, -26, 12, 3.4, l, 1.7); g.rect(-23.5, -16, 47, 6.4, INK, 3.2); g.rect(-21.4, -14.4, 42.8, 3, l, 1.5); g.pop();
};

function paint(m, t) {
  const low = m.r < 3, [dx, dy, ds] = m.D, wall = low ? 46 : m.r > 3 ? 146 : 84, L = light(), P = L.part, C = L.c, lit = P === 'evening' || P === 'night';
  g.fade(0, 0, m.w, wall + 30, P === 'night' ? '#150F45' : C[0], P === 'night' ? '#7A3A8C' : C[1]); if (L.dark > 0.2) stars(m, t, 0.7, L.dark);
  if (m.c > 3) {
    if (P === 'night') moon(at(0), low ? 26 : 33, low ? 14 : 19, '#1C1250');
    else sun(at(0), P === 'day' ? (low ? 24 : 32) : wall - (low ? 14 : 18), P === 'day' ? (low ? 13 : 17) : 21, t, P === 'day' ? '#FFE36B' : P === 'morning' ? '#FFE9A8' : '#FFD07A');
  }
  if (P === 'day' || P === 'morning') puffs(m, t, low ? 30 : m.r > 3 ? 104 : 66, P === 'day' ? '#FFFFFFE0' : '#FFE8DCC0');
  // the castle: far towers, the wall, the gate
  for (const [x, w, h] of m.c > 5 ? [[at(0) + 60, 30, 0.55], [at(m.c - 1) - 70, 26, 0.45]] : []) {
    const y = wall - h * (low ? 30 : 70); g.rect(x - w / 2, y, w, m.h, C[5]);
    g.shape([x - w * 0.7, y, x + w * 0.7, y, x, y - w * 0.8], mix(C[5], '#C0407A', 0.3)); g.rect(x - 3, y + 9, 6, 9, lit ? '#FFD86B' : '#2B2A55', 3);
  }
  for (let x = -8; x < m.w; x += 30) g.rect(x, wall - 11, 18, 14, C[8], 2);
  g.rect(0, wall, m.w, m.h, C[6]); g.rect(0, wall, m.w, 4, C[7]);
  for (let r = 0; wall + 8 + r * 19 < m.y; r++) for (let x = -(r % 2) * 19; x < m.w; x += 38) g.rect(x + 1.5, wall + 9.5 + r * 19, 35, 16, (r * 5 + (x + 19) / 19) % 7 < 2 ? mix(C[8], C[7], 0.35) : C[8], 3);
  const gw = 31 * ds, gy = dy - 8 * ds; g.ellipse(dx, gy, gw + 7, gw * 0.6 + 7, C[7]); g.rect(dx - gw - 7, gy, gw * 2 + 14, m.h, C[7]);
  g.ellipse(dx, gy, gw, gw * 0.6, '#1B1140'); g.rect(dx - gw, gy, gw * 2, m.h, '#1B1140');
  for (let i = -3; i <= 3; i++) g.line([dx + i * gw * 0.29, gy - gw * 0.58 * Math.sqrt(1 - (i * 0.29) ** 2) + 3, dx + i * gw * 0.29, m.y], '#C08A3E', 3.4);
  for (let y = gy - gw * 0.3; y < m.y; y += gw * 0.42) g.line([dx - gw + 3, y, dx + gw - 3, y], '#C08A3E', 3.4);
  g.rect(0, m.y - 3, m.w, m.h, C[9]); g.rect(0, m.y - 3, m.w, 4, mix(C[9], '#FFFFFF', 0.25));
  if (!lit) butterfly(m, t);
  // torches
  for (const x of m.c === 5 ? [at(0), at(3)] : m.c === 8 ? [at(2) - 12, at(5) + 14] : m.c === 9 ? [at(3) - 24, at(6) + 14] : []) { const y = m.r > 3 ? at(2) - 4 : at(1) + 4, fl = 1 + wave(t + x, 9, 0.07) + wave(t + x, 21, 0.05);
    if (lit) for (let i = 4; i; i--) g.ellipse(x, y - 14, i * 15 * fl, i * 14 * fl, '#FFB04414');
    g.shape([x - 6, y, x + 6, y, x + 3, y + 24, x - 3, y + 24], INK);
    g.shape([x - 4, y + 2, x + 4, y + 2, x + 1.6, y + 22, x - 1.6, y + 22], '#A9713F'); g.rect(x - 9, y - 3, 18, 7, INK, 3);
    g.rect(x - 7, y - 1.4, 14, 3.6, '#C9D2E6', 1.5);
    if (!lit) {
      for (let i = 0; i < 3; i++) {
        const a = (t * 0.25 + i / 3) % 1; g.ellipse(x + wave(a * 7 + i, 1, 3), y - 6 - a * 26, 1.6 + a * 3, 1.6 + a * 3, '#FFFFFF' + alpha(0.55 * (1 - a)));
      }
      continue;
    }
    g.push(x, y - 3); const f = (w, h, q) => g.blob([-w, -2, -w * 0.7, -h * 0.5, wave(t + x, 10, 2.4), -h * fl, w * 0.7, -h * 0.5, w, -2, 0, 1], q);
    f(9, 27, '#FF6A2B'); f(6.4, 19, '#FFA62E'); f(3.6, 11, '#FFE27A'); g.pop(); }
  // the time never lies behind anybody: on keys without a buddy, or on a sign of its own
  const z = digits, white = '#FFFFFF', edge = P === 'night' ? '' : '#2B3A78';
  if (m.c === 5) { write(z.slice(0, 2), at(3) - 2, 37, 51, white, edge); write(z.slice(2), at(4) + 2, 37, 51, white, edge); if (sin(t * PI) > -0.2) for (const y of [30, 46]) { if (edge) g.ellipse(mid(4), y, 4.6, 4.6, edge); g.ellipse(mid(4), y, 2.6, 2.6, white); } } else if (m.r > 3) [...z].forEach((q, i) => write(q, at((m.c === 8 ? 2 : 3) + i), 37, 58, white, edge));
  // the dragon on its tower
  const T = m.c === 3 ? [at(2), 27, 0.72] : low ? [at(3), 35, 0.92] : [at(m.c - 1), 112, m.r > 3 ? 1.2 : 1.05], [tx, ty, ts] = T, b = ty + 24 * ts;
  const flap = wave(t, 5, 14);
  for (const q of [-1, 1]) {
    g.push(tx + q * 17 * ts, ty - 3 * ts, q * flap * 0.6, q * ts, ts); g.blob([0, -3, 7, -14, 17, -17, 15, -7, 18, 2, 10, 0, 8, 7, 2, 5], INK);
    g.shape([2, -2, 8, -11, 14, -13, 12.5, -6, 14.5, -1, 9, -2.6, 6.6, 3.6], '#FF7AB8'); g.pop();
  }
  if (m.c === 3) {
    g.line([tx - 22, b - 8, tx - 22, b + 4], INK, 3); g.line([tx + 22, b - 8, tx + 22, b + 4], INK, 3);
    box(at(2) - 31, b + 1, 62, 24, '#8A5A36', 5, 2.4); write(z.slice(0, 2) + ':' + z.slice(2), at(2), b + 13, 22, white);
  }
  else {
    for (let i = -1; i <= 1; i++) g.rect(tx + i * 22 - 8, b - 4, 16, 12, C[7], 2); g.rect(tx - 32, b + 4, 64, m.h, mix(C[6], C[7], 0.4), 2);
    for (let i = 0; i < 3; i++) g.rect(tx - 28 + i * 20, b + 9 + i % 2 * 3, 16, 8, C[8], 2);
  }
  bud('tinte', T, t, { look: wave(t, 0.7), mouth: t % 7 < 1.4 ? 'o' : '' }, () => { for (const q of [-1, 1]) g.shape([q * 8, -18, q * 15, -16, q * 15, -27], '#FF7AB8'); if (t % 7 < 1.4) { const a = t % 7 / 1.4, d = -1; for (let i = 0; i < 4; i++) { const k = (a * 2 + i / 4) % 1; g.ellipse(d * (10 + k * 24), 12 + k * 3, 2 + k * 5, 1.6 + k * 4, ['#FFE27A', '#FFA62E', '#FF6A2B'][Math.min(2, Math.floor(k * 3))] + alpha(1 - k)); } } });
  bud('mochi', m.M, t, { look: 0.7, hands: [[-24, 9], [25, 4]] }, () => { pot('#FF8FA8', '#FFC2D0', 1); g.push(25, 2, wave(t, 1.3, 4)); g.line([0, 17, 0, -16], INK, 6.4); g.ellipse(0, -20, 7, 9, INK); g.line([0, 16, 0, -16], '#D9A05F', 3.4); g.ellipse(0, -20, 5, 7, '#D9A05F'); g.pop(); nub(25, 5, '#FFF6F2', 4); });
  bud('glibber', m.G, t, { look: -0.7, mouth: 'big', hands: [[-24, 6], [24, 8]] }, () => { pot('#6CC5FF', '#BFE6FF', -1); });
  // Decky, the knight
  bud('decky', m.D, t, { look: wave(t, 0.6, 0.8), hands: [[-25, 9], [26, 8]] }, () => { const k = low ? 0.6 : m.r > 3 ? 0.86 : 1; g.push(0, -13 * (1 - k), 0, 1, k);
      const w = i => wave(t + i, 2.2, 1.6); g.curve([4, -28, -12, -30, -26, -27 + w(0), -34, -18 + w(0.5), -37, -6 + w(1)], INK, 11);
      g.curve([4, -28, -12, -30, -26, -27 + w(0), -34, -18 + w(0.5), -37, -6 + w(1)], '#FF4F7B', 7);
      g.curve([0, -29.4, -12, -31, -25, -28.5 + w(0)], '#FF9DB6', 2);
      g.blob([-26, -12, -25, -23, -14, -29.5, 0, -31, 14, -29.5, 25, -23, 26, -12, 0, -13], INK);
      g.blob([-23.4, -14, -22.4, -22.4, -12.6, -27, 0, -28.4, 12.6, -27, 22.4, -22.4, 23.4, -14, 0, -15], '#C3CDE4');
      g.curve([-18, -20, -13, -24.4, -4, -26], '#FFFFFF', 2.6);
      g.rect(-27.5, -18.5, 55, 8, INK, 4); g.rect(-25.5, -16.6, 51, 4.2, '#FFD24A', 2);
      for (const x of [-18, -9, 9, 18]) g.ellipse(x, -14.5, 1.1, 1.1, '#A8741A'); g.pop();
      for (const q of [-1, 1]) { g.rect(q * 24.5 - 3.6, -13, 7.2, 17, INK, 3.4); g.rect(q * 24.5 - 1.8, -12, 3.6, 14, '#C3CDE4', 1.8); } });
  // the shield with the lock, on one key
  const [px, ps] = low ? [mid(m.c - 1) - 19, 0.72] : m.c === 5 ? [at(3), 1.22] : [at(m.c - 3) + 4, 1.6], sy = m.y - 27 * ps, sh = k => [-21 * k, -23 * k, 0, -26 * k, 21 * k, -23 * k, 20 * k, 2 * k, 11 * k, 18 * k, 0, 26 * k, -11 * k, 18 * k, -20 * k, 2 * k];
  g.push(px, sy, wave(t, 1.1, 1.5), ps); g.blob(sh(1.1), INK); g.blob(sh(1), '#FFD24A'); g.blob(sh(0.85), '#FF4F7B');
  g.shape([0, -22, 17, -20, 16, 2, 9, 14, 0, 21], '#E23A6A');
  g.arc(0, -7, 6.4, 8, 180, 360, INK, 6.4); g.arc(0, -7, 6.4, 8, 180, 360, '#EEF2FB', 3.4); g.rect(-12.5, -8.5, 25, 20, INK, 5);
  g.rect(-10.5, -6.5, 21, 16, '#FFE07A', 3.6); g.ellipse(0, -0.5, 2.7, 2.7, INK); g.rect(-1.2, 0, 2.4, 6, INK, 1);
  const gl = t % 5 / 0.7;
  if (gl < 1) { g.push(); g.clip(-15, -20, 30, 30); g.push(-34 + gl * 68, 0, 20); g.rect(-4, -40, 8, 80, '#FFFFFF80'); g.pop(); g.pop(); } g.pop();
  const [hx, hy] = [px - 17 * ps, sy - 17 * ps]; g.ellipse(hx, hy, 4.6 * ds * 0.9, 4.4 * ds * 0.9, '#6D3FE0');
  g.ellipse(hx, hy - 0.6 * ds, 3.6 * ds * 0.9, 3.5 * ds * 0.9, '#9B7BFF');
  if (lit) for (let i = 0; i < m.c; i++) {
    const x = (i * 83 + wave(t + i * 2, 0.5, 22) + 20) % m.w, y = m.y - 16 - i * 37 % 50 + wave(t * 1.3 + i, 1, 7);
    g.ellipse(x, y, 1.7, 1.7, '#FFF3A8' + alpha(0.5 + wave(t + i, 2.4, 0.5)));
  }
}
