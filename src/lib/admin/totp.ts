import { Secret, TOTP } from "otpauth";
import { hashSync, compareSync } from "bcryptjs";
import { randomBytes } from "crypto";

// ============================================================
// TOTP 2FA utilities — secret generation, token validation,
// otpauth:// URI + QR URL building, and backup codes.
// Used by /api/admin/2fa/* routes.
// ============================================================

const ISSUER = "Balad Alkheir";

// 30-second step, 6 digits, SHA-1 — matches Google Authenticator /
// Microsoft Authenticator / Authy defaults.
export function buildTotp(secretBase32: string): TOTP {
  return new TOTP({
    issuer: ISSUER,
    label: "admin",
    algorithm: "SHA1",
    digits: 6,
    period: 30,
    secret: Secret.fromBase32(secretBase32),
  });
}

// Generate a fresh 20-byte (160-bit) base32 TOTP secret.
export function generateTotpSecret(): string {
  return new Secret({ size: 20 }).base32;
}

export function generateTotpUri(secretBase32: string): string {
  return buildTotp(secretBase32).toString();
}

// SECURITY (round 24, audit I5): the dead `generateQrCodeUrl` function
// was REMOVED — it built a URL to api.qrserver.com (a third-party)
// that would expose the plaintext 2FA secret to that service if
// called. The function was never used (the frontend renders the QR
// client-side via the `qrcode` package), so it's safe to delete.

// Verify a 6-digit token against a base32 secret. Allows a 1-step window
// (i.e. the previous/next 30s window) to absorb clock drift.
export function verifyTotpToken(token: string, secretBase32: string): boolean {
  if (!/^\d{6}$/.test(token)) return false;
  const totp = buildTotp(secretBase32);
  // window=1 means current step ± 1 (i.e. ±30s).
  const delta = totp.validate({ token, window: 1 });
  return delta !== null;
}

// ---------- Backup codes ----------
// 10 single-use codes, 8 digits each, displayed as XXXX-XXXX.
// Stored hashed with bcrypt (cost 10) — never plaintext.

export function generateBackupCodes(): { plain: string[]; hashed: string[] } {
  const plain: string[] = [];
  const hashed: string[] = [];
  for (let i = 0; i < 10; i++) {
    const buf = randomBytes(4); // 32 bits → ~4 billion combos
    const num = buf.readUInt32BE(0) % 100_000_000; // 8 digits
    const code = num.toString().padStart(8, "0");
    // Format XXXX-XXXX for display
    const display = `${code.slice(0, 4)}-${code.slice(4)}`;
    plain.push(display);
    hashed.push(hashSync(display, 10));
  }
  return { plain, hashed };
}

// Verify a backup code against an array of bcrypt hashes. Returns the index
// of the matched hash (so the caller can remove it), or -1 if none match.
export function verifyBackupCode(
  code: string,
  hashedCodes: string[]
): number {
  // Normalize: strip non-digits, then re-add the dash.
  const cleaned = code.replace(/\D/g, "");
  if (cleaned.length !== 8) return -1;
  const normalized = `${cleaned.slice(0, 4)}-${cleaned.slice(4)}`;
  for (let i = 0; i < hashedCodes.length; i++) {
    try {
      if (compareSync(normalized, hashedCodes[i])) return i;
    } catch {
      // Skip malformed hashes — they shouldn't be in the DB.
    }
  }
  return -1;
}

// Serialize / parse backup codes from the DB JSON column.
export function serializeBackupCodes(hashed: string[]): string {
  return JSON.stringify(hashed);
}

export function parseBackupCodes(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x) => typeof x === "string");
  } catch {
    return [];
  }
}
