import { type Locale } from "@/lib/i18n/dictionaries";

// ============================================================
// Locale cookie helpers (CLIENT-SAFE — no server-only imports).
//
// The locale is persisted in a cookie so the server can render the
// right language on the FIRST paint (no Arabic→English flash when
// refreshing a page). The SERVER-side reader lives in
// `src/lib/server-locale.ts` (it needs next/headers); this module
// contains only the shared cookie name + client-side writers that
// the language providers use.
// ============================================================

/** Public site locale cookie (mirrors the localStorage key name). */
export const LOCALE_COOKIE = "bilad-alkhair-locale";
/** Admin panel locale cookie (mirrors the admin localStorage key). */
export const ADMIN_LOCALE_COOKIE = "bilad-alkhair-admin-locale";

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

function normalizeLocale(value: string | undefined | null): Locale | null {
  return value === "ar" || value === "en" ? value : null;
}

/**
 * Client-side: write the locale cookie (expires in one year, site-wide).
 * `SameSite=Lax` (UI preference, not an auth token) and `Secure` only
 * on https so it also works on local http previews.
 */
export function writeLocaleCookie(locale: Locale, cookieName: string = LOCALE_COOKIE): void {
  if (typeof document === "undefined") return;
  try {
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${cookieName}=${encodeURIComponent(locale)}; path=/; max-age=${ONE_YEAR_SECONDS}; SameSite=Lax${secure}`;
  } catch {
    /* ignore — cookie writes are best-effort */
  }
}

/**
 * Client-side: read the locale cookie (returns null when absent/invalid).
 */
export function readLocaleCookie(cookieName: string = LOCALE_COOKIE): Locale | null {
  if (typeof document === "undefined") return null;
  try {
    for (const part of document.cookie.split(";")) {
      const [name, ...rest] = part.trim().split("=");
      if (name === cookieName) {
        return normalizeLocale(decodeURIComponent(rest.join("=")));
      }
    }
  } catch {
    /* ignore */
  }
  return null;
}
