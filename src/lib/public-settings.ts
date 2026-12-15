import { db } from "@/lib/db";
import { DEFAULT_SITE_SETTINGS, type SiteSettings } from "@/lib/site-settings";
import { sanitizeUrl, sanitizeMediaUrl } from "@/lib/security";

// ============================================================
// Public settings — SERVER-side loader
// ------------------------------------------------------------
// Reads the SAME whitelisted public keys as /api/settings (the
// public API route keeps its own copy of this list and stays the
// client-side source of truth) directly from the DB so the ROOT
// LAYOUT can server-render the settings into SiteSettingsProvider.
//
// WHY: the 404/error pages (and the footer) resolve social links
// from the settings provider. Previously the provider started
// empty (defaults with NO social URLs) and only filled in after a
// client-side /api/settings fetch — so the social block on 404
// pages appeared late. Server-rendering the initial settings makes
// the links available from the FIRST paint, everywhere.
//
// A 60-second in-memory cache (module-level, same TTL as the
// public API) keeps SQLite load at one query per minute max.
// Fail-closed: any DB error returns the defaults (the client
// fetch still recovers after mount).
// ============================================================

const PUBLIC_KEYS = new Set([
  "site_name_ar",
  "site_name_en",
  "logo_path",
  "hero_image",
  "about_image",
  "brand_color",
  "accent_color",
  "font_primary",
  "font_display",
  "font_primary_en",
  "font_display_en",
  "org_whatsapp",
  "org_email",
  "facebook_url",
  "facebook_visible",
  "twitter_url",
  "twitter_visible",
  "instagram_url",
  "instagram_visible",
  "tiktok_url",
  "tiktok_visible",
  "youtube_url",
  "youtube_visible",
  "telegram_url",
  "telegram_visible",
  "whatsapp_url",
  "whatsapp_visible",
  "linkedin_url",
  "linkedin_visible",
  "snapchat_url",
  "snapchat_visible",
  "threads_url",
  "threads_visible",
  "pinterest_url",
  "pinterest_visible",
  "discord_url",
  "discord_visible",
]);

// href/src-bound setting keys — re-sanitized on every read (see
// getPublicSettingsServer).
const URL_KEY_RE = /^[a-z0-9_]+_url$/;
const IMAGE_KEYS = new Set(["logo_path", "hero_image", "about_image"]);

// In-memory cache (60s TTL) — shared by every request in this
// server process. Invalidated by the ADMIN settings save route
// (PUT /api/admin/settings) so a new logo / hero image appears on
// the public site IMMEDIATELY instead of after the TTL window.
let cache: { data: SiteSettings; expiresAt: number } | null = null;
const CACHE_TTL = 60_000;

/**
 * Drop the in-memory public settings cache. Called by the admin
 * settings API after every successful save so both the root
 * layout's server render AND /api/settings serve fresh values on
 * the very next request (the "new logo doesn't show" fix).
 */
export function invalidatePublicSettingsCache(): void {
  cache = null;
}

/**
 * Load the public site settings server-side (DB → 60s cache),
 * merged over the defaults so every key is always present.
 * Never throws — returns the defaults on any failure.
 */
export async function getPublicSettingsServer(): Promise<SiteSettings> {
  if (cache && cache.expiresAt > Date.now()) {
    return cache.data;
  }
  try {
    const rows = await db.setting.findMany({
      where: { key: { in: [...PUBLIC_KEYS] } },
      select: { key: true, value: true },
    });
    const partial: Record<string, string> = {};
    for (const row of rows) {
      if (typeof row.value !== "string") continue;
      // SECURITY FIX (stored XSS — defense layer 2/read): values that
      // reach public pages as href/src are re-sanitized here even
      // though the write path already validates them — protects
      // against legacy rows, direct DB edits and imported data.
      if (URL_KEY_RE.test(row.key)) {
        partial[row.key] = sanitizeUrl(row.value);
      } else if (IMAGE_KEYS.has(row.key)) {
        partial[row.key] = sanitizeMediaUrl(row.value);
      } else {
        partial[row.key] = row.value;
      }
    }
    const data: SiteSettings = { ...DEFAULT_SITE_SETTINGS, ...partial };
    cache = { data, expiresAt: Date.now() + CACHE_TTL };
    return data;
  } catch {
    // Fail-closed to defaults; the post-mount client fetch recovers.
    return DEFAULT_SITE_SETTINGS;
  }
}
