import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  methodNotAllowed,
  serverError,
  checkRateLimit,
  getClientIP,
  rateLimitResponse,
} from "@/lib/security";

// ============================================================
// Public Program Section API — single section by slug
// ------------------------------------------------------------
// Returns the program's Section row (headerImage + content) by slug.
// Public endpoint, no auth required. Used by the public program
// pages to override the hardcoded heroImage when an admin has set
// a custom header image.
//
// Returns: { item: { slug, titleAr, titleEn, contentAr, contentEn,
//   headerImage, isVisible } | null }
// If the section doesn't exist, isVisible=false, or headerImage is
// null, the program page falls back to its hardcoded heroImage.
// ============================================================

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  try {
    const ip = getClientIP(req);
    const rateLimit = checkRateLimit(`public:programs:${ip}`, { windowMs: 60_000, max: 60 });
    if (!rateLimit.allowed) {
      return rateLimitResponse(60);
    }

    const { slug } = await params;
    if (!slug || slug.length > 200) {
      return NextResponse.json({ item: null }, { status: 200 });
    }

    const item = await db.section.findUnique({
      where: { slug },
      select: {
        slug: true,
        titleAr: true,
        titleEn: true,
        contentAr: true,
        contentEn: true,
        headerImage: true,
        isVisible: true,
      },
    });

    // Return null if not found, deleted, or hidden — the program page
    // will fall back to the hardcoded heroImage.
    if (!item || !item.isVisible) {
      return NextResponse.json({ item: null });
    }

    return NextResponse.json({ item });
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
