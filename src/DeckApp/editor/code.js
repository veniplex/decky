// Reads the code of a key without running it and changes single parts of it. Everything else in the code stays as it was written.

export const quote = value => typeof value === 'string' ? `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r?\n/g, '\\n')}'` : Array.isArray(value) ? `[${value.map(quote).join(', ')}]` : String(value);

// ---- Reading

const WORD = /[\p{L}_$][\p{L}\p{N}_$]*/uy, NUMBER = /0x[\da-f]+|(?:\d[\d_]*)?\.?\d+(?:e[+-]?\d+)?|\d+\.?/iy, BEFORE_REGEX = new Set(['return', 'typeof', 'case', 'in', 'of']);
const ESCAPES = { n: '\n', t: '\t', r: '\r', b: '\b', 0: '\0' };
export const unescape = text => text.replace(/\\(?:u\{([\da-f]+)\}|u([\da-f]{4})|x([\da-f]{2})|([\s\S]))/gi, (_, a, b, c, d) => d !== undefined ? d === '\n' ? '' : ESCAPES[d] ?? d : String.fromCodePoint(parseInt(a || b || c, 16)));

/** Strings, words, numbers and single characters with their places. A bracket knows where its partner is. */
export function tokenize(code) {
  const list = [], open = [];
  let at = 0;
  const string = (from, end) => { let i = from + 1; while (code[i] !== end) { if (i >= code.length || code[i] === '\n' && end !== '`') throw new Error('string'); i += code[i] === '\\' ? 2 : 1; } return i + 1; };
  const template = from => { // may contain ${ } with more code
    let i = from + 1, plain = true;
    while (code[i] !== '`') {
      if (i >= code.length) throw new Error('template');
      if (code[i] === '$' && code[i + 1] === '{') { plain = false; let depth = 1; i += 2; while (depth) { const c = code[i]; if (i >= code.length) throw new Error('template'); if (c === '`') i = template(i).end; else if (c === "'" || c === '"') i = string(i, c); else { depth += c === '{' ? 1 : c === '}' ? -1 : 0; i++; } } } else i += code[i] === '\\' ? 2 : 1;
    }
    return { end: i + 1, plain };
  };
  const add = (kind, end, value) => { list.push({ kind, start: at, end, value, depth: open.length }); at = end; };
  while (at < code.length) {
    const c = code[at];
    if (/\s/.test(c)) { at++; continue; }
    if (c === '/' && code[at + 1] === '/') { const end = code.indexOf('\n', at); at = end < 0 ? code.length : end; continue; }
    if (c === '/' && code[at + 1] === '*') { const end = code.indexOf('*/', at + 2); if (end < 0) throw new Error('comment'); at = end + 2; continue; }
    if (c === "'" || c === '"') { const end = string(at, c); add('value', end, unescape(code.slice(at + 1, end - 1))); continue; }
    if (c === '`') { const { end, plain } = template(at); add(plain ? 'value' : 'other', end, unescape(code.slice(at + 1, end - 1))); continue; }
    WORD.lastIndex = NUMBER.lastIndex = at;
    const word = WORD.exec(code)?.[0], number = !word && /[\d.]/.test(c) && NUMBER.exec(code)?.[0], last = list.at(-1);
    if (word) { add('word', at + word.length, word); continue; }
    if (number) { add('value', at + number.length, Number(number.replace(/_/g, ''))); continue; }
    if (c === '/' && (!last || last.kind === 'sign' && !')]}'.includes(last.value) || BEFORE_REGEX.has(last.value))) {
      let i = at + 1, group = false;
      while (code[i] !== '/' || group) { if (i >= code.length || code[i] === '\n') throw new Error('regex'); if (code[i] === '[') group = true; if (code[i] === ']') group = false; i += code[i] === '\\' ? 2 : 1; }
      add('other', i + 1); continue;
    }
    if (')]}'.includes(c)) { const from = open.pop(); if (from === undefined || !['()', '[]', '{}'].includes(list[from].value + c)) throw new Error('bracket'); list[from].pair = list.length; add('sign', at + 1, c); continue; }
    if ('([{'.includes(c)) { const index = list.length; add('sign', at + 1, c); open.push(index); continue; }
    add('sign', at + 1, c);
  }
  if (open.length) throw new Error('bracket');
  return list;
}

/** Splits what is between two brackets at its commas. Returns the first and last token of each part and where its comma ends. */
export function parts(list, from) {
  const end = list[from].pair, found = [];
  for (let i = from + 1; i < end;) {
    let to = i;
    while (to < end && list[to].value !== ',' || list[to].kind !== 'sign') to = list[to].pair ? list[to].pair + 1 : to + 1;
    if (to > i) found.push({ first: i, last: to - 1, start: list[i].start, end: list[to - 1].end, comma: to < end ? list[to].end : 0 });
    i = to + 1;
  }
  return found;
}

/** { value } of a text, number, list and the like, or undefined for everything that has to be run. */
function literal(list, first, last) {
  const token = list[first];
  if (first === last) return token.kind === 'value' ? { value: token.value } : token.kind === 'word' && { true: { value: true }, false: { value: false }, null: { value: null } }[token.value] || undefined;
  if (token.value === '-' && token.kind === 'sign' && first + 1 === last && typeof list[last].value === 'number') return { value: -list[last].value };
  if (token.value === '[' && token.kind === 'sign' && token.pair === last) { const all = parts(list, first).map(p => literal(list, p.first, p.last)); return all.every(Boolean) ? { value: all.map(x => x.value) } : undefined; }
  return undefined;
}

/** name(…) as { name, args, close }. */
function callOf(list, first, last) {
  if (list[first].kind !== 'word' || list[first + 1]?.value !== '(' || list[first + 1].kind !== 'sign' || list[first + 1].pair !== last) return undefined;
  return { name: list[first].value, close: list[last].start, args: parts(list, first + 1).map(p => ({ start: p.start, end: p.end, ...literal(list, p.first, p.last) })) };
}

/** The members of an object. own is a function written as name(…) { … }. */
const members = (list, from) => parts(list, from).map(p => {
  const own = list[p.first + 1]?.value !== ':';
  return { ...p, name: String(list[p.first].value), own, first: own ? p.first : p.first + 2, from: own ? p.start : list[p.first + 2]?.start };
});

/** The option of a step that is written as its second value, such as hold('W', 2). */
export const SECOND = { open: 'args', script: 'shell', sequence: 'pause', hold: 'seconds', timer: 'text', only: 'is', discord: 'keys' };
const STEPS = new Set(['focus', 'close', 'script', 'sequence', 'hold', 'type', 'click', 'timer', 'notify', 'power', 'only', 'repeat', 'open', 'page', 'keys', 'discord', 'volume', 'mic', 'brightness', 'media', 'request', 'wait', 'run']);
/** The steps of an action, or null when they are code that has to be run. */
function stepsOf(list, member) {
  if (!member) return [];
  if (member.own) return null;
  const only = literal(list, member.first, member.last);
  if (only) return only.value === null || only.value?.length === 0 ? [] : null;
  const one = p => { const call = callOf(list, p.first, p.last); return call && STEPS.has(call.name) && call.args.length < (SECOND[call.name] ? 3 : 2) && call.args.every(a => 'value' in a) ? { do: call.name, with: String(call.args[0]?.value ?? ''), ...(call.args.length > 1 && { options: { [SECOND[call.name]]: call.args[1].value } }) } : null; };
  const all = list[member.first].value === '[' && list[member.first].pair === member.last ? parts(list, member.first).map(one) : [one(member)];
  return all.every(Boolean) ? all : null;
}

/** The steps of an own action that is written as o => [ … ] with one call after the other. Each is { do, args } with the arguments as code. null when there is more to it. */
function flowOf(code, list, member) {
  if (!member || member.own) return null;
  let at = member.first;
  if (list[at].kind === 'word' && list[at + 1]?.value === '=' && list[at + 2]?.value === '>') at += 3;
  else if (list[at].value === '(' && list[list[at].pair + 1]?.value === '=' && list[list[at].pair + 2]?.value === '>') at = list[at].pair + 3;
  if (list[at]?.value !== '[' || list[at].kind !== 'sign' || list[at].pair !== member.last) return null;
  const all = parts(list, at).map(p => {
    const call = callOf(list, p.first, p.last), args = call?.args.map(a => code.slice(a.start, a.end));
    return call && STEPS.has(call.name) && args.length && ('value' in call.args[0] || /^o\.\w+$/.test(args[0])) ? { do: call.name, args } : null;
  });
  return all.every(Boolean) ? all : null;
}
const CONDITIONS = ['front', 'visible', 'running', 'folder', 'site', 'siteOpen', 'title', 'fullscreen', 'between', 'idle', 'sound', 'above', 'below', 'muted', 'talking', 'locked', 'asleep'];
/** The ways a situation is recognized, each a plain list of calls with plain values as { do, args, not }. null when there is more to it. */
function conditionsOf(list, member) {
  if (!member || member.own) return null;
  const inner = p => parts(list, p.first + 1), isList = p => list[p.first].value === '[' && list[p.first].kind === 'sign' && list[p.first].pair === p.last;
  const one = p => {
    const call = callOf(list, p.first, p.last);
    if (call?.name === 'not' && call.args.length === 1) { const c = one(inner(p)[0]); return c && !c.not ? { ...c, not: true } : null; }
    return call && CONDITIONS.includes(call.name) && call.args.every(a => 'value' in a) ? { do: call.name, args: call.args.map(a => a.value) } : null;
  };
  const way = p => { const all = isList(p) ? parts(list, p.first).map(one) : [one(p)]; return all.every(Boolean) ? all : null; };
  const ways = callOf(list, member.first, member.last)?.name === 'any' ? inner(member).map(way) : [way(member)];
  return ways.every(Boolean) ? ways.filter(w => w.length) : null;
}
export const conditionCode = c => { const call = `${c.do}(${c.args.map(quote).join(', ')})`; return c.not ? `not(${call})` : call; };
export const setFlow = (code, steps) => setMember(code, 'run', steps.length ? `o => [\n${steps.map(s => `    ${s.do}(${s.args.join(', ')}),\n`).join('')}  ]` : 'o => []');

function understand(code) {
  const list = tokenize(code), at = list.findIndex((x, i) => (x.value === 'key' || x.value === 'action' || x.value === 'situation') && x.kind === 'word' && x.depth === 0 && list[i + 1]?.value === '(' && list[i + 2]?.value === '{');
  if (at < 0) return null;
  const all = members(list, at + 2), find = name => all.find(m => m.name === name), literalOf = m => m && !m.own ? literal(list, m.first, m.last) : undefined;
  const options = find('options'), design = find('design'), data = find('data'), inData = data && !data.own && list[data.first]?.value === '{' ? members(list, data.first).find(m => m.name === 'every') : null;
  return {
    open: list[at + 2].end, members: all, name: String(literalOf(find('name'))?.value ?? ''),
    options: !options || options.own || list[options.first].value !== '{' ? [] : members(list, options.first).map(m => {
      const call = m.own ? undefined : callOf(list, m.first, m.last), place = /^(choice|variant)$/.test(call?.name) ? 2 : 1, range = call?.name === 'range';
      const fixed = call?.args.every(a => 'value' in a), value = call?.args[place]?.value;
      return { id: m.name, kind: fixed ? call.name : 'code', label: String(call?.args[0]?.value ?? m.name), list: place === 2 ? call.args[1]?.value : undefined, ...(range && { min: call.args[2]?.value ?? 0, max: call.args[3]?.value ?? 100, step: call.args[4]?.value || 1, unit: call.args[5]?.value ?? '' }), value: value ?? (call?.name === 'variant' ? 0 : call?.name === 'choice' ? call.args[1]?.value?.[0] : value), place, call };
    }),
    design: !design ? null : literalOf(design) ? literalOf(design).value : undefined, // undefined: written out in the code
    reads: !!find('data') && literalOf(find('data'))?.value !== null, every: Number(literalOf(find('every'))?.value) || Number(literalOf(inData)?.value) || 1, senses: /\bsensor\(/.test(code), draws: !!find('draw'), usesDesign: !find('draw') || /\bg\.design\(/.test(code), watches: /\bpc\b/.test(code), touches: !!find('touch'),
    press: stepsOf(list, find('press')), hold: stepsOf(list, find('hold')), double: stepsOf(list, find('double')), left: stepsOf(list, find('left')), right: stepsOf(list, find('right')), tap: find('tap') ? stepsOf(list, find('tap')) : undefined, flow: flowOf(code, list, find('run')), when: conditionsOf(list, find('when')),
  };
}

const known = new Map();
/** What the code says, or null while it cannot be read. */
export function read(code) {
  if (known.has(code)) return known.get(code);
  if (known.size > 400) known.clear();
  let found = null;
  try { found = understand(code); } catch { } // half written
  known.set(code, found);
  return found;
}
export const optionOf = (code, id) => read(code)?.options.find(o => o.id === id);
export const variantOf = code => read(code)?.options.find(o => o.kind === 'variant' && Array.isArray(o.list));
export const placesOf = code => [...code.matchAll(/\b(web|file|program)(?:\.text)?\(\s*(['"`])((?:[^'"`\\]|\\.)*)\2/g)].map(m => ({ source: m[1], where: unescape(m[3]) }));

// ---- Changing

export const replace = (code, start, end, text) => code.slice(0, start) + text + code.slice(end);

export function setOption(code, id, value) {
  const option = optionOf(code, id);
  if (!option?.call) return code;
  const { args, close } = option.call, old = args[option.place];
  return old ? replace(code, old.start, old.end, quote(value)) : args.length === option.place ? replace(code, close, close, `, ${quote(value)}`) : code;
}

/** Writes a member of key({ … }) or action({ … }), or takes it out when text is null. */
export function setMember(code, name, text) {
  const made = read(code), old = made?.members.find(m => m.name === name);
  if (!made) return code;
  if (old && text !== null) return replace(code, old.start, old.end, `${name}: ${text}`);
  if (old) { const line = /\n[ \t]*$/.exec(code.slice(0, old.start)); return replace(code, line ? line.index : old.start, old.comma || old.end, ''); }
  if (text === null) return code;
  const last = made.members.at(-1), at = last ? last.comma || last.end : made.open;
  return replace(code, at, at, `${last && !last.comma ? ',' : ''}\n  ${name}: ${text},`);
}
export const setName = (code, name) => setMember(code, 'name', quote(name));
export const setDesign = (code, id) => setMember(code, 'design', id ? quote(id) : null);
export const stepCode = step => { const more = step.options?.[SECOND[step.do]], first = step.with === '' || step.with === undefined ? more === undefined ? '' : "''" : quote(String(step.with)); return `${step.do}(${first}${more === undefined ? '' : `, ${quote(more)}`})`; };
export const setSteps = (code, when, steps) => setMember(code, when, !steps.length ? null : steps.length === 1 ? stepCode(steps[0]) : `[${steps.map(stepCode).join(', ')}]`);

/** The lines of b that are not in a, counted from 0. */
export function changedLines(a, b) {
  const left = new Map();
  for (const line of a.split('\n')) left.set(line, (left.get(line) || 0) + 1);
  return b.split('\n').flatMap((line, i) => { if (left.get(line)) { left.set(line, left.get(line) - 1); return []; } return line.trim() ? [i] : []; });
}
