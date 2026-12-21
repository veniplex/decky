// Decky as a living picture in the chat. There is one drawing with everything Decky can hold, the class of the box says what it does now, see buddy.css:
// rest, think, search, read, code, test, write, listen, hear, speak, wave, glad. So it goes over from one to the next without starting anew.
import { h, cx } from './core.js';

const INK = '#1F2A44', TOP = '#9B7BFF', LOW = '#6D3FE0', BLUSH = '#FF8FB0';
const eye = x => `<g class="eye"><ellipse cx="${x}" cy="33" rx="7.4" ry="8.6" fill="#fff"/><g class="pupil"><ellipse cx="${x}" cy="33.5" rx="4.6" ry="6" fill="${INK}"/><circle cx="${x + 1.5}" cy="30.6" r="1.8" fill="#fff"/></g></g>`;
const hand = (name, x) => `<g class="hand ${name}"><circle cx="${x}" cy="49" r="5" fill="${LOW}"/><circle cx="${x}" cy="48.2" r="4" fill="${TOP}"/></g>`;
const codeLine = (i, x, width, color) => `<rect class="line l${i}" x="${x}" y="${48.5 + i * 3.6}" width="${width}" height="1.9" rx=".9" fill="${color}"/>`;
// A line of handwriting: waves of 6 units, which the tip of the pen follows in buddy.css.
const ink = (i, y, halves) => `<path class="ink i${i}" d="M18 ${y}q1.5-2.4 3 0${'t3 0'.repeat(halves - 1)}" fill="none" stroke="${LOW}" stroke-width="1.7" stroke-linecap="round" pathLength="1"/>`;
const DRAWING = `<svg viewBox="0 0 72 72" aria-hidden="true">
<g class="thoughts"><circle class="d1" cx="55" cy="14" r="2.4"/><circle class="d2" cx="60.5" cy="8.5" r="3.2"/><circle class="d3" cx="67" cy="3.8" r="3.8"/></g>
<g class="body"><rect x="9" y="12" width="54" height="51" rx="17" fill="${LOW}"/><rect x="9" y="12" width="54" height="46.5" rx="17" fill="${TOP}"/><rect x="17" y="16" width="15" height="3.6" rx="1.8" fill="#fff" opacity=".35"/>
<ellipse cx="18" cy="44" rx="4.6" ry="3" fill="${BLUSH}"/><ellipse cx="54" cy="44" rx="4.6" ry="3" fill="${BLUSH}"/>
<g class="eyes">${eye(25)}${eye(47)}</g><g class="smiles" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"><path d="M19.5 35a5.5 5.5 0 0 1 11 0"/><path d="M41.5 35a5.5 5.5 0 0 1 11 0"/></g>
<path class="mouth" d="M31.5 44.5a4.5 4 0 0 0 9 0" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/><ellipse class="talk" cx="36" cy="46.5" rx="4" ry="3.6" fill="${INK}"/></g>
<g class="lens"><path d="M55 49l7 8" stroke="#FFD86B" stroke-width="4.2" stroke-linecap="round"/><circle cx="49" cy="42" r="9.5" fill="#BFE6FF" fill-opacity=".45" stroke="#FFD86B" stroke-width="3"/><path d="M44 39a6 6 0 0 1 4-3.5" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/></g>
<g class="book"><path d="M36 52c-5-3.5-12-3.5-18-1.5v15c6-2 13-2 18 1.5 5-3.5 12-3.5 18-1.5v-15c-6-2-13-2-18 1.5z" fill="#fff"/><path d="M36 52v15M22 55.5c3-.7 7-.6 10 .6M22 59.5c3-.7 7-.6 10 .6M40 56.1c3-1.2 7-1.3 10-.6M40 60.1c3-1.2 7-1.3 10-.6" fill="none" stroke="#B9AFDB" stroke-width="1.5" stroke-linecap="round"/></g>
<g class="laptop"><rect x="17" y="45.5" width="38" height="22" rx="3.5" fill="${INK}"/><g>${codeLine(0, 21, 12, '#74F0CA')}${codeLine(1, 24, 20, '#BDA8FF')}${codeLine(2, 24, 14, '#FFD86B')}${codeLine(3, 21, 24, '#74C8FF')}</g><rect x="12" y="66" width="48" height="4" rx="2" fill="#C9D3EA"/></g>
<g class="key"><rect x="25" y="50" width="22" height="20" rx="6" fill="${INK}"/><rect class="cap" x="25" y="47.5" width="22" height="19" rx="6" fill="#3B4A73"/><path class="check" d="M31 57l3.6 3.6 6.6-7" fill="none" stroke="#74F0CA" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" pathLength="1"/></g>
<g class="note"><g class="leaf"><rect x="12" y="49.5" width="48" height="21.5" rx="4" fill="#fff"/>${ink(0, 55, 12)}${ink(1, 60.5, 12)}${ink(2, 66, 8)}</g></g>
<g class="hands">${hand('left', 12)}${hand('right', 60)}</g>
<g class="pen"><g class="nib"><path d="M18 55l2.5-6L32 37.5l3.5 3.5L24 52.5z" fill="#FFD86B"/><path d="M18 55l2.5-6 3.5 3.5z" fill="${INK}"/></g></g>
<g class="sparks" fill="#FFD84D"><path class="d1" d="M6 10l1.5 4 4 1.5-4 1.5L6 21l-1.5-4-4-1.5 4-1.5z"/><path class="d2" d="M65 4l1.3 3.5 3.5 1.3-3.5 1.3L65 13.6l-1.3-3.5-3.5-1.3 3.5-1.3z"/></g>
</svg>`;

export const moodClass = mood => mood === 'go' ? 'test' : mood;
export const buddy = (mood = 'rest', style) => h('i', { class: cx('buddy', moodClass(mood), style), html: DRAWING });
