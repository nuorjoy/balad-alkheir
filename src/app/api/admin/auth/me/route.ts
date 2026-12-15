import { NextRequest, NextResponse } from "next/server";
import { getAdminFromRequest } from "@/lib/auth";
import { methodNotAllowed } from "@/lib/security";
import { getUnreadCount } from "@/lib/services/notification-service";
import { db } from "@/lib/db";

// ============================================================
// /api/admin/auth/me
// GET — return the currently authenticated admin + their
//       effective permission set + role names. Used by the
//       admin shell to decide which nav items / actions to show.
//
// Returns 200 with `{ admin: null }` when unauthenticated (no
// 401 — the admin UI uses this to silently redirect to /login).
//
// ROUND 28: `roleDetails` (bilingual role records ordered by the
// role's sortOrder) joins the payload so the topbar user chip can
// render the CORRECT localized role/job-title per admin instead
// of a legacy `role` string that was never sent (every admin fell
// back to the generic "Editor" label).
//
// ROUND 32: `pinMustChange` joins the payload (pinChangedAt ===
// null). The client PIN dialog uses it to render a guidance state
// ("change your default PIN first") INSTEAD of letting the admin
// type the default PIN and hit a confusing post-submit 403 — the
// same pre-flight philosophy as the PASSWORD_MUST_CHANGE rotation.
// ============================================================

export async function GET(req: NextRequest) {
  const admin = await getAdminFromRequest(req);
  if (!admin) {
    return NextResponse.json({ admin: null }, { status: 200 });
  }

  const unreadCount = await getUnreadCount(admin.id);

  // Default-PIN pre-flight flag (targeted 1-column query — only the
  // PIN dialog reads it, and only while the dialog is open).
  const pinRow = await db.admin.findUnique({
    where: { id: admin.id },
    select: { pinChangedAt: true },
  });

  // Bilingual role records (ascending sortOrder = highest rank
  // first) — the topbar renders the first one as the role badge
  // and the job title (Admin.title/titleEn) as the primary line.
  const roleDetails = await db.adminRoleAssignment.findMany({
    where: { adminId: admin.id, role: { isActive: true } },
    select: {
      role: {
        select: { name: true, nameAr: true, nameEn: true, sortOrder: true },
      },
    },
    orderBy: { role: { sortOrder: "asc" } },
  }).then((rows) =>
    rows.map((r) => ({
      name: r.role.name,
      nameAr: r.role.nameAr,
      nameEn: r.role.nameEn,
    }))
  );

  return NextResponse.json({
    admin: {
      id: admin.id,
      username: admin.username,
      nameAr: admin.nameAr,
      nameEn: admin.nameEn,
      title: admin.title,
      titleEn: admin.titleEn,
      address: admin.address,
      dateOfBirth: admin.dateOfBirth,
      gender: admin.gender,
      phone: admin.phone,
      email: admin.email,
      photo: admin.photo,
      isActive: admin.isActive,
      sessionId: admin.sessionId,
      roles: admin.roles,
      roleDetails,
      permissions: admin.permissions,
      unreadNotifications: unreadCount,
      pinMustChange: pinRow ? pinRow.pinChangedAt === null : true,
    },
  });
}

export async function POST() {
  return methodNotAllowed("GET");
}
