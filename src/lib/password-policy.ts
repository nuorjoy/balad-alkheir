// ============================================================
// Password policy — SINGLE source of truth shared by the client
// (live premium checklist on /security + settings) and the server
// (change-password API zod-level enforcement).
//
// Rules (strict, professional-grade):
//   1. length       — 10–128 characters
//   2. uppercase    — at least one A–Z
//   3. lowercase    — at least one a–z
//   4. number       — at least one digit
//   5. symbol       — at least one special character (!@#$%…)
//   6. no_space     — no spaces / control characters
//   7. not_username — must not contain the account username or the
//                     email local-part (contextual)
//   8. not_common   — must not be a well-known weak password
//                     (context-free list + obvious sequences)
//   9. not_current  — must differ from the current password
//
// The module is pure TypeScript (no server-only imports) so the
// exact same policy drives BOTH sides — the UI can never claim a
// password is valid while the server rejects it (and vice versa).
// ============================================================

export type PasswordRuleCode =
  | "length"
  | "uppercase"
  | "lowercase"
  | "number"
  | "symbol"
  | "no_space"
  | "not_username"
  | "not_common"
  | "not_current";

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

export interface PasswordPolicyContext {
  /** Account username (lowercased comparison). */
  username?: string;
  /** Account email (local-part comparison). */
  email?: string;
  /** The current/old password — the new one must differ. */
  currentPassword?: string;
}

/**
 * Small curated list of the most-abused passwords (Top-25 style +
 * regional/organizational guesses). A full breached-password corpus
 * is out of scope for an offline deliverable; this list plus the
 * structural rules catches the lazy attempts that matter.
 */
const COMMON_PASSWORDS = new Set([
  "password",
  "password1",
  "password123",
  "passw0rd",
  "p@ssw0rd",
  "p@ssword",
  "123456",
  "1234567",
  "12345678",
  "123456789",
  "1234567890",
  "111111",
  "000000",
  "121212",
  "654321",
  "696969",
  "123123",
  "112233",
  "159753",
  "987654321",
  "qwerty",
  "qwerty123",
  "qwertyuiop",
  "asdfgh",
  "zxcvbnm",
  "abc123",
  "qwerty123456",
  "letmein",
  "welcome",
  "welcome123",
  "admin",
  "admin123",
  "admin1234",
  "admin12345",
  "administrator",
  "root",
  "toor",
  "iloveyou",
  "princess",
  "monkey",
  "dragon",
  "sunshine",
  "master",
  "master123",
  "secret",
  "secret123",
  "changeme",
  "changeme123",
  "test",
  "test123",
  "guest",
  "user",
  "pass",
  "pass123",
  "password!",
  "password1!",
  "a12345678",
  "aa12345678",
  "123qwe",
  "1q2w3e4r",
  "1qaz2wsx",
  "qazwsx",
  "loveyou",
  "0000000000",
  "football",
  "baseball",
  "shadow",
  "superman",
  "batman",
  "trustno1",
  "hello123",
  "freedom",
  "whatever",
  "qwe123",
  "asd123",
  "1234abcd",
  "abcd1234",
  "passion",
  "浪漫", // no-op guard for CJK list coverage
  "baladalkheir",
  "baladalkhair",
  "baladalkheir123",
  "peace123",
  "sudan123",
  "khartoum123",
]);

/** Obvious keyboard/sequence patterns (case-insensitive contains). */
const SEQUENCE_PATTERNS: RegExp[] = [
  /^0123456?/,
  /123456/,
  /234567/,
  /345678/,
  /456789/,
  /098765/,
  /987654/,
  /qwerty/i,
  /qwertz/i,
  /azerty/i,
  /asdfgh/i,
  /zxcvbn/i,
  /qazwsx/i,
  /abcdef/i,
  /bcdefg/i,
  /poiuyt/i,
  /lkjhgf/i,
  /mnbcvx/i,
];

/**
 * Validate a candidate password against the full policy.
 * Returns the list of FAILED rule codes (empty = fully compliant).
 * The order matches the checklist rendering order in the UI.
 */
export function validatePasswordPolicy(
  password: string,
  context: PasswordPolicyContext = {}
): PasswordRuleCode[] {
  const failed: PasswordRuleCode[] = [];
  const pw = password ?? "";

  if (pw.length < PASSWORD_MIN_LENGTH || pw.length > PASSWORD_MAX_LENGTH) {
    failed.push("length");
  }
  if (!/[a-z]/.test(pw)) failed.push("lowercase");
  if (!/[A-Z]/.test(pw)) failed.push("uppercase");
  if (!/[0-9]/.test(pw)) failed.push("number");
  if (!/[^A-Za-z0-9]/.test(pw)) failed.push("symbol");
  if (/\s/.test(pw) || /[\u0000-\u001f\u007f]/.test(pw)) {
    failed.push("no_space");
  }

  // Contextual rules — only when the context is provided.
  const username = context.username?.trim().toLowerCase();
  const emailLocal = context.email?.split("@")[0]?.trim().toLowerCase();
  if (username && username.length >= 3) {
    const needle = username;
    if (pw.toLowerCase().includes(needle)) failed.push("not_username");
    if (pw.toLowerCase().replace(/[^a-z0-9]/g, "") === needle.replace(/[^a-z0-9]/g, "")) {
      if (!failed.includes("not_username")) failed.push("not_username");
    }
  }
  if (emailLocal && emailLocal.length >= 3 && pw.toLowerCase().includes(emailLocal)) {
    if (!failed.includes("not_username")) failed.push("not_username");
  }

  if (pw.length > 0 && COMMON_PASSWORDS.has(pw.trim().toLowerCase())) {
    failed.push("not_common");
  }
  if (pw.length >= 4 && SEQUENCE_PATTERNS.some((re) => re.test(pw))) {
    if (!failed.includes("not_common")) failed.push("not_common");
  }

  if (
    context.currentPassword &&
    pw.length > 0 &&
    pw === context.currentPassword
  ) {
    failed.push("not_current");
  }

  return failed;
}

// ------------------------------------------------------------
// Strength score — for the premium animated meter (NOT a gate:
// the gate is validatePasswordPolicy; the meter is guidance).
// ------------------------------------------------------------

export type PasswordStrengthLevel = "empty" | "weak" | "fair" | "good" | "strong";

/**
 * Entropy-inspired heuristic score 0–100 → banded level.
 * Considers length, character-class variety, distinct-character
 * variety, repetition and sequences. Only used for the visual meter.
 *
 * ROUND 31 CALIBRATION FIX: the previous weights (length ≤45 +
 * classes ≤35) could NEVER exceed 80 — while the "strong" band
 * starts at 85 — so even a perfect 20-char mixed password was
 * permanently stuck at "good". The weights are rebalanced so a
 * genuinely strong password (12+ chars, all 4 classes, high
 * character variety) now reaches "strong", while the policy-minimum
 * (10 chars, 4 classes) still shows a honest "good".
 */
export function scorePasswordStrength(password: string): {
  score: number;
  level: PasswordStrengthLevel;
} {
  const pw = password ?? "";
  if (pw.length === 0) return { score: 0, level: "empty" };

  let score = 0;
  // Length contribution (max 45): 10 chars → ~28, 16+ → 45.
  score += Math.min(45, (pw.length / 16) * 45);

  // Character classes (max 40): 10 per class (upper/lower/digit/symbol).
  const classes =
    (/[a-z]/.test(pw) ? 1 : 0) +
    (/[A-Z]/.test(pw) ? 1 : 0) +
    (/[0-9]/.test(pw) ? 1 : 0) +
    (/[^A-Za-z0-9]/.test(pw) ? 1 : 0);
  score += classes * 10;

  // Variety bonus (max 15): the share of DISTINCT characters —
  // rewards genuinely mixed passwords over repeated blocks
  // ("Aa1!Aa1!Aa1!" scores far lower than "Kr7$mVq2#pLx").
  const distinct = new Set(pw).size;
  score += Math.min(15, (distinct / pw.length) * 15);

  // Repetition penalty: 4+ identical consecutive characters.
  if (/(.)\1{3,}/.test(pw)) score -= 15;
  // Sequence penalty.
  if (SEQUENCE_PATTERNS.some((re) => re.test(pw))) score -= 25;
  // Common-list instant floor.
  if (COMMON_PASSWORDS.has(pw.trim().toLowerCase())) score = Math.min(score, 15);

  // Sub-minimum honesty ramp: a password shorter than the policy's
  // 10-char floor can never read better than "fair" — the meter
  // stays coherent with the policy that will reject it at submit
  // (a 6-char "Aa1!zz" reads WEAK, ramping toward "fair" at 9).
  if (pw.length < PASSWORD_MIN_LENGTH) {
    score = Math.min(score, Math.round((pw.length / PASSWORD_MIN_LENGTH) * 64));
  }

  score = Math.max(0, Math.min(100, Math.round(score)));

  const level: PasswordStrengthLevel =
    score >= 85 ? "strong" : score >= 65 ? "good" : score >= 40 ? "fair" : "weak";

  return { score, level };
}

// ------------------------------------------------------------
// Bilingual labels — shared by the /security page, the settings
// card and any future surface so wording stays identical.
// ------------------------------------------------------------

export const PASSWORD_RULE_LABELS: Record<
  PasswordRuleCode,
  { ar: string; en: string }
> = {
  length: {
    ar: `${PASSWORD_MIN_LENGTH} أحرف على الأقل (بحد أقصى ${PASSWORD_MAX_LENGTH})`,
    en: `At least ${PASSWORD_MIN_LENGTH} characters (max ${PASSWORD_MAX_LENGTH})`,
  },
  uppercase: { ar: "حرف كبير واحد على الأقل (A–Z)", en: "At least one uppercase letter (A–Z)" },
  lowercase: { ar: "حرف صغير واحد على الأقل (a–z)", en: "At least one lowercase letter (a–z)" },
  number: { ar: "رقم واحد على الأقل (0–9)", en: "At least one number (0–9)" },
  symbol: {
    ar: "رمز خاص واحد على الأقل (!@#$…)",
    en: "At least one special character (!@#$…)",
  },
  no_space: { ar: "بدون مسافات أو رموز تحكم", en: "No spaces or control characters" },
  not_username: {
    ar: "لا يحتوي اسم المستخدم أو البريد",
    en: "Must not contain your username or email",
  },
  not_common: {
    ar: "ليست كلمة مرور شائعة أو متوقعة",
    en: "Not a common or predictable password",
  },
  not_current: {
    ar: "تختلف عن كلمة المرور الحالية",
    en: "Different from the current password",
  },
};

export const PASSWORD_STRENGTH_LABELS: Record<
  PasswordStrengthLevel,
  { ar: string; en: string }
> = {
  empty: { ar: "قوة كلمة المرور", en: "Password strength" },
  weak: { ar: "ضعيفة", en: "Weak" },
  fair: { ar: "مقبولة", en: "Fair" },
  good: { ar: "جيدة", en: "Good" },
  strong: { ar: "قوية", en: "Strong" },
};
