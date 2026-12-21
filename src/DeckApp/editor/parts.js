// What the designer can do: it reads the simple drawing lines of draw() as elements and writes them back as code.
// A line it does not know stays untouched and shows up as "Im Code gezeichnet".
import { t } from './texts.js';
import { S } from './core.js';
import { read, optionOf, quote, replace, tokenize, parts, unescape } from './code.js';
import { scaleOf, sensorOf } from './blocks.js';

/** The kinds of elements: icon, name and the arguments of the call in order. fresh makes a new one for a source. */
export const KINDS = {
  text: { icon: 'text', name: 'Text', args: ['text', 'x', 'y', 'size', 'color', 'align', 'fit', 'font', 'edge'], fresh: () => ["'Text'", 36, 36, 14, "'#FFFFFF'", "'center'"] },
  value: { icon: 'number', name: t('Wert'), args: ['source', 'unit', 'x', 'y', 'size', 'color', 'align', 'font', 'edge', 'decimals', 'fit'], fresh: (s, unit) => [s, unit, 36, 38, 24, "'#FFFFFF'", "'center'"] },
  icon: { icon: 'smile', name: 'Icon', args: ['icon', 'x', 'y', 'size', 'color', 'width'], fresh: () => ["'star'", 36, 36, 36, "'#FFFFFF'", 2] },
  image: { icon: 'image', name: t('Bild'), args: ['picture', 'x', 'y', 'w', 'h'], fresh: () => [quote(S.images[0] || ''), 20, 20, 32, 32] },
  graph: { icon: 'graph', name: t('Verlauf'), args: ['source', 'x', 'y', 'w', 'h', 'color', 'fill', 'max', 'min'], fresh: (s, _, max) => [s, 0, 42, 72, 30, "'#4FD08A'", 0.2, max] },
  bar: { icon: 'bar', name: t('Balken'), args: ['source', 'x', 'y', 'w', 'h', 'color', 'max', 'way', 'min'], fresh: (s, _, max) => [s, 8, 58, 56, 6, "'#4FD08A'", max, "'right'"] },
  ring: { icon: 'ring', name: 'Ring', args: ['source', 'x', 'y', 'r', 'color', 'width', 'max', 'min', 'from', 'sweep', 'rest'], fresh: (s, _, max) => [s, 36, 40, 26, "'#FFA63D'", 7, max] },
  rect: { icon: 'rect', name: t('Fläche'), args: ['x', 'y', 'w', 'h', 'color', 'round'], fresh: () => [16, 16, 40, 40, "'#6D3FE0'", 8] },
  ellipse: { icon: 'circle', name: t('Kreis'), args: ['x', 'y', 'rx', 'ry', 'color'], fresh: () => [36, 36, 16, 16, "'#FF9CCD'"] },
};
const NUMBERS = ['x', 'y', 'w', 'h', 'r', 'rx', 'ry', 'size', 'round', 'fill', 'max', 'min', 'width', 'fit', 'edge', 'decimals', 'from', 'sweep'], NUMBER = /^-?[\d.]+$/;
/** The text in quotes, or null when it is code. */
export const unquote = text => /^'(?:[^'\\]|\\.)*'$/.test(text) ? unescape(text.slice(1, -1)) : null;

/** The body of draw() with its place in the code. */
export function drawOf(code) {
  const m = read(code)?.members.find(m => m.name === 'draw' && m.own);
  if (!m) return null;
  const text = code.slice(m.start, m.end), open = text.indexOf('{', text.indexOf(')'));
  return { ...m, head: text.slice(0, open), body: text.slice(open + 1, -1) };
}
export function splitArgs(text) {
  try { const list = tokenize(`(${text})`); return parts(list, 0).map(p => `(${text})`.slice(p.start, p.end)); } catch { return null; }
}
/** The elements from back to front. raw ones were written in the code and stay as they are. */
export function partsOf(code) {
  const d = drawOf(code), found = [];
  if (!d) return [];
  const raw = line => { const last = found.at(-1); if (last?.raw !== undefined) last.raw += '\n' + line; else found.push({ raw: line }); };
  const lines = d.body.includes('\n') ? d.body.split('\n').slice(1, -1) : d.body.trim() ? ['    ' + d.body.trim()] : [];
  let moved = 0;
  for (const line of lines) {
    const m = !moved && /^ {4}g\.(\w+)\((.*?)\);(?: \/\/ (.+))?$/.exec(line), kind = m && KINDS[m[1]], args = kind && splitArgs(m[2]);
    if (/^ {4}g\.push\(/.test(line)) moved++;
    if (args && args.length <= kind.args.length && args.length >= 4 && args.every((a, i) => !NUMBERS.includes(kind.args[i]) || NUMBER.test(a) || /^(max|min|decimals)$/.test(kind.args[i]))) {
      const e = { kind: m[1], ...(m[3] && { name: m[3].trim() }) };
      kind.args.forEach((name, i) => { e[name] = args[i] !== undefined && NUMBERS.includes(name) && NUMBER.test(args[i]) ? Number(args[i]) : args[i]; });
      found.push(e);
    } else raw(line);
    if (/^ {4}g\.pop\(/.test(line)) moved = Math.max(0, moved - 1);
  }
  return found;
}
const EMPTY = { fit: 0, font: "'round'", edge: 0, decimals: 0, align: "'center'", min: 0, max: 100, color: "'#FFFFFF'", size: 36, width: 2, from: 150, sweep: 240 };
function lineOf(e) {
  if (e.raw !== undefined) return e.raw;
  const names = KINDS[e.kind].args, last = names.findLastIndex(a => e[a] !== undefined);
  return `    g.${e.kind}(${names.slice(0, last + 1).map(a => e[a] ?? EMPTY[a]).join(', ')});${e.name ? ' // ' + e.name.replace(/[\r\n]/g, ' ') : ''}`;
}
export function setParts(code, list) {
  const d = drawOf(code), body = list.map(lineOf).join('\n');
  const head = !d || /\bvalue\b/.test(body) && !/value/.test(d.head) ? 'draw(g, o, value) ' : d.head;
  const text = `${head}{\n${body}${body ? '\n' : ''}  }`;
  return d ? replace(code, d.start, d.end, text) : code.replace(/\n\}\);/, () => `\n\n  ${text},\n});`);
}
/** A key is 72 units, a block over several keys 72 for each key. */
export const isWhole = e => e.x === 0 && e.y === 0 && e.w >= 72 && e.h >= 72 && e.w % 72 === 0 && e.h % 72 === 0;
export const isBack = e => e?.kind === 'rect' && isWhole(e);

// ---- Options: what can still be set on every single key

export function addOption(code, id, text) {
  const m = read(code)?.members.find(m => m.name === 'options');
  if (!m) return code.replace(/(\n {2}name: .*\n)/, (_, a) => `${a}\n  options: {\n    ${id}: ${text},\n  },\n`);
  const inner = code.slice(m.from + 1, m.end - 1).trimEnd();
  return replace(code, m.from, m.end, `{${inner}${inner && !inner.endsWith(',') ? ',' : ''}\n    ${id}: ${text},\n  }`);
}
/** Takes an option out of the code. Its last value takes its place. */
export function dropOption(code, id) {
  const o = optionOf(code, id), m = read(code)?.members.find(m => m.name === 'options');
  if (!o?.call || !m) return code;
  const inner = code.slice(m.from, m.end), list = tokenize(inner), part = parts(list, 0).find(p => String(list[p.first].value) === id), before = /\n[ \t]*$/.exec(inner.slice(0, part.start));
  code = replace(code, m.from, m.end, inner.slice(0, before ? before.index : part.start) + inner.slice(part.comma || part.end));
  return code.replace(new RegExp(`\\bo\\.${id}\\b`, 'g'), () => quote(o.value ?? null));
}
export const renameOption = (code, id, label) => { const a = optionOf(code, id)?.call?.args[0]; return a ? replace(code, a.start, a.end, quote(label)) : code; };
/** Writes the default of an option, or a later argument of its call: 1 is the default, then min, max, step and unit of a range. */
export function setOptionArg(code, id, value, place) {
  const o = optionOf(code, id), c = o?.call;
  if (!c) return code;
  place ??= /^(choice|variant)$/.test(c.name) ? 2 : 1;
  const text = typeof value === 'string' ? quote(value) : Array.isArray(value) ? `[${value.map(v => typeof v === 'string' ? quote(v) : String(v)).join(', ')}]` : String(value);
  const a = c.args[place];
  if (a) return replace(code, a.start, a.end, text);
  const fill = { 1: '0', 2: '0', 3: '100', 4: '1', 5: "''" };
  let more = '';
  for (let i = c.args.length; i < place; i++) more += ', ' + (fill[i] ?? 'undefined');
  return replace(code, c.close, c.close, `${more}, ${text}`);
}
export const freeId = (code, name) => { for (let i = 1; ; i++) { const id = name + (i > 1 ? i : ''); if (!optionOf(code, id)) return id; } };

// ---- Colors and values behind an expression

const rgb = hex => [1, 3, 5].map(i => parseInt(String(hex).slice(i, i + 2), 16) || 0);
/** Black or white, whatever can be read on the color. As in Renderer.cs. */
const ink = hex => { const [r, g, b] = rgb(hex); return r * 0.299 + g * 0.587 + b * 0.114 > 140 ? '#1C1A22' : '#FFFFFF'; };
/** The value behind an expression: a text, or the value of the option it stands for. undefined when only the app can tell. */
export function known(code, text) {
  if (typeof text !== 'string') return text;
  const id = /^o\.(\w+)$/.exec(text)?.[1], on = /^ink\((.*)\)$/.exec(text)?.[1];
  return id ? optionOf(code, id)?.value : on ? ink(known(code, on) || '#000000') : NUMBER.test(text) ? Number(text) : unquote(text) ?? undefined;
}

// ---- Sources of a value

/** The sensor behind a source, "time", or "value" for what the code reads. */
export const sourceId = (code, s) => { const m = /^sensor\((.*)\)$/.exec(s || ''); return m ? known(code, m[1]) : /^time\(/.test(s || '') ? 'time' : 'value'; };
export const unitFor = id => sensorOf(id)?.unit || '';
export const maxFor = id => sensorOf(id) ? scaleOf(sensorOf(id).unit) : 100;
export const hasData = code => !!read(code)?.reads;
/** The source that the block is about. */
export const mainSource = code => partsOf(code).find(e => e.source && !/^time\(/.test(e.source))?.source || (hasData(code) ? 'value' : "sensor('cpu.load')");
/** The sensor that a block shows, also when its code reads it as the value. */
export const mainSensor = code => { const id = sourceId(code, mainSource(code)); return id !== 'value' ? id : read(code)?.options.find(o => o.kind === 'measure')?.value || ''; };

// ---- Finished looks for a value: s is the source, u the unit, m the highest value

export const LOOKS = {
  [t('Werkbank')]: (s, u, m) => ['g.rect(0, 0, 72, 72, o.color);', `g.graph(${s}, 0, 42, 72, 30, ink(o.color), 0.15, ${m});`, "g.text(o.label, 8, 13, 10, ink(o.color), 'left');", `g.value(${s}, ${u}, 8, 32, 25, ink(o.color), 'left');`],
  Neon: (s, u, m) => ["g.rect(0, 0, 72, 72, '#15173A');", `g.graph(${s}, 0, 20, 72, 52, o.color, 0.42, ${m});`, "g.text(o.label, 36, 11, 10, '#FFFFFF', 'center', 64, 'narrow');", `g.value(${s}, ${u}, 36, 37, 31, '#FFFFFF', 'center', 'narrow', 1.5);`],
  [t('Füllstand')]: (s, u, m) => ["g.rect(0, 0, 72, 72, '#1C1A2A');", `g.bar(${s}, 0, 0, 72, 72, o.color, ${m}, 'up');`, "g.text(o.label, 8, 13, 10, '#FFFFFF', 'left');", `g.value(${s}, ${u}, 8, 32, 25, '#FFFFFF', 'left');`],
  [t('Klar')]: (s, u, m) => ["g.rect(0, 0, 72, 72, '#FFFFFF');", "g.text(o.label, 8, 13, 10, '#5C5670', 'left');", `g.value(${s}, ${u}, 8, 33, 25, '#1C1A22', 'left');`, `g.bar(${s}, 8, 57, 56, 6, o.color, ${m}, 'right');`],
  [t('Tacho')]: (s, u, m) => ["g.rect(0, 0, 72, 72, '#1C1A2A');", `g.ring(${s}, 36, 39, 26, o.color, 7, ${m});`, `g.value(${s}, '', 36, 38, 21, '#FFFFFF', 'center');`, "g.text(o.label, 36, 62, 10, '#B5ADCA', 'center');"],
};
/** The code with one of the looks. Label and color are added when they are missing. */
export function withLook(code, look) {
  const s = mainSource(code), id = mainSensor(code), has = name => !!optionOf(code, name), unit = has('unit') ? 'o.unit' : quote(unitFor(id)), max = has('max') ? 'o.max' : maxFor(id);
  if (!has('label')) code = addOption(code, 'label', `text(${quote(t('Beschriftung'))}, ${quote(sensorOf(id)?.name.slice(0, 10) || 'Text')})`);
  if (!optionOf(code, 'color')) code = addOption(code, 'color', `color(${quote(t('Farbe'))}, '#6D3FE0')`);
  const d = drawOf(code), text = `draw(g, o, value) {\n${LOOKS[look](s, unit, max).map(l => '    ' + l).join('\n')}\n  }`;
  return d ? replace(code, d.start, d.end, text) : code.replace(/\n\}\);/, () => `\n\n  ${text},\n});`);
}
