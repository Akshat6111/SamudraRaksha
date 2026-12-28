export const LOCALES = ["en", "te", "or", "hi"] as const;
export type Locale = (typeof LOCALES)[number];

/** Each language's own name, shown in the switch. */
export const LOCALE_NAMES: Record<Locale, string> = {
  en: "English",
  te: "తెలుగు",
  or: "ଓଡ଼ିଆ",
  hi: "हिन्दी",
};

/** The cookie that remembers the choice; the address never changes with the language. */
export const LOCALE_COOKIE = "locale";

export function parseLocale(value: string | undefined): Locale {
  return LOCALES.find((locale) => locale === value) ?? "en";
}
