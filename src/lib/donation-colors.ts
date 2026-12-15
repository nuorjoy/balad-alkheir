// ============================================================
// Donation account icon colors — single source of truth.
// ------------------------------------------------------------
// History bug ("INVALID_COLOR"): the original seed stored legacy
// semantic tokens ("brand", "gold", "coral") in
// DonationAccount.iconColor. Those are NOT valid CSS colors, so
// any `style={{ background: value }}` silently failed (and some
// browsers surfaced INVALID_COLOR artifacts in the UI).
//
// This module normalizes EVERY path that touches iconColor:
//   • legacy tokens  → mapped brand hex
//   • invalid/empty  → default color per account type (so an admin
//     who skips the color picker gets a sensible brand color —
//     never a raw/invalid value)
//   • valid hex      → normalized lowercase #rrggbb passthrough
//
// Used by: the public /api/donations response, the admin donations
// page (cards + form), and the admin create/update API routes.
// ============================================================

export type DonationType = "BANK" | "WALLET" | "ONLINE";

/** Brand palette (matches COLOR_PRESETS in the admin donations page). */
export const BRAND_COLORS = {
  brand: "#1E6B5C",
  brandAlt: "#2D8B6E",
  gold: "#E89947",
  goldAlt: "#D97F3A",
  coral: "#D45D3E",
  dark: "#0A2A24",
} as const;

/** Default accent color when an admin doesn't pick one (per type). */
export const DEFAULT_DONATION_COLOR: Record<DonationType, string> = {
  BANK: BRAND_COLORS.brand,
  WALLET: BRAND_COLORS.gold,
  ONLINE: BRAND_COLORS.coral,
};

/** Legacy semantic tokens → brand hex (seeded wallets used these). */
const LEGACY_TOKEN_MAP: Record<string, string> = {
  brand: BRAND_COLORS.brand,
  "brand-500": BRAND_COLORS.brand,
  "brand-600": BRAND_COLORS.dark,
  gold: BRAND_COLORS.gold,
  "gold-400": BRAND_COLORS.gold,
  "gold-500": BRAND_COLORS.goldAlt,
  coral: BRAND_COLORS.coral,
  "coral-400": BRAND_COLORS.coral,
  "coral-500": BRAND_COLORS.coral,
};

const HEX_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/**
 * Normalize a stored/pending iconColor to a guaranteed-valid hex.
 * Falls back to the per-type default for anything invalid/empty —
 * so the UI can ALWAYS apply `style={{ background: color }}`
 * without ever rendering an invalid CSS value.
 */
export function normalizeDonationColor(
  raw: string | null | undefined,
  type: DonationType
): string {
  if (raw == null) return DEFAULT_DONATION_COLOR[type];
  const value = raw.trim().toLowerCase();
  if (!value) return DEFAULT_DONATION_COLOR[type];

  const legacy = LEGACY_TOKEN_MAP[value];
  if (legacy) return legacy;

  if (HEX_RE.test(value)) {
    // Expand 3-digit hex → 6-digit for consistency.
    if (value.length === 4) {
      return `#${value[1]}${value[1]}${value[2]}${value[2]}${value[3]}${value[3]}`;
    }
    return value;
  }

  // rgb()/rgba() and anything else unexpected → safe default.
  return DEFAULT_DONATION_COLOR[type];
}

/**
 * True when the value is something the color-picker UI should treat
 * as "the admin picked a custom color" (a valid hex). Used by the
 * admin form to decide whether to highlight a preset swatch.
 */
export function isValidDonationColor(raw: string | null | undefined): boolean {
  if (raw == null) return false;
  return HEX_RE.test(raw.trim());
}
