import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePinVerified } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import {
  methodNotAllowed,
  badRequest,
  serverError,
  getClientIP,
  logSecurity,
} from "@/lib/security";
import { withAdminAuth } from "@/lib/admin/api";
import { deleteUploadedFile, isManagedUpload } from "@/lib/file-cleanup";
import { z } from "zod";

// ============================================================
// Donation Proofs [id] API — review + delete
// ------------------------------------------------------------
// GET    — single proof (marks PENDING → REVIEWED, the "opened /
//          in review" state, atomic with its audit entry)
// PATCH  — set status (PENDING/REVIEWED/CONFIRMED/REJECTED/CANCELLED)
//          and/or the internal admin note. Non-destructive: requires
//          donations.update only. CANCELLED is the terminal voided
//          state (no return to pending — only deletion remains).
// DELETE — hard delete + receipt-image cleanup. Destructive:
//          requires BOTH donations.delete permission AND a valid
//          PIN token (X-PIN-Token header) — the same guard the
//          other destructive endpoints use.
// Every mutation writes its audit trail in the same transaction.
//
// ARCHITECTURE (round 7): GET + PATCH are wrapped with
// `withAdminAuth` — auth, CSRF, rate gates, method allowlist,
// Zod body validation and opaque top-level error containment are
// all provided by the shared middleware (src/lib/admin/api.ts);
// the handlers below contain ONLY business logic. DELETE keeps
// its bespoke PIN-verified path (PIN + permission + audit).
// ============================================================

const patchSchema = z.object({
  status: z
    .enum(["PENDING", "REVIEWED", "CONFIRMED", "REJECTED", "CANCELLED"])
    .optional(),
  adminNote: z.string().trim().max(1000).optional(),
});

const STATUS_SUMMARIES: Record<string, string> = {
  PENDING: "إرجاع إثبات التبرع إلى قيد الانتظار",
  REVIEWED: "وضع إثبات التبرع قيد المراجعة",
  CONFIRMED: "تأكيد إثبات تبرع",
  REJECTED: "رفض إثبات تبرع",
  CANCELLED: "إلغاء إثبات تبرع",
};

export const GET = withAdminAuth<{ id: string }>(
  async (req, { admin, params }) => {
    const { id } = await params;

    const item = await db.donationProof.findUnique({ where: { id } });
    if (!item || item.isDeleted) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    // Opening a PENDING proof moves it to REVIEWED (in-review) —
    // atomic with the audit entry.
    if (item.status === "PENDING") {
      const updated = await db.$transaction(async (tx) => {
        const row = await tx.donationProof.update({
          where: { id },
          data: {
            status: "REVIEWED",
            reviewedBy: admin.id,
            reviewedAt: new Date(),
          },
        });
        await tx.activityLog.create({
          data: {
            action: "UPDATE",
            entity: "DonationProof",
            entityId: id,
            entityName: item.donorName,
            summary: `بدء مراجعة إثبات تبرع من: ${item.donorName}`,
            adminId: admin.id,
            ipAddress: getClientIP(req),
            userAgent: req.headers.get("user-agent") ?? null,
          },
        });
        return row;
      });
      return NextResponse.json({ item: updated });
    }

    return NextResponse.json({ item });
  },
  { methods: ["GET"], permission: "donations.read" }
);

export const PATCH = withAdminAuth<{ id: string }>(
  async (req, { admin, params, body }) => {
    const { id } = await params;
    const { status, adminNote } = body as z.infer<typeof patchSchema>;
    if (status === undefined && adminNote === undefined) {
      return badRequest("Nothing to update");
    }

    const existing = await db.donationProof.findUnique({ where: { id } });
    if (!existing || existing.isDeleted) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const data: Record<string, unknown> = {};
    if (status !== undefined) {
      // CANCELLED is terminal — a voided proof can not be returned
      // to pending afterwards (delete is the only remaining action).
      data.status = status;
      // Any explicit decision/undo stamps the reviewer + time.
      data.reviewedBy = admin.id;
      data.reviewedAt = new Date();
    }
    if (adminNote !== undefined) {
      data.adminNote = adminNote || null;
    }

    const item = await db.$transaction(async (tx) => {
      const row = await tx.donationProof.update({ where: { id }, data });
      await tx.activityLog.create({
        data: {
          action: "UPDATE",
          entity: "DonationProof",
          entityId: id,
          entityName: existing.donorName,
          summary: status
            ? `${STATUS_SUMMARIES[status]} — من: ${existing.donorName}`
            : `تحديث ملاحظة مراجعة إثبات تبرع (${existing.donorName})`,
          adminId: admin.id,
          ipAddress: getClientIP(req),
          userAgent: req.headers.get("user-agent") ?? null,
          metadata: JSON.stringify({ status: status ?? existing.status }),
        },
      });
      return row;
    });

    return NextResponse.json({ item });
  },
  { methods: ["PATCH"], permission: "donations.update", bodySchema: patchSchema }
);

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // Destructive: permission + re-verified PIN (same guard as the
    // other delete endpoints).
    // SECURITY FIX (RBAC gap): the comment promised BOTH
    // `donations.delete` permission AND a PIN token, but the code
    // checked only the PIN — any authenticated admin with ANY role
    // could permanently erase donor proofs (PII) via a direct API
    // call. The permission check is now enforced BEFORE the PIN.
    const { admin, response } = await requirePinVerified(req);
    if (response) return response;
    const allowed = await hasPermission(admin!.id, "donations.delete");
    if (!allowed) {
      // Security event: PIN was valid but the role lacks the delete
      // permission — RBAC boundary hit on a destructive endpoint.
      logSecurity("AUTHZ_DENIED", {
        path: req.nextUrl?.pathname,
        method: req.method,
        permission: "donations.delete",
        adminId: admin!.id,
      });
      return NextResponse.json(
        { error: "You do not have permission to delete donation proofs" },
        { status: 403 }
      );
    }
    const { id } = await params;

    const existing = await db.donationProof.findUnique({ where: { id } });
    if (!existing || existing.isDeleted) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    // Hard delete (the receipt screenshot is unreferenced after
    // this) — proofs do NOT go through the trash system because
    // they carry personal donor data (GDPR-style erasure).
    await db.$transaction(async (tx) => {
      await tx.donationProof.delete({ where: { id } });
      await tx.activityLog.create({
        data: {
          action: "DELETE",
          entity: "DonationProof",
          entityId: id,
          entityName: existing.donorName,
          summary: `حذف إثبات تبرع من: ${existing.donorName}`,
          adminId: admin!.id,
          ipAddress: getClientIP(req),
          userAgent: req.headers.get("user-agent") ?? null,
          beforeData: JSON.stringify({
            donorName: existing.donorName,
            method: existing.method,
            amount: existing.amount,
            status: existing.status,
          }),
        },
      });
    });

    // Best-effort cleanup of the receipt image + its FileUpload
    // row (inside public/uploads only — path-safe).
    let removedImage = false;
    if (existing.imageUrl && isManagedUpload(existing.imageUrl)) {
      removedImage = await deleteUploadedFile(existing.imageUrl);
    }

    return NextResponse.json({ success: true, removedImage });
  } catch {
    return serverError();
  }
}

export async function PUT() {
  return methodNotAllowed("GET, PATCH, DELETE");
}

export async function POST() {
  return methodNotAllowed("GET, PATCH, DELETE");
}
