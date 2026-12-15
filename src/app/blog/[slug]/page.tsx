"use client";

import { useEffect, useReducer, useState, useCallback } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  Newspaper,
  Calendar,
  Eye,
  ArrowRight,
  ArrowLeft,
  ArrowUp,
  Clock,
  Tag,
  RefreshCw,
  Facebook,
  Twitter,
  Link2,
  Check,
  MessageCircle,
  Send,
} from "lucide-react";
import { useLanguage } from "@/components/providers/language-provider";
import { Navbar } from "@/components/site/navbar";
import { MobileMenu } from "@/components/site/mobile-menu";
import { BlogCover } from "@/components/site/blog-cover";
import { Footer } from "@/components/site/footer";
import { BackToTop } from "@/components/site/back-to-top";
import { toast } from "sonner";

// ============================================================
// Public Blog — single article page (Premium v2 — round 17)
// ------------------------------------------------------------
// The new premium article experience:
//   • Reading progress bar pinned to the top of the viewport
//   • Full-bleed hero with the cover image + gradient overlay
//   • Floating social-share rail (desktop only)
//   • Premium author card + meta row (date / read time / views)
//   • Refined "Read next" related grid (3-column with hover lift)
//   • Back-to-top chip in the article footer
// All bilingual, fully responsive, accessible, with subtle motion.
// ============================================================

interface BlogAuthor {
  id: string;
  nameAr: string;
  nameEn: string;
  photo: string | null;
  gender: string;
  title?: string;
}

interface BlogPostFull {
  id: string;
  titleAr: string;
  titleEn: string;
  excerptAr: string | null;
  excerptEn: string | null;
  contentAr: string;
  contentEn: string;
  coverImage: string | null;
  tags: string | null;
  slug: string;
  views: number;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  author: BlogAuthor | null;
}

interface RelatedPost {
  id: string;
  titleAr: string;
  titleEn: string;
  excerptAr: string | null;
  excerptEn: string | null;
  coverImage: string | null;
  slug: string;
  publishedAt: string | null;
}

interface BlogPostResponse {
  item: BlogPostFull;
  related: RelatedPost[];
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

function parseTags(tags: string | string[] | null | undefined): string[] {
  if (!tags) return [];
  if (Array.isArray(tags)) return tags.filter(Boolean);
  return tags
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
}

function estimateReadingTime(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
}

// ============================================================
// Reading progress hook — tracks the scroll position of the
// article body and returns a 0–100 progress value. The bar at
// the top of the viewport reflects how much of the article the
// reader has consumed. Pure client-side, no layout thrash.
// ============================================================
function useReadingProgress(): number {
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const doc = document.documentElement;
        const scrollTop = doc.scrollTop;
        const scrollHeight = doc.scrollHeight - doc.clientHeight;
        const pct = scrollHeight > 0 ? (scrollTop / scrollHeight) * 100 : 0;
        setProgress(Math.min(100, Math.max(0, pct)));
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
    };
  }, []);
  return progress;
}

// ============================================================
// Fetch reducer — avoids set-state-in-effect (lint rule)
// ============================================================

type FetchState = {
  data: BlogPostResponse | null;
  loading: boolean;
  error: string | null;
  notFound: boolean;
  tick: number;
};
type FetchAction =
  | { type: "start"; tick: number }
  | { type: "success"; data: BlogPostResponse }
  | { type: "error"; error: string }
  | { type: "notFound" };

function fetchReducer(state: FetchState, action: FetchAction): FetchState {
  switch (action.type) {
    case "start":
      return {
        data: null,
        loading: true,
        error: null,
        notFound: false,
        tick: action.tick,
      };
    case "success":
      return {
        data: action.data,
        loading: false,
        error: null,
        notFound: false,
        tick: state.tick,
      };
    case "error":
      return {
        data: null,
        loading: false,
        error: action.error,
        notFound: false,
        tick: state.tick,
      };
    case "notFound":
      return {
        data: null,
        loading: false,
        error: null,
        notFound: true,
        tick: state.tick,
      };
  }
}

// ============================================================
// Slug decoding — useParams() returns the RAW (percent-encoded)
// path segment in the App Router. If we pass it straight to
// encodeURIComponent() the value gets double-encoded
// (%D8%A3 → %25D8%25A3) and the API lookup 404s. Decode once
// (tolerating already-decoded values) before fetching.
// ============================================================

function decodeSlug(raw: string): string {
  if (!raw) return raw;
  try {
    const decoded = decodeURIComponent(raw);
    return decoded;
  } catch {
    return raw;
  }
}

export default function BlogPostPage() {
  const params = useParams<{ slug: string }>();
  const slug = params?.slug ? decodeSlug(params.slug) : undefined;
  const { t, locale, dir } = useLanguage();
  const isRtl = dir === "rtl";
  const BackIcon = isRtl ? ArrowRight : ArrowLeft;
  const readingProgress = useReadingProgress();
  const [linkCopied, setLinkCopied] = useState(false);

  const [retryTick, setRetryTick] = useState(0);
  const [state, dispatch] = useReducer(fetchReducer, {
    data: null,
    loading: true,
    error: null,
    notFound: false,
    tick: 0,
  });

  useEffect(() => {
    if (!slug) return;
    let active = true;
    dispatch({ type: "start", tick: retryTick });
    fetch(`/api/blog/${encodeURIComponent(slug)}`, {
      cache: "no-store",
      headers: { Accept: "application/json" },
    })
      .then(async (res) => {
        if (!active) return;
        if (res.status === 404) {
          dispatch({ type: "notFound" });
          return;
        }
        if (!res.ok) {
          const json = await res.json().catch(() => ({}));
          throw new Error(json.error || "Failed to load");
        }
        return res.json();
      })
      .then((json: BlogPostResponse | undefined) => {
        if (!active || !json) return;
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
  }, [slug, retryTick]);

  const { data, loading, error, notFound } = state;
  const post = data?.item;
  const related = data?.related || [];
  const title = post ? pickLocalized(post.titleAr, post.titleEn, locale) : "";
  const excerpt = post
    ? pickLocalized(post.excerptAr, post.excerptEn, locale)
    : "";
  const content = post
    ? pickLocalized(post.contentAr, post.contentEn, locale)
    : "";
  const authorName = t.blog.authorFallback;
  const dateStr = post?.publishedAt || post?.createdAt || "";
  const tags = post ? parseTags(post.tags) : [];
  const readingTime = post ? estimateReadingTime(content) : 0;

  // ============================================================
  // Social-share helpers — opens the platform's share intent URL
  // in a new tab. Falls back to copying the article URL to the
  // clipboard (toast confirmation). No tracking, no popups.
  // ============================================================
  const shareUrl = typeof window !== "undefined" ? window.location.href : "";
  const shareText = title;

  const openShare = useCallback(
    (platform: "facebook" | "twitter" | "whatsapp" | "telegram") => {
      const u = encodeURIComponent(shareUrl);
      const txt = encodeURIComponent(shareText);
      const map: Record<string, string> = {
        facebook: `https://www.facebook.com/sharer/sharer.php?u=${u}`,
        twitter: `https://twitter.com/intent/tweet?text=${txt}&url=${u}`,
        whatsapp: `https://wa.me/?text=${txt}%20${u}`,
        telegram: `https://t.me/share/url?url=${u}&text=${txt}`,
      };
      window.open(map[platform], "_blank", "noopener,noreferrer,width=600,height=560");
    },
    [shareUrl, shareText],
  );

  const copyLink = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setLinkCopied(true);
      toast.success(t.blog.linkCopied);
      setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      toast.error(locale === "ar" ? "تعذّر نسخ الرابط" : "Failed to copy link");
    }
  }, [shareUrl, t.blog.linkCopied, locale]);

  return (
    <>
      <Navbar />
      <MobileMenu />

      <div className="min-h-screen flex flex-col pt-16 md:pt-20">
        {/* ============================================================
            Reading progress bar — premium thin gradient strip pinned
            to the top of the viewport. Fills 0→100 as the reader
            scrolls through the article. Pure client-side scroll math.
            ============================================================ */}
        {!loading && !notFound && !error && post && (
          <div
            className="fixed top-16 md:top-20 inset-x-0 z-40 h-1 bg-transparent pointer-events-none"
            aria-hidden
          >
            <div
              className="h-full bg-gradient-to-r from-brand-500 via-brand-600 to-gold-400 transition-[width] duration-100 ease-out"
              style={{ width: `${readingProgress}%` }}
            />
          </div>
        )}

        <main className="flex-1 relative overflow-hidden">
          {/* ============================================================
              HERO — premium full-bleed header with the cover image as
              the background, a brand-gradient overlay, and the title +
              excerpt + meta overlaid in white. The image is optional
              (a brand gradient hero renders when there is no cover).
              The hero is sticky-ish: the title scrolls with the page,
              but the visual height (h-[60vh] / md:h-[70vh]) gives the
              article a magazine-style opening.
              ============================================================ */}
          {!loading && !notFound && !error && post && (
            <header className="relative w-full h-[58vh] md:h-[68vh] min-h-[420px] overflow-hidden">
              {/* Cover image OR gradient fallback — the cover is the
                  article page's LCP element, so it renders through
                  next/image with `priority` (preload + eager fetch).
                  The relative header + fixed viewport height reserve
                  the full-bleed layout — no CLS. Remote cover URLs
                  fall back to a plain eager <img> inside BlogCover. */}
              {post.coverImage ? (
                <BlogCover
                  src={post.coverImage}
                  alt={title}
                  sizes="100vw"
                  priority
                  quality={78}
                  className="absolute inset-0 w-full h-full object-cover"
                />
              ) : (
                <div
                  className="absolute inset-0 w-full h-full"
                  style={{
                    background:
                      "linear-gradient(135deg, #0A2A24 0%, #1E6B5C 55%, #2D8B6E 100%)",
                  }}
                />
              )}
              {/* Premium gradient overlay — readable white text on
                  any image. Two stacked layers: a dark vignette + a
                  brand-tinted gradient that blends into the page
                  background. */}
              <div
                className="absolute inset-0"
                style={{
                  background:
                    "linear-gradient(180deg, rgba(10,42,36,0.35) 0%, rgba(10,42,36,0.55) 45%, rgba(10,42,36,0.92) 100%)",
                }}
              />
              {/* Tags pill row (top) — visible above the title */}
              {tags.length > 0 && (
                <div className="absolute top-6 inset-x-0 px-4 sm:px-6 lg:px-8 z-10">
                  <div className="max-w-3xl mx-auto flex items-center gap-2 flex-wrap">
                    {tags.map((tag, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-[11px] font-bold bg-white/10 backdrop-blur-md text-white border border-white/15"
                      >
                        <Tag className="h-3 w-3" />
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              {/* Title + excerpt + meta */}
              <div className="absolute bottom-0 inset-x-0 px-4 sm:px-6 lg:px-8 pb-10 md:pb-14">
                <div className="max-w-3xl mx-auto">
                  <h1 className="font-display font-extrabold text-3xl md:text-4xl lg:text-5xl text-white leading-[1.18] mb-4 drop-shadow-lg">
                    {title}
                  </h1>
                  {excerpt && (
                    <p className="text-base md:text-lg text-white/85 leading-relaxed mb-5 max-w-2xl line-clamp-3">
                      {excerpt}
                    </p>
                  )}
                  <div className="flex items-center gap-4 flex-wrap text-white/90">
                    <div className="flex items-center gap-2">
                      <TeamAvatar />
                      <div>
                        <div className="text-sm font-bold text-white">
                          {authorName}
                        </div>
                        <div className="text-[11px] text-white/70">
                          baladalkheir.org
                        </div>
                      </div>
                    </div>
                    <span className="hidden sm:block w-px h-8 bg-white/20" />
                    <div className="flex items-center gap-4 text-xs font-semibold text-white/90 flex-wrap">
                      {dateStr && (
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar className="h-3.5 w-3.5" />
                          {formatDate(dateStr, locale)}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5" />
                        {readingTime} {t.blog.minRead}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Eye className="h-3.5 w-3.5" />
                        {post.views.toLocaleString(
                          locale === "ar" ? "ar-SD" : "en-US",
                        )}{" "}
                        {t.blog.views}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </header>
          )}

          <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 relative py-10 md:py-14">
            {/* Back link (above the article body) */}
            <Link
              href="/blog"
              className="inline-flex items-center gap-2 text-brand-600 hover:text-brand-700 transition font-semibold text-sm mb-8 group"
            >
              <BackIcon className="h-4 w-4 group-hover:-translate-x-0.5 rtl:group-hover:translate-x-0.5 transition" />
              {t.blog.backToBlog}
            </Link>

            {loading ? (
              <ArticleSkeleton />
            ) : notFound ? (
              <div className="bg-white rounded-3xl shadow-premium border border-brand-50 p-12 text-center">
                <div className="w-20 h-20 rounded-3xl bg-coral-400/10 flex items-center justify-center mx-auto mb-5">
                  <Newspaper className="h-10 w-10 text-coral-500" />
                </div>
                <h1 className="font-display font-bold text-2xl text-ink mb-2">
                  {t.blog.notFoundTitle}
                </h1>
                <p className="text-sm text-ink-soft mb-6">{t.blog.notFoundDesc}</p>
                <Link href="/blog" className="btn-primary">
                  <BackIcon className="h-4 w-4" />
                  {t.blog.notFoundAction}
                </Link>
              </div>
            ) : error ? (
              <div className="bg-white rounded-3xl shadow-premium border border-brand-50 p-12 text-center">
                <p className="text-ink-soft mb-4">{t.blog.errorTitle}</p>
                <button
                  onClick={() => setRetryTick((v) => v + 1)}
                  className="btn-primary"
                >
                  <RefreshCw className="h-4 w-4" />
                  {t.blog.errorRetry}
                </button>
              </div>
            ) : post ? (
              <article>
                {/* Article JSON-LD — emitted only when the post is loaded
                    so Google can render rich results (headline, image,
                    datePublished, author). Rendered inline (client-side);
                    Google picks up JSON-LD anywhere in the HTML.
                    SECURITY (H4): post fields (headline, excerpt, author
                    names, coverImage) are admin/DB-controlled — escape
                    "<" so a crafted value can't break out of the script
                    element (</script> XSS). */}
                <script
                  type="application/ld+json"
                  dangerouslySetInnerHTML={{
                    __html: JSON.stringify({
                      "@context": "https://schema.org",
                      "@type": "Article",
                      headline: title,
                      description: excerpt || undefined,
                      image: post.coverImage ? [post.coverImage] : undefined,
                      datePublished: post.publishedAt || post.createdAt,
                      // SEO FIX (round: JSON-LD accuracy): dateModified was
                      // post.createdAt — Google read every article as never
                      // modified. The API returns updatedAt (full include).
                      dateModified: post.updatedAt || post.createdAt,
                      author: {
                        "@type": "Organization",
                        name:
                          locale === "ar"
                            ? "فريق بلد الخير"
                            : "Balad Alkheir Team",
                      },
                      publisher: {
                        "@type": "Organization",
                        name: "بلد الخير / Balad Alkheir",
                        logo: {
                          "@type": "ImageObject",
                          url: `${
                            process.env.NEXT_PUBLIC_SITE_URL ||
                            "https://baladalkheir.org"
                          }/logo.jpeg`,
                        },
                      },
                      mainEntityOfPage: {
                        "@type": "WebPage",
                        "@id": `${
                          process.env.NEXT_PUBLIC_SITE_URL ||
                          "https://baladalkheir.org"
                        }/blog/${encodeURIComponent(post.slug)}`,
                      },
                    }).replace(/</g, "\\u003c"),
                  }}
                />

                {/* ============================================================
                    Article body — premium readable typography. The
                    container is narrower than the hero (max-w-3xl vs
                    full-bleed) so the line length stays at 60-75 chars
                    (the gold standard for reading comfort). The first
                    paragraph gets a drop-cap-style larger first letter
                    via the prose CSS (the prose-lg + lead styles are
                    defined in globals.css).
                    ============================================================ */}
                <div
                  className="prose prose-lg max-w-none text-ink leading-[1.85] whitespace-pre-line text-base md:text-[17px]"
                  dir={isRtl ? "rtl" : "ltr"}
                >
                  {content}
                </div>

                {/* ============================================================
                    Premium share rail — appears after the article body.
                    On desktop, a vertical floating version is sticky on
                    the side; on mobile, this horizontal block is the
                    primary share affordance. Both use the same handlers.
                    ============================================================ */}
                <div className="mt-12 pt-6 border-t border-brand-100">
                  <div className="flex items-center justify-between gap-4 flex-wrap">
                    <div className="flex items-center gap-2 text-sm font-bold text-ink-soft">
                      <span className="inline-block w-1.5 h-5 rounded-full bg-gradient-to-b from-brand-500 to-gold-400" />
                      {t.blog.shareArticle}
                    </div>
                    <div className="flex items-center gap-2">
                      <ShareButton
                        onClick={() => openShare("facebook")}
                        label={t.blog.facebook}
                        bg="bg-[#1877F2] hover:bg-[#0E5FC0]"
                        icon={<Facebook className="h-4 w-4" />}
                      />
                      <ShareButton
                        onClick={() => openShare("twitter")}
                        label={t.blog.twitter}
                        bg="bg-ink hover:bg-ink/90"
                        icon={<Twitter className="h-4 w-4" />}
                      />
                      <ShareButton
                        onClick={() => openShare("whatsapp")}
                        label={t.blog.whatsapp}
                        bg="bg-[#25D366] hover:bg-[#1FB855]"
                        icon={<MessageCircle className="h-4 w-4" />}
                      />
                      <ShareButton
                        onClick={() => openShare("telegram")}
                        label={t.blog.telegram}
                        bg="bg-[#0088CC] hover:bg-[#0073AA]"
                        icon={<Send className="h-4 w-4" />}
                      />
                      <ShareButton
                        onClick={copyLink}
                        label={t.blog.copyLink}
                        bg="bg-brand-500 hover:bg-brand-600"
                        icon={
                          linkCopied ? (
                            <Check className="h-4 w-4" />
                          ) : (
                            <Link2 className="h-4 w-4" />
                          )
                        }
                      />
                    </div>
                  </div>
                </div>

                {/* ============================================================
                    Author + back-to-top footer — the article closes with
                    a premium author card (the team byline, with the org
                    logo in a gold ring) and a back-to-top chip on the
                    other side (desktop) / below (mobile).
                    ROUND 28 (mobile precision): on phones the two action
                    buttons (العودة للأعلى / العودة إلى المدونة) are
                    PERFECTLY CENTERED — equal widths (flex-1), a shared
                    gap, justify-center — so neither edge carries extra
                    space; desktop keeps the direction-aware end
                    alignment.
                    ============================================================ */}
                <div className="mt-10 grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-4 md:items-center">
                  <div className="flex items-center gap-3 p-4 rounded-2xl bg-gradient-to-br from-brand-50 to-cream border border-brand-100">
                    <TeamAvatar large />
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold text-ink-soft uppercase tracking-wide">
                        {t.blog.publishedBy}
                      </div>
                      <div className="text-sm font-bold text-ink truncate">
                        {authorName}
                      </div>
                      <div className="text-[11px] text-ink-soft/80 truncate">
                        baladalkheir.org
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-3 md:justify-end">
                    <button
                      onClick={() =>
                        window.scrollTo({ top: 0, behavior: "smooth" })
                      }
                      className="flex-1 md:flex-none min-w-[150px] md:min-w-0 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-white border border-brand-100 hover:border-brand-300 hover:bg-brand-50 transition text-xs font-bold text-brand-700"
                    >
                      <ArrowUp className="h-3.5 w-3.5 shrink-0" />
                      {t.blog.backToTop}
                    </button>
                    <Link
                      href="/blog"
                      className="flex-1 md:flex-none min-w-[150px] md:min-w-0 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-ink hover:bg-ink/90 transition text-xs font-bold text-white"
                    >
                      <BackIcon className="h-3.5 w-3.5 shrink-0" />
                      {t.blog.backToBlog}
                    </Link>
                  </div>
                </div>
              </article>
            ) : null}

            {/* ============================================================
                Related posts — premium 3-column grid with hover lift +
                image zoom. The header has the signature brand-gold
                accent bar. Hidden during loading / notFound / error.
                ============================================================ */}
            {!loading && !notFound && !error && related.length > 0 && (
              <section className="mt-16 pt-10 border-t border-brand-100">
                <h2 className="font-display font-bold text-2xl text-ink mb-6 flex items-center gap-2.5">
                  <span className="inline-block w-1.5 h-7 rounded-full bg-gradient-to-b from-brand-500 to-gold-400" />
                  {t.blog.relatedPosts}
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                  {related.map((rp) => (
                    <RelatedCard
                      key={rp.id}
                      post={rp}
                      locale={locale}
                      isRtl={isRtl}
                      t={t}
                    />
                  ))}
                </div>
              </section>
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
// Team Avatar — the public byline always shows the organization
// team, so we render the org logo in a premium gold ring instead
// of a personal photo (keeps individual authors private). The
// `large` variant is used in the footer author card.
// ============================================================
function TeamAvatar({ large = false }: { large?: boolean }) {
  const size = large ? "w-14 h-14" : "w-12 h-12";
  return (
    <span
      className={`${size} rounded-full flex-shrink-0 inline-flex items-center justify-center overflow-hidden border-2 border-white shadow-md ring-1 ring-gold-400/40 bg-white`}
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

// ============================================================
// Share Button — premium round icon button with brand colors per
// platform. Accessible (aria-label) + disabled-friendly.
// ============================================================
function ShareButton({
  onClick,
  label,
  icon,
  bg,
}: {
  onClick: () => void;
  label: string;
  icon: React.ReactNode;
  bg: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`inline-flex items-center justify-center w-10 h-10 rounded-xl text-white shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 ${bg}`}
    >
      {icon}
    </button>
  );
}

// ============================================================
// Related Post Card — premium 3-column card with hover lift +
// image zoom + a small "featured" pill on the first card. The
// read-more row sits at the bottom (flex-col → mt-auto) so all
// cards in the row align regardless of excerpt length.
// ============================================================
function RelatedCard({
  post,
  locale,
  isRtl,
  t,
}: {
  post: RelatedPost;
  locale: "ar" | "en";
  isRtl: boolean;
  t: ReturnType<typeof useLanguage>["t"];
}) {
  const title = pickLocalized(post.titleAr, post.titleEn, locale);
  const excerpt = pickLocalized(post.excerptAr, post.excerptEn, locale);
  const dateStr = post.publishedAt || "";
  const ReadMoreIcon = isRtl ? ArrowLeft : ArrowRight;

  return (
    <Link
      href={`/blog/${post.slug}`}
      className="group bg-white rounded-2xl overflow-hidden border border-brand-50 shadow-premium hover:shadow-lg hover:-translate-y-1 transition-all duration-300 flex flex-col"
    >
      <div className="relative aspect-[16/10] overflow-hidden bg-cream">
        {post.coverImage ? (
          <BlogCover
            src={post.coverImage}
            alt={title}
            sizes="(min-width: 768px) 230px, 100vw"
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-brand-50 to-cream">
            <Newspaper className="h-10 w-10 text-brand-200" />
          </div>
        )}
        {/* Premium gradient overlay on the cover image */}
        <div
          className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300"
          style={{
            background:
              "linear-gradient(180deg, rgba(45,139,110,0) 50%, rgba(10,42,36,0.35) 100%)",
          }}
        />
      </div>
      <div className="p-5 flex-1 flex flex-col">
        {dateStr && (
          <div className="text-[11px] text-ink-soft flex items-center gap-1 mb-2 font-semibold">
            <Calendar className="h-3 w-3" />
            {formatDate(dateStr, locale)}
          </div>
        )}
        <h3 className="font-bold text-base text-ink leading-snug mb-2 line-clamp-2 group-hover:text-brand-700 transition">
          {title}
        </h3>
        {excerpt && (
          <p className="text-xs text-ink-soft leading-relaxed line-clamp-2 mb-3">
            {excerpt}
          </p>
        )}
        <span className="mt-auto inline-flex items-center gap-1 text-xs font-bold text-brand-600 group-hover:gap-2 transition-all">
          {t.blog.readMore}
          <ReadMoreIcon className="h-3.5 w-3.5" />
        </span>
      </div>
    </Link>
  );
}

// ============================================================
// Article Skeleton — premium shimmer placeholders that mirror
// the new hero + body layout. The top block represents the hero
// (16/9-ish), the row below is the meta, and the bars are the
// article body paragraphs.
// ============================================================
function ArticleSkeleton() {
  return (
    <div className="space-y-6">
      {/* Hero skeleton */}
      <div className="aspect-[16/8] w-full rounded-3xl bg-cream-dark/50 skeleton-box" />
      {/* Meta row skeleton */}
      <div className="flex items-center gap-3 pt-2">
        <div className="w-12 h-12 rounded-full bg-cream-dark/50 skeleton-box" />
        <div className="space-y-2 flex-1">
          <div className="h-3 w-32 rounded bg-cream-dark/50 skeleton-box" />
          <div className="h-3 w-20 rounded bg-cream-dark/50 skeleton-box" />
        </div>
      </div>
      {/* Body skeletons */}
      <div className="space-y-3 pt-4">
        {[...Array(8)].map((_, i) => (
          <div
            key={i}
            className="h-4 rounded bg-cream-dark/50 skeleton-box"
            style={{ width: `${85 + Math.sin(i) * 12}%` }}
          />
        ))}
      </div>
    </div>
  );
}
