import { NextResponse } from "next/server";
import { db } from "@/lib/db";

// ============================================================
// Health check endpoint
// ------------------------------------------------------------
// GET /api/health
//   No auth. Used by load balancers / uptime monitors.
//
// Response (200):
//   { status: "ok", timestamp, db: "ok", uptime }
// Response (503 when DB unreachable):
//   { status: "error", timestamp, db: "error", uptime }
//
// Notes:
//   - `db.admin.count()` is the cheapest probe that touches the DB
//     (it's a SELECT COUNT(*) on an indexed table).
//   - Lives at /api/health (NOT /api/admin/health) so middleware's
//     admin-auth gate never runs against it.
//   - `uptime` is process uptime in seconds (process.uptime()).
// ============================================================

export async function GET() {
  const timestamp = new Date().toISOString();
  const uptime = Math.round(process.uptime());

  try {
    // Cheapest DB probe — a COUNT on an indexed table.
    await db.admin.count();
    return NextResponse.json({
      status: "ok",
      timestamp,
      db: "ok",
      uptime,
    });
  } catch {
    return NextResponse.json(
      {
        status: "error",
        timestamp,
        db: "error",
        uptime,
      },
      { status: 503 }
    );
  }
}
