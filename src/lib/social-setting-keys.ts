// ============================================================
// Social setting keys — shared between the root layout's
// Organization JSON-LD `sameAs` builder and any future consumer.
// Only canonical profile URLs belong here (wa.me links etc. are
// contact channels, not profile URLs — they are excluded).
// ============================================================

export const SOCIAL_SETTING_KEYS = [
  "facebook_url",
  "twitter_url",
  "instagram_url",
  "tiktok_url",
  "youtube_url",
  "telegram_url",
  "linkedin_url",
  "snapchat_url",
  "threads_url",
  "pinterest_url",
  "discord_url",
] as const;
