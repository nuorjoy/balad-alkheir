import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  methodNotAllowed,
  serverError,
  getClientIP,
  checkRateLimit,
} from "@/lib/security";

// ============================================================
// Public Site Sections API — read-only content map used by the
// website to render admin-editable section content.
//
// Returns visible, non-deleted sections keyed by slug PLUS the list
// of sections the admin explicitly HIDDEN:
//   { sections: { [slug]: { title, content } }, hidden: ["faq", ...] }
// where `title`/`content` are already localized (Arabic or
// English) according to the `?lang=` query parameter
// (default: Arabic — the site's primary language).
//
// The `hidden` array powers the admin Hide/Show feature: site
// sections return null when their slug is hidden, so toggling
// visibility in the control panel adds/removes the section from
// the live website (no deploy, no code edit).
//
// Design notes:
//  - 60s in-memory cache (same pattern as /api/settings) so the
//    map isn't re-queried on every page load.
//  - Rate limited (100 req/min/IP) — same guard as /api/settings.
//  - The response is intentionally minimal: no ids, no admin
//    metadata, nothing sensitive.
// ============================================================

interface PublicSection {
  title: string;
  content: string;
}

const CACHE_TTL = 60_000;
type Lang = "ar" | "en";

interface SectionsPayload {
  data: Record<string, PublicSection>;
  hidden: string[];
  expiresAt: number;
}

// Per-language caches (the hidden list is shared — it is
// locale-independent — but is stored with each cache entry).
const caches = new Map<Lang, SectionsPayload | null>([
  ["ar", null],
  ["en", null],
]);

// Rate limiting (100 req/min per IP) — now on the SHARED bounded engine
// (rate-limit-store) instead of a hand-rolled unbounded Map, matching
// /api/settings and every other public route. Key is namespaced so this
// route's budget can never collide with another route's bucket.
const SITE_SECTIONS_RATE = { windowMs: 60_000, max: 100 };
function checkRate(ip: string): boolean {
  return checkRateLimit(`public:site-sections:${ip}`, SITE_SECTIONS_RATE).allowed;
}

async function loadSections(lang: Lang): Promise<{
  sections: Record<string, PublicSection>;
  hidden: string[];
}> {
  // One query for everything: visible AND hidden (non-deleted) rows.
  const rows = await db.section.findMany({
    where: { isDeleted: false },
    select: {
      slug: true,
      isVisible: true,
      titleAr: true,
      titleEn: true,
      contentAr: true,
      contentEn: true,
    },
    orderBy: { sortOrder: "asc" },
  });

  const sections: Record<string, PublicSection> = {};
  const hidden: string[] = [];
  for (const row of rows) {
    if (row.isVisible) {
      sections[row.slug] = {
        title: lang === "en" ? row.titleEn || row.titleAr : row.titleAr || row.titleEn,
        // English falls back to Arabic when no translation was provided,
        // Arabic falls back to English (never an empty string).
        content:
          lang === "en"
            ? row.contentEn || row.contentAr || ""
            : row.contentAr || row.contentEn || "",
      };
    } else {
      hidden.push(row.slug);
    }
  }
  return { sections, hidden };
}

export async function GET(req: NextRequest) {
  try {
    // SECURITY FIX (rate-limit bypass): the raw X-Forwarded-For first
    // entry is CLIENT-CONTROLLED on requests that bypass the gateway —
    // rotating it let anyone evade this limiter. Use the hardened
    // getClientIP() (single-entry XFF only + validation), matching the
    // policy documented in lib/security.ts and used everywhere else.
    const ip = getClientIP(req);
    if (!checkRate(ip)) {
      return NextResponse.json(
        { error: "Too many requests" },
        { status: 429, headers: { "Retry-After": "60" } }
      );
    }

    const { searchParams } = new URL(req.url);
    const langParam = searchParams.get("lang");
    const lang: Lang = langParam === "en" ? "en" : "ar";

    // Cache hit?
    const cached = caches.get(lang);
    if (cached && cached.expiresAt > Date.now()) {
      return NextResponse.json(
        { sections: cached.data, hidden: cached.hidden },
        {
          headers: {
            "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120",
          },
        }
      );
    }

    const { sections, hidden } = await loadSections(lang);
    caches.set(lang, { data: sections, hidden, expiresAt: Date.now() + CACHE_TTL });

    return NextResponse.json(
      { sections, hidden },
      {
        headers: {
          "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120",
        },
      }
    );
  } catch {
    return serverError();
  }
}

export async function POST() {
  return methodNotAllowed("GET");
}

export async function PUT() {
  return methodNotAllowed("GET");
}

export async function DELETE() {
  return methodNotAllowed("GET");
}
