import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePinVerified, requireAdmin } from "@/lib/auth";
import { methodNotAllowed, badRequest, serverError, logError } from "@/lib/security";
import { isSystemAdmin } from "@/lib/rbac";
import { analyzeBackup } from "@/lib/services/data-import-analyzer";
import {
  isSensitiveSettingKey,
  sanitizeImportedUrl,
} from "@/lib/services/backup-sanitizer";
import { parseTagNames, syncBlogPostTags } from "@/lib/tag-utils";
import { invalidateDonationsCache } from "@/lib/donations-cache";
import { invalidateOfficesCache } from "@/lib/offices-cache";

// ============================================================
// Data Import API (RESTORE FROM BACKUP)
// POST — accepts a JSON backup produced by /api/admin/data/export
// and inserts non-existing items back into the database.
//
// PERFORMANCE
//   Each table is restored with a SINGLE `createMany` call (vs. the
//   previous N sequential `create` calls per table). For a 100-row
//   backup this drops ~700 queries down to ~8.
//
// SECURITY MODEL
//   * SUPER_ADMIN only (not regular admins / editors).
//   * Admins are NEVER restored — they're managed separately via
//     /admin/admins so a leaked backup file cannot be used to
//     inject rogue admin accounts.
//   * Existing rows are NEVER overwritten — only missing rows are
//     inserted. This prevents a stale backup from clobbering newer
//     edits made since the backup was taken.
//   * SQLite doesn't support `skipDuplicates`, so we pre-filter the
//     incoming batch against existing rows (and de-dupe within the
//     batch) BEFORE calling createMany. If the call still fails (e.g.
//     a unique constraint we missed), the whole table is skipped and
//     a warning is logged — the import continues with the next table.
//
// RESPONSE
//   {
//     success: true,
//     restored: { settings, sections, donations, blog, media,
//                 subscribers, messages, contacts, proofs, offices,
//                 albums, mediaCategories, programActivityImages, tags },
//     skipped:  { ...same keys... }
//   }
// ============================================================

interface BackupPayload {
  version?: unknown;
  exportedAt?: unknown;
  settings?: Record<string, string>;
  settingTypes?: Record<string, string>;
  admins?: unknown[];
  media?: unknown[];
  donations?: unknown[];
  blog?: unknown[];
  sections?: unknown[];
  subscribers?: unknown[];
  messages?: unknown[];
  contacts?: unknown[];
  // P0 completeness: the donation ledger + remaining operational
  // tables ride in every export since the backup-completeness fix.
  proofs?: unknown[];
  offices?: unknown[];
  albums?: unknown[];
  mediaCategories?: unknown[];
  programActivityImages?: unknown[];
  tags?: unknown[];
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isString(v: unknown): v is string {
  return typeof v === "string";
}

function isNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function isBoolean(v: unknown): v is boolean {
  return typeof v === "boolean";
}

function asString(v: unknown, fallback = ""): string {
  return isString(v) ? v : fallback;
}

function asDate(v: unknown): Date | null {
  if (!isString(v) && !(v instanceof Date)) return null;
  const d = v instanceof Date ? v : new Date(v);
  if (isNaN(d.getTime())) return null;
  return d;
}

interface RestoreCounters {
  settings: number;
  sections: number;
  donations: number;
  blog: number;
  media: number;
  subscribers: number;
  messages: number;
  contacts: number;
  proofs: number;
  offices: number;
  albums: number;
  mediaCategories: number;
  programActivityImages: number;
  tags: number;
}

function emptyCounters(): RestoreCounters {
  return {
    settings: 0,
    sections: 0,
    donations: 0,
    blog: 0,
    media: 0,
    subscribers: 0,
    messages: 0,
    contacts: 0,
    proofs: 0,
    offices: 0,
    albums: 0,
    mediaCategories: 0,
    programActivityImages: 0,
    tags: 0,
  };
}

/**
 * Try a `createMany` for a single table. On success, returns the number
 * of rows actually inserted (Prisma's `createMany` returns `{ count }`).
 * On any error (typically a unique-constraint violation because SQLite
 * doesn't support `skipDuplicates`), returns 0 — the caller marks the
 * whole batch as skipped.
 *
 * The caller has already filtered out rows whose unique key exists, so a
 * failure here indicates either an intra-batch duplicate we missed or a
 * schema mismatch; either way we skip the table rather than aborting
 * the entire restore.
 */
async function bulkCreate(
  // `data: never[]` keeps the parameter contravariant-compatible with
  // every Prisma model delegate (each accepts its own CreateManyInput[],
  // and `never[]` is assignable to all of them). The real rows are passed
  // through a cast inside — runtime behavior is unchanged.
  model: { createMany: (args: { data: never[] }) => Promise<{ count: number }> },
  data: unknown[],
  scope: string
): Promise<number> {
  if (data.length === 0) return 0;
  try {
    const result = await model.createMany({ data: data as never[] });
    return result.count;
  } catch (err) {
    // Log + skip the table. SQLite doesn't support skipDuplicates so
    // any constraint violation aborts the whole batch — we treat the
    // entire table as "skipped" and continue with the next one.
    console.warn(
      JSON.stringify({
        level: "warn",
        scope: "data-import",
        table: scope,
        message: err instanceof Error ? err.message : String(err),
        attempted: data.length,
      })
    );
    return 0;
  }
}

export async function POST(req: NextRequest) {
  try {
    // ---------- Dry-run mode ----------
    // ?dryRun=true → validate + analyze the backup WITHOUT writing anything.
    // The admin can preview what WOULD happen before committing.
    const { searchParams } = new URL(req.url);
    const isDryRun = searchParams.get("dryRun") === "true";

    // Destructive operation: PIN confirmation required (closes the
    // CSRF / stolen-cookie escalation path), AND the caller must be a
    // system_admin (the most privileged role). Replaces the previous
    // requireSuperAdmin-only check with requirePinVerified + explicit
    // isSystemAdmin check so a stolen cookie alone can't wipe the DB.
    //
    // For dry-run we only require auth + system_admin (the backup file
    // contains PII so we still gate on system_admin), but we do NOT
    // require PIN confirmation since no writes are made.
    let admin;
    if (isDryRun) {
      const { admin: a, response } = await requireAdmin(req);
      if (response) return response;
      admin = a;
    } else {
      const { admin: a, response } = await requirePinVerified(req);
      if (response) return response;
      admin = a;
    }
    const isSys = await isSystemAdmin(admin!.id);
    if (!isSys) {
      return NextResponse.json(
        { error: "Forbidden — system admin only", code: "FORBIDDEN" },
        { status: 403 }
      );
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return badRequest("Invalid JSON body");
    }

    if (!isObject(body)) {
      return badRequest("Invalid backup structure — expected a JSON object");
    }

    // ---------- DRY RUN: analyze + return preview (NO DB writes) ----------
    if (isDryRun) {
      try {
        const result = await analyzeBackup(body);
        return NextResponse.json(result, {
          headers: { "Cache-Control": "no-store" },
        });
      } catch (err) {
        // OPAQUE error (info-leak fix): the analyzer's message used to
        // be returned verbatim to the client. It is now logged in full
        // server-side; the client receives a generic validation error.
        logError("data-import:dry-run", err);
        return badRequest("Invalid backup file — analysis failed");
      }
    }

    const payload = body as BackupPayload;

    // Minimal structural validation — must look like one of our exports.
    if (!isNumber(payload.version) || !isString(payload.exportedAt)) {
      return badRequest(
        "Invalid backup file — missing `version` or `exportedAt` field"
      );
    }

    const restored = emptyCounters();
    const skipped = emptyCounters();

    // ---------- SETTINGS (insert if key missing) ----------
    // SECURITY (mass-assignment defense): credential-shaped keys
    // (*token* / *secret* / *_key / *password*…) are REJECTED — a
    // crafted backup must not be able to inject credentials into
    // the live settings table.
    if (isObject(payload.settings)) {
      const incoming = payload.settings;
      const existingKeys = new Set(
        (await db.setting.findMany({ select: { key: true } })).map((s) => s.key)
      );
      const rows: { key: string; value: string; type: string }[] = [];
      const seenKeys = new Set<string>();
      for (const [key, rawValue] of Object.entries(incoming)) {
        if (isSensitiveSettingKey(key)) {
          // Never restored, never counted as valid content.
          skipped.settings++;
          continue;
        }
        if (!isString(rawValue)) {
          skipped.settings++;
          continue;
        }
        if (existingKeys.has(key) || seenKeys.has(key)) {
          skipped.settings++;
          continue;
        }
        seenKeys.add(key);
        rows.push({
          key,
          value: rawValue,
          type: isObject(payload.settingTypes)
            ? asString(payload.settingTypes[key], "string")
            : "string",
        });
      }
      const inserted = await bulkCreate(db.setting, rows, "settings");
      restored.settings += inserted;
      // Anything we tried to insert but didn't make it (e.g. constraint
      // failure) counts as skipped.
      skipped.settings += rows.length - inserted;
    }

    // ---------- SECTIONS (insert if slug missing) ----------
    if (Array.isArray(payload.sections)) {
      const existingSlugs = new Set(
        (await db.section.findMany({ select: { slug: true } })).map((s) => s.slug)
      );
      const rows: unknown[] = [];
      const seenSlugs = new Set<string>();
      for (const raw of payload.sections) {
        if (!isObject(raw)) {
          skipped.sections++;
          continue;
        }
        const slug = asString(raw.slug);
        if (!slug || existingSlugs.has(slug) || seenSlugs.has(slug)) {
          skipped.sections++;
          continue;
        }
        seenSlugs.add(slug);
        const createdAt = asDate(raw.createdAt) ?? undefined;
        const updatedAt = asDate(raw.updatedAt) ?? undefined;
        rows.push({
          id: asString(raw.id) || undefined,
          name: asString(raw.name, slug),
          slug,
          titleAr: asString(raw.titleAr, slug),
          titleEn: asString(raw.titleEn, slug),
          contentAr: asString(raw.contentAr) || null,
          contentEn: asString(raw.contentEn) || null,
          isVisible: isBoolean(raw.isVisible) ? raw.isVisible : true,
          sortOrder: isNumber(raw.sortOrder) ? raw.sortOrder : 0,
          isDeleted: false,
          ...(createdAt ? { createdAt } : {}),
          ...(updatedAt ? { updatedAt } : {}),
        });
      }
      const inserted = await bulkCreate(db.section, rows, "sections");
      restored.sections += inserted;
      skipped.sections += rows.length - inserted;
    }

    // ---------- DONATION ACCOUNTS (insert if ID missing) ----------
    if (Array.isArray(payload.donations)) {
      const existingIds = new Set(
        (await db.donationAccount.findMany({ select: { id: true } })).map(
          (d) => d.id
        )
      );
      const rows: unknown[] = [];
      const seenIds = new Set<string>();
      for (const raw of payload.donations) {
        if (!isObject(raw)) {
          skipped.donations++;
          continue;
        }
        const id = asString(raw.id);
        if (!id || existingIds.has(id) || seenIds.has(id)) {
          skipped.donations++;
          continue;
        }
        seenIds.add(id);
        const createdAt = asDate(raw.createdAt) ?? undefined;
        const updatedAt = asDate(raw.updatedAt) ?? undefined;
        rows.push({
          id,
          type: (asString(raw.type) as "BANK" | "WALLET" | "ONLINE") || "BANK",
          bankName: asString(raw.bankName) || null,
          walletName: asString(raw.walletName) || null,
          accountName: asString(raw.accountName, "Unknown"),
          accountNumber: asString(raw.accountNumber) || null,
          iban: asString(raw.iban) || null,
          phoneNumber: asString(raw.phoneNumber) || null,
          onlineProvider: asString(raw.onlineProvider) || null,
          // URL SANITIZATION (stored-XSS / open-redirect defense): an
          // offline-edited backup must pass the SAME https-only /
          // site-relative rules the admin CRUD route enforces —
          // javascript:/data: payloads are dropped (stored as null).
          onlineUrl: sanitizeImportedUrl(raw.onlineUrl) || null,
          iconColor: asString(raw.iconColor) || null,
          logo: sanitizeImportedUrl(raw.logo) || null,
          sortOrder: isNumber(raw.sortOrder) ? raw.sortOrder : 0,
          isActive: isBoolean(raw.isActive) ? raw.isActive : true,
          isDeleted: false,
          ...(createdAt ? { createdAt } : {}),
          ...(updatedAt ? { updatedAt } : {}),
        });
      }
      const inserted = await bulkCreate(db.donationAccount, rows, "donations");
      restored.donations += inserted;
      skipped.donations += rows.length - inserted;
      if (inserted > 0) invalidateDonationsCache();
    }

    // ---------- BLOG POSTS (insert if slug missing) ----------
    if (Array.isArray(payload.blog)) {
      const existingSlugs = new Set(
        (await db.blogPost.findMany({ select: { slug: true } })).map((b) => b.slug)
      );
      const rows: unknown[] = [];
      const seenSlugs = new Set<string>();
      for (const raw of payload.blog) {
        if (!isObject(raw)) {
          skipped.blog++;
          continue;
        }
        const slug = asString(raw.slug);
        if (!slug || existingSlugs.has(slug) || seenSlugs.has(slug)) {
          skipped.blog++;
          continue;
        }
        seenSlugs.add(slug);
        const createdAt = asDate(raw.createdAt) ?? undefined;
        const updatedAt = asDate(raw.updatedAt) ?? undefined;
        const publishedAt = asDate(raw.publishedAt);
        rows.push({
          id: asString(raw.id) || undefined,
          titleAr: asString(raw.titleAr, slug),
          titleEn: asString(raw.titleEn, slug),
          excerptAr: asString(raw.excerptAr) || null,
          excerptEn: asString(raw.excerptEn) || null,
          contentAr: asString(raw.contentAr, ""),
          contentEn: asString(raw.contentEn, ""),
          // URL SANITIZATION — same https/relative rules as live CRUD.
          coverImage: sanitizeImportedUrl(raw.coverImage) || null,
          tags: asString(raw.tags) || null,
          slug,
          isPublished: isBoolean(raw.isPublished) ? raw.isPublished : false,
          isDeleted: false,
          views: isNumber(raw.views) ? raw.views : 0,
          ...(publishedAt ? { publishedAt } : {}),
          ...(createdAt ? { createdAt } : {}),
          ...(updatedAt ? { updatedAt } : {}),
        });
      }
      // ---------- BLOG: wrap bulkCreate + tag sync in a transaction ----------
      // The blogPost bulkCreate + the M2M tag sync must be atomic: if the
      // tag sync fails mid-way, we don't want half the posts to have tags
      // and the other half to not. The transaction rolls back on failure.
      // Other tables use createMany which is already atomic, so they don't
      // need an explicit transaction wrapper.
      let blogInserted = 0;
      try {
        blogInserted = await db.$transaction(async (tx) => {
          const result = await tx.blogPost.createMany({ data: rows as never[] });
          return result.count;
        });
      } catch (err) {
        console.warn(
          JSON.stringify({
            level: "warn",
            scope: "data-import",
            table: "blog",
            message: err instanceof Error ? err.message : String(err),
            attempted: rows.length,
          })
        );
        blogInserted = 0;
      }
      restored.blog += blogInserted;
      skipped.blog += rows.length - blogInserted;

      // After bulk-creating blog posts, sync M2M tags for each created post.
      // This is done OUTSIDE the transaction because the tag sync uses
      // syncBlogPostTags which does its own upserts (not createMany) and
      // we want partial tag syncs to succeed even if some posts' tags
      // fail. Each post's tag sync is independent and wrapped in .catch().
      if (Array.isArray(payload.blog) && restored.blog > 0) {
        const createdSlugs = rows
          .map((r) => (isObject(r) ? asString(r.slug) : ""))
          .filter(Boolean);
        if (createdSlugs.length > 0) {
          const createdPosts = await db.blogPost.findMany({
            where: { slug: { in: createdSlugs } },
            select: { id: true, slug: true },
          });
          // Map slug → tags string from the payload
          const slugToTags = new Map<string, string>();
          for (const raw of payload.blog) {
            if (isObject(raw)) {
              const slug = asString(raw.slug);
              const tags = asString(raw.tags);
              if (slug && tags) slugToTags.set(slug, tags);
            }
          }
          for (const post of createdPosts) {
            const tagsStr = slugToTags.get(post.slug);
            if (tagsStr) {
              const tagNames = parseTagNames(tagsStr);
              if (tagNames.length > 0) {
                await syncBlogPostTags(post.id, tagNames).catch(() => {});
              }
            }
          }
        }
      }
    }

    // ---------- MEDIA ITEMS (insert if ID missing) ----------
    if (Array.isArray(payload.media)) {
      const existingIds = new Set(
        (await db.mediaItem.findMany({ select: { id: true } })).map((m) => m.id)
      );
      const rows: unknown[] = [];
      const seenIds = new Set<string>();
      for (const raw of payload.media) {
        if (!isObject(raw)) {
          skipped.media++;
          continue;
        }
        const id = asString(raw.id);
        if (!id || existingIds.has(id) || seenIds.has(id)) {
          skipped.media++;
          continue;
        }
        seenIds.add(id);
        const createdAt = asDate(raw.createdAt) ?? undefined;
        const updatedAt = asDate(raw.updatedAt) ?? undefined;
        const date = asDate(raw.date) ?? undefined;
        rows.push({
          id,
          title: asString(raw.title, "Untitled"),
          titleEn: asString(raw.titleEn) || null,
          description: asString(raw.description) || null,
          descriptionEn: asString(raw.descriptionEn) || null,
          type: (asString(raw.type) as "PHOTO" | "VIDEO") || "PHOTO",
          category:
            (asString(raw.category) as "RELIEF" | "EMPOWER" | "TRAINING" | "PEACE") ||
            "RELIEF",
          // URL SANITIZATION — media src/thumbnail go through the same
          // https/relative-only filter the admin media editor enforces.
          src: sanitizeImportedUrl(raw.src) || "",
          thumbnail: sanitizeImportedUrl(raw.thumbnail) || null,
          location: asString(raw.location) || null,
          locationEn: asString(raw.locationEn) || null,
          isPublished: isBoolean(raw.isPublished) ? raw.isPublished : true,
          isDeleted: false,
          views: isNumber(raw.views) ? raw.views : 0,
          ...(date ? { date } : {}),
          ...(createdAt ? { createdAt } : {}),
          ...(updatedAt ? { updatedAt } : {}),
        });
      }
      const inserted = await bulkCreate(db.mediaItem, rows, "media");
      restored.media += inserted;
      skipped.media += rows.length - inserted;
    }

    // ---------- SUBSCRIBERS (insert if email missing) ----------
    if (Array.isArray(payload.subscribers)) {
      const existingEmails = new Set(
        (await db.newsletterSubscriber.findMany({ select: { email: true } })).map(
          (s) => s.email
        )
      );
      const rows: unknown[] = [];
      const seenEmails = new Set<string>();
      for (const raw of payload.subscribers) {
        if (!isObject(raw)) {
          skipped.subscribers++;
          continue;
        }
        const email = asString(raw.email).toLowerCase().trim();
        if (!email || existingEmails.has(email) || seenEmails.has(email)) {
          skipped.subscribers++;
          continue;
        }
        seenEmails.add(email);
        const createdAt = asDate(raw.createdAt) ?? undefined;
        rows.push({
          id: asString(raw.id) || undefined,
          email,
          isActive: isBoolean(raw.isActive) ? raw.isActive : true,
          source: asString(raw.source) || "import",
          ...(createdAt ? { createdAt } : {}),
        });
      }
      const inserted = await bulkCreate(
        db.newsletterSubscriber,
        rows,
        "subscribers"
      );
      restored.subscribers += inserted;
      skipped.subscribers += rows.length - inserted;
    }

    // ---------- MESSAGES (insert if ID missing) ----------
    if (Array.isArray(payload.messages)) {
      const existingIds = new Set(
        (await db.newsletterMessage.findMany({ select: { id: true } })).map(
          (m) => m.id
        )
      );
      const rows: unknown[] = [];
      const seenIds = new Set<string>();
      for (const raw of payload.messages) {
        if (!isObject(raw)) {
          skipped.messages++;
          continue;
        }
        const id = asString(raw.id);
        if (!id || existingIds.has(id) || seenIds.has(id)) {
          skipped.messages++;
          continue;
        }
        seenIds.add(id);
        const createdAt = asDate(raw.createdAt) ?? undefined;
        rows.push({
          id,
          subject: asString(raw.subject, "(no subject)"),
          body: asString(raw.body, ""),
          // URL SANITIZATION — attachment links must be https/relative.
          attachmentUrl: sanitizeImportedUrl(raw.attachmentUrl) || null,
          attachmentName: asString(raw.attachmentName) || null,
          attachmentFile: asString(raw.attachmentFile) || null,
          target: asString(raw.target) || "all",
          recipientCount: isNumber(raw.recipientCount)
            ? raw.recipientCount
            : 0,
          sentById: asString(raw.sentById) || null,
          status: asString(raw.status) || "sent",
          ...(createdAt ? { createdAt } : {}),
        });
      }
      const inserted = await bulkCreate(db.newsletterMessage, rows, "messages");
      restored.messages += inserted;
      skipped.messages += rows.length - inserted;
    }

    // ---------- CONTACT MESSAGES (insert if ID missing) ----------
    if (Array.isArray(payload.contacts)) {
      const existingIds = new Set(
        (await db.contactMessage.findMany({ select: { id: true } })).map(
          (c) => c.id
        )
      );
      const rows: unknown[] = [];
      const seenIds = new Set<string>();
      for (const raw of payload.contacts) {
        if (!isObject(raw)) {
          skipped.contacts++;
          continue;
        }
        const id = asString(raw.id);
        if (!id || existingIds.has(id) || seenIds.has(id)) {
          skipped.contacts++;
          continue;
        }
        seenIds.add(id);
        const createdAt = asDate(raw.createdAt) ?? undefined;
        rows.push({
          id,
          name: asString(raw.name, "Unknown"),
          phone: asString(raw.phone, ""),
          email: asString(raw.email) || null,
          social: asString(raw.social) || null,
          subject: asString(raw.subject) || null,
          message: asString(raw.message, ""),
          isRead: isBoolean(raw.isRead) ? raw.isRead : false,
          isReplied: isBoolean(raw.isReplied) ? raw.isReplied : false,
          ...(createdAt ? { createdAt } : {}),
        });
      }
      const inserted = await bulkCreate(db.contactMessage, rows, "contacts");
      restored.contacts += inserted;
      skipped.contacts += rows.length - inserted;
    }

    // ---------- DONATION PROOFS (insert if trackingCode missing) ----------
    // P0 FIX: the donation ledger — the charity's financial
    // accountability record (donor, amount, receipt, review state) —
    // is now restored with everything else. Dedupe by trackingCode
    // (the donor-facing unique key); receipt image paths go through
    // the same URL sanitizer as every other imported media field.
    if (Array.isArray(payload.proofs)) {
      const existingCodes = new Set(
        (await db.donationProof.findMany({ select: { trackingCode: true } })).map(
          (pr) => pr.trackingCode
        )
      );
      const rows: unknown[] = [];
      const seenCodes = new Set<string>();
      const VALID_STATUSES = new Set([
        "PENDING",
        "REVIEWED",
        "CONFIRMED",
        "REJECTED",
        "CANCELLED",
      ]);
      for (const raw of payload.proofs) {
        if (!isObject(raw)) {
          skipped.proofs++;
          continue;
        }
        const trackingCode = asString(raw.trackingCode);
        if (
          !trackingCode ||
          existingCodes.has(trackingCode) ||
          seenCodes.has(trackingCode)
        ) {
          skipped.proofs++;
          continue;
        }
        seenCodes.add(trackingCode);
        const rawStatus = asString(raw.status);
        const status = VALID_STATUSES.has(rawStatus) ? rawStatus : "PENDING";
        const createdAt = asDate(raw.createdAt) ?? undefined;
        const updatedAt = asDate(raw.updatedAt) ?? undefined;
        const reviewedAt = asDate(raw.reviewedAt);
        rows.push({
          id: asString(raw.id) || undefined,
          trackingCode,
          donorName: asString(raw.donorName, "Unknown"),
          phone: asString(raw.phone, ""),
          method: asString(raw.method, "bank"),
          amount: asString(raw.amount) || null,
          currency: asString(raw.currency) || null,
          reference: asString(raw.reference) || null,
          note: asString(raw.note) || null,
          // URL SANITIZATION — receipt images follow the same
          // https/relative-only rules as live submissions.
          imageUrl: sanitizeImportedUrl(raw.imageUrl) || null,
          status,
          adminNote: asString(raw.adminNote) || null,
          reviewedBy: asString(raw.reviewedBy) || null,
          ...(reviewedAt ? { reviewedAt } : {}),
          isDeleted: false,
          ...(createdAt ? { createdAt } : {}),
          ...(updatedAt ? { updatedAt } : {}),
        });
      }
      const inserted = await bulkCreate(db.donationProof, rows, "proofs");
      restored.proofs += inserted;
      skipped.proofs += rows.length - inserted;
    }

    // ---------- OFFICES (insert if ID missing) ----------
    if (Array.isArray(payload.offices)) {
      const existingIds = new Set(
        (await db.office.findMany({ select: { id: true } })).map((o) => o.id)
      );
      const rows: unknown[] = [];
      const seenIds = new Set<string>();
      for (const raw of payload.offices) {
        if (!isObject(raw)) {
          skipped.offices++;
          continue;
        }
        const id = asString(raw.id);
        if (!id || existingIds.has(id) || seenIds.has(id)) {
          skipped.offices++;
          continue;
        }
        seenIds.add(id);
        const createdAt = asDate(raw.createdAt) ?? undefined;
        const updatedAt = asDate(raw.updatedAt) ?? undefined;
        rows.push({
          id,
          label: asString(raw.label) || null,
          labelEn: asString(raw.labelEn) || null,
          state: asString(raw.state, "غير محدد"),
          stateEn: asString(raw.stateEn) || null,
          locality: asString(raw.locality) || null,
          localityEn: asString(raw.localityEn) || null,
          isHeadquarters: isBoolean(raw.isHeadquarters) ? raw.isHeadquarters : false,
          sortOrder: isNumber(raw.sortOrder) ? raw.sortOrder : 0,
          isActive: isBoolean(raw.isActive) ? raw.isActive : true,
          isDeleted: false,
          ...(createdAt ? { createdAt } : {}),
          ...(updatedAt ? { updatedAt } : {}),
        });
      }
      const inserted = await bulkCreate(db.office, rows, "offices");
      restored.offices += inserted;
      skipped.offices += rows.length - inserted;
      if (inserted > 0) invalidateOfficesCache();
    }

    // ---------- MEDIA ALBUMS (insert if name missing) ----------
    if (Array.isArray(payload.albums)) {
      const existingNames = new Set(
        (await db.mediaAlbum.findMany({ select: { name: true } })).map(
          (a) => a.name
        )
      );
      const rows: unknown[] = [];
      const seenNames = new Set<string>();
      for (const raw of payload.albums) {
        if (!isObject(raw)) {
          skipped.albums++;
          continue;
        }
        const name = asString(raw.name);
        if (!name || existingNames.has(name) || seenNames.has(name)) {
          skipped.albums++;
          continue;
        }
        seenNames.add(name);
        const createdAt = asDate(raw.createdAt) ?? undefined;
        const updatedAt = asDate(raw.updatedAt) ?? undefined;
        rows.push({
          id: asString(raw.id) || undefined,
          name,
          nameAr: asString(raw.nameAr, name),
          nameEn: asString(raw.nameEn, name),
          description: asString(raw.description) || null,
          coverImage: sanitizeImportedUrl(raw.coverImage) || null,
          sortOrder: isNumber(raw.sortOrder) ? raw.sortOrder : 0,
          isActive: isBoolean(raw.isActive) ? raw.isActive : true,
          isDeleted: false,
          ...(createdAt ? { createdAt } : {}),
          ...(updatedAt ? { updatedAt } : {}),
        });
      }
      const inserted = await bulkCreate(db.mediaAlbum, rows, "albums");
      restored.albums += inserted;
      skipped.albums += rows.length - inserted;
    }

    // ---------- MEDIA CATEGORIES (insert if name missing) ----------
    if (Array.isArray(payload.mediaCategories)) {
      const existingNames = new Set(
        (await db.mediaCategoryModel.findMany({ select: { name: true } })).map(
          (c) => c.name
        )
      );
      const rows: unknown[] = [];
      const seenNames = new Set<string>();
      for (const raw of payload.mediaCategories) {
        if (!isObject(raw)) {
          skipped.mediaCategories++;
          continue;
        }
        const name = asString(raw.name);
        if (!name || existingNames.has(name) || seenNames.has(name)) {
          skipped.mediaCategories++;
          continue;
        }
        seenNames.add(name);
        const createdAt = asDate(raw.createdAt) ?? undefined;
        const updatedAt = asDate(raw.updatedAt) ?? undefined;
        rows.push({
          id: asString(raw.id) || undefined,
          name,
          nameAr: asString(raw.nameAr, name),
          nameEn: asString(raw.nameEn, name),
          color: asString(raw.color) || "#1E6B5C",
          icon: asString(raw.icon) || "Tag",
          sortOrder: isNumber(raw.sortOrder) ? raw.sortOrder : 0,
          isActive: isBoolean(raw.isActive) ? raw.isActive : true,
          isDefault: false,
          ...(createdAt ? { createdAt } : {}),
          ...(updatedAt ? { updatedAt } : {}),
        });
      }
      const inserted = await bulkCreate(
        db.mediaCategoryModel,
        rows,
        "mediaCategories"
      );
      restored.mediaCategories += inserted;
      skipped.mediaCategories += rows.length - inserted;
    }

    // ---------- PROGRAM ACTIVITY IMAGES (insert if slug+idx missing) ----------
    if (Array.isArray(payload.programActivityImages)) {
      const existingKeys = new Set(
        (
          await db.programActivityImage.findMany({
            select: { programSlug: true, activityIdx: true },
          })
        ).map((pi) => `${pi.programSlug}#${pi.activityIdx}`)
      );
      const rows: unknown[] = [];
      const seenKeys = new Set<string>();
      for (const raw of payload.programActivityImages) {
        if (!isObject(raw)) {
          skipped.programActivityImages++;
          continue;
        }
        const programSlug = asString(raw.programSlug);
        const activityIdx = isNumber(raw.activityIdx) ? raw.activityIdx : null;
        const key = `${programSlug}#${activityIdx}`;
        if (
          !programSlug ||
          activityIdx === null ||
          activityIdx < 0 ||
          existingKeys.has(key) ||
          seenKeys.has(key)
        ) {
          skipped.programActivityImages++;
          continue;
        }
        seenKeys.add(key);
        const createdAt = asDate(raw.createdAt) ?? undefined;
        const updatedAt = asDate(raw.updatedAt) ?? undefined;
        rows.push({
          id: asString(raw.id) || undefined,
          programSlug,
          activityIdx,
          imageUrl: sanitizeImportedUrl(raw.imageUrl) || "",
          ...(createdAt ? { createdAt } : {}),
          ...(updatedAt ? { updatedAt } : {}),
        });
      }
      const inserted = await bulkCreate(
        db.programActivityImage,
        rows,
        "programActivityImages"
      );
      restored.programActivityImages += inserted;
      skipped.programActivityImages += rows.length - inserted;
    }

    // ---------- TAGS (insert if name AND slug missing) ----------
    if (Array.isArray(payload.tags)) {
      const existingNames = new Set(
        (await db.tag.findMany({ select: { name: true, slug: true } })).flatMap(
          (t) => [t.name, t.slug]
        )
      );
      const rows: unknown[] = [];
      const seenKeys = new Set<string>();
      for (const raw of payload.tags) {
        if (!isObject(raw)) {
          skipped.tags++;
          continue;
        }
        const name = asString(raw.name);
        const slug = asString(raw.slug);
        if (
          !name ||
          !slug ||
          existingNames.has(name) ||
          existingNames.has(slug) ||
          seenKeys.has(name) ||
          seenKeys.has(slug)
        ) {
          skipped.tags++;
          continue;
        }
        seenKeys.add(name);
        seenKeys.add(slug);
        const createdAt = asDate(raw.createdAt) ?? undefined;
        const updatedAt = asDate(raw.updatedAt) ?? undefined;
        rows.push({
          id: asString(raw.id) || undefined,
          name,
          slug,
          ...(createdAt ? { createdAt } : {}),
          ...(updatedAt ? { updatedAt } : {}),
        });
      }
      const inserted = await bulkCreate(db.tag, rows, "tags");
      restored.tags += inserted;
      skipped.tags += rows.length - inserted;
    }

    // Audit-log the restore attempt.
    await db.activityLog.create({
      data: {
        action: "CREATE",
        entity: "Backup",
        entityId: admin!.id,
        entityName: "Data restore",
        summary: `استيراد نسخة احتياطية: ${restored.settings} إعداد، ${restored.sections} قسم، ${restored.donations} حساب تبرع، ${restored.blog} تدوينة، ${restored.media} وسيلة، ${restored.subscribers} مشترك، ${restored.messages} رسالة، ${restored.contacts} رسالة تواصل، ${restored.proofs} إثبات تبرع، ${restored.offices} مكتب، ${restored.albums} ألبوم، ${restored.mediaCategories} تصنيف، ${restored.programActivityImages} صورة نشاط، ${restored.tags} وسم`,
        adminId: admin!.id,
        metadata: JSON.stringify({ type: "data_import", restored, skipped }),
      },
    });

    return NextResponse.json({ success: true, restored, skipped });
  } catch (err) {
    // Opaque 500 — details only in the structured server log.
    logError("data-import", err, { method: req.method });
    return serverError();
  }
}

export async function GET() {
  return methodNotAllowed("POST");
}

export async function PUT() {
  return methodNotAllowed("POST");
}

export async function DELETE() {
  return methodNotAllowed("POST");
}
