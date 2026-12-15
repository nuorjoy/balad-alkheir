import { hashSync, compareSync } from "bcryptjs";

// Standalone auth helpers for scripts (seed, etc.) — no Next.js deps.
// Cost MUST match `BCRYPT_COST` in src/lib/auth.ts (12) so hashes created
// by the seed are compatible with the runtime rehash-on-login path.
const BCRYPT_COST = 12;

export function hashPassword(password: string): string {
  return hashSync(password, BCRYPT_COST);
}

export function verifyPassword(password: string, hash: string): boolean {
  try {
    return compareSync(password, hash);
  } catch {
    return false;
  }
}
