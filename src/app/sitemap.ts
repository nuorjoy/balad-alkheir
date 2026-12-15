import type { MetadataRoute } from "next";
import { db } from "@/lib/db";

/**
 * Sitemap — public, indexable pages only.
 *
 * Static routes are always listed; published (non-deleted) blog posts
 * are appended dynamically from the DB so new posts are picked up
 * automatically without a code change.
 *
 * The base URL is read from `NEXT_PUBLIC_SITE_URL` (set in next.config.ts
 * from the same env var), falling back to the production origin.
 */
const BASE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || "https://baladalkheir.org"
).replace(/\/$/, "");

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // FIXED: previously every static route used `new Date()` as lastModified,
  // which told Google "every page changed today" on every crawl. That's a
  // false freshness signal that can hurt crawl prioritization. Static pages
  // now use a stable epoch date (the site's launch date); only blog posts
  // (which actually change) use their real `updatedAt`.
  const STATIC_LASTMOD = new Date("2024-01-01T00:00:00Z");

  // Static public routes — kept in sync with the App Router pages under
  // src/app (/, /gallery, /blog, /donate, /privacy, /terms, /programs/[slug]).
  const staticUrls: MetadataRoute.Sitemap = [
    {
      url: BASE_URL,
      lastModified: STATIC_LASTMOD,
      changeFrequency: "weekly",
      priority: 1,
    },
    {
      url: `${BASE_URL}/gallery`,
      lastModified: STATIC_LASTMOD,
      changeFrequency: "weekly",
      priority: 0.8,
    },
    {
      url: `${BASE_URL}/blog`,
      lastModified: STATIC_LASTMOD,
      changeFrequency: "weekly",
      priority: 0.8,
    },
    {
      url: `${BASE_URL}/donate`,
      lastModified: STATIC_LASTMOD,
      changeFrequency: "weekly",
      priority: 0.9,
    },
    {
      url: `${BASE_URL}/programs/humanitarian-response`,
      lastModified: STATIC_LASTMOD,
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: `${BASE_URL}/programs/womens-empowerment`,
      lastModified: STATIC_LASTMOD,
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: `${BASE_URL}/programs/capacity-building`,
      lastModified: STATIC_LASTMOD,
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: `${BASE_URL}/programs/peaceful-coexistence`,
      lastModified: STATIC_LASTMOD,
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: `${BASE_URL}/programs/entrepreneurship`,
      lastModified: STATIC_LASTMOD,
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: `${BASE_URL}/privacy`,
      lastModified: STATIC_LASTMOD,
      changeFrequency: "yearly",
      priority: 0.3,
    },
    {
      url: `${BASE_URL}/terms`,
      lastModified: STATIC_LASTMOD,
      changeFrequency: "yearly",
      priority: 0.3,
    },
  ];

  // Dynamic blog post URLs — only published, non-deleted posts are
  // indexable. lastModified uses the post's updatedAt so search engines
  // re-crawl updated content. FIXED: use `publishedAt ?? updatedAt` for
  // consistency with the JSON-LD dateModified field.
  let postUrls: MetadataRoute.Sitemap = [];
  try {
    const posts = await db.blogPost.findMany({
      where: { isPublished: true, isDeleted: false },
      select: { slug: true, updatedAt: true, publishedAt: true },
    });
    postUrls = posts.map((post) => ({
      // Slugs can be Arabic — encode them so the emitted XML contains
      // valid URLs (raw Arabic characters in <loc> are invalid XML/URL).
      url: `${BASE_URL}/blog/${encodeURIComponent(post.slug)}`,
      lastModified: post.publishedAt ?? post.updatedAt,
      changeFrequency: "monthly",
      priority: 0.6,
    }));
  } catch {
    // If the DB is unreachable, fall back to the static URLs only —
    // better to serve a partial sitemap than to 500.
  }

  return [...staticUrls, ...postUrls];
}
