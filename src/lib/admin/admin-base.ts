// ============================================================
// Admin base-path resolution (SERVER-side)
// ------------------------------------------------------------
// Resolves the external admin URL prefix from the
// ADMIN_SECRET_PATH environment variable.
//
// STEALTH MODEL (user round 9 — "prevent anyone from discovering
// or guessing the dashboard location"):
//   - When ADMIN_SECRET_PATH is a valid, unguessable path (e.g.
//     "/panel-a7f3c2"), the dashboard lives at that URL. Direct
//     requests to the guessable /admin/* pages return 404 to
//     unauthenticated visitors (the panel "does not exist").
//   - When the variable is unset or malformed, the panel behaves
//     exactly as before at /admin (no stealth) — the ZIP stays
//     runnable without configuration.
//
// This module is shared by the proxy (edge) and the admin layout
// (server) so both sides always agree on the same base path.
// ============================================================

/** Path used when stealth is disabled / misconfigured. */
export const DEFAULT_ADMIN_BASE = "/admin";

/**
 * Resolve + sanitize the admin base path.
 * Rules: must start with "/", must not be "/", no double slashes,
 * no trailing slash, no whitespace or HTML-breaking characters.
 * Anything invalid falls back to the public /admin path.
 */
export function resolveAdminBasePath(): string {
  const raw = process.env.ADMIN_SECRET_PATH?.trim();
  if (!raw) return DEFAULT_ADMIN_BASE;
  const value = raw.replace(/\/+$/, "");
  if (
    !value.startsWith("/") ||
    value === "/" ||
    value.length < 4 || // "/ab" minimum — deliberately unguessable
    value.includes("//") ||
    /[\s"'`<>\\]/.test(value)
  ) {
    return DEFAULT_ADMIN_BASE;
  }
  return value;
}

/** True when the stealth gate is active (secret base configured). */
export function isAdminStealthEnabled(): boolean {
  return resolveAdminBasePath() !== DEFAULT_ADMIN_BASE;
}
