import { NextRequest, NextResponse } from "next/server";
import { requireSuperAdmin } from "@/lib/auth";
import { methodNotAllowed, serverError, badRequest } from "@/lib/security";
import { runRetentionCleanup, getRetentionStats } from "@/lib/services/retention";
import { logActivity } from "@/lib/services/audit";

// ============================================================
// ActivityLog Retention API
// ------------------------------------------------------------
// GET  — returns the current retention stats (counts + policy).
//        Requires system_admin (the stats reveal operational data).
//
// POST — runs the retention cleanup NOW (anonymize + hard-delete).
//        Requires system_admin. Returns the cleanup result.
//        This is a manual trigger — the cleanup should also run on a
//        schedule (cron / startup hook) in production.
// ============================================================

export async function GET(req: NextRequest) {
  try {
    const { response } = await requireSuperAdmin(req);
    if (response) return response;

    const stats = await getRetentionStats();
    return NextResponse.json(stats);
  } catch {
    return serverError();
  }
}

export async function POST(req: NextRequest) {
  try {
    const { admin, response } = await requireSuperAdmin(req);
    if (response) return response;

    const result = await runRetentionCleanup();

    // Audit-log the manual trigger (without PII — the retention module
    // already logged its own summary, this is the "who triggered it" entry).
    await logActivity({
      action: "UPDATE",
      entity: "AuditMaintenance",
      summary: `Manual retention cleanup by ${admin.nameAr}: ${result.anonymized} anonymized, ${result.hardDeleted} hard-deleted`,
      adminId: admin.id,
      metadata: {
        type: "manual_retention_trigger",
        anonymized: result.anonymized,
        hardDeleted: result.hardDeleted,
        errors: result.errors,
      },
    });

    return NextResponse.json({ success: true, result });
  } catch {
    return serverError();
  }
}

export async function PUT() {
  return methodNotAllowed("GET, POST");
}

export async function DELETE() {
  return badRequest("Use POST to run the cleanup");
}
