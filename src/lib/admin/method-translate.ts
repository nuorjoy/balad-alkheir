// ============================================================
// Method translation — locale-aware display of the donation
// account label stored on a donation proof.
// ------------------------------------------------------------
// The donor picks the method label from a localized dropdown on
// the public /donate page (the donate-page.tsx ProofDialog builds
// the label from the active locale: ar → bankName || bankNameEn,
// en → bankNameEn || bankName). So the value stored in the
// DonationProof.method column can be EITHER the Arabic label OR
// the English label — it depends on what the donor saw when they
// submitted.
//
// When the admin switches the dashboard locale, we want to render
// the label in the ACTIVE admin locale (not the donor's locale).
// This helper fetches the public /api/donations endpoint (which
// returns ALL donation accounts in both ar + en) and looks up
// the matching account by either name. It runs purely on the
// client — no Prisma import (which would break the client bundle
// via the `fs`/`crypto` server-only imports).
//
// For methods that don't resolve to any account (legacy proofs,
// deleted accounts, online provider strings like "PayPal"), the
// helper falls back to the raw stored string — better than a
// blank, and the admin still sees what the donor submitted.
// ============================================================

import type { AdminLocale } from "./i18n";

// ============================================================
// Account shape — only the fields we need from /api/donations.
// Mirrors the DonationAccount type used by the public site.
// ============================================================
interface DonationAccountLight {
  type: "BANK" | "WALLET" | "ONLINE";
  bankName: string | null;
  bankNameEn: string | null;
  walletName: string | null;
  walletNameEn: string | null;
  onlineProvider: string | null;
}

// ============================================================
// Account cache — single fetch per page load. The accounts list
// is small (~8 rows) and rarely changes. Invalidated on a manual
// refresh or when the admin navigates away from the proofs page.
// ============================================================
interface AccountIndex {
  // Map from ar label → { ar, en } for banks + wallets
  byAr: Map<string, { ar: string; en: string }>;
  // Map from en label → { ar, en } for banks + wallets
  byEn: Map<string, { ar: string; en: string }>;
}

let _indexPromise: Promise<AccountIndex> | null = null;
let _index: AccountIndex | null = null;

function buildIndexFromAccounts(accounts: DonationAccountLight[]): AccountIndex {
  const byAr = new Map<string, { ar: string; en: string }>();
  const byEn = new Map<string, { ar: string; en: string }>();
  for (const a of accounts) {
    if (a.type === "BANK") {
      const ar = a.bankName?.trim() || "";
      const en = a.bankNameEn?.trim() || "";
      if (ar && en) {
        byAr.set(ar, { ar, en });
        byEn.set(en, { ar, en });
      } else if (ar) {
        byAr.set(ar, { ar, en: ar });
      } else if (en) {
        byEn.set(en, { ar: en, en });
      }
    } else if (a.type === "WALLET") {
      const ar = a.walletName?.trim() || "";
      const en = a.walletNameEn?.trim() || "";
      if (ar && en) {
        byAr.set(ar, { ar, en });
        byEn.set(en, { ar, en });
      } else if (ar) {
        byAr.set(ar, { ar, en: ar });
      } else if (en) {
        byEn.set(en, { ar: en, en });
      }
    }
    // ONLINE providers (PayPal, Stripe) are language-neutral — no
    // translation needed, the raw value passes through.
  }
  return { byAr, byEn };
}

async function getIndex(): Promise<AccountIndex> {
  if (_index) return _index;
  if (!_indexPromise) {
    _indexPromise = (async () => {
      try {
        const res = await fetch("/api/donations", { cache: "no-store" });
        if (!res.ok) return { byAr: new Map(), byEn: new Map() };
        const data: { items?: DonationAccountLight[] } = await res.json();
        const items = data.items || [];
        _index = buildIndexFromAccounts(items);
        return _index;
      } catch {
        // Network/parse failure — return an empty index (the helper
        // will fall back to the raw stored label).
        return { byAr: new Map(), byEn: new Map() };
      } finally {
        _indexPromise = null;
      }
    })();
  }
  return _indexPromise;
}

/**
 * Translate a donation proof's stored `method` label into the
 * active admin locale. The stored label may be in either Arabic
 * or English (depending on the donor's locale at submission time);
 * this helper resolves it to the requested locale via the live
 * donation accounts list (fetched once from /api/donations).
 *
 * Falls back to the raw stored label when:
 *   • the method doesn't resolve to any active account (deleted
 *     account, legacy proof, or an online provider string like
 *     "PayPal" — language-neutral)
 *   • the requested-locale label is missing on the matched
 *     account (e.g. an account with only an Arabic name)
 *   • the /api/donations fetch fails (offline / server error)
 */
export async function translateProofMethod(
  method: string,
  locale: AdminLocale
): Promise<string> {
  if (!method) return "";
  const idx = await getIndex();
  if (locale === "ar") {
    // Try the en→ar path first (donor submitted the English label)
    const match = idx.byEn.get(method);
    if (match) return match.ar;
    // Already in Arabic (or unknown) — return as-is
    return method;
  }
  // English
  const match = idx.byAr.get(method);
  if (match) return match.en;
  // Already in English (or unknown) — return as-is
  return method;
}

/**
 * Sync version for use in render paths where we can't await (e.g.
 * a memoized formatter). Returns the cached translation if the
 * index is already warm; falls back to the raw label if the
 * index isn't loaded yet (the first render after server start).
 * The async `translateProofMethod` is preferred — use this only
 * for the rare render path that can't suspend on a promise.
 */
export function translateProofMethodSync(
  method: string,
  locale: AdminLocale
): string {
  if (!method) return "";
  if (!_index) return method; // index not warm yet — return raw
  if (locale === "ar") {
    const match = _index.byEn.get(method);
    return match ? match.ar : method;
  }
  const match = _index.byAr.get(method);
  return match ? match.en : method;
}

/**
 * Clear the in-memory cache. Called when the admin edits a
 * donation account (create/update/delete) so the next proof
 * render reads the fresh labels.
 */
export function invalidateMethodCache(): void {
  _index = null;
  _indexPromise = null;
}
