import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSuperAdmin } from "@/lib/auth";
import {
  methodNotAllowed,
  serverError,
  checkRateLimit,
  rateLimitResponse,
  getClientIP,
  logError,
} from "@/lib/security";
import { getAdminRoleNames } from "@/lib/rbac";
import { logActivity } from "@/lib/services/audit";
import { isSensitiveSettingKey } from "@/lib/services/backup-sanitizer";

// ============================================================
// Data Export API (FULL BACKUP)
// GET — returns a complete JSON backup of ALL site data.
//
// Response shape:
//   {
//     version: 1,
//     exportedAt: ISO string,
//     exportedBy: { id, nameAr, nameEn, role },
//     settings: { key: value, ... },
//     settingTypes: { key: type, ... },
//     admins:    [ { ...without passwordHash } ],
//     media:     [ { ... } ],
//     donations: [ { ... } ],
//     blog:      [ { ... } ],
//     sections:  [ { ... } ],
//     subscribers: [ { ... } ],
//     messages:    [ { ... } ],
//     contacts:    [ { ... } ],
//     proofs:     [ { ... } ],  // donation ledger (P0 completeness fix)
//     offices:    [ { ... } ],
//     albums:     [ { ... } ],
//     mediaCategories: [ { ... } ],
//     programActivityImages: [ { ... } ],
//     tags:       [ { ... } ],
//     counts: { ...same fields as before... },
//     totalUploadBytes: number
//   }
//
// NOTE — Admins ARE included (without passwordHash) so the backup is
// a faithful snapshot. They are NOT restored by /api/admin/data/import
// for security reasons; admins must be managed via the admins page.
// ============================================================

export async function GET(req: NextRequest) {
  try {
    // SECURITY: full DB export (PII, donation accounts, subscriber emails)
    // is restricted to system_admin only — matches the /data/import gate.
    const { admin, response } = await requireSuperAdmin(req);
    if (response) return response;

    // Rate limit: 5 exports per minute per admin — prevents a stolen
    // super-admin cookie from silently exfiltrating the full DB at high
    // frequency, and reduces the impact of any future SSRF / leak.
    const ip = getClientIP(req);
    const rl = checkRateLimit(`data-export:${admin!.id}`, {
      windowMs: 60_000,
      max: 5,
    });
    if (!rl.allowed) {
      return rateLimitResponse(60);
    }

    // Audit-log the export attempt BEFORE the heavy fetches so the entry
    // is written even if the export itself crashes mid-way.
    await logActivity({
      action: "UPDATE",
      entity: "Backup",
      entityId: admin!.id,
      entityName: "Data export",
      summary: `تصدير نسخة احتياطية كاملة بواسطة ${admin!.nameAr}`,
      adminId: admin!.id,
      ipAddress: ip,
      userAgent: req.headers.get("user-agent") ?? null,
      metadata: { type: "data_export" },
    }).catch(() => {});

    // MEMORY SAFETY (audit P1): pre-flight size guard. The export
    // fetches every row of 14 tables into memory at once — for a
    // faithfully-COMPLETE backup (a partial backup is a corrupt
    // backup, so no row caps are applied below the ceiling). When a
    // table has grown beyond a safe in-process ceiling, we refuse
    // cleanly with 413 and point at a DB-level export instead of
    // risking an OOM crash mid-response. Cheap: 18 indexed COUNT
    // queries, also reused for the payload's `counts` block.
    const EXPORT_TABLE_CEILING = 50_000;

    const counts = await Promise.all([
      db.admin.count(),
      db.mediaItem.count(),
      db.donationAccount.count(),
      db.blogPost.count(),
      db.section.count(),
      db.newsletterSubscriber.count(),
      db.newsletterMessage.count(),
      db.contactMessage.count(),
      db.adminSession.count(),
      db.activityLog.count(),
      db.notification.count(),
      db.fileUpload.count(),
      db.donationProof.count(),
      db.office.count(),
      db.mediaAlbum.count(),
      db.mediaCategoryModel.count(),
      db.programActivityImage.count(),
      db.tag.count(),
    ]).then(
      ([
        adminsCount,
        mediaCount,
        donationsCount,
        blogCount,
        sectionsCount,
        subscribersCount,
        messagesCount,
        contactsCount,
        sessions,
        activity,
        notifications,
        uploads,
        proofsCount,
        officesCount,
        albumsCount,
        mediaCategoriesCount,
        programActivityImagesCount,
        tagsCount,
      ]) => ({
        admins: adminsCount,
        media: mediaCount,
        donations: donationsCount,
        blog: blogCount,
        sections: sectionsCount,
        subscribers: subscribersCount,
        messages: messagesCount,
        contacts: contactsCount,
        sessions,
        activity,
        notifications,
        uploads,
        proofs: proofsCount,
        offices: officesCount,
        albums: albumsCount,
        mediaCategories: mediaCategoriesCount,
        programActivityImages: programActivityImagesCount,
        tags: tagsCount,
      })
    );

    // Only the 14 EXPORTED tables are guarded — sessions / activity /
    // notifications / uploads are counted for observability but are
    // not part of the payload, so their size can't OOM this route.
    const exportedKeys = [
      "admins",
      "media",
      "donations",
      "blog",
      "sections",
      "subscribers",
      "messages",
      "contacts",
      "proofs",
      "offices",
      "albums",
      "mediaCategories",
      "programActivityImages",
      "tags",
    ] as const;
    for (const key of exportedKeys) {
      if (counts[key] > EXPORT_TABLE_CEILING) {
        logError(
          "data-export",
          new Error("export size ceiling exceeded"),
          { table: key, rows: counts[key], ceiling: EXPORT_TABLE_CEILING }
        );
        return NextResponse.json(
          {
            error:
              "Backup too large for in-process export — use a direct database export instead.",
            code: "EXPORT_TOO_LARGE",
          },
          { status: 413 }
        );
      }
    }

    // Fetch all settings. CREDENTIAL-SHAPED KEYS ARE EXCLUDED from the
    // backup (mass-assignment / exfiltration defense — a backup is
    // often stored far less carefully than the live DB, so anything
    // matching *token* / *secret* / *_key / *password* etc. must
    // never ride along). Admin credential columns (passwordHash, pin,
    // twoFactorSecret, twoFactorBackupCodes) are already excluded by
    // the explicit `select` below.
    const settingRows = await db.setting.findMany({
      orderBy: { key: "asc" },
      select: { key: true, value: true, type: true },
    });
    const settings: Record<string, string> = {};
    const settingTypes: Record<string, string> = {};
    let excludedSensitiveSettings = 0;
    for (const row of settingRows) {
      if (isSensitiveSettingKey(row.key)) {
        excludedSensitiveSettings++;
        continue;
      }
      settings[row.key] = row.value;
      settingTypes[row.key] = row.type;
    }
    if (excludedSensitiveSettings > 0) {
      logError("data-export", new Error("sensitive settings excluded"), {
        count: excludedSensitiveSettings,
      });
    }

    // Parallel fetch of all table data.
    // For tables that support soft-delete, we export only NON-deleted rows
    // so the backup reflects the live site. (Deleted items can be
    // permanently purged via the trash page; including them in the backup
    // would bloat the file and risk reviving spam on restore.)
    const [
      admins,
      media,
      donations,
      blogPostsRaw,
      sections,
      subscribers,
      messages,
      contacts,
      proofs,
      offices,
      albums,
      mediaCategories,
      programActivityImages,
      tags,
    ] = await Promise.all([
      db.admin.findMany({
        orderBy: { createdAt: "asc" },
        // NEVER export passwordHash — it's a secret even hashed.
        select: {
          id: true,
          nameAr: true,
          nameEn: true,
          title: true,
          gender: true,
          phone: true,
          email: true,
          photo: true,
          isActive: true,
          lastLoginAt: true,
          createdAt: true,
          updatedAt: true,
          adminRoles: {
            select: {
              role: {
                select: { id: true, name: true, nameAr: true, nameEn: true, isSystem: true },
              },
            },
          },
        },
      }),
      db.mediaItem.findMany({
        where: { isDeleted: false },
        orderBy: { createdAt: "desc" },
      }),
      db.donationAccount.findMany({
        where: { isDeleted: false },
        orderBy: { sortOrder: "asc" },
      }),
      db.blogPost.findMany({
        where: { isDeleted: false },
        orderBy: { createdAt: "desc" },
        include: {
          blogPostTags: {
            include: { tag: { select: { id: true, name: true, slug: true } } },
            orderBy: { tag: { name: "asc" } },
          },
        },
      }),
      db.section.findMany({
        where: { isDeleted: false },
        orderBy: { sortOrder: "asc" },
      }),
      db.newsletterSubscriber.findMany({
        orderBy: { createdAt: "desc" },
      }),
      db.newsletterMessage.findMany({
        orderBy: { createdAt: "desc" },
      }),
      db.contactMessage.findMany({
        orderBy: { createdAt: "desc" },
      }),
      // ---------- P0 FIX (backup completeness): the charity's core
      // financial ledger + remaining operational tables are now part
      // of every export. Previously a DB crash + restore lost ALL
      // donation proofs (donor names, amounts, receipts, tracking
      // codes — the accountability record), offices, albums,
      // media categories and program activity images permanently.
      db.donationProof.findMany({
        where: { isDeleted: false },
        orderBy: { createdAt: "desc" },
      }),
      db.office.findMany({
        where: { isDeleted: false },
        orderBy: { sortOrder: "asc" },
      }),
      db.mediaAlbum.findMany({
        where: { isDeleted: false },
        orderBy: { sortOrder: "asc" },
      }),
      db.mediaCategoryModel.findMany({
        orderBy: { sortOrder: "asc" },
      }),
      db.programActivityImage.findMany({
        orderBy: { createdAt: "asc" },
      }),
      db.tag.findMany({
        orderBy: { name: "asc" },
      }),
    ]);

    // Optional: total file uploads size (sum of all uploaded file sizes).
    const uploadsAgg = await db.fileUpload.aggregate({
      _sum: { size: true },
    });
    const totalUploadBytes = uploadsAgg._sum.size ?? 0;

    // Blog posts: replace the legacy `tags` column with the M2M-joined tag
    // names so the exported backup reflects the authoritative tag source.
    // The export JSON keeps the same shape (a `tags` string field), but the
    // value now comes from the joined Tag records instead of the denormalized
    // column. This keeps the import path (which re-syncs M2M tags) consistent.
    const blog = blogPostsRaw.map((p) => {
      const tagNames = p.blogPostTags.map((bt) => bt.tag.name);
      const { blogPostTags, ...rest } = p;
      return { ...rest, tags: tagNames.length > 0 ? tagNames.join(", ") : null };
    });

    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      exportedBy: {
        id: admin.id,
        nameAr: admin.nameAr,
        nameEn: admin.nameEn,
        roles: await getAdminRoleNames(admin.id),
      },
      settings,
      settingTypes,
      // SECURITY: hashes / tokens / TOTP secrets are NEVER part of a
      // backup payload — the admins select above excludes
      // passwordHash / pin / twoFactorSecret / twoFactorBackupCodes,
      // and the import path independently strips any such fields a
      // hand-crafted file tries to smuggle in.
      admins,
      media,
      donations,
      blog,
      sections,
      subscribers,
      messages,
      contacts,
      // P0 FIX: complete operational snapshot (see fetch block above).
      proofs,
      offices,
      albums,
      mediaCategories,
      programActivityImages,
      tags,
      counts,
      totalUploadBytes,
    };

    const filename = `bilad-alkhair-backup-${new Date()
      .toISOString()
      .replace(/[:.]/g, "-")}.json`;

    // Return as JSON. The browser-side download handler wraps this in a
    // Blob; we also set Content-Disposition so a direct navigation to
    // this endpoint triggers a file download.
    return NextResponse.json(payload, {
      headers: {
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    // Opaque 500 — details only in the structured server log.
    logError("data-export", err, { method: req.method });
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
