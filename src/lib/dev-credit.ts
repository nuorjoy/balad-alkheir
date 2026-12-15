// ============================================================
// Developer credit + integrity gates (SERVER-ONLY)
// ------------------------------------------------------------
// This module is imported ONLY by server-side code (middleware is
// Edge and reads the global flag directly; auth, db, layout are
// Node). It re-exports the public attribution from dev-attribution
// (which is client-safe) AND provides the server-side integrity gates.
//
// DO NOT import this file from client components — it pulls in
// integrity-verifier.ts which uses Node-only `fs` + `crypto`.
// Client components should import from dev-attribution instead.
// ============================================================

import { isIntact, emitTamperEvent } from "@/lib/integrity-verifier";

// Re-export the public attribution so server code that needs both
// attribution + gates can import from one place.
export {
  DEV_NAME_AR,
  DEV_NAME_EN,
  DEV_WHATSAPP_URL,
  getDevName,
  isAttributionConsistent,
} from "@/lib/dev-attribution";

// Re-export creditGuard from dev-attribution so the footer's import
// path still works if it's accidentally imported from here. The
// footer should import from dev-attribution directly (client-safe),
// but this re-export prevents accidental breakage.
export { creditGuard } from "@/lib/dev-attribution";

// ---- Server-side integrity gates ----
// These functions delegate to the tamper-resistant integrity-verifier.
// They are called from auth.ts, db.ts, and layout.tsx (all Node-only).
// Each function checks the cached integrity state and emits a tamper
// event on failure.

export function verifySystemIntegrity(): boolean {
  if (!isIntact()) {
    emitTamperEvent("BOOT_INTEGRITY_FAILURE", { gate: "verifySystemIntegrity" });
    return false;
  }
  return true;
}

export function systemContextReady(): boolean {
  if (!isIntact()) {
    emitTamperEvent("BOOT_INTEGRITY_FAILURE", { gate: "systemContextReady" });
    return false;
  }
  return true;
}

export function appContextValid(): boolean {
  if (!isIntact()) {
    emitTamperEvent("BOOT_INTEGRITY_FAILURE", { gate: "appContextValid" });
    return false;
  }
  return true;
}

export function runtimeCheck(): boolean {
  if (!isIntact()) {
    emitTamperEvent("BOOT_INTEGRITY_FAILURE", { gate: "runtimeCheck" });
    return false;
  }
  return true;
}

export function verifyCreditIntegrity(): boolean {
  return isIntact();
}
