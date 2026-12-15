import type { Metadata } from "next";
import { getServerLocale } from "@/lib/server-locale";
import { db } from "@/lib/db";

// ============================================================
// Blog article segment layout — SERVER component so the article
// page (a "use client" page that cannot export metadata) gets a
// locale-aware, single-language <title> built from the post's own
// bilingual titles (published posts only; unknown/unpublished
// slugs gracefully fall back to the generic blog title).
// Branded by the root template: "عنوان المقال | بلد الخير".
// ============================================================

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const locale = await getServerLocale();
  const raw = await params;
  // Slugs can be Arabic — depending on the request URL they may arrive
  // percent-encoded. Decode defensively (invalid sequences keep raw).
  let slug = raw.slug;
  try {
    slug = decodeURIComponent(raw.slug);
  } catch {
    // keep the raw value
  }

  let titleAr: string | null = null;
  let titleEn: string | null = null;
  let excerptAr: string | null = null;
  let excerptEn: string | null = null;
  try {
    const post = await db.blogPost.findFirst({
      // Match BOTH the decoded and the raw form (whichever the DB row
      // actually stores) — published posts only.
      where: {
        OR: [
          { slug, isPublished: true, isDeleted: false },
          { slug: raw.slug, isPublished: true, isDeleted: false },
        ],
      },
      select: {
        titleAr: true,
        titleEn: true,
        excerptAr: true,
        excerptEn: true,
      },
    });
    if (post) {
      titleAr = post.titleAr;
      titleEn = post.titleEn;
      excerptAr = post.excerptAr;
      excerptEn = post.excerptEn;
    }
  } catch {
    // DB hiccup — fall through to the generic blog title.
  }

  if (locale === "en") {
    const title = titleEn?.trim() || titleAr?.trim() || "Blog";
    const description =
      excerptEn?.trim() ||
      excerptAr?.trim() ||
      "News, articles, and activities of the organization in the humanitarian and development field";
    return {
      title,
      description,
      // SEO FIX: per-article canonical (encoded so Arabic slugs stay
      // valid in the emitted <link>). Prevents the root layout's
      // canonical "/" from marking every article a homepage duplicate.
      alternates: { canonical: `/blog/${encodeURIComponent(raw.slug)}` },
    };
  }

  const title = titleAr?.trim() || titleEn?.trim() || "المدونة";
  const description =
    excerptAr?.trim() ||
    excerptEn?.trim() ||
    "أخبار ومقالات وأنشطة المنظمة في المجال الإنساني والتنموي";
  return {
    title,
    description,
    alternates: { canonical: `/blog/${encodeURIComponent(raw.slug)}` },
  };
}

export default function BlogSlugLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
