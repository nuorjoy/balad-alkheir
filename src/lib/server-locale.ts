import { cookies } from "next/headers";
import { defaultLocale, type Locale } from "@/lib/i18n/dictionaries";
import { LOCALE_COOKIE } from "@/lib/locale-cookie";

// ============================================================
// Server-side locale resolution (SERVER COMPONENTS ONLY).
//
// Reads the locale cookie from the incoming request so the root
// layout can render <html lang/dir> and the language provider's
// initial state in the visitor's saved language — eliminating the
// Arabic→English flash on page refresh.
// ============================================================

function normalizeLocale(value: string | undefined | null): Locale | null {
  return value === "ar" || value === "en" ? value : null;
}

/**
 * Resolve a locale from the request cookies. Returns the default
 * (Arabic) when the cookie is absent or invalid. Safe to call from
 * any Server Component / layout / route handler — never throws.
 */
export async function getServerLocale(
  cookieName: string = LOCALE_COOKIE
): Promise<Locale> {
  try {
    const cookieStore = await cookies();
    return normalizeLocale(cookieStore.get(cookieName)?.value) ?? defaultLocale;
  } catch {
    return defaultLocale;
  }
}
