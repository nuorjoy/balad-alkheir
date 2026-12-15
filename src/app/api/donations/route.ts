import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  methodNotAllowed,
  serverError,
  checkRateLimit,
  rateLimitResponse,
  getClientIP,
  sanitizeUrl, sanitizeMediaUrl,
} from "@/lib/security";
import { normalizeDonationColor } from "@/lib/donation-colors";
import {
  getDonationsCache,
  setDonationsCache,
  donationsCacheResponse,
} from "@/lib/donations-cache";

// ============================================================
// Public Donations API — returns active donation accounts.
// No authentication required.
// SECURITY: rate limited (60 req/min/IP) — this endpoint returns
// financial identifiers (IBANs, wallet numbers) and must not be
// farmable by scrapers or used as a cheap DB-hammering vector.
// A 60-second in-memory cache collapses bursts — the cache lives
// in lib/donations-cache.ts so ADMIN writes invalidate it in the
// same request (new bank/wallet names appear on the donate page
// and inside the proof form on the very next visit, no 60s wait).
// ============================================================

const RATE_MAX = 60; // requests per minute per IP

export async function GET(req: NextRequest) {
  try {
    // ---- Rate limit ----
    const ip = getClientIP(req);
    const { allowed } = checkRateLimit(`public:donations:${ip}`, {
      windowMs: 60_000,
      max: RATE_MAX,
    });
    if (!allowed) return rateLimitResponse(60);

    // ---- Shared short-lived cache (admin writes evict it) ----
    const cached = getDonationsCache();
    if (cached) return donationsCacheResponse(cached);

    const rows = await db.donationAccount.findMany({
      where: {
        isActive: true,
        isDeleted: false,
      },
      orderBy: { sortOrder: "asc" },
      select: {
        id: true,
        type: true,
        bankName: true,
        // English mirror fields — REQUIRED for locale-aware rendering in
        // the donate page. Without them the page falls back to the
        // Arabic names for English users (translation bug fixed).
        bankNameEn: true,
        walletName: true,
        walletNameEn: true,
        accountName: true,
        accountNameEn: true,
        accountNumber: true,
        iban: true,
        phoneNumber: true,
        onlineProvider: true,
        onlineUrl: true,
        iconColor: true,
        logo: true,
      },
    });

    // Normalize iconColor: legacy tokens / empty values become the
    // per-type brand hex so the client NEVER receives an invalid CSS
    // color (the old "INVALID_COLOR" bug).
    const items = rows.map((row) => ({
      ...row,
      iconColor: normalizeDonationColor(row.iconColor, row.type),
      // SECURITY FIX (stored XSS — read layer): href/src values are
      // re-sanitized before leaving the API, protecting against
      // legacy rows and direct DB edits.
      onlineUrl: sanitizeUrl(row.onlineUrl || "") || null,
      logo: sanitizeMediaUrl(row.logo || "") || null,
    }));

    const body = JSON.stringify({ items });
    setDonationsCache(body);

    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        // Public caching is safe: the payload contains only the
        // ACTIVE, public donation accounts (no PII).
        "Cache-Control": "public, max-age=60, stale-while-revalidate=15",
        "X-Cache": "MISS",
      },
    });
  } catch {
    return serverError();
  }
}

export async function POST() {
  return methodNotAllowed("GET");
}
