"use client";

import {
  createContext,
  useContext,
  useEffect,
  useCallback,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  dictionary,
  defaultLocale,
  type Locale,
  type Dictionary,
} from "@/lib/i18n/dictionaries";
import { getLocalizedTitle, swapBrandSuffix } from "@/lib/i18n/page-titles";
import { readLocaleCookie, writeLocaleCookie } from "@/lib/locale-cookie";

interface LanguageContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  toggleLocale: () => void;
  t: Dictionary;
  dir: "rtl" | "ltr";
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

const STORAGE_KEY = "bilad-alkhair-locale";

// ============================================================
// useSyncExternalStore — reads localStorage safely.
//
// FLICKER-FREE LANGUAGE SWITCHING:
//  • The server renders with `initialLocale` (resolved from the
//    locale cookie in the root layout — see lib/locale-cookie.ts).
//  • The hydration snapshot returns that SAME value, so the first
//    client render matches the server HTML exactly — no
//    Arabic→English flash when refreshing a page.
//  • After hydration the live localStorage snapshot is used; it is
//    kept in sync with the cookie by setLocale() and a one-time
//    mount migration below.
// ============================================================

function subscribe(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", callback);
  window.addEventListener("localechange", callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener("localechange", callback);
  };
}

function getSnapshot(): string {
  if (typeof window === "undefined") return defaultLocale;
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === "ar" || stored === "en") return stored;
  } catch {
    // ignore
  }
  return defaultLocale;
}

interface LanguageProviderProps {
  children: ReactNode;
  /** Locale resolved SERVER-SIDE from the cookie — first paint locale. */
  initialLocale?: Locale;
}

export function LanguageProvider({
  children,
  initialLocale = defaultLocale,
}: LanguageProviderProps) {
  // The locale the server rendered with, captured ONCE on the first
  // render (SSR + hydration see the same value — it comes from the
  // request cookie and never changes mid-page). Held in state (not a
  // ref) so getServerSnapshot — a plain function with no access to
  // props — can return it without touching refs during render.
  const [serverLocale] = useState<Locale>(initialLocale);
  const getServerSnapshot = useCallback(
    () => serverLocale as string,
    [serverLocale]
  );

  const storedLocale = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot
  ) as Locale;

  const locale = storedLocale;

  // On first mount:
  //  1) Persist the server locale when there's no stored preference.
  //  2) One-time migration for users who chose a language BEFORE the
  //     cookie existed: back-fill the cookie from localStorage so the
  //     NEXT load renders in the right language immediately.
  //  3) If the cookie disagrees with localStorage, re-sync the cookie
  //     (localStorage wins — it's what the user sees post-hydration).
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      const storedLocale = stored === "ar" || stored === "en" ? stored : null;
      const cookieLocale = readLocaleCookie();

      if (!storedLocale) {
        window.localStorage.setItem(STORAGE_KEY, serverLocale);
        writeLocaleCookie(serverLocale);
        window.dispatchEvent(new Event("localechange"));
        return;
      }
      if (storedLocale !== cookieLocale) {
        writeLocaleCookie(storedLocale);
      }
    } catch {
      // ignore
    }
  }, []);

  // Apply <html lang> and <html dir> whenever locale changes
  useEffect(() => {
    if (typeof document === "undefined") return;
    const dir = locale === "ar" ? "rtl" : "ltr";
    document.documentElement.lang = locale;
    document.documentElement.dir = dir;
  }, [locale]);

  // ============================================================
  // INSTANT TAB-TITLE TRANSLATION:
  // <title> is server-rendered metadata that follows the locale
  // cookie — toggling the language client-side used to leave the
  // browser tab in the OLD language until the next refresh. This
  // effect swaps document.title in the SAME paint as the page
  // text, using the shared client-safe title map.
  // ============================================================
  useEffect(() => {
    if (typeof document === "undefined") return;
    const current = document.title;
    if (!current) return;

    const mapped = getLocalizedTitle(window.location.pathname, locale);
    if (mapped) {
      document.title = mapped;
      return;
    }
    // Dynamic routes (blog posts): keep the data-driven leading
    // part, swap only the brand suffix.
    const swapped = swapBrandSuffix(current, locale);
    if (swapped) {
      document.title = swapped;
      return;
    }
    // No separator at all (unexpected on a sub-page) → fall back
    // to the localized home title so the tab is never stale.
    document.title = getLocalizedTitle("/", locale) ?? current;
  }, [locale]);

  const setLocale = useCallback((next: Locale) => {
    try {
      // Write BOTH stores so the server can render the right locale on
      // the next request (cookie) and the client snapshot agrees
      // (localStorage) — zero flicker on switch AND on refresh.
      window.localStorage.setItem(STORAGE_KEY, next);
      writeLocaleCookie(next);
      window.dispatchEvent(new Event("localechange"));
    } catch {
      // ignore
    }
  }, []);

  const toggleLocale = useCallback(() => {
    const current = getSnapshot() as Locale;
    setLocale(current === "ar" ? "en" : "ar");
  }, [setLocale]);

  const value = useMemo<LanguageContextValue>(
    () => ({
      locale,
      setLocale,
      toggleLocale,
      t: dictionary[locale],
      dir: locale === "ar" ? "rtl" : "ltr",
    }),
    [locale, setLocale, toggleLocale]
  );

  return (
    <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error("useLanguage must be used within a LanguageProvider");
  }
  return ctx;
}

/** localStorage key for the public site locale (mirrored in the cookie). */
export const LOCALE_STORAGE_KEY = STORAGE_KEY;
