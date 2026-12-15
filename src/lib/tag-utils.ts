// ============================================================
// Tag utilities — slug generation, parsing, syncing
// ------------------------------------------------------------
// Centralizes all tag-related logic so the blog routes stay thin
// and the M2M relationship is managed consistently.
// ============================================================

import { db } from "@/lib/db";
import type { Prisma } from "@prisma/client";

/**
 * Structural client interface for `syncBlogPostTags` — accepts BOTH the
 * global (extended) db client and any $transaction client (the extended
 * client's transaction type differs from the base Prisma.TransactionClient,
 * so a structural contract is the type-safe common denominator).
 */
interface TagSyncClient {
  tag: {
    upsert: (args: Prisma.TagUpsertArgs) => Promise<unknown>;
    findMany: (args: Prisma.TagFindManyArgs) => Promise<{ id: string }[]>;
  };
  blogPostTag: {
    deleteMany: (args: Prisma.BlogPostTagDeleteManyArgs) => Promise<unknown>;
    createMany: (args: Prisma.BlogPostTagCreateManyArgs) => Promise<unknown>;
  };
}

/**
 * Convert a tag name into a URL-safe slug.
 *
 * For Latin-script tags: "Peace Building" → "peace-building"
 * For Arabic-script tags: "بناء السلام" → "بناء-السلام"
 * (Arabic characters are URL-safe when percent-encoded, and keeping
 * them readable in the slug is better for the admin UI.)
 *
 * If the slug would be empty (e.g. the name was only punctuation),
 * returns "tag" as a fallback — the caller should dedupe by appending
 * a short random suffix.
 */
export function slugifyTag(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^\p{L}\p{N}-]/gu, "") // keep letters (any script), numbers, hyphens
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return slug || "tag";
}

/**
 * Parse a comma-separated tag string into an array of clean tag names.
 *
 *   "peace, health,  إغاثة " → ["peace", "health", "إغاثة"]
 *
 * Handles null/undefined, empty strings, extra whitespace, and trailing
 * commas. Deduplicates within the input (case-insensitive on the trimmed
 * name).
 */
export function parseTagNames(raw: string | null | undefined): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(",")) {
    const name = part.trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

/**
 * Join an array of tag names back into a comma-separated string.
 * This preserves the legacy API contract where `tags` is a string.
 */
export function joinTagNames(names: string[]): string {
  return names.join(", ");
}

/**
 * Sync a blog post's tags to the desired set.
 *
 * This is the single source of truth for tag assignment:
 *   1. Upsert each Tag row (by slug) so the Tag table stays clean
 *      and duplicate-free.
 *   2. Delete all existing BlogPostTag rows for this post.
 *   3. Create new BlogPostTag rows linking the post to each Tag.
 *
 * Must be called inside a transaction if atomicity is required.
 * Returns the array of tag names that were synced.
 */
export async function syncBlogPostTags(
  blogPostId: string,
  tagNames: string[],
  // Optional transaction client: when provided, EVERY tag write runs
  // INSIDE the caller's $transaction — a post create/update and its
  // tag sync become atomic (audit finding: a failure mid-sync used to
  // leave posts tagless/half-tagged). Omitting it preserves the old
  // standalone behavior (used by the import path's partial-sync
  // tolerance).
  tx?: TagSyncClient
): Promise<string[]> {
  // Phase 1: upsert each tag (by slug) so we have Tag rows to link to.
  // We also normalize the `name` on update so a typo fix propagates.
  const tagSlugs: { name: string; slug: string }[] = [];
  for (const name of tagNames) {
    const slug = slugifyTag(name);
    // If two different names slugify to the same slug (e.g. "Peace" and
    // "PEACE"), we keep only the first — they're the same tag.
    if (tagSlugs.some((t) => t.slug === slug)) continue;
    tagSlugs.push({ name, slug });
  }

  const client = tx ?? db;
  for (const { name, slug } of tagSlugs) {
    await client.tag.upsert({
      where: { slug },
      create: { name, slug },
      update: { name }, // keep the display name in sync
    });
  }

  // Phase 2: delete all existing BlogPostTag rows for this post.
  await client.blogPostTag.deleteMany({ where: { blogPostId } });

  // Phase 3: create new BlogPostTag rows.
  if (tagSlugs.length > 0) {
    const tagRecords = await client.tag.findMany({
      where: { slug: { in: tagSlugs.map((t) => t.slug) } },
      select: { id: true },
    });
    await client.blogPostTag.createMany({
      data: tagRecords.map((t) => ({ blogPostId, tagId: t.id })),
    });
  }

  return tagSlugs.map((t) => t.name);
}

/**
 * Fetch the tag names for a single blog post (M2M join).
 * Returns a comma-separated string to preserve the legacy API contract.
 */
export async function getBlogPostTagsString(blogPostId: string): Promise<string> {
  const rows = await db.blogPostTag.findMany({
    where: { blogPostId },
    include: { tag: { select: { name: true } } },
    orderBy: { tag: { name: "asc" } },
  });
  return joinTagNames(rows.map((r) => r.tag.name));
}

/**
 * Batch-fetch tag names for multiple blog posts (avoids N+1).
 * Returns a Map of blogPostId → comma-separated tag string.
 */
export async function getBlogPostTagsBatch(
  blogPostIds: string[]
): Promise<Map<string, string>> {
  if (blogPostIds.length === 0) return new Map();
  const rows = await db.blogPostTag.findMany({
    where: { blogPostId: { in: blogPostIds } },
    include: { tag: { select: { name: true } } },
    orderBy: { tag: { name: "asc" } },
  });
  const map = new Map<string, string[]>();
  for (const row of rows) {
    const arr = map.get(row.blogPostId) ?? [];
    arr.push(row.tag.name);
    map.set(row.blogPostId, arr);
  }
  const result = new Map<string, string>();
  for (const id of blogPostIds) {
    result.set(id, joinTagNames(map.get(id) ?? []));
  }
  return result;
}
