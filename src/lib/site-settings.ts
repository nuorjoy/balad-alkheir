// ============================================================
// Site settings — shared types + fetch helper
//
// The website (navbar, footer, preloader, contact section, etc.)
// fetches a single, public-facing settings object from
// `/api/settings` and reads it through the `SiteSettingsProvider`.
//
// The provider memoises the result so we only hit the network
// once per page load.
// ============================================================

export interface SiteSettings {
  site_name_ar: string;
  site_name_en: string;
  logo_path: string;
  // Configurable homepage/section images (managed in the admin dashboard).
  hero_image: string;
  about_image: string;
  brand_color: string;
  accent_color: string;
  facebook_url: string;
  twitter_url: string;
  instagram_url: string;
  tiktok_url: string;
  youtube_url: string;
  telegram_url: string;
  whatsapp_url: string;
  linkedin_url: string;
  snapchat_url: string;
  threads_url: string;
  pinterest_url: string;
  discord_url: string;
  // Social visibility (boolean as string — "true" / "false")
  facebook_visible: string;
  twitter_visible: string;
  instagram_visible: string;
  tiktok_visible: string;
  youtube_visible: string;
  telegram_visible: string;
  whatsapp_visible: string;
  linkedin_visible: string;
  snapchat_visible: string;
  threads_visible: string;
  pinterest_visible: string;
  discord_visible: string;
  org_whatsapp: string;
  org_email: string;
  // Fonts — applied to the public site via a dynamic Google Fonts link
  font_primary: string;     // Arabic body
  font_display: string;     // Arabic display
  font_primary_en: string;  // English body
  font_display_en: string;  // English display
}

// Default values match the seeded settings (and the public API's
// own fallback) — used as the initial state so the very first
// render (SSR + hydration) shows something sensible before the
// client-side fetch resolves.
export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  site_name_ar: "منظمة بلد الخير للسلام والتنمية",
  site_name_en: "Balad Alkheir For Peace & Development",
  logo_path: "/logo.jpeg",
  hero_image: "/images/hero.jpg",
  about_image: "/images/about.jpg",
  brand_color: "#1E6B5C",
  accent_color: "#E89947",
  facebook_url: "",
  twitter_url: "",
  instagram_url: "",
  tiktok_url: "",
  youtube_url: "",
  telegram_url: "",
  whatsapp_url: "",
  linkedin_url: "",
  snapchat_url: "",
  threads_url: "",
  pinterest_url: "",
  discord_url: "",
  // Default: all visible so existing installs keep showing their links
  facebook_visible: "true",
  twitter_visible: "true",
  instagram_visible: "true",
  tiktok_visible: "true",
  youtube_visible: "true",
  telegram_visible: "true",
  whatsapp_visible: "true",
  linkedin_visible: "true",
  snapchat_visible: "true",
  threads_visible: "true",
  pinterest_visible: "true",
  discord_visible: "true",
  org_whatsapp: "249123456789",
  org_email: "info@baladalkheir.org",
  font_primary: "Tajawal",
  font_display: "Reem Kufi",
  font_primary_en: "Inter",
  font_display_en: "Poppins",
};

interface PublicSettingsResponse {
  settings: SiteSettings;
}

/**
 * Fetch the public site settings.
 * Used by the SiteSettingsProvider on mount.
 * Returns the merged default + DB values; never throws.
 */
export async function getSiteSettings(): Promise<SiteSettings> {
  try {
    // `cache` intentionally left at the default ("default") so the
    // browser's HTTP cache honors /api/settings' Cache-Control
    // (public, s-maxage=60, stale-while-revalidate=120). The provider
    // applies the fresh response whenever it lands — the ≤60s browser
    // staleness window is the API's own design (server-side cache
    // invalidation on admin save; the localStorage snapshot already
    // behaves the same way).
    const res = await fetch("/api/settings", {
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return DEFAULT_SITE_SETTINGS;
    const json = (await res.json()) as PublicSettingsResponse;
    if (!json || typeof json !== "object" || !json.settings) {
      return DEFAULT_SITE_SETTINGS;
    }
    // Merge with defaults so missing keys fall back gracefully.
    return { ...DEFAULT_SITE_SETTINGS, ...json.settings };
  } catch {
    return DEFAULT_SITE_SETTINGS;
  }
}
