"use client";

import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import Link from "next/link";
import {
  Newspaper,
  Search,
  Calendar,
  Eye,
  ArrowRight,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Tag,
} from "lucide-react";
import { useLanguage } from "@/components/providers/language-provider";
import { useSiteSection } from "@/components/providers/site-sections-provider";
import { Navbar } from "@/components/site/navbar";
import { MobileMenu } from "@/components/site/mobile-menu";
import { BlogCover } from "@/components/site/blog-cover";
import { Footer } from "@/components/site/footer";
import { BackToTop } from "@/components/site/back-to-top";
import { cn } from "@/lib/utils";

// ============================================================
// Public Blog — listing page (premium)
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

const PAGE_SIZE = 9;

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

function parseTags(tags: string | string[] | null | undefined): string[] {
  if (!tags) return [];
  // Support both the legacy comma-separated string and the new array form.
  if (Array.isArray(tags)) return tags.filter(Boolean);
  return tags
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
}

// ============================================================
// Fetch reducer — avoids set-state-in-effect (lint rule)
// ============================================================

type FetchState = {
  data: BlogListResponse | null;
  loading: boolean;
  error: string | null;
};
type FetchAction =
  | { type: "start" }
  | { type: "success"; data: BlogListResponse }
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

export default function BlogListPage() {
  const { t, locale, dir } = useLanguage();
  const isRtl = dir === "rtl";
  const BackIcon = isRtl ? ArrowRight : ArrowLeft;
  const PrevIcon = isRtl ? ChevronRight : ChevronLeft;
  const NextIcon = isRtl ? ChevronLeft : ChevronRight;

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [tick, setTick] = useState(0);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [state, dispatch] = useReducer(fetchReducer, {
    data: null,
    loading: true,
    error: null,
  });

  const onSearchChange = (val: string) => {
    setSearch(val);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      setDebouncedSearch(val);
      setPage(1);
      setTick((v) => v + 1);
    }, 400);
  };

  const queryString = useMemo(() => {
    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("limit", String(PAGE_SIZE));
    if (debouncedSearch) params.set("search", debouncedSearch);
    params.set("_", String(tick));
    return params.toString();
  }, [page, debouncedSearch, tick]);

  useEffect(() => {
    let active = true;
    dispatch({ type: "start" });
    // `cache` intentionally left at the default ("default"): the
    // browser's HTTP cache is allowed to serve a fresh-enough
    // response per the API's Cache-Control semantics, so navigating
    // back to /blog doesn't refetch the whole list on every visit.
    // The `_` tick in the query string remains the explicit
    // cache-buster for the manual refresh button.
    fetch(`/api/blog?${queryString}`, {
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
        dispatch({ type: "success", data: json });
      })
      .catch((err: unknown) => {
        if (!active) return;
        const msg = err instanceof Error ? err.message : "Failed to load";
        dispatch({ type: "error", error: msg });
      });
    return () => {
      active = false;
    };
  }, [queryString]);

  const { data, loading, error } = state;
  const posts = data?.items || [];
  const totalPages = data?.totalPages || 0;

  // Admin-editable content (Section slug "blog").
  const sec = useSiteSection("blog");
  const blogTitle = (sec?.title || t.blog.title).trim() || t.blog.title;
  const blogSubtitle = sec?.fields.subtitle || t.blog.subtitle;

  return (
    <>
      <Navbar />
      <MobileMenu />

      <div className="min-h-screen flex flex-col pt-16 md:pt-20">
        {/* Hero header */}
        <section className="relative overflow-hidden">
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(135deg, #0A2A24 0%, #0F3D34 50%, #155448 100%)",
            }}
          />
          <div className="absolute inset-0 pattern-grid-dark opacity-30 pointer-events-none" />
          <div className="absolute -top-20 -right-20 w-96 h-96 bg-gold-400 rounded-full shape-blob opacity-20 pointer-events-none" />
          <div className="absolute -bottom-20 -left-20 w-80 h-80 bg-brand-400 rounded-full shape-blob opacity-25 pointer-events-none" />

          <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 md:py-16">
            <Link
              href="/"
              className="inline-flex items-center gap-2 text-white/70 hover:text-gold-300 transition font-medium text-sm mb-6 group"
            >
              <BackIcon className="h-4 w-4 group-hover:-translate-x-0.5 rtl:group-hover:translate-x-0.5 transition" />
              {t.common.backToHome}
            </Link>

            <div className="flex items-center gap-4 mb-4">
              <div className="w-14 h-14 md:w-16 md:h-16 bg-gradient-to-br from-gold-400 to-gold-500 rounded-2xl flex items-center justify-center text-white shadow-glow flex-shrink-0">
                <Newspaper className="h-7 w-7 md:h-8 md:w-8" />
              </div>
              <div>
                <span className="inline-block text-xs font-bold text-gold-300 bg-gold-400/10 px-3 py-1 rounded-full mb-2">
                  {t.footer.blog}
                </span>
                <h1 className="font-display font-bold text-3xl md:text-4xl lg:text-5xl text-white leading-tight">
                  {blogTitle}
                </h1>
              </div>
            </div>
            <p className="text-white/70 text-base md:text-lg leading-relaxed max-w-2xl">
              {blogSubtitle}
            </p>
          </div>
        </section>

        <main className="flex-1 py-12 md:py-16 relative overflow-hidden">
          <div className="absolute top-0 inset-inline-end-0 w-80 h-80 bg-brand-100 rounded-full shape-blob opacity-20 pointer-events-none" />
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative">
            {/* Search + refresh */}
            <div className="flex flex-col sm:flex-row gap-3 mb-8">
              <div className="relative flex-1">
                <Search
                  className={cn(
                    "absolute top-1/2 -translate-y-1/2 h-5 w-5 text-ink-soft",
                    isRtl ? "right-4" : "left-4",
                  )}
                />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder={t.blog.searchPlaceholder}
                  className={cn(
                    "w-full bg-white border border-brand-100 rounded-xl text-ink placeholder-ink-soft/60 text-sm shadow-sm focus:border-brand-400 focus:ring-2 focus:ring-brand-100 outline-none transition py-3",
                    isRtl ? "pr-12 pl-4" : "pl-12 pr-4",
                  )}
                />
              </div>
              <button
                onClick={() => setTick((v) => v + 1)}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-white border border-brand-100 text-brand-600 hover:bg-brand-50 transition font-medium text-sm shadow-sm"
              >
                <RefreshCw className="h-4 w-4" />
                <span className="hidden sm:inline">{t.blog.errorRetry}</span>
              </button>
            </div>

            {/* Content */}
            {loading ? (
              <BlogGridSkeleton />
            ) : error ? (
              <div className="bg-white rounded-3xl shadow-premium border border-brand-50 p-10 text-center">
                <p className="text-ink-soft mb-4">{t.blog.errorTitle}</p>
                <button
                  onClick={() => setTick((v) => v + 1)}
                  className="btn-primary"
                >
                  <RefreshCw className="h-4 w-4" />
                  {t.blog.errorRetry}
                </button>
              </div>
            ) : posts.length === 0 ? (
              <div className="bg-white rounded-3xl shadow-premium border border-brand-50 p-12 text-center">
                <div className="w-20 h-20 rounded-3xl bg-brand-50 flex items-center justify-center mx-auto mb-5">
                  <Newspaper className="h-10 w-10 text-brand-300" />
                </div>
                <h3 className="font-display font-bold text-xl text-ink mb-2">
                  {debouncedSearch ? t.blog.noPostsFound : t.blog.noPosts}
                </h3>
                <p className="text-sm text-ink-soft">
                  {debouncedSearch ? t.blog.searchPlaceholder : t.blog.subtitle}
                </p>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-8">
                  {posts.map((post) => (
                    <BlogCard
                      key={post.id}
                      post={post}
                      locale={locale}
                      isRtl={isRtl}
                      t={t}
                    />
                  ))}
                </div>

                {/* Pagination */}
                {totalPages > 1 && (
                  <div className="flex items-center justify-center gap-2 mt-12">
                    <button
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      disabled={page <= 1}
                      className="inline-flex items-center justify-center gap-1 px-4 py-2 rounded-lg bg-white border border-brand-100 text-ink hover:bg-brand-50 transition disabled:opacity-40 disabled:cursor-not-allowed text-sm font-medium shadow-sm"
                      aria-label={t.blog.prev}
                    >
                      <PrevIcon className="h-4 w-4" />
                      <span className="hidden sm:inline">{t.blog.prev}</span>
                    </button>
                    <span className="px-4 py-2 text-sm font-semibold text-ink-soft">
                      {t.blog.page} {page} / {totalPages}
                    </span>
                    <button
                      onClick={() =>
                        setPage((p) => Math.min(totalPages, p + 1))
                      }
                      disabled={page >= totalPages}
                      className="inline-flex items-center justify-center gap-1 px-4 py-2 rounded-lg bg-white border border-brand-100 text-ink hover:bg-brand-50 transition disabled:opacity-40 disabled:cursor-not-allowed text-sm font-medium shadow-sm"
                      aria-label={t.blog.next}
                    >
                      <span className="hidden sm:inline">{t.blog.next}</span>
                      <NextIcon className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </main>

        <Footer />
      </div>

      <BackToTop />
    </>
  );
}

// ============================================================
// Blog Card
// ============================================================

// ============================================================
// Team Avatar — the public site always credits articles to
// "فريق بلد الخير / Balad Alkheir Team". Instead of a personal
// photo, we render the organization logo in a premium ring so
// the byline stays consistent with the displayed team name.
// ============================================================

function TeamAvatar({ size = "sm" }: { size?: "sm" | "md" }) {
  const dims =
    size === "md"
      ? "w-12 h-12"
      : "w-6 h-6";
  return (
    <span
      className={cn(
        "rounded-full flex-shrink-0 inline-flex items-center justify-center overflow-hidden",
        dims,
        size === "md"
          ? "border-2 border-white shadow-md ring-1 ring-gold-400/40 bg-white"
          : "border border-white shadow-sm ring-1 ring-gold-400/30 bg-white",
      )}
    >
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
  isRtl,
  t,
}: {
  post: BlogListItem;
  locale: "ar" | "en";
  isRtl: boolean;
  t: ReturnType<typeof useLanguage>["t"];
}) {
  const title = pickLocalized(post.titleAr, post.titleEn, locale);
  const excerpt = pickLocalized(post.excerptAr, post.excerptEn, locale);
  // The public site always credits the team — the individual author
  // name stays private (visible only inside the admin dashboard).
  const authorName = t.blog.authorFallback;
  const dateStr = post.publishedAt || post.createdAt;
  const tags = parseTags(post.tags).slice(0, 3);
  const ReadMoreIcon = isRtl ? ArrowLeft : ArrowRight;

  return (
    <Link
      href={`/blog/${post.slug}`}
      className="group bg-white rounded-3xl overflow-hidden border border-brand-50 shadow-premium hover:shadow-lg hover:-translate-y-1 transition-all duration-300 flex flex-col"
    >
      {/* Cover — next/image (optimizer-served AVIF/WebP at the grid
          slot's size; the relative aspect-[16/10] container reserves
          the layout so there is no CLS). Remote URLs fall back to a
          plain <img> inside BlogCover. */}
      <div className="relative aspect-[16/10] overflow-hidden bg-cream">
        {post.coverImage ? (
          <BlogCover
            src={post.coverImage}
            alt={title}
            sizes="(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 100vw"
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-brand-50 to-cream">
            <Newspaper className="h-12 w-12 text-brand-200" />
          </div>
        )}
        {post.views > 0 && (
          <div className="absolute top-3 left-3">
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-black/60 text-white backdrop-blur-md">
              <Eye className="h-3 w-3" />
              {post.views.toLocaleString(locale === "ar" ? "ar-SD" : "en-US")}
            </span>
          </div>
        )}
      </div>

      {/* Body */}
      <div className="p-5 flex-1 flex flex-col">
        {/* Tags */}
        {tags.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap mb-3">
            {tags.map((tag, idx) => (
              <span
                key={idx}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-brand-50 text-brand-700"
              >
                <Tag className="h-2.5 w-2.5" />
                {tag}
              </span>
            ))}
          </div>
        )}

        {/* Title */}
        <h3 className="font-display font-bold text-lg text-ink leading-snug mb-2 line-clamp-2 group-hover:text-brand-600 transition">
          {title}
        </h3>

        {/* Excerpt */}
        {excerpt && (
          <p className="text-sm text-ink-soft leading-relaxed line-clamp-3 mb-4">
            {excerpt}
          </p>
        )}

        {/* Meta */}
        <div className="mt-auto pt-3 border-t border-brand-50 space-y-2">
          <div className="flex items-center gap-2 text-xs text-ink-soft">
            <TeamAvatar size="sm" />
            <span className="font-semibold text-ink truncate">{authorName}</span>
          </div>
          <div className="flex items-center justify-between text-xs text-ink-soft">
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5" />
              {formatDate(dateStr, locale)}
            </span>
            <span className="inline-flex items-center gap-1 font-semibold text-brand-600 group-hover:gap-2 transition-all">
              {t.blog.readMore}
              <ReadMoreIcon className="h-3.5 w-3.5" />
            </span>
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
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-8">
      {[1, 2, 3, 4, 5, 6].map((i) => (
        <div
          key={i}
          className="bg-white rounded-3xl overflow-hidden border border-brand-50 shadow-premium"
        >
          <div className="aspect-[16/10] bg-cream-dark/50 skeleton-box" />
          <div className="p-5 space-y-3">
            <div className="h-3 w-1/3 rounded bg-cream-dark/50 skeleton-box" />
            <div className="h-5 w-3/4 rounded bg-cream-dark/50 skeleton-box" />
            <div className="h-5 w-1/2 rounded bg-cream-dark/50 skeleton-box" />
            <div className="h-3 w-full rounded bg-cream-dark/50 skeleton-box" />
            <div className="h-3 w-5/6 rounded bg-cream-dark/50 skeleton-box" />
            <div className="flex items-center justify-between pt-3 mt-3 border-t border-brand-50">
              <div className="h-3 w-20 rounded bg-cream-dark/50 skeleton-box" />
              <div className="h-3 w-16 rounded bg-cream-dark/50 skeleton-box" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

