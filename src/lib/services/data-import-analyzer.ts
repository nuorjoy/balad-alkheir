import { db } from "@/lib/db";

// ============================================================
// Data Import Analyzer — dry-run validation + preview
// ------------------------------------------------------------
// Analyzes a backup payload WITHOUT making any DB changes. Produces
// a detailed report of what WOULD happen if the import were executed:
//   - Total incoming records per table
//   - How many would be created (don't exist yet)
//   - How many would be skipped (already exist — by ID, slug, email,
//     or unique key)
   //   - How many are invalid (missing required fields)
//   - Per-record errors for invalid rows
//   - Missing relationships (e.g. a blog post referencing a non-existent
//     author ID)
//
// This is used by POST /api/admin/data/import?dryRun=true so the admin
// can preview the import before committing it.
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
  // P0 completeness: the donation ledger + remaining operational tables.
  proofs?: unknown[];
  offices?: unknown[];
  albums?: unknown[];
  mediaCategories?: unknown[];
  programActivityImages?: unknown[];
  tags?: unknown[];
}

interface TablePreview {
  total: number;
  create: number;
  skip: number;
  invalid: number;
  errors: { index: number; reason: string }[];
}

export interface DryRunResult {
  dryRun: true;
  noChangesMade: true;
  total: number;
  valid: number;
  invalid: number;
  create: number;
  skip: number;
  tables: {
    settings: TablePreview;
    sections: TablePreview;
    donations: TablePreview;
    blog: TablePreview;
    media: TablePreview;
    subscribers: TablePreview;
    messages: TablePreview;
    contacts: TablePreview;
    proofs: TablePreview;
    offices: TablePreview;
    albums: TablePreview;
    mediaCategories: TablePreview;
    programActivityImages: TablePreview;
    tags: TablePreview;
  };
  conflicts: string[];
  missingRelations: string[];
  summary: string;
}

export function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
export function isString(v: unknown): v is string {
  return typeof v === "string";
}
export function isNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}
function isBoolean(v: unknown): v is boolean {
  return typeof v === "boolean";
}
export function asString(v: unknown, fallback = ""): string {
  return isString(v) ? v : fallback;
}

function emptyTablePreview(): TablePreview {
  return { total: 0, create: 0, skip: 0, invalid: 0, errors: [] };
}

/**
 * Analyze a backup payload and produce a dry-run preview.
 * Makes READ-ONLY queries to check what already exists. NEVER writes.
 */
export async function analyzeBackup(body: unknown): Promise<DryRunResult> {
  if (!isObject(body)) {
    throw new Error("Invalid backup structure — expected a JSON object");
  }
  const payload = body as BackupPayload;

  if (!isNumber(payload.version) || !isString(payload.exportedAt)) {
    throw new Error("Invalid backup file — missing `version` or `exportedAt` field");
  }

  const tables: DryRunResult["tables"] = {
    settings: emptyTablePreview(),
    sections: emptyTablePreview(),
    donations: emptyTablePreview(),
    blog: emptyTablePreview(),
    media: emptyTablePreview(),
    subscribers: emptyTablePreview(),
    messages: emptyTablePreview(),
    contacts: emptyTablePreview(),
    proofs: emptyTablePreview(),
    offices: emptyTablePreview(),
    albums: emptyTablePreview(),
    mediaCategories: emptyTablePreview(),
    programActivityImages: emptyTablePreview(),
    tags: emptyTablePreview(),
  };
  const conflicts: string[] = [];
  const missingRelations: string[] = [];

  // ---------- SETTINGS ----------
  if (isObject(payload.settings)) {
    const incoming = payload.settings;
    const existingKeys = new Set(
      (await db.setting.findMany({ select: { key: true } })).map((s) => s.key)
    );
    const seenKeys = new Set<string>();
    let idx = 0;
    for (const [key, rawValue] of Object.entries(incoming)) {
      tables.settings.total++;
      if (!isString(rawValue)) {
        tables.settings.invalid++;
        tables.settings.errors.push({ index: idx, reason: `Setting "${key}" has non-string value` });
      } else if (existingKeys.has(key) || seenKeys.has(key)) {
        tables.settings.skip++;
      } else {
        tables.settings.create++;
        seenKeys.add(key);
      }
      idx++;
    }
  }

  // ---------- SECTIONS ----------
  if (Array.isArray(payload.sections)) {
    const existingSlugs = new Set(
      (await db.section.findMany({ select: { slug: true } })).map((s) => s.slug)
    );
    const seenSlugs = new Set<string>();
    for (let i = 0; i < payload.sections.length; i++) {
      const raw = payload.sections[i];
      tables.sections.total++;
      if (!isObject(raw)) {
        tables.sections.invalid++;
        tables.sections.errors.push({ index: i, reason: "Not an object" });
        continue;
      }
      const slug = asString(raw.slug);
      if (!slug) {
        tables.sections.invalid++;
        tables.sections.errors.push({ index: i, reason: "Missing slug" });
      } else if (existingSlugs.has(slug) || seenSlugs.has(slug)) {
        tables.sections.skip++;
      } else {
        tables.sections.create++;
        seenSlugs.add(slug);
      }
    }
  }

  // ---------- DONATIONS ----------
  if (Array.isArray(payload.donations)) {
    const existingIds = new Set(
      (await db.donationAccount.findMany({ select: { id: true } })).map((d) => d.id)
    );
    const seenIds = new Set<string>();
    for (let i = 0; i < payload.donations.length; i++) {
      const raw = payload.donations[i];
      tables.donations.total++;
      if (!isObject(raw)) {
        tables.donations.invalid++;
        tables.donations.errors.push({ index: i, reason: "Not an object" });
        continue;
      }
      const id = asString(raw.id);
      if (!id) {
        tables.donations.invalid++;
        tables.donations.errors.push({ index: i, reason: "Missing id" });
      } else if (existingIds.has(id) || seenIds.has(id)) {
        tables.donations.skip++;
      } else {
        tables.donations.create++;
        seenIds.add(id);
      }
    }
  }

  // ---------- BLOG ----------
  if (Array.isArray(payload.blog)) {
    const existingSlugs = new Set(
      (await db.blogPost.findMany({ select: { slug: true } })).map((b) => b.slug)
    );
    const seenSlugs = new Set<string>();
    // Fetch existing admin IDs for relationship check.
    const adminIds = new Set(
      (await db.admin.findMany({ select: { id: true } })).map((a) => a.id)
    );
    for (let i = 0; i < payload.blog.length; i++) {
      const raw = payload.blog[i];
      tables.blog.total++;
      if (!isObject(raw)) {
        tables.blog.invalid++;
        tables.blog.errors.push({ index: i, reason: "Not an object" });
        continue;
      }
      const slug = asString(raw.slug);
      if (!slug) {
        tables.blog.invalid++;
        tables.blog.errors.push({ index: i, reason: "Missing slug" });
        continue;
      }
      if (existingSlugs.has(slug) || seenSlugs.has(slug)) {
        tables.blog.skip++;
        continue;
      }
      // Check content fields.
      const contentAr = asString(raw.contentAr);
      if (!contentAr) {
        tables.blog.invalid++;
        tables.blog.errors.push({ index: i, reason: "Missing contentAr" });
        continue;
      }
      tables.blog.create++;
      seenSlugs.add(slug);
      // Check author relationship.
      const authorId = asString(raw.authorId);
      if (authorId && !adminIds.has(authorId)) {
        missingRelations.push(`Blog post "${slug}" references non-existent author "${authorId}"`);
      }
    }
  }

  // ---------- MEDIA ----------
  if (Array.isArray(payload.media)) {
    const existingIds = new Set(
      (await db.mediaItem.findMany({ select: { id: true } })).map((m) => m.id)
    );
    const seenIds = new Set<string>();
    for (let i = 0; i < payload.media.length; i++) {
      const raw = payload.media[i];
      tables.media.total++;
      if (!isObject(raw)) {
        tables.media.invalid++;
        tables.media.errors.push({ index: i, reason: "Not an object" });
        continue;
      }
      const id = asString(raw.id);
      if (!id) {
        tables.media.invalid++;
        tables.media.errors.push({ index: i, reason: "Missing id" });
      } else if (existingIds.has(id) || seenIds.has(id)) {
        tables.media.skip++;
      } else {
        tables.media.create++;
        seenIds.add(id);
      }
    }
  }

  // ---------- SUBSCRIBERS ----------
  if (Array.isArray(payload.subscribers)) {
    const existingEmails = new Set(
      (await db.newsletterSubscriber.findMany({ select: { email: true } })).map((s) => s.email)
    );
    const seenEmails = new Set<string>();
    for (let i = 0; i < payload.subscribers.length; i++) {
      const raw = payload.subscribers[i];
      tables.subscribers.total++;
      if (!isObject(raw)) {
        tables.subscribers.invalid++;
        tables.subscribers.errors.push({ index: i, reason: "Not an object" });
        continue;
      }
      const email = asString(raw.email).toLowerCase().trim();
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        tables.subscribers.invalid++;
        tables.subscribers.errors.push({ index: i, reason: "Missing or invalid email" });
      } else if (existingEmails.has(email) || seenEmails.has(email)) {
        tables.subscribers.skip++;
      } else {
        tables.subscribers.create++;
        seenEmails.add(email);
      }
    }
  }

  // ---------- MESSAGES ----------
  if (Array.isArray(payload.messages)) {
    const existingIds = new Set(
      (await db.newsletterMessage.findMany({ select: { id: true } })).map((m) => m.id)
    );
    const seenIds = new Set<string>();
    for (let i = 0; i < payload.messages.length; i++) {
      const raw = payload.messages[i];
      tables.messages.total++;
      if (!isObject(raw)) {
        tables.messages.invalid++;
        tables.messages.errors.push({ index: i, reason: "Not an object" });
        continue;
      }
      const id = asString(raw.id);
      if (!id) {
        tables.messages.invalid++;
        tables.messages.errors.push({ index: i, reason: "Missing id" });
      } else if (existingIds.has(id) || seenIds.has(id)) {
        tables.messages.skip++;
      } else {
        tables.messages.create++;
        seenIds.add(id);
      }
    }
  }

  // ---------- CONTACTS ----------
  if (Array.isArray(payload.contacts)) {
    const existingIds = new Set(
      (await db.contactMessage.findMany({ select: { id: true } })).map((c) => c.id)
    );
    const seenIds = new Set<string>();
    for (let i = 0; i < payload.contacts.length; i++) {
      const raw = payload.contacts[i];
      tables.contacts.total++;
      if (!isObject(raw)) {
        tables.contacts.invalid++;
        tables.contacts.errors.push({ index: i, reason: "Not an object" });
        continue;
      }
      const id = asString(raw.id);
      if (!id) {
        tables.contacts.invalid++;
        tables.contacts.errors.push({ index: i, reason: "Missing id" });
      } else if (existingIds.has(id) || seenIds.has(id)) {
        tables.contacts.skip++;
      } else {
        tables.contacts.create++;
        seenIds.add(id);
      }
    }
  }

  // ---------- DONATION PROOFS (by trackingCode) ----------
  if (Array.isArray(payload.proofs)) {
    const existingCodes = new Set(
      (await db.donationProof.findMany({ select: { trackingCode: true } })).map((pr) => pr.trackingCode)
    );
    const seenCodes = new Set<string>();
    for (let i = 0; i < payload.proofs.length; i++) {
      const raw = payload.proofs[i];
      tables.proofs.total++;
      if (!isObject(raw)) {
        tables.proofs.invalid++;
        tables.proofs.errors.push({ index: i, reason: "Not an object" });
        continue;
      }
      const trackingCode = asString(raw.trackingCode);
      if (!trackingCode) {
        tables.proofs.invalid++;
        tables.proofs.errors.push({ index: i, reason: "Missing trackingCode" });
      } else if (existingCodes.has(trackingCode) || seenCodes.has(trackingCode)) {
        tables.proofs.skip++;
      } else {
        tables.proofs.create++;
        seenCodes.add(trackingCode);
      }
    }
  }

  // ---------- OFFICES (by id) ----------
  if (Array.isArray(payload.offices)) {
    const existingIds = new Set(
      (await db.office.findMany({ select: { id: true } })).map((o) => o.id)
    );
    const seenIds = new Set<string>();
    for (let i = 0; i < payload.offices.length; i++) {
      const raw = payload.offices[i];
      tables.offices.total++;
      if (!isObject(raw)) {
        tables.offices.invalid++;
        tables.offices.errors.push({ index: i, reason: "Not an object" });
        continue;
      }
      const id = asString(raw.id);
      if (!id) {
        tables.offices.invalid++;
        tables.offices.errors.push({ index: i, reason: "Missing id" });
      } else if (existingIds.has(id) || seenIds.has(id)) {
        tables.offices.skip++;
      } else {
        tables.offices.create++;
        seenIds.add(id);
      }
    }
  }

  // ---------- ALBUMS (by name) ----------
  if (Array.isArray(payload.albums)) {
    const existingNames = new Set(
      (await db.mediaAlbum.findMany({ select: { name: true } })).map((a) => a.name)
    );
    const seenNames = new Set<string>();
    for (let i = 0; i < payload.albums.length; i++) {
      const raw = payload.albums[i];
      tables.albums.total++;
      if (!isObject(raw)) {
        tables.albums.invalid++;
        tables.albums.errors.push({ index: i, reason: "Not an object" });
        continue;
      }
      const name = asString(raw.name);
      if (!name) {
        tables.albums.invalid++;
        tables.albums.errors.push({ index: i, reason: "Missing name" });
      } else if (existingNames.has(name) || seenNames.has(name)) {
        tables.albums.skip++;
      } else {
        tables.albums.create++;
        seenNames.add(name);
      }
    }
  }

  // ---------- MEDIA CATEGORIES (by name) ----------
  if (Array.isArray(payload.mediaCategories)) {
    const existingNames = new Set(
      (await db.mediaCategoryModel.findMany({ select: { name: true } })).map((c) => c.name)
    );
    const seenNames = new Set<string>();
    for (let i = 0; i < payload.mediaCategories.length; i++) {
      const raw = payload.mediaCategories[i];
      tables.mediaCategories.total++;
      if (!isObject(raw)) {
        tables.mediaCategories.invalid++;
        tables.mediaCategories.errors.push({ index: i, reason: "Not an object" });
        continue;
      }
      const name = asString(raw.name);
      if (!name) {
        tables.mediaCategories.invalid++;
        tables.mediaCategories.errors.push({ index: i, reason: "Missing name" });
      } else if (existingNames.has(name) || seenNames.has(name)) {
        tables.mediaCategories.skip++;
      } else {
        tables.mediaCategories.create++;
        seenNames.add(name);
      }
    }
  }

  // ---------- PROGRAM ACTIVITY IMAGES (by programSlug+activityIdx) ----------
  if (Array.isArray(payload.programActivityImages)) {
    const existingKeys = new Set(
      (
        await db.programActivityImage.findMany({
          select: { programSlug: true, activityIdx: true },
        })
      ).map((pi) => `${pi.programSlug}#${pi.activityIdx}`)
    );
    const seenKeys = new Set<string>();
    for (let i = 0; i < payload.programActivityImages.length; i++) {
      const raw = payload.programActivityImages[i];
      tables.programActivityImages.total++;
      if (!isObject(raw)) {
        tables.programActivityImages.invalid++;
        tables.programActivityImages.errors.push({ index: i, reason: "Not an object" });
        continue;
      }
      const programSlug = asString(raw.programSlug);
      const activityIdx = isNumber(raw.activityIdx) ? raw.activityIdx : null;
      const key = `${programSlug}#${activityIdx}`;
      if (!programSlug || activityIdx === null || activityIdx < 0) {
        tables.programActivityImages.invalid++;
        tables.programActivityImages.errors.push({
          index: i,
          reason: "Missing programSlug or invalid activityIdx",
        });
      } else if (existingKeys.has(key) || seenKeys.has(key)) {
        tables.programActivityImages.skip++;
      } else {
        tables.programActivityImages.create++;
        seenKeys.add(key);
      }
    }
  }

  // ---------- TAGS (by name AND slug) ----------
  if (Array.isArray(payload.tags)) {
    const existingKeys = new Set(
      (await db.tag.findMany({ select: { name: true, slug: true } })).flatMap((t) => [t.name, t.slug])
    );
    const seenKeys = new Set<string>();
    for (let i = 0; i < payload.tags.length; i++) {
      const raw = payload.tags[i];
      tables.tags.total++;
      if (!isObject(raw)) {
        tables.tags.invalid++;
        tables.tags.errors.push({ index: i, reason: "Not an object" });
        continue;
      }
      const name = asString(raw.name);
      const slug = asString(raw.slug);
      if (!name || !slug) {
        tables.tags.invalid++;
        tables.tags.errors.push({ index: i, reason: "Missing name or slug" });
      } else if (
        existingKeys.has(name) ||
        existingKeys.has(slug) ||
        seenKeys.has(name) ||
        seenKeys.has(slug)
      ) {
        tables.tags.skip++;
      } else {
        tables.tags.create++;
        seenKeys.add(name);
        seenKeys.add(slug);
      }
    }
  }

  // ---------- Totals ----------
  const allTables = Object.values(tables);
  const total = allTables.reduce((s, t) => s + t.total, 0);
  const create = allTables.reduce((s, t) => s + t.create, 0);
  const skip = allTables.reduce((s, t) => s + t.skip, 0);
  const invalid = allTables.reduce((s, t) => s + t.invalid, 0);
  const valid = create + skip; // valid = would succeed (create or skip)

  // Build conflicts list.
  for (const [name, t] of Object.entries(tables)) {
    if (t.skip > 0) {
      conflicts.push(`${name}: ${t.skip} already exist (will be skipped)`);
    }
  }

  const summary = [
    `Total: ${total}`,
    `Valid: ${valid}`,
    `Invalid: ${invalid}`,
    ``,
    `Create: ${create}`,
    `Skipped: ${skip}`,
  ].join("\n");

  return {
    dryRun: true,
    noChangesMade: true,
    total,
    valid,
    invalid,
    create,
    skip,
    tables,
    conflicts,
    missingRelations,
    summary,
  };
}
