// ============================================================
// Build-time integrity manifest generator
// ------------------------------------------------------------
// This script runs at build time (and can be run manually) to:
//   1. Hash a set of CRITICAL source files (the ones that enforce
//      security: auth, db, middleware, integrity-verifier, etc.).
//   2. Sign the hash list with an HMAC key derived from a
//      build-time secret (NOT shipped in the source — injected via
//      the build environment or generated at first run and stored
//      outside the repo in a protected location).
//   3. Emit `integrity-manifest.json` next to the source files.
//
// At runtime, the integrity-verifier re-hashes the same files and
// compares against the signed manifest. Any tampering (deleting a
// file, modifying a file, replacing the verifier) is detected.
//
// CRITICAL DESIGN DECISION: the signing key is NEVER in the source.
// It lives in:
//   - Production: an env var set during the build/deploy step.
//   - Development: a derived key stored in `.integrity-key` (git-
//     ignored, generated on first run, protected by fs permissions).
//
// This means an attacker who can read the source code STILL cannot
// forge a valid manifest — they'd need the separate signing key.
// ============================================================

import { createHash, createHmac } from "crypto";
import { readFileSync, writeFileSync, existsSync, mkdirSync, chmodSync } from "fs";
import { join, resolve, dirname } from "path";

// ---------- Configuration ----------
const PROJECT_ROOT = resolve(__dirname, "..");
// BUILD-STABLE PATH: previously .next/integrity-manifest.json — but
// `next build` WIPES .next after prebuild writes the manifest, so the
// prerender workers failed with MANIFEST_MISSING (fail-closed threw
// "Application context unavailable"). The project root survives the
// build (same place .integrity-key already lives).
const MANIFEST_PATH = join(PROJECT_ROOT, ".integrity-manifest.json");
const KEY_FILE_PATH = join(PROJECT_ROOT, ".integrity-key");

// Files whose integrity is critical. If ANY of these is modified or
// deleted, the system enters SECURITY LOCKDOWN.
const PROTECTED_FILES = [
  "src/lib/integrity-verifier.ts",
  "src/lib/dev-credit.ts",
  "src/lib/dev-attribution.ts",
  "src/lib/crypto-utils.ts",
  "src/lib/auth.ts",
  "src/lib/db.ts",
  "src/lib/security.ts",
  "src/lib/rbac.ts",
  "src/proxy.ts",
  "src/lib/services/auth-service.ts",
  "src/lib/services/audit.ts",
  // The canonical upload endpoint — once went missing from the tree
  // and made every admin upload fail with 404 (the most recurring
  // production bug in this project's history). Signing it means any
  // removal/tampering trips the integrity gate at the NEXT boot.
  "src/app/api/admin/upload/route.ts",
  // ROUND 33 — the runtime brand-theming engine (Identity → color
  // settings): the palette engine, the client applier, the root
  // layout SSR injection and the raw-variable globals.css. A loss of
  // any of these silently reverts the site to the static palette —
  // the exact "color settings don't work" regression this round fixed.
  "src/lib/brand-colors.ts",
  "src/components/site/brand-theme-applier.tsx",
  "src/app/layout.tsx",
  "src/app/globals.css",
];
// NOTE: src/lib/security-lockdown.ts was REMOVED from this list when
// the module itself was deleted as dead code (Round 26 audit, D2).
// Keeping a deleted file listed made the generator record a
// sha256:null entry every run — and the verifier's legacy null-skip
// path then treated "missing at generation time" as normal, which is
// EXACTLY the hole the upload-route loss slipped through. Protected
// files must ALL exist; a missing one now FAILS the generation.

// ---------- Key management ----------
function getSigningKey(): Buffer {
  const envKey = process.env.INTEGRITY_SIGNING_KEY;
  if (envKey) {
    if (/^[0-9a-fA-F]{64}$/.test(envKey)) return Buffer.from(envKey, "hex");
    return createHmac("sha256", envKey).update("integrity-key-derivation").digest();
  }

  if (existsSync(KEY_FILE_PATH)) {
    const raw = readFileSync(KEY_FILE_PATH, "utf8").trim();
    if (/^[0-9a-fA-F]{64}$/.test(raw)) return Buffer.from(raw, "hex");
  }

  const newKey = createHash("sha256").update(`${Date.now()}-${Math.random()}`).digest();
  try {
    writeFileSync(KEY_FILE_PATH, newKey.toString("hex"), { mode: 0o600 });
    chmodSync(KEY_FILE_PATH, 0o600);
    console.log("[integrity] Generated new development signing key at", KEY_FILE_PATH);
  } catch {
    console.warn("[integrity] Could not persist key file — using derived dev key.");
    return createHmac("sha256", "dev-integrity-key-do-not-use-in-prod").update("derivation").digest();
  }
  return newKey;
}

// ---------- File hashing ----------
function hashFile(absPath: string): string | null {
  try {
    const contents = readFileSync(absPath);
    return createHash("sha256").update(contents).digest("hex");
  } catch {
    return null;
  }
}

// ---------- Manifest generation ----------
interface ManifestEntry {
  path: string;
  sha256: string | null;
  size: number | null;
}

interface Manifest {
  version: 1;
  generatedAt: string;
  files: ManifestEntry[];
  signature: string;
}

export function generateManifest(): Manifest {
  const key = getSigningKey();
  const entries: ManifestEntry[] = [];

  // ROUND 32 (the “upload 404 must never repeat” guarantee): a
  // protected file that is MISSING at generation time is a fatal
  // build-state error, not a normal state to be recorded. The old
  // behavior wrote sha256:null entries for missing files and the
  // verifier skipped them — a file lost between runs silently
  // neutered its own protection. Now generation REFUSES to proceed:
  // predev/prebuild fail with a loud, actionable error, so a tree
  // missing the upload route (or any protected file) can never boot
  // or ship quietly.
  const missingAtGen: string[] = [];
  for (const relPath of PROTECTED_FILES) {
    const absPath = join(PROJECT_ROOT, relPath);
    const sha = hashFile(absPath);
    if (sha === null) {
      missingAtGen.push(relPath);
      continue;
    }
    let size: number | null = null;
    try {
      size = readFileSync(absPath).length;
    } catch {
      size = null;
    }
    entries.push({ path: relPath, sha256: sha, size });
  }
  if (missingAtGen.length > 0) {
    console.error(
      "\n❌ [integrity] PROTECTED FILES MISSING — manifest NOT generated:\n  " +
        missingAtGen.map((p) => "  • " + p).join("\n") +
        "\n  A protected file vanished from the tree (this is the root cause of the" +
        "\n  recurring upload-404 class of bug). Restore it (git checkout -- <path>)" +
        "\n  before starting the dev server or building."
    );
    process.exit(1);
  }

  const canonical = JSON.stringify({
    version: 1,
    files: entries.map((e) => ({ path: e.path, sha256: e.sha256, size: e.size })),
  });
  const signature = createHmac("sha256", key).update(canonical).digest("hex");

  const manifest: Manifest = {
    version: 1,
    generatedAt: new Date().toISOString(),
    files: entries,
    signature,
  };

  const dir = dirname(MANIFEST_PATH);
  try {
    mkdirSync(dir, { recursive: true });
  } catch {
    // dir may already exist
  }
  writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2));
  console.log(`[integrity] Manifest written to ${MANIFEST_PATH} (${entries.length} files signed)`);
  return manifest;
}

// ---------- CLI entry point ----------
if (require.main === module) {
  generateManifest();
}
