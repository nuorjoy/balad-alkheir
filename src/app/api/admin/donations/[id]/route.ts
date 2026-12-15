import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { withAdminAuth } from "@/lib/admin/api";
import { sanitizeUrl, sanitizeMediaUrl } from "@/lib/security";
import { normalizeDonationColor } from "@/lib/donation-colors";
import { invalidateDonationsCache } from "@/lib/donations-cache";
import { deleteUploadedFile } from "@/lib/file-cleanup";
import { z } from "zod";

// ============================================================
// Donation account [id] API — single + update + delete
// ------------------------------------------------------------
// ARCHITECTURE (round 7): all handlers are wrapped with
// `withAdminAuth` — auth, CSRF, rate gates, method allowlist,
// Zod body validation and opaque top-level error containment
// are provided by the shared middleware (src/lib/admin/api.ts);
// the handlers below contain ONLY business logic. The one
// exception kept inline: PUT {action:"delete"} performs its OWN
// `donations.delete` permission check (SOFT-DELETE-VIA-PUT
// BYPASS FIX) on top of the route-level `donations.update`
// gate — per-action RBAC can not be expressed declaratively.
// Verbs other than GET/PUT/DELETE are rejected by the wrapper.
// ============================================================

const updateSchema = z.object({
  type: z.enum(["BANK", "WALLET", "ONLINE"]).optional(),
  bankName: z.string().trim().max(200).optional().or(z.literal("")),
  bankNameEn: z.string().trim().max(200).optional().or(z.literal("")),
  walletName: z.string().trim().max(200).optional().or(z.literal("")),
  walletNameEn: z.string().trim().max(200).optional().or(z.literal("")),
  accountName: z.string().trim().min(2).max(200).optional(),
  accountNameEn: z.string().trim().max(200).optional().or(z.literal("")),
  accountNumber: z.string().trim().max(100).optional().or(z.literal("")),
  iban: z.string().trim().max(100).optional().or(z.literal("")),
  phoneNumber: z.string().trim().max(50).optional().or(z.literal("")),
  onlineProvider: z.string().trim().max(100).optional().or(z.literal("")),
  onlineUrl: z.string().trim().max(500).optional().or(z.literal("")),
  iconColor: z.string().trim().max(50).optional().or(z.literal("")),
  logo: z.string().trim().max(500).optional().or(z.literal("")),
  sortOrder: z.number().int().min(0).max(9999).optional(),
  isActive: z.boolean().optional(),
  action: z.enum(["update", "delete", "restore"]).optional(),
});

export const GET = withAdminAuth<{ id: string }>(
  async (req, { params }) => {
    const { id } = await params;
    const item = await db.donationAccount.findUnique({ where: { id } });
    if (!item) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    return NextResponse.json({ item });
  },
  { methods: ["GET"], permission: "donations.read" }
);

export const PUT = withAdminAuth<{ id: string }>(
  async (req, { admin, params, body }) => {
    const { id } = await params;

    const existing = await db.donationAccount.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const { action, ...updateData } = body as z.infer<typeof updateSchema>;

    if (action === "delete") {
      // SOFT-DELETE-VIA-PUT BYPASS FIX: PUT {action:"delete"} must
      // require donations.delete — same as the DELETE method.
      const del = await requirePermission(req, "donations.delete");
      if (del.response) return del.response;
      const item = await db.donationAccount.update({
        where: { id },
        data: { isDeleted: true, deletedAt: new Date(), isActive: false },
      });
      await db.activityLog.create({
        data: {
          action: "DELETE",
          entity: "DonationAccount",
          entityId: id,
          entityName: item.accountName,
          summary: `حذف حساب تبرع: ${item.accountName}`,
          adminId: admin.id,
        },
      });
      return NextResponse.json({ success: true });
    }

    if (action === "restore") {
      // RESTORE requires the update permission (already checked at the
      // top of PUT).
      const item = await db.donationAccount.update({
        where: { id },
        data: { isDeleted: false, deletedAt: null },
      });
      await db.activityLog.create({
        data: {
          action: "RESTORE",
          entity: "DonationAccount",
          entityId: id,
          entityName: item.accountName,
          summary: `استرجاع حساب تبرع: ${item.accountName}`,
          adminId: admin.id,
        },
      });
      // Restored account is public again immediately.
      invalidateDonationsCache();
      return NextResponse.json({ success: true });
    }

    // Regular update
    const data: Record<string, unknown> = {};

    // STRICT REQUIRED FIELDS (bilingual completeness) on full saves:
    // merge the payload over the existing row, then verify the EN
    // fields + per-type names are non-empty (English donors read them
    // on the donate popup). Applies only when content fields are sent
    // (the edit form always sends them; toggle-only calls don't).
    const touchesContent =
      updateData.accountNameEn !== undefined ||
      updateData.bankNameEn !== undefined ||
      updateData.walletNameEn !== undefined ||
      updateData.accountName !== undefined ||
      updateData.bankName !== undefined ||
      updateData.walletName !== undefined;
    if (touchesContent) {
      const merged = {
        type: updateData.type ?? existing.type,
        accountName: updateData.accountName ?? existing.accountName ?? "",
        accountNameEn:
          updateData.accountNameEn ?? existing.accountNameEn ?? "",
        bankName: updateData.bankName ?? existing.bankName ?? "",
        bankNameEn: updateData.bankNameEn ?? existing.bankNameEn ?? "",
        walletName: updateData.walletName ?? existing.walletName ?? "",
        walletNameEn: updateData.walletNameEn ?? existing.walletNameEn ?? "",
      };
      const missing: string[] = [];
      if (!merged.accountName?.trim()) missing.push("accountName");
      if (!merged.accountNameEn?.trim()) missing.push("accountNameEn");
      if (merged.type === "BANK" && !merged.bankName?.trim())
        missing.push("bankName");
      if (merged.type === "BANK" && !merged.bankNameEn?.trim())
        missing.push("bankNameEn");
      if (merged.type === "WALLET" && !merged.walletName?.trim())
        missing.push("walletName");
      if (merged.type === "WALLET" && !merged.walletNameEn?.trim())
        missing.push("walletNameEn");
      if (missing.length > 0) {
        return NextResponse.json(
          {
            error: `Required fields are empty: ${missing.join(
              ", "
            )}. Fill both Arabic and English values before saving.`,
          },
          { status: 400 }
        );
      }
    }

    if (updateData.type !== undefined) data.type = updateData.type;
    if (updateData.bankName !== undefined)
      data.bankName = updateData.bankName || null;
    if (updateData.bankNameEn !== undefined)
      data.bankNameEn = updateData.bankNameEn || null;
    if (updateData.walletName !== undefined)
      data.walletName = updateData.walletName || null;
    if (updateData.walletNameEn !== undefined)
      data.walletNameEn = updateData.walletNameEn || null;
    if (updateData.accountName !== undefined)
      data.accountName = updateData.accountName;
    if (updateData.accountNameEn !== undefined)
      data.accountNameEn = updateData.accountNameEn || null;
    if (updateData.accountNumber !== undefined)
      data.accountNumber = updateData.accountNumber || null;
    if (updateData.iban !== undefined) data.iban = updateData.iban || null;
    if (updateData.phoneNumber !== undefined)
      data.phoneNumber = updateData.phoneNumber || null;
    if (updateData.onlineProvider !== undefined)
      data.onlineProvider = updateData.onlineProvider || null;
    if (updateData.onlineUrl !== undefined)
      // SECURITY FIX (stored XSS): http(s) only (see POST).
      data.onlineUrl = sanitizeUrl(updateData.onlineUrl || "") || null;
    if (updateData.iconColor !== undefined)
      data.iconColor = normalizeDonationColor(
        updateData.iconColor,
        updateData.type ?? existing.type
      );
    if (updateData.logo !== undefined)
      data.logo = sanitizeMediaUrl(updateData.logo || "") || null;
    if (updateData.sortOrder !== undefined) data.sortOrder = updateData.sortOrder;
    if (updateData.isActive !== undefined) data.isActive = updateData.isActive;

    const item = await db.donationAccount.update({ where: { id }, data });

    // Housekeeping: when the account logo was REPLACED or cleared and
    // the old value was an uploaded file, delete it to free space.
    if (
      updateData.logo !== undefined &&
      existing.logo &&
      existing.logo !== item.logo
    ) {
      await deleteUploadedFile(existing.logo);
    }

    await db.activityLog.create({
      data: {
        action: "UPDATE",
        entity: "DonationAccount",
        entityId: id,
        entityName: item.accountName,
        summary: `تعديل حساب تبرع: ${item.accountName}`,
        adminId: admin.id,
      },
    });

    // Edited bank/wallet names appear on the donate page + inside the
    // donation-proof form on the very next request — no 60s wait.
    invalidateDonationsCache();

    return NextResponse.json({ success: true, item });
  },
  { methods: ["PUT"], permission: "donations.update", bodySchema: updateSchema }
);

export const DELETE = withAdminAuth<{ id: string }>(
  async (req, { admin, params }) => {
    // Soft delete via PUT with action=delete is preferred.
    // This hard-deletes only if item is already soft-deleted.
    const { id } = await params;
    const existing = await db.donationAccount.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    if (!existing.isDeleted) {
      // Soft delete first
      await db.donationAccount.update({
        where: { id },
        data: { isDeleted: true, deletedAt: new Date(), isActive: false },
      });
      // Removed from the public list immediately.
      invalidateDonationsCache();
      return NextResponse.json({
        success: true,
        message: "Moved to trash",
      });
    }
    // Already in trash — hard delete
    await db.donationAccount.delete({ where: { id } });
    await db.activityLog.create({
      data: {
        action: "DELETE",
        entity: "DonationAccount",
        entityId: id,
        entityName: existing.accountName,
        summary: `حذف نهائي: ${existing.accountName}`,
        adminId: admin.id,
      },
    });
    invalidateDonationsCache();
    return NextResponse.json({ success: true });
  },
  { methods: ["DELETE"], permission: "donations.delete" }
);
