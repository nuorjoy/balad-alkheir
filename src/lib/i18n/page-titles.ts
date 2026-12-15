// ============================================================
// Client-safe page <title> map — used by the language providers
// to swap document.title INSTANTLY when the visitor toggles the
// language (no reload, no server round-trip).
//
// Why: <title> is server-rendered metadata that follows the LOCALE
// COOKIE at request time. Toggling the language client-side
// re-renders all page text immediately, but the browser tab title
// stays in the OLD language until the next navigation/refresh.
// This map mirrors the server-side metadata titles (root layout
// + each route's generateMetadata) so the client can localize
// the title in the same paint.
// ============================================================

import { PROGRAMS } from "@/lib/programs-data";
import type { Locale } from "./dictionaries";

// Brand suffix used by the root layout title template.
const BRAND_SUFFIX: Record<Locale, string> = {
  ar: "بلد الخير",
  en: "Balad Alkheir",
};

// Full (absolute) titles — home page + policy pages.
const ABSOLUTE_TITLES: Record<string, Record<Locale, string>> = {
  "/": {
    ar: "منظمة بلد الخير للسلام والتنمية",
    en: "Balad Alkheir For Peace & Development",
  },
  "/privacy": {
    ar: "سياسة الخصوصية - منظمة بلد الخير للسلام والتنمية",
    en: "Privacy Policy - Balad Alkheir For Peace & Development",
  },
  "/terms": {
    ar: "الشروط والأحكام - منظمة بلد الخير للسلام والتنمية",
    en: "Terms & Conditions - Balad Alkheir For Peace & Development",
  },
};

// Short titles — rendered by the server with the root template
// ("%s | بلد الخير" / "%s | Balad Alkheir").
const SHORT_TITLES: Record<string, Record<Locale, string>> = {
  "/donate": { ar: "التبرع", en: "Donate" },
  "/gallery": { ar: "المعرض الإعلامي الكامل", en: "Full Media Gallery" },
  "/blog": { ar: "المدونة", en: "Blog" },
};

/** Apply the root-layout title template to a short title. */
function withBrandSuffix(title: string, locale: Locale): string {
  return `${title} | ${BRAND_SUFFIX[locale]}`;
}

/**
 * Resolve the localized <title> for a pathname.
 * Returns null for dynamic routes the client can't resolve
 * (blog post slugs — their titles come from the DB); callers
 * fall back to swapping just the brand suffix.
 */
export function getLocalizedTitle(
  pathname: string,
  locale: Locale
): string | null {
  // Exact static routes first.
  const abs = ABSOLUTE_TITLES[pathname];
  if (abs) return abs[locale];

  const short = SHORT_TITLES[pathname];
  if (short) return withBrandSuffix(short[locale], locale);

  // Program pages: /programs/<slug> → titleAr/titleEn from the
  // shared bilingual program data (same source the server uses).
  if (pathname.startsWith("/programs/")) {
    const slug = pathname.slice("/programs/".length).replace(/\/+$/, "");
    const program = PROGRAMS[slug as keyof typeof PROGRAMS];
    if (program) {
      const title = locale === "ar" ? program.titleAr : program.titleEn;
      return withBrandSuffix(title, locale);
    }
  }

  return null;
}

/**
 * Localize a dynamic-page title (e.g. a blog post) by swapping only
 * the brand suffix after the last " | " separator, keeping the
 * data-driven leading part intact. When the current title has no
 * separator it can't be split safely → the caller should use the
 * home title instead.
 */
export function swapBrandSuffix(title: string, locale: Locale): string | null {
  const idx = title.lastIndexOf(" | ");
  if (idx === -1) return null;
  return `${title.slice(0, idx)} | ${BRAND_SUFFIX[locale]}`;
}

/** Brand suffix for reuse (admin providers, tests). */
export function brandSuffix(locale: Locale): string {
  return BRAND_SUFFIX[locale];
}
