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
// Public Program Activity Images API — list all
// ------------------------------------------------------------
// Public, no auth. Returns all activity images for all programs.
// Used by the public program pages to overlay custom images on
// top of the activity cards.
//
// Response: { items: [{ id, programSlug, activityIdx, imageUrl }] }
// ============================================================

export async function GET(req: NextRequest) {
  try {
    const ip = getClientIP(req);
    const rateLimit = checkRateLimit(`public:programs:${ip}`, { windowMs: 60_000, max: 60 });
    if (!rateLimit.allowed) {
      return rateLimitResponse(60);
    }

    const items = await db.programActivityImage.findMany({
      orderBy: [
        { programSlug: "asc" },
        { activityIdx: "asc" },
      ],
      select: {
        id: true,
        programSlug: true,
        activityIdx: true,
        imageUrl: true,
      },
    });

    return NextResponse.json({ items });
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
