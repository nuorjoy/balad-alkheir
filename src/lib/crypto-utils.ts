import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "crypto";

// ============================================================
// Crypto utilities — at-rest encryption + token hashing
// ------------------------------------------------------------
// These helpers keep secrets safe even if the database file is
// exfiltrated:
//   - `encryptSecret` / `decryptSecret`  — AES-256-GCM for 2FA TOTP
//     secrets (the TOTP seed must be readable to verify codes, but
//     never stored in plaintext).
//   - `hashToken` — HMAC-SHA256 for session/refresh tokens. The DB
//     stores only the hash; the cookie carries the raw token. A DB
//     read alone cannot forge a cookie because the HMAC key lives
//     only in process env.
//
// SECURITY CONTRACT (hardened): every key comes STRICTLY from the
// environment — `process.env.VARIABLE || throw`. There is NO
// dev-only fallback key anymore: a missing/weak secret refuses to
// boot in EVERY environment (development included). The old
// `dev-${name}-insecure` fallback silently signed every session,
// PIN and 2FA secret with a PUBLIC constant — an attacker who read
// the source could forge any token in a dev deployment. Shipping a
// real secret in .env is a one-line cost; shipping a known HMAC key
// is a total auth compromise.
// ============================================================

const TWO_FACTOR_KEY = process.env.TWO_FACTOR_ENCRYPTION_KEY;
const SESSION_KEY = process.env.SESSION_TOKEN_KEY;

/**
 * STRICT environment assertion — throws when a required secret is
 * missing (any environment). The thrown message names the variable
 * so the operator can fix the boot immediately.
 */
function requireSecret(name: string, value: string | undefined): string {
  if (!value) {
    throw new Error(
      `Missing required secret ${name}. Set it in the environment (.env) before starting the server. Generate one with: openssl rand -hex 32`
    );
  }
  return value;
}

// AES-256-GCM uses a 32-byte key. We accept a hex string (64 chars)
// or a base64 string. If the admin provided a shorter passphrase we
// hash it to derive a 32-byte key (less ideal, but still better
// than plaintext). Missing values are a hard boot failure — see
// requireSecret above.
function deriveKey(raw: string | undefined, name: string): Buffer {
  const secret = requireSecret(name, raw);
  // Hex string of 64 chars => direct 32 bytes.
  if (/^[0-9a-fA-F]{64}$/.test(secret)) return Buffer.from(secret, "hex");
  // Base64 string of 44 chars => direct 32 bytes.
  if (/^[A-Za-z0-9+/]{43}=$/.test(secret)) return Buffer.from(secret, "base64");
  // Anything else — derive via HMAC so we still get a 32-byte key.
  return createHmac("sha256", secret).update(name).digest();
}

let _twoFactorKey: Buffer | null = null;
let _sessionKey: Buffer | null = null;

function twoFactorKey(): Buffer {
  if (!_twoFactorKey) _twoFactorKey = deriveKey(TWO_FACTOR_KEY, "TWO_FACTOR_ENCRYPTION_KEY");
  return _twoFactorKey;
}

function sessionKey(): Buffer {
  if (!_sessionKey) _sessionKey = deriveKey(SESSION_KEY, "SESSION_TOKEN_KEY");
  return _sessionKey;
}

/**
 * Assert that all production-required secrets are present. Called once
 * at module load (via `assertSecrets()` below) so the server fails fast
 * on boot instead of silently degrading security.
 *
 * SECURITY HARDENING: a secret that is merely PRESENT used to pass —
 * including the documented placeholder value shipped in the ZIP's
 * example .env ("change-me-to-a-long-random-secret-32chars"). A
 * non-empty-but-public key silently defeats every HMAC signature in
 * the system (session tokens, PIN tokens, 2FA encryption). Known
 * placeholder values, symmetric padding, and too-short keys are now
 * rejected at boot with a remediation message.
 */
const KNOWN_PLACEHOLDER_PATTERNS: RegExp[] = [
  /^change[-_ ]?me/i,
  /^your[-_ ]?(secret|key)/i,
  /^replace[-_ ]?me/i,
  /^placeholder/i,
  /^(a+|x+|0+|123456|abcdef)$/i,
];

function isWeakSecret(value: string): string | null {
  if (KNOWN_PLACEHOLDER_PATTERNS.some((re) => re.test(value))) {
    return "known placeholder value";
  }
  // A derived key from a short passphrase is still weak — require
  // practical entropy length (32+ chars ≈ 128 bits for random text).
  if (value.length < 32) {
    return `too short (${value.length} chars, need 32+)`;
  }
  // All-identical characters carry no entropy at all.
  if (value.length > 1 && new Set(value).size === 1) {
    return "no entropy (repeated character)";
  }
  return null;
}

export function assertSecrets(): void {
  // STRICT IN EVERY ENVIRONMENT (hardened): development used to skip
  // the placeholder/entropy checks, so `change-me-…` from the shipped
  // example .env silently signed every token. Now dev must boot with
  // REAL random secrets too (.env provides them; the example file
  // documents `openssl rand -hex 32`).
  const required = [
    "PIN_TOKEN_SECRET",
    "TWO_FACTOR_ENCRYPTION_KEY",
    "SESSION_TOKEN_KEY",
  ];
  const missing = required.filter((k) => !process.env[k]);
  if (missing.length > 0) {
    throw new Error(
      `Missing required secrets: ${missing.join(", ")}. ` +
        `Generate them with: openssl rand -hex 32`
    );
  }
  // Weak/placeholder values must fail CLOSED — always.
  for (const key of required) {
    const value = process.env[key] as string;
    const weakness = isWeakSecret(value);
    if (weakness) {
      throw new Error(
        `Refusing to start: secret ${key} is ${weakness}. ` +
          `Generate a strong random value with: openssl rand -hex 32`
      );
    }
  }
}

// ---------- AES-256-GCM for 2FA TOTP secrets ----------
// Ciphertext format: base64(iv, 12 bytes) + ":" + base64(ciphertext + tag)
// We store the format prefix `enc:v1:` so plaintext legacy values can be
// detected and transparently re-encrypted on next write.

const ENC_PREFIX = "enc:v1:";

export function encryptSecret(plaintext: string): string {
  if (!plaintext) return "";
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", twoFactorKey(), iv);
  const enc = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return (
    ENC_PREFIX +
    iv.toString("base64") +
    ":" +
    Buffer.concat([enc, tag]).toString("base64")
  );
}

export function decryptSecret(stored: string): string {
  if (!stored) return "";
  // Backward compat: legacy plaintext values (no prefix) are returned as-is.
  // This lets us roll out encryption without breaking existing 2FA setups.
  if (!stored.startsWith(ENC_PREFIX)) return stored;
  const rest = stored.slice(ENC_PREFIX.length);
  const [ivB64, payloadB64] = rest.split(":");
  if (!ivB64 || !payloadB64) return "";
  try {
    const iv = Buffer.from(ivB64, "base64");
    const payload = Buffer.from(payloadB64, "base64");
    if (payload.length < 16) return "";
    const tag = payload.subarray(payload.length - 16);
    const enc = payload.subarray(0, payload.length - 16);
    const decipher = createDecipheriv("aes-256-gcm", twoFactorKey(), iv);
    decipher.setAuthTag(tag);
    const dec = Buffer.concat([decipher.update(enc), decipher.final()]);
    return dec.toString("utf8");
  } catch {
    return "";
  }
}

/** Returns true if a stored value is already encrypted (has the prefix). */
export function isEncryptedSecret(stored: string): boolean {
  return !!stored && stored.startsWith(ENC_PREFIX);
}

// ---------- HMAC-SHA256 for session/refresh tokens ----------
// Tokens are 256-bit random strings presented to the client as a cookie.
// The DB stores only HMAC(token), so a DB-only attacker cannot forge a
// cookie. Lookup is by HMAC(token) which is indexed + unique.

export function hashToken(token: string): string {
  return createHmac("sha256", sessionKey()).update(token).digest("hex");
}
