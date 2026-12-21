// The icons for keys, from icons.txt: name, words to find it and its layers (see Icons.cs). Icons.cs draws the same ones on the deck.
import { t } from './texts.js';
import { S, h, set, render } from './core.js';

let all = null;
fetch('./icons.txt').then(r => r.text()).then(text => { all = text.split('\n').filter(Boolean).map(line => { const [name, words, path] = line.trimEnd().split('\t'); return { name, words: folded(name + ' ' + words), path }; }); render(); });
const folded = text => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const LINE = 'stroke-linecap="round" stroke-linejoin="round"';
/** Layers as SVG. What a later layer cuts out is a mask on the ones before it. */
function drawn({ name, path }) {
  const layers = path.split('|').map(l => [l[0], l.slice(1)]);
  let masks = '', body = '';
  layers.forEach(([kind, d], i) => {
    if (kind !== 'f' && kind !== 's') return;
    const cuts = layers.slice(i + 1).filter(([k]) => 'ckh'.includes(k)), id = `cut-${name}-${i}`;
    if (cuts.length) masks += `<mask id="${id}" maskUnits="userSpaceOnUse" x="-2" y="-2" width="28" height="28"><path d="M-2-2h28v28h-28z" fill="#fff"/>${cuts.map(([k, c]) => `<path d="${c}" ${k === 'k' ? 'fill="#000"' : `fill="none" stroke="#000" stroke-width="${k === 'h' ? 4.6 : 1.7}" ${LINE}`}/>`).join('')}</mask>`;
    body += `<path d="${d}" ${kind === 'f' ? 'fill="currentColor"' : `fill="none" stroke="currentColor" stroke-width="2" ${LINE}`}${cuts.length ? ` mask="url(#${id})"` : ''}/>`;
  });
  return `<svg viewBox="0 0 24 24">${masks}${body}</svg>`;
}
const MOST = 240; // more are found with the search

/** The icons to pick from, with a search. */
export function icons(current, save) {
  const words = folded(S.iconFind || '').split(/\s+/).filter(Boolean), found = (all || []).filter(x => words.every(w => x.words.includes(w)));
  return h('div', { class: 'iconpick' }, h('input', { class: 'find', placeholder: t('Icon suchen'), 'aria-label': t('Icon suchen'), spellcheck: 'false', value: S.iconFind || '', onInput: e => set({ iconFind: e.target.value }) }),
    h('div', { class: 'iconlist scroll' }, found.slice(0, MOST).map(x => h('button', { key: x.name, class: x.name === current ? 'on' : '', 'aria-label': x.name, 'aria-pressed': String(x.name === current), 'data-tip': x.name.replace('-filled', ''), html: drawn(x), onClick: () => save(x.name) })),
      all && !found.length && h('p', { class: 'quiet small' }, t('Nichts gefunden'))));
}
