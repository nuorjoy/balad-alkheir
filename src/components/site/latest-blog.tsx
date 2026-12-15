"use client";

import { useEffect, useReducer, useState } from "react";
import Link from "next/link";
import {
  Newspaper,
  ArrowRight,
  ArrowLeft,
  Calendar,
  Loader2,
} from "lucide-react";
import { useLanguage } from "@/components/providers/language-provider";
import { useSiteSection, useIsSectionHidden } from "@/components/providers/site-sections-provider";
import { BlogCover } from "@/components/site/blog-cover";
import { Reveal } from "./reveal";

// ============================================================
// Latest Blog Posts — homepage preview (latest 4 published)
// ============================================================

interface BlogAuthor {
  id: string;
  nameAr: string;
  nameEn: string;
  photo: string | null;
  gender: string;
}

interface BlogListItem {
  id: string;
  titleAr: string;
  titleEn: string;
  excerptAr: string | null;
  excerptEn: string | null;
  coverImage: string | null;
  tags: string | null;
  slug: string;
  views: number;
  publishedAt: string | null;
  createdAt: string;
  author: BlogAuthor | null;
}

interface BlogListResponse {
  items: BlogListItem[];
  total: number;
  page: number;
  totalPages: number;
}

// ============================================================
// Fetch reducer — avoids set-state-in-effect (lint rule)
// ============================================================
type FetchState = {
  data: BlogListItem[] | null;
  loading: boolean;
  error: string | null;
};
type FetchAction =
  | { type: "start" }
  | { type: "success"; data: BlogListItem[] }
  | { type: "error"; error: string };

function fetchReducer(state: FetchState, action: FetchAction): FetchState {
  switch (action.type) {
    case "start":
      return { data: null, loading: true, error: null };
    case "success":
      return { data: action.data, loading: false, error: null };
    case "error":
      return { data: null, loading: false, error: action.error };
  }
}

function pickLocalized(
  ar: string | null | undefined,
  en: string | null | undefined,
  locale: "ar" | "en",
): string {
  if (locale === "ar") return ar || en || "";
  return en || ar || "";
}

function formatDate(dateStr: string | null, locale: "ar" | "en"): string {
  if (!dateStr) return "";
  try {
    return new Date(dateStr).toLocaleDateString(
      locale === "ar" ? "ar-SD" : "en-US",
      { year: "numeric", month: "long", day: "numeric" },
    );
  } catch {
    return "";
  }
}

export function LatestBlog() {
  const { t, locale, dir } = useLanguage();
  const isRtl = dir === "rtl";
  const ViewAllIcon = isRtl ? ArrowLeft : ArrowRight;
  const ReadMoreIcon = isRtl ? ArrowLeft : ArrowRight;

  const [tick, setTick] = useState(0);
  const [state, dispatch] = useReducer(fetchReducer, {
    data: null,
    loading: true,
    error: null,
  });

  useEffect(() => {
    let active = true;
    dispatch({ type: "start" });
    fetch(`/api/blog?limit=4&_=${tick}`, {
      cache: "no-store",
      headers: { Accept: "application/json" },
    })
      .then(async (res) => {
        if (!active) return;
        if (!res.ok) {
          const json = await res.json().catch(() => ({}));
          throw new Error(json.error || "Failed to load");
        }
        return res.json();
      })
      .then((json: BlogListResponse) => {
        if (!active) return;
        dispatch({ type: "success", data: json.items || [] });
      })
      .catch((err: unknown) => {
        if (!active) return;
        const msg = err instanceof Error ? err.message : "Failed to load";
        dispatch({ type: "error", error: msg });
      });
    return () => {
      active = false;
    };
  }, [tick]);

  const { data: posts, loading, error } = state;
  const b = t.latestBlog;

  // Admin-editable content (Section slug "latest-blog").
  const sec = useSiteSection("latest-blog");

  // Admin Hide/Show: the section vanishes from the live site
  // when the admin hides it in the control panel (all hooks above
  // run unconditionally — Rules of Hooks respected).
  const hidden = useIsSectionHidden("latest-blog");
  if (hidden) return null;
  const lbTag = sec?.fields.tag || b.tag;
  const lbTitle = (sec?.title || b.title).trim() || b.title;
  const lbSubtitle = sec?.fields.subtitle || b.subtitle;

  // Hide the section entirely if no posts (or non-fatal error)
  if (!loading && !error && posts && posts.length === 0) {
    return null;
  }
  // Also hide on non-fatal errors — section is decorative
  if (!loading && error) {
    return null;
  }

  return (
    <section
      id="latest-blog"
      className="py-16 md:py-24 lg:py-28 bg-gradient-to-b from-cream to-cream-dark/40 relative"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="text-center max-w-2xl mx-auto mb-10 md:mb-12">
          <Reveal>
            <span className="section-tag">
              <Newspaper className="h-4 w-4" /> {lbTag}
            </span>
            <h2 className="font-display font-bold text-3xl md:text-4xl lg:text-5xl text-ink mb-4">
              {lbTitle}
            </h2>
            <p className="text-ink-soft text-base md:text-lg">{lbSubtitle}</p>
          </Reveal>
        </div>

        {/* Content */}
        {loading ? (
          <BlogGridSkeleton />
        ) : posts && posts.length > 0 ? (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 lg:gap-8">
              {posts.map((post, idx) => (
                <Reveal key={post.id} delay={idx * 80}>
                  <BlogCard
                    post={post}
                    locale={locale}
                    readMoreLabel={b.readMore}
                    authorFallback={t.blog.authorFallback}
                    readMoreIcon={ReadMoreIcon}
                  />
                </Reveal>
              ))}
            </div>

            {/* View All Posts button */}
            <div className="mt-12 text-center">
              <Link
                href="/blog"
                className="group inline-flex items-center gap-2.5 px-7 py-3.5 rounded-full font-bold text-white text-base shadow-lg shadow-brand-500/30 transition-all duration-300 hover:shadow-xl hover:shadow-brand-500/40 hover:-translate-y-0.5 bg-gradient-to-r from-brand-500 via-brand-600 to-gold-500 hover:from-brand-600 hover:via-brand-700 hover:to-gold-600"
              >
                <Newspaper className="h-5 w-5 transition-transform group-hover:scale-110" />
                <span>{b.viewAll}</span>
                <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-white/20 group-hover:bg-white/30 transition-all">
                  <ViewAllIcon className="h-3.5 w-3.5 group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5 transition-transform" />
                </span>
              </Link>
            </div>
          </>
        ) : (
          <div className="bg-white rounded-3xl shadow-premium border border-brand-50 p-10 text-center">
            <div className="w-16 h-16 rounded-3xl bg-brand-50 flex items-center justify-center mx-auto mb-4">
              <Newspaper className="h-8 w-8 text-brand-300" />
            </div>
            <p className="text-sm text-ink-soft">{b.empty}</p>
          </div>
        )}
      </div>
    </section>
  );
}

// ============================================================
// Blog Card
// ============================================================

// ============================================================
// Team Avatar — the public byline always shows the organization
// team, so we render the org logo in a premium ring instead of a
// personal photo (keeps individual authors private).
// ============================================================

function TeamAvatar() {
  return (
    <span className="w-6 h-6 rounded-full flex-shrink-0 inline-flex items-center justify-center overflow-hidden border border-white shadow-sm ring-1 ring-gold-400/30 bg-white">
      <img
                decoding="async"
        src="/logo.jpeg"
        alt="شعار بلد الخير — Balad Alkheir logo"
        className="w-full h-full object-cover"
        loading="lazy"
      />
    </span>
  );
}

function BlogCard({
  post,
  locale,
  readMoreLabel,
  authorFallback,
  readMoreIcon: ReadMoreIcon,
}: {
  post: BlogListItem;
  locale: "ar" | "en";
  readMoreLabel: string;
  authorFallback: string;
  readMoreIcon: React.ComponentType<{ className?: string }>;
}) {
  const title = pickLocalized(post.titleAr, post.titleEn, locale);
  const excerpt = pickLocalized(post.excerptAr, post.excerptEn, locale);
  // The public site always credits the team — the individual author
  // name stays private (visible only inside the admin dashboard).
  const authorName = authorFallback;
  const dateStr = post.publishedAt || post.createdAt;

  return (
    <Link
      href={`/blog/${post.slug}`}
      className="group bg-white rounded-3xl overflow-hidden border border-brand-50 shadow-premium hover:shadow-lg hover:-translate-y-1 transition-all duration-300 flex flex-col h-full"
    >
      <div className="flex flex-col sm:flex-row h-full">
        {/* Cover — next/image (optimizer-served AVIF/WebP at the
            2-col homepage grid slot; the relative container reserves
            the layout — no CLS). Remote URLs fall back to a plain
            <img> inside BlogCover. At sm+ the cover is the 40%-wide
            side column of the horizontal card (≈20vw). */}
        <div className="relative sm:w-2/5 aspect-[16/10] sm:aspect-auto overflow-hidden bg-cream flex-shrink-0">
          {post.coverImage ? (
            <BlogCover
              src={post.coverImage}
              alt={title}
              sizes="(min-width: 768px) 20vw, 100vw"
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-brand-50 via-cream to-gold-50">
              <Newspaper className="h-12 w-12 text-brand-200" />
            </div>
          )}
          {/* Gradient overlay on hover */}
          <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
        </div>

        {/* Body */}
        <div className="p-5 md:p-6 flex-1 flex flex-col">
          {/* Title */}
          <h3 className="font-display font-bold text-lg md:text-xl text-ink leading-snug mb-2 line-clamp-2 group-hover:text-brand-600 transition">
            {title}
          </h3>

          {/* Excerpt */}
          {excerpt && (
            <p className="text-sm text-ink-soft leading-relaxed line-clamp-2 mb-4">
              {excerpt}
            </p>
          )}

          {/* Meta */}
          <div className="mt-auto pt-3 border-t border-brand-50 space-y-2">
            <div className="flex items-center gap-2 text-xs text-ink-soft">
              <TeamAvatar />
              <span className="font-semibold text-ink truncate">{authorName}</span>
            </div>
            <div className="flex items-center justify-between text-xs text-ink-soft">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5" />
                {formatDate(dateStr, locale)}
              </span>
              <span className="inline-flex items-center gap-1 font-semibold text-brand-600 group-hover:gap-2 transition-all">
                {readMoreLabel}
                <ReadMoreIcon className="h-3.5 w-3.5" />
              </span>
            </div>
          </div>
        </div>
      </div>
    </Link>
  );
}

// ============================================================
// Loading skeleton
// ============================================================

function BlogGridSkeleton() {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 lg:gap-8">
      {[1, 2, 3, 4].map((i) => (
        <div
          key={i}
          className="bg-white rounded-3xl overflow-hidden border border-brand-50 shadow-premium flex flex-col sm:flex-row"
        >
          <div className="sm:w-2/5 aspect-[16/10] sm:aspect-auto bg-cream-dark/40 skeleton-box" />
          <div className="p-5 md:p-6 flex-1 space-y-3">
            <div className="h-5 w-3/4 rounded bg-cream-dark/40 skeleton-box" />
            <div className="h-5 w-1/2 rounded bg-cream-dark/40 skeleton-box" />
            <div className="h-3 w-full rounded bg-cream-dark/40 skeleton-box" />
            <div className="h-3 w-5/6 rounded bg-cream-dark/40 skeleton-box" />
            <div className="flex items-center justify-between pt-3 mt-3 border-t border-brand-50">
              <div className="h-3 w-20 rounded bg-cream-dark/40 skeleton-box" />
              <div className="h-3 w-16 rounded bg-cream-dark/40 skeleton-box" />
            </div>
          </div>
        </div>
      ))}
      <div className="col-span-full flex justify-center mt-2">
        <Loader2 className="h-5 w-5 animate-spin text-brand-500" />
      </div>
    </div>
  );
}
