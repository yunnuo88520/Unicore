// Author: yunnuo <ymz@ebox.vip>
// Description: Locale-neutral translation surface: components render keys verbatim until the host wires a catalog.
import { useSyncExternalStore } from 'react';
import { getPreferences, setPreferences, usePreferences, type Preferences } from '@unicore/theme/preferences';

type Translator = (value: string, parameters?: Record<string, unknown>, locale?: string) => string;
const interpolate = (text: string, parameters?: Record<string, unknown>) => text.replace(/\{\{(\w+)\}\}/g, (_, name) => String(parameters?.[name] ?? `{{${name}}}`));
let translate: Translator = value => value;
const listeners = new Set<() => void>();
let revision = 0;
/** Catalog arrivals update mounted UI without remounting forms or changing preferences. */
export function notifyTranslationsChanged() { revision += 1; listeners.forEach(listener => listener()); }
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
/** Host applications inject their catalog here; unwired consumers render source keys verbatim. */
export function setTranslator(next: Translator) { translate = next; notifyTranslationsChanged(); }
export function defineMessages<T extends Record<string, string>>(messages: T): T { return messages; }
export function t<T>(value: T, parameters?: Record<string, unknown>, locale?: string): T {
  if (typeof value !== 'string') return value;
  // Ask the host for a template; parameter data is interpolated exactly once here.
  return interpolate(translate(value, undefined, locale), parameters) as T;
}
/** Local bilingual defaults still pass Chinese source keys and explicit locale through the host translator. */
export function translateMessage(source: string, english: string, parameters?: Record<string, unknown>, locale: string = currentLocale()): string {
  const translated = t(source, parameters, locale);
  return translated === interpolate(source, parameters) && !/^zh(?:-|$)/i.test(locale) ? interpolate(english, parameters) : translated;
}
export function useTranslationVersion() { return useSyncExternalStore(subscribe, () => revision, () => 0); }
export function useLocale() {
  useTranslationVersion();
  return usePreferences().locale;
}
export function currentLocale() { return getPreferences().locale; }
export function setLocale(locale: Preferences['locale']) { setPreferences({ locale }); }
export function useI18n() {
  const locale = useLocale();
  return { locale, t, setLocale };
}
