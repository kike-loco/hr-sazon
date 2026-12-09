import { defaultLocale, isLocale, localeCookie, type Locale } from "@/i18n/config";

const STORAGE_KEY = "hr-locale";

export function readStoredLocale(): Locale | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return isLocale(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function writeLocalePreference(locale: Locale) {
  const maxAge = 60 * 60 * 24 * 365;
  document.cookie = `${localeCookie}=${locale};path=/;max-age=${maxAge};samesite=lax`;
  try {
    window.localStorage.setItem(STORAGE_KEY, locale);
  } catch {
    /* ignore */
  }
}

export function resolveClientLocale(cookieValue?: string | null): Locale {
  if (isLocale(cookieValue)) return cookieValue;
  return readStoredLocale() ?? defaultLocale;
}

export { defaultLocale, isLocale, localeCookie, type Locale };
