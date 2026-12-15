// ============================================================
// In-memory PIN-token store (client-side)
// ------------------------------------------------------------
// After a successful /verify-pin call, the server returns a
// short-lived signed `pinToken` (5 min TTL). Destructive
// endpoints (settings PUT, admins DELETE, data import, …)
// require this token in the `X-PIN-Token` header.
//
// The PinDialog captures the token from the verify-pin response
// and stores it here; apiCall reads it on every mutation and
// attaches the header automatically. This keeps the existing
// `requirePin(() => apiCall(...))` ergonomic — callers don't
// need to thread the token through callbacks.
//
// The token is intentionally NOT persisted to localStorage /
// sessionStorage: a page refresh clears it, forcing the admin
// to re-confirm their PIN for the next destructive action.
// ============================================================

let currentPinToken: string | null = null;

export function setPinToken(token: string | null): void {
  currentPinToken = token;
}

export function getPinToken(): string | null {
  return currentPinToken;
}

export function clearPinToken(): void {
  currentPinToken = null;
}
