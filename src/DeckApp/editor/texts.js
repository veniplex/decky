// Texts are written in German. The address says which language the page shows, so it is known before the first text.

/** The languages of the app with their own names. Texts.cs has the same. */
export const LANGUAGES = { da: 'Dansk', de: 'Deutsch', en: 'English', es: 'Español', fr: 'Français', it: 'Italiano', nl: 'Nederlands', no: 'Norsk', fi: 'Suomi', sv: 'Svenska', zh: '简体中文' };
const asked = new URLSearchParams(location.search).get('lang');
export const language = asked in LANGUAGES ? asked : 'de';
/** The language for dates, numbers and the browser. */
export const locale = { en: 'en-US', de: 'de-DE', no: 'nb', zh: 'zh-CN' }[language] || language;
const texts = language === 'de' ? {} : (await import(`./languages/${language}.json`, { with: { type: 'json' } })).default;
/** t('Text') or t`Text with ${values}`. */
export function t(text, ...values) {
  const german = Array.isArray(text) ? text.reduce((all, part, i) => `${all}{${i - 1}}${part}`) : text, shown = texts[german] ?? german;
  return values.length ? shown.replace(/\{(\d)\}/g, (_, i) => values[i]) : shown;
}
document.documentElement.lang = locale;
