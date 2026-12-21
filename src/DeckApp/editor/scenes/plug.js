// The plug is out, and all four pull at the cable. It stands still, because the app is not running.

const bar = () => ['#8C3B5E'];

function paint(m) {
  const t = 1.1; g.fade(0, 0, m.w, m.h, '#FFB25E', '#FF7E6B');
  for (let i = 0; i < 14; i++) {
    const a = i / 14 * PI * 2, b = a + 0.22;
    g.shape([m.D[0], m.D[1], m.D[0] + cos(a) * 900, m.D[1] + sin(a) * 900, m.D[0] + cos(b) * 900, m.D[1] + sin(b) * 900], '#FFFFFF1C');
  }
  g.rect(0, m.y - 3, m.w, m.h, '#8C3B5E'); g.rect(0, m.y - 3, m.w, 4, '#B9557A');
  const [dx, dy, ds] = m.D, ry = dy + 15 * ds, small = m.r < 3;
  // socket on the wall at the right
  const sx = m.c === 3 ? at(2) : m.c === 4 ? at(3) : at(m.c > 5 ? m.c - 2 : 3) + (m.c > 5 ? 39 : 0), sy = m.c > 5 ? mid(2) - 39 : 36, ss = m.c > 5 ? 1.5 : 1;
  if (!m.cloud) {
    g.push(sx, sy, 0, ss); box(-25, -25, 50, 50, '#FFF6F2', 11, 2.6); g.ellipse(0, 0, 17, 17, INK); g.ellipse(0, 0, 14.6, 14.6, '#E6DCEB');
    for (const s of [-1, 1]) g.ellipse(s * 6, 0, 2.8, 2.8, INK); g.pop();
  }
  // the cable from the left edge through all hands to the plug
  const plugx = small ? at(0) - (m.c === 3 ? 6 : 0) : m.P[0] + 4 * m.P[1], plugy = small ? (m.c === 3 ? 118 : 36) : m.r > 3 ? at(2) : at(1) + 6;
  const way = small ? [m.w + 10, ry + 2, m.G[0], m.G[1] + 14 * m.G[2], dx + 30 * ds, ry + 2, dx, ry + 4, ...(m.c === 3 ? [plugx + 16, plugy + 1] : [dx - 24 * ds, ry - 6, plugx + 14, plugy + 10])] : [-10, m.M[1] + 16 * m.M[2], m.M[0], m.M[1] + 13 * m.M[2], (m.M[0] + dx) / 2, ry + 6, dx, ry + 4, dx + 20 * ds, ry, plugx - 17, plugy + 12];
  bud('mochi', m.M, t, small ? { happy: 1, mouth: 'big', hands: [[-24, -6], [24, -6]] } : { look: 1, mouth: 'big', boo: 1, hands: [] });
  bud('decky', m.D, t, { look: small ? -0.9 : 0.9, mouth: 'big', hands: [] });
  if (!m.cloud) bud('tinte', m.T, t, { look: 1, happy: 1, mouth: 'big', hands: [[-25, -6], [27, -8]] });
  g.curve(way, INK, small ? 8.8 : 11); g.curve(way, '#3D4A7A', small ? 5.6 : 7); g.curve(way.map((v, i) => i % 2 ? v - 1.6 : v), '#7787C4', 1.8);
  const ps = small ? (m.c === 3 ? 0.8 : 1.1) : m.P[1] * 1.05; g.push(plugx, plugy, small ? (m.c === 3 ? 180 : 218) : -42, ps);
  for (const s of [-1, 1]) { g.rect(16, s * 7 - 3, 17, 6, INK, 2); g.rect(16, s * 7 - 1.4, 15, 2.8, '#DDE4F2', 1); }
  g.blob([-20, -5, -8, -14, 12, -15, 19, -12, 19, 12, 12, 15, -8, 14, -20, 5], INK);
  g.blob([-17, -3.5, -7, -11, 11, -12, 16, -10, 16, 10, 11, 12, -7, 11, -17, 3.5], '#FFF6F2'); g.rect(-4, -7, 14, 3.4, '#FFFFFF', 1.7);
  g.rect(-4, 5, 18, 4, '#E3CBD9', 2); g.pop();
  for (const s of [-1, 1]) {
    const x = dx + s * 13 * ds, y = ry + 5; g.ellipse(x, y, 5 * ds, 4.8 * ds, '#6D3FE0'); g.ellipse(x, y - 0.8 * ds, 3.9 * ds, 3.7 * ds, '#9B7BFF');
  }
  const pull = small ? 'G' : 'M', o = m[pull];
  if (small) bud('glibber', m.G, t, { look: -1, mouth: 'big', boo: 1 }), g.curve(way.slice(0, 6), INK, 11 * 0.8), g.curve(way.slice(0, 6), '#3D4A7A', 7 * 0.8);
  for (const s of [-1, 1]) nub(o[0] + s * 10 * o[2], o[1] + 13.5 * o[2], small ? '#5FF0C0' : '#FFF6F2', 4.6 * o[2]);
  if (!small) bud('glibber', m.G, t, { look: -1, happy: 1, mouth: 'big', hands: [[-25, -8], [25, -8]] });
  cloud(m, t, '#FFE3C9'); if (m.cloud) bud('tinte', m.T, t, { look: -1, happy: 1, mouth: 'big', hands: [[-25, -4], [25, -4]] });
  for (const [x, y] of [[-27, -18], [27, -19]]) g.push(dx + x * ds, dy + y * ds, x < 0 ? -30 : 30, ds * 0.45), g.blob([0, -7, 4, 1, 0, 5, -4, 1], '#D8F3FF'), g.pop();
}
