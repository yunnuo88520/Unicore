// Author: yunnuo <ymz@ebox.vip>
// Description: Shared UI catalog, interpolation and locale formatting; business data stays untouched.
import { notifyTranslationsChanged, setTranslator, useLocale as useUiLocale } from '@unicore/ui/i18n';
import { getPreferences, setPreferences, subscribePreferences, type Preferences } from '@unicore/theme/preferences';

export { useTranslationVersion } from '@unicore/ui/i18n';

// Static metadata retains message keys until the rendering component calls t().
export function defineMessages<const T>(messages:T):T { return messages; }
export type Locale = Preferences['locale'];
export type Messages = Readonly<Record<string, string>>;
const catalogs = new Map<string, Messages>();
const extensions = new Map<string, Messages>();
let englishLoading: Promise<void> | undefined;

/** Merge module-owned wording; extensions win even when the built-in catalog arrives later. */
export function registerMessages(locale: Locale, messages: Messages): void {
  extensions.set(locale, { ...extensions.get(locale), ...messages });
  notifyTranslationsChanged();
}

/** Load only the requested catalog. Failed requests may be retried by the next language switch. */
export function loadMessages(locale: Locale): Promise<void> {
  if (locale !== 'en' || catalogs.has(locale)) return Promise.resolve();
  return englishLoading ??= Promise.all([
    import('./locales/en.json'),
    __FEATURE_LICENSE__ ? import('./locales/license.en.json') : undefined,
    __FEATURE_UPDATER__ ? import('./locales/updates.en.json') : undefined,
  ]).then(([english, license, updates]) => {
    catalogs.set('en', { ...english.default, ...license?.default, ...updates?.default });
    notifyTranslationsChanged();
  }).catch(error => { englishLoading = undefined; throw error; });
}
function loadPreferredMessages() {
  // Keep source-language UI usable when an offline client cannot fetch a catalog.
  void loadMessages(currentLocale()).catch(() => {});
}
const unsubscribePreferences = subscribePreferences(loadPreferredMessages);
if (import.meta.hot) import.meta.hot.dispose(unsubscribePreferences);
/** English cold starts retain the HTML splash until loading settles; Chinese never waits. */
export const initialMessagesReady = currentLocale() === 'en' ? loadMessages('en').catch(() => {}) : undefined;
setTranslator(t);

const validationPatterns = defineMessages([
  [/^至少 (\d+) 个字符$/, '至少 {{count}} 个字符'],
  [/^最多 (\d+) 个字符$/, '最多 {{count}} 个字符'],
  [/^最多 (\d+) 字节$/, '最多 {{count}} 字节'],
] as const);
export function t<T>(value: T, parameters?: Record<string, unknown>, locale: string = currentLocale()): T {
  if (typeof value !== 'string') return value;
  let key: string = value;
  let variables = parameters;
  const lookup = (source: string) => {
    const custom = extensions.get(locale), builtin = catalogs.get(locale);
    return custom && Object.hasOwn(custom, source) ? custom[source] : builtin && Object.hasOwn(builtin, source) ? builtin[source] : undefined;
  };
  if (!lookup(key)) for (const [pattern, template] of validationPatterns) {
    const match = key.match(pattern);
    if (match) { key = template; variables = { count: match[1] }; break; }
  }
  const text = lookup(key) ?? key;
  return text.replace(/\{\{(\w+)\}\}/g, (_, name) => String(variables?.[name] ?? `{{${name}}}`)) as T;
}
export function useLocale() { return useUiLocale(); }
export function currentLocale() { return getPreferences().locale; }
export function setLocale(locale: Locale) { setPreferences({ locale }); }
export function useI18n() { const locale = useLocale(); return { locale, t, setLocale }; }
export function formatDate(value: string, options?: Intl.DateTimeFormatOptions) { return new Date(value).toLocaleString(currentLocale(), options); }
