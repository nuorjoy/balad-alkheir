import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAdminFromRequest, hashPassword, requirePinVerified,
  blockDefaultPasswordAdmin,
} from "@/lib/auth";
import { revokeAllOtherSessions } from "@/lib/services/auth-service";
import {
  methodNotAllowed,
  badRequest,
  serverError,
  getClientIP,
  csrfCheck,
} from "@/lib/security";
import { z } from "zod";
import { logActivity } from "@/lib/services/audit";
import { hasPermission, isSystemAdmin } from "@/lib/rbac";
import { unlink } from "fs/promises";
import { resolve, sep } from "path";

// ============================================================
// Admin [id] API — single + update + delete (no passwordHash)
// ------------------------------------------------------------
// RBAC notes:
//   - GET requires `admins.read`.
//   - PUT (update) requires `admins.update`.
//   - DELETE (soft / hard) requires `admins.delete`.
//   - Hard delete (already-inactive admin) additionally requires
//     the `system_admin` role — the most destructive op in the system.
// ============================================================

const adminSelect = {
  id: true,
  nameAr: true,
  nameEn: true,
  title: true,
  titleEn: true,
  address: true,
  addressEn: true,
  dateOfBirth: true,
  gender: true,
  phone: true,
  email: true,
  photo: true,
  isActive: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
};

const updateSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, "Username must be at least 3 characters")
    .max(50, "Username too long")
    .regex(/^[a-zA-Z0-9_.-]+$/, "Username can only contain letters, numbers, dots, hyphens, and underscores")
    .optional(),
  nameAr: z.string().trim().min(2).max(100).optional(),
  nameEn: z.string().trim().min(2).max(100).optional(),
  title: z.string().trim().min(2).max(200).optional(),
  // Bilingual job title — when provided, the English title must be valid
  titleEn: z
    .string()
    .trim()
    .min(2, "English job title required")
    .max(200)
    .optional()
    .or(z.literal("")),
  // Extended profile fields
  // Bilingual residence address — Arabic + English mirror (both
  // optional; the form offers ready-made Sudan state presets).
  address: z.string().trim().max(300).optional().or(z.literal("")),
  addressEn: z.string().trim().max(300).optional().or(z.literal("")),
  dateOfBirth: z
    .string()
    .trim()
    .optional()
    .or(z.literal(""))
    .refine((v) => !v || !Number.isNaN(new Date(v).getTime()), {
      message: "Invalid date of birth",
    })
    .refine((v) => !v || new Date(v).getTime() <= Date.now(), {
      message: "Date of birth cannot be in the future",
    })
    .refine(
      (v) => !v || new Date(v).getTime() >= new Date("1900-01-01").getTime(),
      { message: "Date of birth is out of range" }
    ),
  gender: z.enum(["MALE", "FEMALE"]).optional(),
  phone: z.string().trim().min(4).max(30).optional(),
  email: z.string().trim().toLowerCase().email("Invalid email").optional(),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(200)
    .optional(),
  // SECURITY (C3): photo must be a site-relative path under /uploads/ or
  // /images/ — blocks path-traversal payloads ("../", absolute FS paths,
  // data:/file: URLs) from ever reaching the unlink() below. The char
  // class alone still admits ".." segments, so a refine() rejects them.
  photo: z
    .string()
    .trim()
    .max(500)
    .regex(
      /^\/(uploads|images)\/[A-Za-z0-9._\-\/]+$/,
      "Invalid image path"
    )
    .refine(
      (p) => p.split("/").every((seg) => seg !== ".." && seg !== "."),
      "Invalid image path"
    )
    .optional()
    .or(z.literal("")),
  action: z
    .enum(["update", "delete", "restore", "activate", "deactivate"])
    .optional(),
});

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await getAdminFromRequest(req);
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    // SECURITY (password-rotation gate): refuse while the seeded default
    // password is still in effect — mirrors the requireAdmin gate for
    // routes that authenticate via getAdminFromRequest directly.
    const defaultPwBlock = blockDefaultPasswordAdmin(admin);
    if (defaultPwBlock) return defaultPwBlock;
    const allowed = await hasPermission(admin.id, "admins.read");
    if (!allowed) {
      return NextResponse.json(
        { error: "Forbidden", code: "FORBIDDEN" },
        { status: 403 }
      );
    }
    const { id } = await params;
    const item = await db.admin.findUnique({
      where: { id },
      select: {
        ...adminSelect,
        adminRoles: {
          select: {
            role: {
              select: {
                id: true,
                name: true,
                nameAr: true,
                nameEn: true,
                isSystem: true,
                isActive: true,
              },
            },
          },
        },
      },
    });
    if (!item) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    return NextResponse.json({
      item: {
        ...item,
        roles: item.adminRoles.map((ar) => ar.role),
        adminRoles: undefined,
      },
    });
  } catch {
    return serverError();
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // SECURITY FIX (CSRF): the profile-update branch of PUT previously
    // verified auth + permission but NOT same-origin — the password
    // branch (via requirePinVerified) had it. Same-origin is now
    // verified for the WHOLE route, matching every other mutation.
    const csrf = csrfCheck(req);
    if (csrf) return csrf;

    const admin = await getAdminFromRequest(req);
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    // SECURITY (password-rotation gate): refuse while the seeded default
    // password is still in effect — mirrors the requireAdmin gate for
    // routes that authenticate via getAdminFromRequest directly.
    const defaultPwBlock = blockDefaultPasswordAdmin(admin);
    if (defaultPwBlock) return defaultPwBlock;
    const allowed = await hasPermission(admin.id, "admins.update");
    if (!allowed) {
      return NextResponse.json(
        { error: "Forbidden", code: "FORBIDDEN" },
        { status: 403 }
      );
    }
    const { id } = await params;

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return badRequest("Invalid JSON body");
    }

    const result = updateSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: "Validation failed", details: result.error.issues },
        { status: 400 }
      );
    }

    const existing = await db.admin.findUnique({
      where: { id },
      select: { id: true, nameAr: true, email: true, username: true, photo: true, isActive: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const { action, password, ...updateData } = result.data;

    // SECURITY (C2): combining a password reset with a destructive
    // lifecycle action is never legitimate — reject instead of silently
    // ignoring the password field.
    if (password && (action === "delete" || action === "deactivate")) {
      return badRequest("Password cannot be set together with this action");
    }

    // SECURITY (C2/H3): system_admin protection — a regular admin with
    // `admins.update` must not be able to reset another system_admin's
    // password, nor deactivate / "delete" their account. The actor
    // themself and other system_admins are exempt (same pattern as
    // admins/[id]/roles).
    if (password || action === "delete" || action === "deactivate") {
      if (id !== admin.id && (await isSystemAdmin(id))) {
        const actorIsSys = await isSystemAdmin(admin.id);
        if (!actorIsSys) {
          return NextResponse.json(
            {
              error:
                "Only a System Admin can perform this action on another System Admin",
              code: "FORBIDDEN",
            },
            { status: 403 }
          );
        }
      }
    }

    // SECURITY (C2/H3): destructive operations — a password reset
    // (account-takeover grade: no PIN needed to lock the victim out of
    // their own account) and action:"delete"/"deactivate" (soft
    // delete / deactivate — same destructive effect on the target)
    // — additionally require a fresh PIN confirmation (X-PIN-Token
    // issued by /verify-pin), exactly like the DELETE handler.
    // SECURITY FIX (round 23, audit M1): "deactivate" now also
    // requires the PIN guard — it sets isActive:false which is the
    // exact same effect as "delete" (soft-delete). Without this, an
    // admin with admins.update + a stolen cookie could soft-disable
    // any non-system_admin without confirming their PIN.
    if (password || action === "delete" || action === "deactivate") {
      const { response: pinResponse } = await requirePinVerified(req);
      if (pinResponse) return pinResponse;
    }

    if (action === "delete") {
      // SECURITY FIX (round 23, audit M2): re-check admins.delete
      // inside the action:"delete" branch — the route-level gate is
      // admins.update, but soft-delete is a destructive operation
      // that requires the more-privileged admins.delete permission
      // (same per-action RBAC pattern as media/[id], sections/[id],
      // blog/[id], donations/[id], albums/[id]). Without this, an
      // admin with admins.update (profile editor) but NOT
      // admins.delete could soft-delete an admin via PUT.
      const canDelete = await hasPermission(admin.id, "admins.delete");
      if (!canDelete) {
        return NextResponse.json(
          { error: "You don't have permission to delete admins" },
          { status: 403 }
        );
      }
      // Soft delete: deactivate
      const item = await db.admin.update({
        where: { id },
        data: { isActive: false },
        select: adminSelect,
      });
      await logActivity({
        action: "DELETE",
        entity: "Admin",
        entityId: id,
        entityName: item.nameAr,
        summary: `تعطيل مشرف: ${item.nameAr}`,
        adminId: admin.id,
        ipAddress: getClientIP(req),
        userAgent: req.headers.get("user-agent") ?? null,
      });
      return NextResponse.json({ success: true });
    }

    if (action === "restore" || action === "activate") {
      const item = await db.admin.update({
        where: { id },
        data: { isActive: true },
        select: adminSelect,
      });
      await logActivity({
        action: "RESTORE",
        entity: "Admin",
        entityId: id,
        entityName: item.nameAr,
        summary: `تفعيل مشرف: ${item.nameAr}`,
        adminId: admin.id,
        ipAddress: getClientIP(req),
        userAgent: req.headers.get("user-agent") ?? null,
      });
      return NextResponse.json({ success: true });
    }

    if (action === "deactivate") {
      const item = await db.admin.update({
        where: { id },
        data: { isActive: false },
        select: adminSelect,
      });
      await logActivity({
        action: "UPDATE",
        entity: "Admin",
        entityId: id,
        entityName: item.nameAr,
        summary: `تعطيل مشرف: ${item.nameAr}`,
        adminId: admin.id,
        ipAddress: getClientIP(req),
        userAgent: req.headers.get("user-agent") ?? null,
      });
      return NextResponse.json({ success: true });
    }

    // Regular update — never expose passwordHash
    const data: Record<string, unknown> = {};
    if (updateData.username !== undefined) data.username = updateData.username;
    if (updateData.nameAr !== undefined) data.nameAr = updateData.nameAr;
    if (updateData.nameEn !== undefined) data.nameEn = updateData.nameEn;
    if (updateData.title !== undefined) data.title = updateData.title;
    if (updateData.titleEn !== undefined)
      data.titleEn = updateData.titleEn || null;
    if (updateData.address !== undefined)
      data.address = updateData.address || null;
    if (updateData.addressEn !== undefined)
      data.addressEn = updateData.addressEn || null;
    if (updateData.dateOfBirth !== undefined)
      data.dateOfBirth = updateData.dateOfBirth
        ? new Date(updateData.dateOfBirth)
        : null;
    if (updateData.gender !== undefined) data.gender = updateData.gender;
    if (updateData.phone !== undefined) data.phone = updateData.phone;
    if (updateData.email !== undefined) data.email = updateData.email;
    if (updateData.photo !== undefined) data.photo = updateData.photo || null;
    if (password) {
      data.passwordHash = hashPassword(password);
    }

    // Check username uniqueness if updating username
    if (updateData.username && updateData.username !== existing.username) {
      const dupUser = await db.admin.findUnique({
        where: { username: updateData.username },
        select: { id: true },
      });
      if (dupUser && dupUser.id !== id) {
        return badRequest("Username already in use");
      }
    }

    // Check email uniqueness if updating email
    if (updateData.email && updateData.email !== existing.email) {
      const dup = await db.admin.findUnique({
        where: { email: updateData.email },
        select: { id: true },
      });
      if (dup && dup.id !== id) {
        return badRequest("Email already in use");
      }
    }

    // Delete the OLD profile photo from disk when a new one is set
    // (saves storage; the old file is no longer referenced anywhere).
    if (
      updateData.photo !== undefined &&
      updateData.photo &&
      existing.photo &&
      existing.photo !== updateData.photo
    ) {
      // Only delete files under /uploads/ (never touch /images/ defaults).
      if (existing.photo.startsWith("/uploads/")) {
        // SECURITY (C3): containment check — resolve the on-disk target and
        // refuse to unlink anything that escapes public/uploads or
        // public/images. Legacy DB rows (written before the path regex
        // above was enforced) could contain "../" sequences. NOTE: the
        // leading "/" is stripped first — path.resolve() treats an
        // absolute segment as a root reset, which would defeat the check.
        const resolved = resolve(
          process.cwd(),
          "public",
          existing.photo.replace(/^\/+/, "")
        );
        const uploadsRoot = resolve(process.cwd(), "public", "uploads");
        const imagesRoot = resolve(process.cwd(), "public", "images");
        const contained =
          resolved.startsWith(uploadsRoot + sep) ||
          resolved.startsWith(imagesRoot + sep);
        if (contained) {
          try {
            await unlink(resolved);
          } catch {
            // Non-critical — file may already be gone. Swallow + continue.
          }
        }
      }
    }

    const item = await db.admin.update({
      where: { id },
      data,
      select: adminSelect,
    });
    // SECURITY (audit M3): a password reset by another admin must revoke
    // the target's existing sessions — a stolen cookie must not survive
    // the credential rotation it was created with. (Role changes already
    // did this; the password path now matches.)
    if (password) {
      await revokeAllOtherSessions(id);
    }
    await logActivity({
      action: "UPDATE",
      entity: "Admin",
      entityId: id,
      entityName: item.nameAr,
      summary: `تعديل بيانات مشرف: ${item.nameAr}`,
      adminId: admin.id,
      ipAddress: getClientIP(req),
      userAgent: req.headers.get("user-agent") ?? null,
      beforeData: { nameAr: existing.nameAr, email: existing.email, isActive: existing.isActive },
      afterData: data,
    });

    return NextResponse.json({ success: true, item });
  } catch {
    return serverError();
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  // Soft delete by setting isActive=false; hard delete requires
  // `admins.delete` permission AND system_admin role.
  //
  // PIN GUARD: this is the most destructive op in the system, so we
  // additionally require a fresh `X-PIN-Token` (issued by /verify-pin).
  // Direct API calls without re-confirming the admin's PIN are rejected
  // — closes the CSRF / stolen-cookie escalation path.
  try {
    const { admin, response } = await requirePinVerified(req);
    if (response) return response;
    const canDelete = await hasPermission(admin!.id, "admins.delete");
    if (!canDelete) {
      return NextResponse.json(
        { error: "Forbidden", code: "FORBIDDEN" },
        { status: 403 }
      );
    }
    const { id } = await params;
    const existing = await db.admin.findUnique({
      where: { id },
      select: { id: true, nameAr: true, email: true, isActive: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    // Prevent self-deletion
    if (id === admin!.id) {
      return badRequest("You cannot delete your own account");
    }

    if (!existing.isActive) {
      // Already inactive — hard delete requires system_admin role.
      const isSys = await isSystemAdmin(admin!.id);
      if (!isSys) {
        return NextResponse.json(
          {
            error: "Forbidden — system admin only for permanent deletion",
          },
          { status: 403 }
        );
      }
      await db.admin.delete({ where: { id } });
      await logActivity({
        action: "DELETE",
        entity: "Admin",
        entityId: id,
        entityName: existing.nameAr,
        summary: `حذف نهائي للمشرف: ${existing.nameAr}`,
        adminId: admin!.id,
        ipAddress: getClientIP(req),
        userAgent: req.headers.get("user-agent") ?? null,
        beforeData: { nameAr: existing.nameAr, email: existing.email },
      });
      return NextResponse.json({ success: true });
    }

    // Soft delete by deactivating
    await db.admin.update({
      where: { id },
      data: { isActive: false },
    });
    await logActivity({
      action: "DELETE",
      entity: "Admin",
      entityId: id,
      entityName: existing.nameAr,
      summary: `تعطيل مشرف: ${existing.nameAr}`,
      adminId: admin!.id,
      ipAddress: getClientIP(req),
      userAgent: req.headers.get("user-agent") ?? null,
    });
    return NextResponse.json({
      success: true,
      message: "Admin deactivated",
    });
  } catch {
    return serverError();
  }
}

export async function POST() {
  return methodNotAllowed("GET, PUT, DELETE");
}
