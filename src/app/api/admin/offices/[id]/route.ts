import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePinVerified } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import {
  methodNotAllowed,
  serverError,
  getClientIP,
  logSecurity,
} from "@/lib/security";
import { withAdminAuth } from "@/lib/admin/api";
import { z } from "zod";
import { invalidateOfficesCache } from "@/lib/offices-cache";

// ============================================================
// Admin Offices API — PATCH (update) / PUT (restore) / DELETE
// ------------------------------------------------------------
// ARCHITECTURE (round 7): PATCH + PUT are wrapped with
// `withAdminAuth` — auth, CSRF, rate gates, method allowlist,
// Zod body validation and opaque top-level error containment are
// all provided by the shared middleware (src/lib/admin/api.ts);
// the handlers below contain ONLY business logic. DELETE keeps
// its bespoke PIN-verified path (PIN + permission + audit).
// ------------------------------------------------------------
// PATCH: partial update; setting isHeadquarters=true atomically
// demotes the current HQ (transaction) — the HQ invariant can
// never be violated, even under concurrent edits.
// PUT: restore from trash (isDeleted → false).
// DELETE: hard delete, PIN-guarded (same guard as the other
// destructive endpoints; an office row carries no donor data so
// a hard delete is safe — the trash view offers restore instead
// of immediate erasure).
// Every mutation evicts the shared public /api/offices cache.
// ============================================================

const patchSchema = z.object({
  label: z.string().trim().max(80).optional().or(z.literal("")),
  labelEn: z.string().trim().max(80).optional().or(z.literal("")),
  state: z.string().trim().min(2, "State too short").max(80).optional(),
  stateEn: z.string().trim().max(80).optional().or(z.literal("")),
  locality: z.string().trim().max(80).optional().or(z.literal("")),
  localityEn: z.string().trim().max(80).optional().or(z.literal("")),
  isHeadquarters: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(999).optional(),
  isActive: z.boolean().optional(),
});

function officeName(o: { state: string; locality: string | null }): string {
  return `${o.state}${o.locality ? ` - ${o.locality}` : ""}`;
}

// PATCH — update an office
export const PATCH = withAdminAuth<{ id: string }>(
  async (req, { admin, params, body }) => {
    const { id } = await params;
    const data = body as z.infer<typeof patchSchema>;

    const existing = await db.office.findUnique({ where: { id } });
    if (!existing || existing.isDeleted) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const office = await db.$transaction(async (tx) => {
      // HQ invariant: promoting this office demotes any other.
      if (data.isHeadquarters === true) {
        await tx.office.updateMany({
          where: { isHeadquarters: true, isDeleted: false, id: { not: id } },
          data: { isHeadquarters: false },
        });
      }
      return tx.office.update({
        where: { id },
        data: {
          ...(data.label !== undefined ? { label: data.label || null } : {}),
          ...(data.labelEn !== undefined ? { labelEn: data.labelEn || null } : {}),
          ...(data.state !== undefined ? { state: data.state } : {}),
          ...(data.stateEn !== undefined ? { stateEn: data.stateEn || null } : {}),
          ...(data.locality !== undefined ? { locality: data.locality || null } : {}),
          ...(data.localityEn !== undefined
            ? { localityEn: data.localityEn || null }
            : {}),
          ...(data.isHeadquarters !== undefined
            ? { isHeadquarters: data.isHeadquarters }
            : {}),
          ...(data.sortOrder !== undefined ? { sortOrder: data.sortOrder } : {}),
          ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
        },
      });
    });

    await db.activityLog.create({
      data: {
        action: "UPDATE",
        entity: "Office",
        entityId: id,
        entityName: officeName(office),
        summary: `تعديل مكتب: ${officeName(office)}${data.isHeadquarters === true ? " (مقر رئيسي)" : ""}`,
        adminId: admin.id,
        ipAddress: getClientIP(req),
        userAgent: req.headers.get("user-agent") ?? null,
        beforeData: JSON.stringify({
          state: existing.state,
          locality: existing.locality,
          isHeadquarters: existing.isHeadquarters,
          isActive: existing.isActive,
        }),
      },
    });

    invalidateOfficesCache();
    return NextResponse.json({ success: true, office });
  },
  { methods: ["PATCH"], permission: "sections.update", bodySchema: patchSchema }
);

// PUT — restore a soft-deleted office from trash
export const PUT = withAdminAuth<{ id: string }>(
  async (req, { admin, params }) => {
    const { id } = await params;

    const existing = await db.office.findUnique({ where: { id } });
    if (!existing || !existing.isDeleted) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const office = await db.office.update({
      where: { id },
      data: { isDeleted: false, deletedAt: null },
    });

    await db.activityLog.create({
      data: {
        action: "RESTORE",
        entity: "Office",
        entityId: id,
        entityName: officeName(office),
        summary: `استرجاع مكتب من سلة المحذوفات: ${officeName(office)}`,
        adminId: admin.id,
        ipAddress: getClientIP(req),
        userAgent: req.headers.get("user-agent") ?? null,
      },
    });

    invalidateOfficesCache();
    return NextResponse.json({ success: true, office });
  },
  { methods: ["PUT"], permission: "sections.update" }
);

// DELETE — soft delete (trash) by default; ?hard=true purges (PIN)
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // Destructive: permission + re-verified PIN (same guard as the
    // other delete endpoints).
    // SECURITY FIX (RBAC gap): DELETE previously relied on the PIN
    // guard alone — any authenticated admin with ANY role could
    // permanently purge offices via a direct API call. The
    // `sections.delete` permission is now enforced as well.
    const { admin, response } = await requirePinVerified(req);
    if (response) return response;
    const allowed = await hasPermission(admin!.id, "sections.delete");
    if (!allowed) {
      // Security event: PIN was valid but the role lacks the delete
      // permission — RBAC boundary hit on a destructive endpoint.
      logSecurity("AUTHZ_DENIED", {
        path: req.nextUrl?.pathname,
        method: req.method,
        permission: "sections.delete",
        adminId: admin!.id,
      });
      return NextResponse.json(
        { error: "You do not have permission to delete offices" },
        { status: 403 }
      );
    }
    const { id } = await params;
    const { searchParams } = new URL(req.url);
    const hard = searchParams.get("hard") === "true";

    const existing = await db.office.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    await db.$transaction(async (tx) => {
      if (hard) {
        await tx.office.delete({ where: { id } });
      } else {
        await tx.office.update({
          where: { id },
          data: { isDeleted: true, deletedAt: new Date(), isHeadquarters: false },
        });
      }
      await tx.activityLog.create({
        data: {
          action: "DELETE",
          entity: "Office",
          entityId: id,
          entityName: officeName(existing),
          summary: hard
            ? `حذف مكتب نهائياً: ${officeName(existing)}`
            : `نقل مكتب إلى سلة المحذوفات: ${officeName(existing)}`,
          adminId: admin!.id,
          ipAddress: getClientIP(req),
          userAgent: req.headers.get("user-agent") ?? null,
          beforeData: JSON.stringify({
            state: existing.state,
            locality: existing.locality,
            isHeadquarters: existing.isHeadquarters,
          }),
        },
      });
    });

    invalidateOfficesCache();
    return NextResponse.json({ success: true, hard });
  } catch {
    return serverError();
  }
}

export async function POST() {
  return methodNotAllowed("PATCH, PUT, DELETE");
}
