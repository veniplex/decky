// All four sleep in one bed under a patchwork blanket.

const bar = () => ['#5B3FC4'];

function paint(m, t) {
  if (m.r < 3) m = { ...m, D: [m.D[0], 96, m.D[2]], head: 39 }; g.fade(0, 0, m.w, m.h, '#1B1846', '#2E2768');
  for (let i = 0; i < m.c * 3; i++) g.ellipse((i * 47) % m.w, (i * 31) % m.y, 1.4, 1.4, '#4A41909A');
  const wins = m.c > 6 ? [at(0) + 18, at(m.c - 1) - 18] : [at(0)]; const wy = m.r > 2 ? 36 : 33;
  for (const x of wins) {
    box(x - 27, wy - 28, 54, 52, '#0D1238', 5, 3);
    for (let i = 0; i < 7; i++) g.ellipse(x - 22 + i * 17 % 44, wy - 24 + i * 11 % 40, 1, 1, '#FFF3C4');
    if (x === wins[0]) moon(x - 2, wy, 13, '#0D1238'); g.line([x, wy - 28, x, wy + 24], '#5D52A8', 3);
    g.line([x - 27, wy - 2, x + 27, wy - 2], '#5D52A8', 3);
  }
  if (m.c === 5) {
    const x = at(4) + wave(t + 4, 0.8, 5); g.line([at(4), 0, x, 24], '#6F64B8', 1.6); g.push(x, 36, wave(t + 4, 0.8, 12));
    g.shape([0, -13, 4, -4, 13, -3, 6, 3, 8, 12, 0, 7, -8, 12, -6, 3, -13, -3, -4, -4], '#FFE066'); g.pop();
  }
  const top = m.D[1] + (m.r < 3 ? 13 : 8) * m.D[2];
  g.rect(4, m.head + (m.r > 2 ? 26 : 20), m.w - 8, m.h, '#6B4226', 22); g.rect(9, m.head + (m.r > 2 ? 31 : 25), m.w - 18, m.h, '#8A5A36', 18);
  const br = k => wave(t + k, 1.4, 1.2);
  const L = { M: m.M, G: m.G, T: m.cloud ? m.T : [m.P[0], m.y - 25 * m.G[2] * 0.9, m.G[2] * 0.88] }; if (m.c === 3) L.T = m.T;
  for (const p of [m.D, L.M, L.G, ...(m.cloud ? [] : [L.T])]) {
    const w = 31 * p[2]; g.rect(p[0] - w, p[1] - 15 * p[2], w * 2, 40 * p[2], '#D9D3F2', 12 * p[2]);
    g.rect(p[0] - w + 2, p[1] - 15 * p[2], w * 2 - 4, 34 * p[2], '#F4F1FF', 11 * p[2]);
  }
  bud('mochi', L.M, t, { sleep: 1, noFeet: 1, hands: [], mouth: 'o' }); bud('glibber', L.G, t, { sleep: 1 });
  cloud(m, t, '#7F74C9'); bud('tinte', L.T, t, { sleep: 1 });
  const puff = (sin(t * 1.4) + 1) / 2;
  bud('decky', m.D, t, { sleep: 1, noFeet: 1, hands: [], mouth: puff > 0.5 ? 'o' : '' }, () => { const w = wave(t, 1.4, 3); g.blob([-21, -18, -17, -30, -4, -37, 14, -38, 27, -31 + w, 33, -20 + w, 27, -22 + w, 20, -27, 20, -18], INK); g.blob([-18, -19, -14, -29, -3, -34.5, 13, -35.5, 25, -29 + w, 29, -23 + w, 18, -28.5, 17, -19], '#4F7BFF'); g.curve([-8, -34, -5, -26, -6, -20], '#A9C0FF', 3); g.curve([8, -36, 10, -28, 9, -20], '#A9C0FF', 3); g.rect(-23, -23, 46, 8, INK, 4); g.rect(-21, -21.4, 42, 5, '#FFFFFF', 2.5); g.ellipse(32, -18 + w, 6, 6, INK); g.ellipse(32, -18 + w, 4.4, 4.4, '#FFFFFF'); });
  const tug = t % 13 < 1.6 ? sin(t % 13 / 1.6 * PI) * 7 : 0, edge = []; const n = m.c * 3;
  for (let i = 0; i <= n; i++) {
    const x = i / n * m.w, k = 1 - Math.min(abs(x - m.D[0]) / (34 * m.D[2]), 1), q = m.M[1] + 9 * m.M[2];
    edge.push(x, q + (top - q) * ease(k) + br(i * 0.4) * 1.5 + wave(i, 2.1, 1.5) + (x > m.w * 0.6 ? tug : -tug * 0.4));
  }
  const under = [...edge, m.w + 20, m.h + 20, -20, m.h + 20]; g.shape(under, '#5B3FC4');
  const rim = x => { const i = clamp(Math.floor(x / m.w * n), 0, n - 1), k = x / m.w * n - i; return edge[i * 2 + 1] * (1 - k) + edge[i * 2 + 3] * k; }, col = ['#7B5CE6', '#FF8FC4', '#5FD9B5', '#FFD86B', '#6CC5FF'];
  for (let i = 0; i * 30 < m.w; i++) for (let j = 0; j * 30 < m.h; j++) { const x = i * 30 + 1, y = j * 30 + 1, color = col[(i * 2 + j * 3) % 5] + 'C8', tops = [0, 14, 28].map(d => Math.max(y, rim(x + d)));
      if (tops.every(top => top === y)) g.rect(x, y, 28, 28, color, 5);
      else if (tops.some(top => top < y + 28)) g.shape([x, y + 28, ...tops.flatMap((top, k) => [x + k * 14, Math.min(top, y + 28)]), x + 28, y + 28], color);
      if ((i + j) % 3 === 0 && tops[1] < y + 9) g.ellipse(x + 14, y + 14, 4, 4, '#FFFFFF90'); }
  g.curve(edge, INK, 3); g.curve(edge.map((v, i) => i % 2 ? v + 5 : v), '#FFFFFF', 7);
  for (const s of [-1, 1]) {
    const x = m.D[0] + s * 14 * m.D[2], y = top + 3; g.ellipse(x, y, 4.6 * m.D[2], 4.4 * m.D[2], '#6D3FE0');
    g.ellipse(x, y - 0.7 * m.D[2], 3.6 * m.D[2], 3.5 * m.D[2], '#9B7BFF');
  }
  snore(m.D[0] + (m.c === 3 ? 14 : 27) * m.D[2], m.head - (m.r > 2 ? 18 : -14), t, Math.min(m.D[2] * 0.6, 2));
  snore(L.M[0] + 12, L.M[1] - 14 * L.M[2], t + 1.3, 0.8); snore(L.G[0] + 6, L.G[1] - 22 * L.G[2], t + 2.1, 0.8);
}
