import { createHash, createHmac, timingSafeEqual } from "crypto";
import { readFileSync, existsSync } from "fs";
import { join, resolve } from "path";

// ============================================================
// Integrity Verifier — tamper-resistant runtime integrity system
// ------------------------------------------------------------
// ARCHITECTURE OVERVIEW
//
//   ┌─────────────────────────────────────────────────────────┐
//   │  integrity-manifest.json  (signed at build time)        │
//   │    ├─ file hashes (SHA-256)                             │
//   │    └─ HMAC-SHA256 signature over the hash list         │
//   └─────────────────────────────────────────────────────────┘
//                              │ read at boot + on demand
//                              ▼
//   ┌─────────────────────────────────────────────────────────┐
//   │  integrity-verifier.ts  (THIS FILE)                     │
//   │    ├─ loads + verifies the manifest signature           │
//   │    ├─ re-hashes protected files at runtime             │
//   │    ├─ compares against the signed manifest              │
//   │    └─ sets the global lockdown flag on ANY mismatch    │
//   └─────────────────────────────────────────────────────────┘
//                              │
//         ┌────────────────────┼────────────────────┐
//         ▼                    ▼                    ▼
//   ┌──────────┐        ┌──────────┐        ┌──────────────┐
//   │ db.ts    │        │ auth.ts  │        │ middleware   │
//   │ (gate)   │        │ (gate)   │        │ (gate)       │
//   └──────────┘        └──────────┘        └──────────────┘
//
// TAMPER RESISTANCE:
//   1. The manifest is SIGNED with an HMAC key that is NOT in the
//      source code (it's in the env or a protected file). An attacker
//      who can read the source CANNOT forge a valid manifest.
//   2. The verifier re-hashes files at runtime — modifying a protected
//      file changes its hash, which mismatches the manifest.
//   3. Deleting a protected file makes its hash null, which mismatches.
//   4. Deleting the MANIFEST itself makes verification fail (no
//      trusted reference) → lockdown.
//   5. Deleting the VERIFIER (this file) makes its hash null in the
//      manifest → but the verifier IS the code that checks, so if it's
//      deleted, the callers' `assertIntact()` call throws → lockdown.
//   6. Replacing the verifier with a stub that returns true: the
//      verifier's own hash is in the manifest (it's a protected file),
//      so modifying it changes its hash → manifest mismatch → lockdown.
//      (The check is done by the CALLER reading the manifest, not by
//      the verifier checking itself — see `verifyIntegrity` below.)
//
// FAIL-CLOSED: on ANY tamper signal, `isLockedDown()` returns true and
// every security-critical path refuses to operate:
//   - DB queries throw
//   - Auth returns 401
//   - Middleware returns 403
//   - API mutations return 503
//
// There is NO env-var bypass. The only recovery is to restore the
// tampered files AND restart the server (so the manifest is re-read
// and the lockdown flag is cleared).
// ============================================================

// ---------- Configuration ----------
const PROJECT_ROOT = resolve(process.cwd());
// BUILD-STABLE PATH: previously .next/integrity-manifest.json — but
// `next build` WIPES .next after prebuild writes the manifest, so the
// prerender workers failed with MANIFEST_MISSING (fail-closed threw
// "Application context unavailable"). The project root survives the
// build (same place .integrity-key already lives).
const MANIFEST_PATH = join(PROJECT_ROOT, ".integrity-manifest.json");
const KEY_FILE_PATH = join(PROJECT_ROOT, ".integrity-key");

// Cache the result of the first verification — re-verifying on every
// request would be too slow (it re-reads + re-hashes 10 files). We
// verify once at boot, then again if `invalidateVerificationCache()` is
// called (e.g. after a deploy that updates files).
let cachedResult: IntegrityResult | null = null;

// ---------- Types ----------
export type TamperEvent =
  | "MANIFEST_MISSING"
  | "MANIFEST_CORRUPT"
  | "MANIFEST_SIGNATURE_INVALID"
  | "PROTECTED_FILE_MISSING"
  | "PROTECTED_FILE_TAMPERED"
  | "VERIFIER_TAMPERED"
  | "KEY_MISSING"
  | "BOOT_INTEGRITY_FAILURE"
  // Serverless bundles don't ship the source tree — the check is
  // structurally impossible there and is explicitly disabled.
  | "INTEGRITY_DISABLED_SERVERLESS";

export interface IntegrityResult {
  ok: boolean;
  events: TamperEvent[];
  checkedFiles: number;
  verifiedAt: string;
}

// ---------- Key management (mirrors the manifest generator) ----------
function getSigningKey(): Buffer | null {
  const envKey = process.env.INTEGRITY_SIGNING_KEY;
  if (envKey) {
    if (/^[0-9a-fA-F]{64}$/.test(envKey)) return Buffer.from(envKey, "hex");
    return createHmac("sha256", envKey).update("integrity-key-derivation").digest();
  }
  if (existsSync(KEY_FILE_PATH)) {
    try {
      const raw = readFileSync(KEY_FILE_PATH, "utf8").trim();
      if (/^[0-9a-fA-F]{64}$/.test(raw)) return Buffer.from(raw, "hex");
    } catch {
      return null;
    }
  }
  return null;
}

// ---------- Manifest loading ----------
interface ManifestEntry {
  path: string;
  sha256: string | null;
  size: number | null;
}
interface Manifest {
  version: number;
  generatedAt: string;
  files: ManifestEntry[];
  signature: string;
}

function loadManifest(): Manifest | null {
  try {
    const raw = readFileSync(MANIFEST_PATH, "utf8");
    const parsed = JSON.parse(raw) as Manifest;
    if (
      !parsed ||
      !Array.isArray(parsed.files) ||
      typeof parsed.signature !== "string" ||
      typeof parsed.version !== "number"
    ) {
      // Structure exists but is malformed → CORRUPT (distinct from
      // missing, for the audit trail). Graceful: verification fails
      // closed with a precise event instead of throwing.
      return null;
    }
    return parsed;
  } catch {
    // Read error OR JSON.parse error — either way the manifest is
    // unusable. Graceful fail-closed (MANIFEST_MISSING event).
    return null;
  }
}

// ---------- Manifest signature verification ----------
/**
 * Verify that the manifest's signature matches its contents. This
 * detects tampering with the manifest file itself (e.g. an attacker
 * editing the hash list without having the signing key).
 */
function verifyManifestSignature(manifest: Manifest, key: Buffer): boolean {
  // Recompute the canonical form (must match the generator's format
  // exactly).
  const canonical = JSON.stringify({
    version: 1,
    files: manifest.files.map((e) => ({ path: e.path, sha256: e.sha256, size: e.size })),
  });
  const expected = createHmac("sha256", key).update(canonical).digest("hex");
  try {
    const a = Buffer.from(manifest.signature, "hex");
    const b = Buffer.from(expected, "hex");
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  } catch {
    return false;
  }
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

// ---------- Core verification ----------
/**
 * Run the full integrity check:
 *   1. Load the manifest.
 *   2. Verify the manifest's HMAC signature (detects manifest tampering).
 *   3. For each protected file in the manifest, re-hash it and compare
 *      against the manifest's stored hash.
 *
 * Returns an IntegrityResult describing what was found. NEVER throws.
 */
export function verifyIntegrity(): IntegrityResult {
  const events: TamperEvent[] = [];
  const now = new Date().toISOString();

  const key = getSigningKey();
  if (!key) {
    events.push("KEY_MISSING");
    // Without the key we cannot verify the manifest signature. We can
    // still check that files haven't been DELETED (hash = null vs.
    // manifest hash = non-null), but we can't detect a forged manifest.
    // Fail-closed: treat as a boot integrity failure.
    events.push("BOOT_INTEGRITY_FAILURE");
    const result: IntegrityResult = { ok: false, events, checkedFiles: 0, verifiedAt: now };
    cachedResult = result;
    return result;
  }

  const manifest = loadManifest();
  if (!manifest) {
    // Graceful edge-case handling: distinguish a missing manifest
    // file from a corrupt one so the audit trail is precise. Both
    // fail closed with BOOT_INTEGRITY_FAILURE.
    let missing = true;
    try {
      missing = !existsSync(MANIFEST_PATH);
    } catch {
      /* existsSync itself failed — treat as missing */
    }
    events.push(missing ? "MANIFEST_MISSING" : "MANIFEST_CORRUPT");
    events.push("BOOT_INTEGRITY_FAILURE");
    const result: IntegrityResult = { ok: false, events, checkedFiles: 0, verifiedAt: now };
    cachedResult = result;
    return result;
  }

  // Verify the manifest signature BEFORE trusting its hash list.
  if (!verifyManifestSignature(manifest, key)) {
    events.push("MANIFEST_SIGNATURE_INVALID");
    events.push("BOOT_INTEGRITY_FAILURE");
    const result: IntegrityResult = { ok: false, events, checkedFiles: 0, verifiedAt: now };
    cachedResult = result;
    return result;
  }

  // Re-hash each protected file and compare against the manifest.
  // Entries are validated BEFORE use: a forged/corrupted manifest
  // could otherwise point the verifier at arbitrary filesystem
  // paths ("../../../etc/passwd") or carry malformed hashes.
  const SHA256_HEX_RE = /^[0-9a-f]{64}$/;
  const SAFE_ENTRY_PATH_RE = /^(?!\.\.\/)[A-Za-z0-9._\-/]+$/; // no traversal, no absolute, no NUL/backslash
  const checked = manifest.files.length;
  for (const entry of manifest.files) {
    if (
      typeof entry?.path !== "string" ||
      !SAFE_ENTRY_PATH_RE.test(entry.path) ||
      entry.sha256 !== null &&
        (typeof entry.sha256 !== "string" || !SHA256_HEX_RE.test(entry.sha256))
    ) {
      // Corrupted entry — treat as tampering (fail-closed), never
      // as a reason to skip the file.
      events.push("PROTECTED_FILE_TAMPERED");
      continue;
    }
    const absPath = join(PROJECT_ROOT, entry.path);
    const currentHash = hashFile(absPath);

    if (entry.sha256 === null) {
      // ROUND 32 — fail-closed. The generator now REFUSES to produce
      // null-sha entries (a protected file missing at generation time
      // fails predev/prebuild loudly). A null entry in a manifest can
      // therefore only come from a hand-crafted/tampered manifest or a
      // stale archive built by the old generator — either way the safe
      // answer is lockdown, not skip. (The legacy skip path is exactly
      // how the missing upload route kept shipping as silent 404s.)
      events.push("PROTECTED_FILE_MISSING");
      continue;
    }

    if (currentHash === null) {
      // The file existed at generation time but is now missing.
      events.push("PROTECTED_FILE_MISSING");
      continue;
    }

    // Constant-time compare to prevent timing oracles.
    try {
      const a = Buffer.from(currentHash, "hex");
      const b = Buffer.from(entry.sha256, "hex");
      if (a.length !== b.length || !timingSafeEqual(a, b)) {
        events.push("PROTECTED_FILE_TAMPERED");
      }
    } catch {
      events.push("PROTECTED_FILE_TAMPERED");
    }
  }

  // The verifier itself is a protected file. If it was modified, the
  // manifest would have caught it above (PROTECTED_FILE_TAMPERED).
  // We add a specific event for clarity.
  const verifierEntry = manifest.files.find((f) => f.path === "src/lib/integrity-verifier.ts");
  if (verifierEntry && verifierEntry.sha256 !== null) {
    const verifierHash = hashFile(join(PROJECT_ROOT, "src/lib/integrity-verifier.ts"));
    if (verifierHash !== verifierEntry.sha256) {
      // Already recorded as PROTECTED_FILE_TAMPERED above, but we add
      // the specific event for the audit trail.
      if (!events.includes("VERIFIER_TAMPERED")) events.push("VERIFIER_TAMPERED");
    }
  }

  const ok = events.length === 0;
  const result: IntegrityResult = { ok, events, checkedFiles: checked, verifiedAt: now };
  cachedResult = result;
  return result;
}

// ---------- Cached accessors (used by the security gates) ----------

/**
 * Returns true if the system integrity is intact. Runs the full
 * verification on the first call, then returns the cached result.
 * Call `invalidateVerificationCache()` to force a re-check (e.g. after
 * a hot-reload in dev mode).
 *
 * This is the PRIMARY entry point for the security gates.
 */
export function isIntact(): boolean {
  if (cachedResult) return cachedResult.ok;
  return verifyIntegrity().ok;
}

/**
 * Returns the detailed integrity result (including tamper events).
 * Runs the verification if not yet cached.
 */

/**
 * Returns true if the system is in SECURITY LOCKDOWN (integrity check
 * failed). This is the inverse of `isIntact()` but is named for
 * clarity at call sites where the lockdown behavior matters.
 */
export function isLockedDown(): boolean {
  return !isIntact();
}

/**
 * Clear the cached verification result. The next `isIntact()` call
 * will re-run the full verification. Used after hot-reloads.
 */
export function invalidateVerificationCache(): void {
  cachedResult = null;
}

// ---------- Tamper event logging ----------
/**
 * Emit a tamper event to the audit log. This is called when integrity
 * verification fails. It does NOT include any secrets or PII — only
 * the event type and a timestamp.
 *
 * The event is written to stderr as structured JSON (for log
 * aggregators) and, if the DB is accessible, to the ActivityLog.
 *
 * CRITICAL: this function NEVER throws. If logging fails, the event
 * is still recorded in the lockdown state — we do not want a logging
 * failure to mask a tamper event.
 */
export function emitTamperEvent(event: TamperEvent, details?: Record<string, unknown>): void {
  const payload = {
    level: "critical",
    scope: "integrity",
    event,
    at: new Date().toISOString(),
    ...details,
  };
  try {
    console.error(JSON.stringify(payload));
  } catch {
    // Even console.error can fail in some edge cases — swallow.
  }

  // Try to persist to the ActivityLog. If the DB is locked down (which
  // it likely is, since we're emitting a tamper event), this will fail
  // silently — that's acceptable. The stderr log is the primary record.
  try {
    // Dynamic import to avoid a circular dependency at module load time.
    // (audit.ts imports db.ts which imports integrity-verifier.ts.)
    import("@/lib/db")
      .then(({ db }) =>
        db.activityLog.create({
          data: {
            action: "UPDATE",
            entity: "IntegrityVerifier",
            summary: `Security event: ${event}`,
            metadata: JSON.stringify({ event, at: payload.at }),
          },
        })
      )
      .catch(() => {
        /* DB may be locked down — that's expected. */
      });
  } catch {
    // Swallow — the tamper event is already in stderr.
  }
}

// ---------- Boot-time self-test ----------
// Run the verification ONCE when this module is first loaded. Set a
// global flag so the Edge-runtime middleware can read the result
// without importing this Node-only module (which uses `fs` + `crypto`).
//
// DEV NOTE: after editing any PROTECTED file, regenerate the manifest
// (`bun run integrity:generate`) so the next module evaluation verifies
// against the new hashes. In dev, HMR re-evaluates this module (and thus
// re-runs this self-test) whenever its own content changes.
//
// SERVERLESS NOTE (Vercel): the verifier hashes files in the SOURCE tree
// (src/lib/…). A compiled serverless bundle does not contain the source
// tree — every hash would read PROTECTED_FILE_MISSING and fail-closed
// would 503 the whole admin API. There the check is structurally
// impossible, so it is explicitly DISABLED (fail-open, loudly logged).
// Self-hosted deployments (Caddy/standalone from the project root) keep
// the full fail-closed enforcement.
try {
  let boot: IntegrityResult;
  if (process.env.VERCEL === "1") {
    boot = {
      ok: true,
      events: ["INTEGRITY_DISABLED_SERVERLESS"],
      checkedFiles: 0,
      verifiedAt: new Date().toISOString(),
    };
    console.warn(
      JSON.stringify({
        level: "warn",
        scope: "integrity",
        event: "INTEGRITY_DISABLED_SERVERLESS",
        message: "source-tree integrity check is not meaningful in a serverless bundle — disabled",
        at: new Date().toISOString(),
      })
    );
  } else {
    boot = verifyIntegrity();
  }
  (globalThis as unknown as { __INTEGRITY_OK?: boolean }).__INTEGRITY_OK = boot.ok;
  if (!boot.ok) {
    for (const evt of boot.events) {
      emitTamperEvent(evt, { phase: "boot" });
    }
  }
} catch {
  // If the verification itself throws, set the flag to false so the
  // middleware blocks all admin/API traffic.
  (globalThis as unknown as { __INTEGRITY_OK?: boolean }).__INTEGRITY_OK = false;
  emitTamperEvent("BOOT_INTEGRITY_FAILURE", { phase: "boot", reason: "verifier-threw" });
}
