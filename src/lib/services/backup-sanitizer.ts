import { sanitizeMediaUrl } from "@/lib/security";

// ============================================================
// Backup payload sanitizer (export + import share this module)
// ------------------------------------------------------------
// MASS-ASSIGNMENT / CREDENTIAL-EXFILTRATION defense:
//   • A backup file is a full snapshot of the database. Without a
//     filter, any credential-shaped SETTING key (smtp_password,
//     api_token, *_secret…) would ride along into every exported
//     JSON — and a CRAFTED import file could inject new ones back
//     into the live settings table (mass assignment).
//   • URL-ish row fields (donation onlineUrl/logo, blog coverImage,
//     media src/thumbnail, newsletter attachmentUrl) are re-verified
//     on IMPORT with the SAME https-only / site-relative rules the
//     admin CRUD routes enforce — a backup edited offline must not
//     be able to plant a javascript: / data: payload (stored XSS).
//   • Hash / token / TOTP columns never legitimately appear in a
//     backup payload (the export excludes them); `stripSensitiveRowFields`
//     guarantees the import ALSO drops them if someone hand-crafts a
//     file that contains them — they can never be mass-assigned into
//     Prisma create calls.
// ============================================================

/**
 * Setting keys that look like credentials. Export EXCLUDES them;
 * import REJECTS them (skipped + logged). Pattern is intentionally
 * broad (token|secret|key|password|passphrase|credential|private)
 * — a false positive only costs a non-credential setting being
//  excluded from the backup, which is fail-closed by design.
 */
const SENSITIVE_SETTING_KEY_RE =
  /(token|secret|_key|api[-_]?key|password|passphrase|credential|private[-_]?key|signing[-_]?key)$/i;

export function isSensitiveSettingKey(key: string): boolean {
  return SENSITIVE_SETTING_KEY_RE.test(key.trim().toLowerCase());
}

/**
 * Row fields that must NEVER be restored from a backup payload.
 * Covers admin credential columns (hashes, PIN, TOTP secrets,
 * backup codes) and session/refresh token columns.
 */
const SENSITIVE_ROW_FIELDS: ReadonlySet<string> = new Set([
  "passwordhash",
  "password",
  "pin",
  "pinhash",
  "twofactorsecret",
  "twofactorbackupcodes",
  "backupcodes",
  "totpsecret",
  "token",
  "tokens",
  "refreshtoken",
  "sessiontoken",
  "tokenhash",
]);

/** Drop credential-shaped fields from a backup row object (in place). */
export function stripSensitiveRowFields<T extends Record<string, unknown>>(
  row: T
): T {
  for (const key of Object.keys(row)) {
    if (SENSITIVE_ROW_FIELDS.has(key.toLowerCase().replace(/[^a-z]/g, ""))) {
      delete row[key];
    }
  }
  return row;
}

/**
 * Sanitize an imported URL field. Returns "" when the value is not an
 * acceptable https / site-relative URL (javascript:, data:, //host,
 * backslash and ..-traversal are all rejected — same rules as
 * sanitizeMediaUrl in the live CRUD path).
 */
export function sanitizeImportedUrl(value: unknown): string {
  return typeof value === "string" ? sanitizeMediaUrl(value) : "";
}
