// The code guide in the editor: what a key can say in its code. It is written in docs/de.md and docs/en.md.
import { t, language } from './texts.js';
import { S, h, set, render, iconButton, cx } from './core.js';
import { tint } from './workshop.js';

let text = null, loading = false;
const safe = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const inline = s => safe(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
/** The few kinds of Markdown the guide uses, as chapters: [title, html]. */
function chapters(md) {
  const list = [];
  let html = '', title = '', code = null, items = null;
  const close = () => { if (items) { html += `<ul>${items.join('')}</ul>`; items = null; } };
  for (const line of md.split('\n')) {
    if (code !== null) {
      if (line.startsWith('```')) { html += `<pre class="doc">${code.map(l => `<span>${tint(l) || ' '}</span>`).join('')}</pre>`; code = null; } else code.push(line);
      continue;
    }
    if (line.startsWith('```')) { close(); code = []; continue; }
    if (line.startsWith('# ')) { close(); if (title) list.push([title, html]); title = line.slice(2); html = ''; continue; }
    if (line.startsWith('- ')) { (items ||= []).push(`<li>${inline(line.slice(2))}</li>`); continue; }
    close();
    if (line.trim()) html += `<p>${inline(line)}</p>`;
  }
  close();
  if (title) list.push([title, html]);
  return list;
}
async function load() {
  if (loading) return;
  loading = true;
  try { text = chapters(await (await fetch(`docs/${language === 'de' ? 'de' : 'en'}.md`)).text()); } catch { text = [[t('Code-Anleitung'), `<p>${safe(t('Die Anleitung ließ sich nicht laden.'))}</p>`]]; }
  render();
}
export const openDocs = () => set({ docs: S.docs ?? 0 }) || (text || load());
/** The window: chapters on the left, the open chapter on the right. */
export function docsBox() {
  if (S.docs === undefined || S.docs === false || S.docs === null) return null;
  if (!text) { load(); return null; }
  const close = () => set({ docs: null }), at = Math.min(S.docs, text.length - 1);
  return h('div', { class: 'scrim', key: 'docs', onPointerDown: e => { if (e.target === e.currentTarget) close(); } },
    h('div', { class: 'docsbox', role: 'dialog', 'aria-label': t('Code-Anleitung') },
      h('div', { class: 'head' }, h('h1', {}, t('Code-Anleitung')), iconButton('close', t('Schließen'), close, 'x')),
      h('div', { class: 'docsgrid' },
        h('nav', { class: 'doclist scroll' }, text.map(([title], i) => h('button', { class: cx('row', i === at && 'on'), onClick: () => { set({ docs: i }); document.querySelector('.doctext')?.scrollTo(0, 0); } }, title))),
        h('article', { class: 'doctext scroll', key: 'doc' + at }, h('h2', {}, text[at][0]), h('div', { html: text[at][1] })))));
}
