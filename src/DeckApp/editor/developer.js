// The page for developers in the settings. It is not part of the setup, see Developer.cs, so its texts are not in the language files.
import { S, h, set, call, choice, pickField, controlIs, savedFirst } from './core.js';
import { t, locale } from './texts.js';

const say = (german, english) => locale.startsWith('de') ? german : english;
const CONTROL = { none: 'none', fresh: 'none', elgato: 'elgato', busy: 'busy' };
const STATES = [['', say('Wie es wirklich ist', 'As it really is')], ['none', say('Deck abgesteckt', 'Deck unplugged')], ['fresh', say('Noch nie ein Deck erkannt', 'No deck was ever found')], ['elgato', say('Elgato-Software läuft', 'The Elgato software runs')],
  ['busy', say('Anderes Programm benutzt das Deck', 'Another program uses the deck')], ['update', say('Update verfügbar', 'An update is available')], ['forged', say('Update mit falscher Herkunft', 'An update from somewhere else')]];

export const section = ['spark', say('Entwickler', 'Developer'), say('Andere Deckmodelle und Zustände ausprobieren', 'Try other models and states')];

/** Lets the editor believe that something is the case. */
async function pretend(state) {
  const app = await call('app');
  S.dev = { ...S.dev, state, fresh: state === 'fresh', control: CONTROL[state] };
  set({ app: state === 'update' || state === 'forged' ? { ...app, update: true, latest: '9.9.9', changes: [], proof: state === 'update' ? 'good' : 'bad' } : app });
  controlIs(S.dev.control || await call('control'));
}

export function fields() {
  const real = (S.decks || []).filter(d => !d.simulated);
  const size = m => `${m.columns} × ${m.rows}` + (m.dials ? say(`, ${m.dials} Drehregler`, `, ${m.dials} dials`) : '');
  const group = (title, rows) => h('div', { class: 'group' }, h('strong', {}, title), h('div', { class: 'kinds' }, rows));
  return [h('p', { class: 'quiet small' }, say('Diese Seite gibt es nur in selbst gebauten Versionen. Seiten auf simulierten Decks gelten, bis die App beendet wird.', 'Only builds from the code have this page. Pages on simulated decks stay until the app quits.')),
    pickField(say('Zustand', 'State'), S.dev.state, STATES, pretend),
    group(say('Echtes Deck', 'Real deck'), real.length ? real.map(d => choice('tap', d.model, d.plugged ? t('Angeschlossen') : t('Nicht angeschlossen'), () => savedFirst(() => call('deck', { text: d.serial })), { on: S.chosen === d.serial }))
      : choice('tap', say('Kein Deck', 'No deck'), say('Wie beim ersten Start', 'Like on the first start'), () => savedFirst(() => call('deck', { text: null })), { on: !S.chosen })),
    group(say('Simulierte Decks', 'Simulated decks'), S.dev.models.map(m => choice('tap', m.name, size(m), () => savedFirst(() => call('simulate', { text: m.id })), { on: S.chosen === `SIMULATED-${m.id.toUpperCase()}` })))];
}
