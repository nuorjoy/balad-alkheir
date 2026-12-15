import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  requireSuperAdmin,
  invalidateIpWhitelistCache,
} from "@/lib/auth";
import { methodNotAllowed, serverError, badRequest } from "@/lib/security";
import { z } from "zod";

// ============================================================
// IP Whitelist — single-item route
// ------------------------------------------------------------
// PUT    toggle `isActive` and/or update `label` (no full re-POST)
// DELETE remove the entry entirely
//
// All mutations are audit-logged AND invalidate the in-memory
// enforcement cache so the change is effective on the next request.
// ============================================================

const updateSchema = z.object({
  label: z.string().max(100).optional().or(z.literal("")),
  isActive: z.boolean().optional(),
});

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { admin, response } = await requireSuperAdmin(req);
    if (response) return response;
    const { id } = await params;

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return badRequest("Invalid body");
    }

    const result = updateSchema.safeParse(body);
    if (!result.success) {
      return badRequest("Invalid data");
    }

    const data: Record<string, unknown> = {};
    if (result.data.label !== undefined) data.label = result.data.label || null;
    if (result.data.isActive !== undefined) data.isActive = result.data.isActive;

    const existing = await db.ipWhitelist.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const item = await db.ipWhitelist.update({ where: { id }, data });

    invalidateIpWhitelistCache();

    // Audit log — describe what actually changed.
    const changes: string[] = [];
    if (result.data.isActive !== undefined && result.data.isActive !== existing.isActive) {
      changes.push(result.data.isActive ? "تفعيل" : "تعطيل");
    }
    if (result.data.label !== undefined && (result.data.label || null) !== existing.label) {
      changes.push("تحديث الوصف");
    }
    const summary = changes.length
      ? `${changes.join(" + ")} — IP: ${existing.ipAddress}`
      : `تحديث IP: ${existing.ipAddress}`;
    await db.activityLog
      .create({
        data: {
          action: "UPDATE",
          entity: "IpWhitelist",
          entityId: id,
          entityName: existing.ipAddress,
          summary,
          adminId: admin.id,
        },
      })
      .catch(() => {});

    return NextResponse.json({ success: true, item });
  } catch {
    return serverError();
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { admin, response } = await requireSuperAdmin(req);
    if (response) return response;
    const { id } = await params;
    const item = await db.ipWhitelist.findUnique({ where: { id } });
    if (!item) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    await db.ipWhitelist.delete({ where: { id } });

    invalidateIpWhitelistCache();

    await db.activityLog
      .create({
        data: {
          action: "DELETE",
          entity: "IpWhitelist",
          entityId: id,
          entityName: item.ipAddress,
          summary: `حذف IP من القائمة البيضاء: ${item.ipAddress}`,
          adminId: admin.id,
        },
      })
      .catch(() => {});
    return NextResponse.json({ success: true });
  } catch {
    return serverError();
  }
}

export async function GET() {
  return methodNotAllowed("PUT, DELETE");
}
