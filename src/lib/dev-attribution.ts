// ============================================================
// Developer attribution (PUBLIC — safe for client + server)
// ------------------------------------------------------------
// This module contains ONLY the public developer attribution
// constants. It has NO imports of `fs` or `crypto`, so it can be
// safely imported from client components (footer, etc.) without
// breaking the Edge/Client runtime.
//
// The actual integrity VERIFICATION lives in integrity-verifier.ts
// (Node-only) and is wired into the server-side gates via dev-credit.ts.
//
// SEPARATION OF CONCERNS:
//   - Developer IDENTITY (name, WhatsApp) — public, visible in the
//     footer, NOT secret. This is attribution, not trust material.
//   - Cryptographic TRUST — lives in integrity-verifier.ts + the
//     signed manifest. The signing key is NOT in this file.
// ============================================================

// ---- Public attribution (consumed by UI) ----
export const DEV_NAME_AR = "نورالدين عثمان";
export const DEV_NAME_EN = "Nouredin Osman";
export const DEV_WHATSAPP_URL = "https://wa.me/249912179779";
// Developer social handles (username: Nuorjoy) — surfaced in the admin
// footer next to the WhatsApp badge. Telegram intentionally dropped.
export const DEV_FACEBOOK_URL = "https://www.facebook.com/Nuorjoy";
export const DEV_INSTAGRAM_URL = "https://www.instagram.com/Nuorjoy";
/** Developer social username used across the official handles. */
export const DEV_SOCIAL_USERNAME = "Nuorjoy";

/** Returns the full developer name in the requested locale. */
export function getDevName(locale: "ar" | "en" = "ar"): string {
  return locale === "en" ? DEV_NAME_EN : DEV_NAME_AR;
}

/**
 * Returns true when the public attribution matches the known developer
 * name. This is a SOFT check used only by the footer to decide whether
 * to show the attribution badge — it's NOT a security gate.
 */
export function isAttributionConsistent(publicName: string): boolean {
  const en = DEV_NAME_EN.toLowerCase();
  const ar = DEV_NAME_AR;
  return (
    publicName === en ||
    publicName === ar ||
    publicName.includes("Nouredin") ||
    publicName.includes("نورالدين")
  );
}

/**
 * SOFT gate used by the footer to decide whether to show the
 * attribution badge. This is NOT a security check — it just verifies
 * that the attribution constants are present (not blanked out). The
 * real integrity check lives in the server-side gates.
 *
 * Kept as `creditGuard` so the footer's existing import works without
 * pulling in the Node-only integrity-verifier.
 */
export function creditGuard(): boolean {
  // The attribution is "present" if the developer name is non-empty
  // and contains the expected token. This is a presence check, not a
  // cryptographic verification.
  return (
    DEV_NAME_AR.length > 0 &&
    DEV_NAME_EN.length > 0 &&
    DEV_WHATSAPP_URL.startsWith("https://wa.me/")
  );
}
