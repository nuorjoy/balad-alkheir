"use client";

import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  adminDictionary,
  defaultAdminLocale,
  type AdminLocale,
  type AdminDictionary,
} from "./i18n";
import { readLocaleCookie, writeLocaleCookie } from "@/lib/locale-cookie";
import { internalAdminPath } from "./admin-path";

interface AdminLanguageContextValue {
  locale: AdminLocale;
  setLocale: (locale: AdminLocale) => void;
  toggleLocale: () => void;
  t: AdminDictionary;
  dir: "rtl" | "ltr";
}

const AdminLanguageContext = createContext<AdminLanguageContextValue | null>(
  null
);

const STORAGE_KEY = "bilad-alkhair-admin-locale";
const ADMIN_COOKIE = "bilad-alkhair-admin-locale";

function subscribe(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", callback);
  window.addEventListener("admin-localechange", callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener("admin-localechange", callback);
  };
}

function getSnapshot(): string {
  if (typeof window === "undefined") return defaultAdminLocale;
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === "ar" || stored === "en") return stored;
  } catch {
    // ignore
  }
  return defaultAdminLocale;
}

interface AdminLanguageProviderProps {
  children: ReactNode;
  /** Locale resolved SERVER-SIDE from the admin locale cookie. */
  initialLocale?: AdminLocale;
}

export function AdminLanguageProvider({
  children,
  initialLocale = defaultAdminLocale,
}: AdminLanguageProviderProps) {
  // Flicker-free admin locale: the admin layout resolves the locale
  // from the cookie on the server, so the first paint already matches
  // (same pattern as the public LanguageProvider — see
  // src/lib/locale-cookie.ts).
  // Captured once on the first render — the cookie value the server
  // rendered with (stable across the page's life).
  const [serverLocale] = useState<AdminLocale>(initialLocale);
  const getServerSnapshot = useCallback(
    () => serverLocale as string,
    [serverLocale]
  );

  const storedLocale = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot
  ) as AdminLocale;

  const locale = storedLocale;

  // One-time migration: back-fill the cookie from localStorage for
  // admins who picked a language before the cookie existed, and
  // persist the default when there is no stored preference.
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      const storedLocale = stored === "ar" || stored === "en" ? stored : null;
      const cookieLocale = readLocaleCookie(ADMIN_COOKIE);
      if (!storedLocale) {
        window.localStorage.setItem(STORAGE_KEY, serverLocale);
        writeLocaleCookie(serverLocale, ADMIN_COOKIE);
        window.dispatchEvent(new Event("admin-localechange"));
        return;
      }
      if (storedLocale !== cookieLocale) {
        writeLocaleCookie(storedLocale, ADMIN_COOKIE);
      }
    } catch {
      // ignore
    }
  }, []);

  // Sync <html lang> and <html dir> on admin pages so RTL/LTR rendering,
  // browser autofill, and screen readers use the admin's selected locale.
  // The public LanguageProvider performs the same effect on public pages,
  // but admin routes render inside AdminLanguageProvider (not the public
  // provider), so this is the only writer on admin pages — no conflict.
  useEffect(() => {
    if (typeof document === "undefined") return;
    const dir = locale === "ar" ? "rtl" : "ltr";
    document.documentElement.lang = locale;
    document.documentElement.dir = dir;
  }, [locale]);

  // INSTANT TAB-TITLE TRANSLATION (admin): the admin layout's
  // metadata is server-rendered from the admin-locale cookie —
  // toggling the panel language client-side now swaps
  // document.title in the same paint ("لوحة التحكم | بلد الخير"
  // ⇄ "Control Panel | Balad Alkheir").
  //
  // SECURITY FIX (round 22): the previous check used
  // `window.location.pathname.startsWith("/admin")` which ALWAYS
  // returned false under the stealth admin URL (the pathname is
  // "/panel-XXXXX", not "/admin"). The title never updated on
  // language switch — the user reported "عنوان الويب لا يستجيب
  // إلا بعد عمل تحديث للصفحة". Fixed by using the
  // internalAdminPath() helper that normalizes the stealth path
  // back to /admin before the check, so the title updates
  // instantly on every admin page regardless of the stealth base.
  useEffect(() => {
    if (typeof document === "undefined") return;
    // Normalize the stealth path back to /admin before checking.
    // The window.__ADMIN_BASE_PATH__ is injected by the admin
    // layout (server-controlled, CSP-safe) — falls back to
    // /admin on non-stealth deployments.
    const basePath =
      (typeof window !== "undefined" &&
        (window as unknown as { __ADMIN_BASE_PATH__?: string })
          .__ADMIN_BASE_PATH__) ||
      "/admin";
    const internal = internalAdminPath(window.location.pathname, basePath);
    if (!internal.startsWith("/admin")) return;
    document.title =
      locale === "ar"
        ? "لوحة التحكم | بلد الخير"
        : "Control Panel | Balad Alkheir";
  }, [locale]);

  const setLocale = useCallback((next: AdminLocale) => {
    try {
      // Persist to localStorage AND the cookie so the server renders
      // the right locale on the next request (no flash on refresh).
      window.localStorage.setItem(STORAGE_KEY, next);
      writeLocaleCookie(next, ADMIN_COOKIE);
      window.dispatchEvent(new Event("admin-localechange"));
    } catch {
      // ignore
    }
  }, []);

  const toggleLocale = useCallback(() => {
    const current = getSnapshot() as AdminLocale;
    setLocale(current === "ar" ? "en" : "ar");
  }, [setLocale]);

  const value = useMemo<AdminLanguageContextValue>(
    () => ({
      locale,
      setLocale,
      toggleLocale,
      t: adminDictionary[locale],
      dir: locale === "ar" ? "rtl" : "ltr",
    }),
    [locale, setLocale, toggleLocale]
  );

  return (
    <AdminLanguageContext.Provider value={value}>
      {children}
    </AdminLanguageContext.Provider>
  );
}

export function useAdminLanguage(): AdminLanguageContextValue {
  const ctx = useContext(AdminLanguageContext);
  if (!ctx) {
    throw new Error("useAdminLanguage must be used within AdminLanguageProvider");
  }
  return ctx;
}

// Re-export the name helper for convenience
export { getAdminName, getAdminTitle, getAdminAddress } from "./i18n";
