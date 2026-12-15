"use client";

import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import dynamic from "next/dynamic";
import {
  Images,
  Play,
  FolderOpen,
  ArrowDownWideNarrow,
  Search,
  X,
  ArrowRight,
  ArrowLeft,
  Loader2,
  RefreshCw,
  MapPin,
  CalendarDays,
  Tag,
  HeartHandshake,
  Sprout,
  GraduationCap,
  Users,
  Heart,
  HandHeart,
  HandHelping,
  HandCoins,
  Gift,
  BookOpen,
  School,
  Award,
  Briefcase,
  Wheat,
  Droplet,
  CloudRain,
  TreePine,
  Landmark,
  Flag,
  Globe,
  Leaf,
  Sun,
  Home,
  Hospital,
  Stethoscope,
  Shirt,
  Utensils,
  Apple,
  Carrot,
  Drama,
  Music,
  Camera,
  Film,
  Mic,
  Newspaper,
  Megaphone,
  Phone,
  Mail,
  Map,
  Compass,
  Trophy,
  Target,
  Rocket,
  Sparkles,
  Star,
  Calendar,
  Clock,
  ShieldCheck,
} from "lucide-react";
import { useLanguage } from "@/components/providers/language-provider";
import { Navbar } from "@/components/site/navbar";
import { MobileMenu } from "@/components/site/mobile-menu";
import { Footer } from "@/components/site/footer";
import { BackToTop } from "@/components/site/back-to-top";
import { Preloader } from "@/components/site/preloader";
import { Reveal } from "@/components/site/reveal";
import { useUIStore, type MediaItem } from "@/lib/store/ui-store";
import {
  BADGE_STYLES,
  pickMediaLocation,
  pickMediaTitle,
  pickMediaDescription,
  getCategoryColor,
  getCategoryIcon,
  getCategoryLabel,
  type ApiMediaItem,
  type PublicMediaCategory,
} from "@/components/site/media-gallery";
import { cn } from "@/lib/utils";

// Lazy-load the Lightbox overlay (heavy)
const Lightbox = dynamic(
  () => import("@/components/site/lightbox").then((m) => m.Lightbox),
  { ssr: false, loading: () => null }
);

type MediaType = "PHOTO" | "VIDEO";

// Explicit icon map (replaces the old star-import of the lucide index,
// which pulled every icon into the JS bundle and killed tree-shaking).
// Keys are the PascalCase lucide names stored in the DB `icon` column —
// the curated set mirrors the admin category icon picker (ICON_OPTIONS
// in src/app/admin/media/page.tsx) and covers the seeded defaults in
// prisma/seed.ts (HeartHandshake, Sprout, GraduationCap, Users).
const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  Tag,
  HeartHandshake,
  Sprout,
  GraduationCap,
  Users,
  Heart,
  HandHeart,
  HandHelping,
  HandCoins,
  Gift,
  BookOpen,
  School,
  Award,
  Briefcase,
  Wheat,
  Droplet,
  CloudRain,
  TreePine,
  Landmark,
  Flag,
  Globe,
  Leaf,
  Sun,
  Home,
  Hospital,
  Stethoscope,
  Shirt,
  Utensils,
  Apple,
  Carrot,
  Drama,
  Music,
  Camera,
  Film,
  Mic,
  Newspaper,
  Megaphone,
  Phone,
  Mail,
  Map,
  Compass,
  Trophy,
  Target,
  Rocket,
  Sparkles,
  Star,
  Calendar,
  Clock,
  ShieldCheck,
};

// Resolve an icon component by name. Falls back to Tag, then Images.
function resolveIcon(name: string): React.ComponentType<{ className?: string }> {
  return ICONS[name] || Tag || Images;
}

// ============================================================
// Fetch reducer — avoids set-state-in-effect (lint rule)
// ============================================================
type FetchState = {
  items: ApiMediaItem[];
  total: number;
  page: number;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
};

type FetchAction =
  | { type: "start" }
  | { type: "startMore" }
  | { type: "success"; items: ApiMediaItem[]; total: number; page: number; mode: "replace" | "append" }
  | { type: "error"; error: string };

function fetchReducer(state: FetchState, action: FetchAction): FetchState {
  switch (action.type) {
    case "start":
      return { items: [], total: 0, page: 1, loading: true, loadingMore: false, error: null };
    case "startMore":
      return { ...state, loadingMore: true };
    case "success":
      return {
        items: action.mode === "append" ? [...state.items, ...action.items] : action.items,
        total: action.total,
        page: action.page,
        loading: false,
        loadingMore: false,
        error: null,
      };
    case "error":
      return { ...state, loading: false, loadingMore: false, error: action.error };
  }
}

const PAGE_SIZE = 24;

function formatDate(dateStr: string, locale: "ar" | "en"): string {
  try {
    return new Date(dateStr).toLocaleDateString(
      locale === "ar" ? "ar-SD" : "en-US",
      { year: "numeric", month: "long", day: "numeric" },
    );
  } catch {
    return "";
  }
}

export default function GalleryPage() {
  const { t, locale, dir } = useLanguage();
  const { openLightbox } = useUIStore();
  const isRtl = dir === "rtl";
  const BackIcon = isRtl ? ArrowRight : ArrowLeft;

  const [catFilter, setCatFilter] = useState<"all" | string>("all");
  const [typeFilter, setTypeFilter] = useState<"all" | MediaType>("all");
  const [sort, setSort] = useState<"newest" | "oldest">("newest");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [tick, setTick] = useState(0);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Dynamic categories — fetched once. Used for filter chips + per-item colors.
  const [categories, setCategories] = useState<PublicMediaCategory[]>([]);
  useEffect(() => {
    let active = true;
    fetch("/api/media-categories", { cache: "no-store" })
      .then((r) => r.json())
      .then((data: { items?: PublicMediaCategory[] }) => {
        if (!active) return;
        if (data.items && data.items.length > 0) setCategories(data.items);
      })
      .catch(() => {
        /* silent */
      });
    return () => {
      active = false;
    };
  }, []);

  const [state, dispatch] = useReducer(fetchReducer, {
    items: [],
    total: 0,
    page: 1,
    loading: true,
    loadingMore: false,
    error: null,
  });

  const onSearchChange = (val: string) => {
    setSearch(val);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      setDebouncedSearch(val);
    }, 350);
  };

  const clearSearch = () => {
    setSearch("");
    setDebouncedSearch("");
  };

  // ---------- Fetch page 1 whenever filters / search / refresh change ----------
  useEffect(() => {
    let active = true;
    dispatch({ type: "start" });
    const params = new URLSearchParams();
    params.set("page", "1");
    params.set("limit", String(PAGE_SIZE));
    params.set("sort", sort);
    if (typeFilter !== "all") params.set("type", typeFilter.toLowerCase());
    if (catFilter !== "all") params.set("category", catFilter.toLowerCase());
    if (debouncedSearch) params.set("search", debouncedSearch);

    fetch(`/api/media?${params.toString()}&_=${tick}`, {
      cache: "no-store",
      headers: { Accept: "application/json" },
    })
      .then(async (res) => {
        if (!active) return null;
        if (!res.ok) {
          const json = await res.json().catch(() => ({}));
          throw new Error(json.error || "Failed to load");
        }
        return res.json() as Promise<{ items?: ApiMediaItem[]; total?: number; page?: number }>;
      })
      .then((json) => {
        if (!active || !json) return;
        const items = json.items || [];
        dispatch({
          type: "success",
          items,
          total: json.total || items.length,
          page: json.page || 1,
          mode: "replace",
        });
      })
      .catch((err: unknown) => {
        if (!active) return;
        const msg = err instanceof Error ? err.message : "Failed to load";
        dispatch({ type: "error", error: msg });
      });
    return () => {
      active = false;
    };
  }, [catFilter, typeFilter, sort, debouncedSearch, tick]);

  const g = t.mediaGallery;
  const hasMore = state.items.length < state.total;

  // ---------- Load more (appends next page) ----------
  const loadMore = async () => {
    if (state.loadingMore || !hasMore) return;
    dispatch({ type: "startMore" });
    const nextPage = state.page + 1;
    const params = new URLSearchParams();
    params.set("page", String(nextPage));
    params.set("limit", String(PAGE_SIZE));
    params.set("sort", sort);
    if (typeFilter !== "all") params.set("type", typeFilter.toLowerCase());
    if (catFilter !== "all") params.set("category", catFilter.toLowerCase());
    if (debouncedSearch) params.set("search", debouncedSearch);

    try {
      const res = await fetch(`/api/media?${params.toString()}`, {
        cache: "no-store",
        headers: { Accept: "application/json" },
      });
      if (!res.ok) throw new Error("Failed to load");
      const json = (await res.json()) as { items?: ApiMediaItem[]; total?: number; page?: number };
      dispatch({
        type: "success",
        items: json.items || [],
        total: json.total || state.total,
        page: json.page || nextPage,
        mode: "append",
      });
    } catch {
      dispatch({ type: "error", error: "Failed to load" });
    }
  };

  const clearFilters = () => {
    setCatFilter("all");
    setTypeFilter("all");
    setSort("newest");
    clearSearch();
  };

  const hasActiveFilters =
    catFilter !== "all" ||
    typeFilter !== "all" ||
    sort !== "newest" ||
    debouncedSearch !== "";

  const { loading, error, items, total } = state;

  // Memoize a stable index for the masonry "every 7th item large" pattern
  const renderedItems = useMemo(() => items, [items]);

  return (
    <>
      <Preloader />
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
                <Images className="h-7 w-7 md:h-8 md:w-8" />
              </div>
              <div>
                <span className="inline-block text-xs font-bold text-gold-300 bg-gold-400/10 px-3 py-1 rounded-full mb-2">
                  {g.tag}
                </span>
                <h1 className="font-display font-bold text-3xl md:text-4xl lg:text-5xl text-white leading-tight">
                  {g.pageHeroTitle}
                </h1>
              </div>
            </div>
            <p className="text-white/70 text-base md:text-lg leading-relaxed max-w-2xl">
              {g.pageHeroSubtitle}
            </p>
          </div>
        </section>

        <main className="flex-1 py-12 md:py-16 relative overflow-hidden">
          <div className="absolute top-0 inset-inline-end-0 w-80 h-80 bg-brand-100 rounded-full shape-blob opacity-20 pointer-events-none" />
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative">
            {/* Controls */}
            <div className="bg-white rounded-3xl shadow-premium border border-brand-50 p-4 md:p-6 mb-8 space-y-4">
              {/* Search */}
              <div className="relative">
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
                  placeholder={g.searchPlaceholder}
                  className={cn(
                    "w-full bg-cream/40 border border-brand-100 rounded-xl text-ink placeholder-ink-soft/60 text-sm shadow-sm focus:border-brand-400 focus:ring-2 focus:ring-brand-100 outline-none transition py-3",
                    isRtl ? "pr-12 pl-10" : "pl-12 pr-10",
                  )}
                  aria-label={g.search}
                />
                {search && (
                  <button
                    onClick={clearSearch}
                    className={cn(
                      "absolute top-1/2 -translate-y-1/2 w-7 h-7 flex items-center justify-center rounded-full bg-ink-soft/10 hover:bg-ink-soft/20 text-ink-soft transition",
                      isRtl ? "left-3" : "right-3",
                    )}
                    aria-label={t.nav.close}
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              {/* Filters row */}
              <div className="flex flex-col lg:flex-row gap-4 lg:items-center lg:justify-between">
                {/* Category filters — dynamic, with custom colors + icons */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-ink-soft uppercase tracking-wide me-2">
                    {g.categoryLabel}:
                  </span>
                  {/* "All" chip */}
                  <button
                    onClick={() => setCatFilter("all")}
                    className={cn(
                      "px-3 py-1.5 rounded-full text-xs font-medium border-2 transition flex items-center gap-1.5",
                      catFilter === "all"
                        ? "border-transparent text-white shadow-md"
                        : "bg-white border-brand-100 text-ink-soft hover:bg-brand-50"
                    )}
                    style={
                      catFilter === "all"
                        ? { backgroundColor: "#1E6B5C", borderColor: "#1E6B5C" }
                        : undefined
                    }
                  >
                    <Images className="h-3 w-3" />
                    {g.categoryFilters.all}
                  </button>
                  {categories.map((c) => {
                    const Icon = resolveIcon(c.icon);
                    const active = catFilter === c.name;
                    return (
                      <button
                        key={`cat-${c.name}`}
                        onClick={() => setCatFilter(c.name)}
                        className={cn(
                          "px-3 py-1.5 rounded-full text-xs font-medium border-2 transition flex items-center gap-1.5",
                          active
                            ? "border-transparent text-white shadow-md"
                            : "bg-white border-brand-100 text-ink-soft hover:bg-brand-50"
                        )}
                        style={
                          active
                            ? { backgroundColor: c.color, borderColor: c.color }
                            : undefined
                        }
                      >
                        <Icon className="h-3 w-3" />
                        {locale === "ar" ? c.nameAr : c.nameEn}
                      </button>
                    );
                  })}
                  {/* Fallback to hardcoded chips if categories haven't loaded yet */}
                  {categories.length === 0 &&
                    (
                      [
                        { key: "RELIEF", label: g.categoryFilters.relief },
                        { key: "EMPOWER", label: g.categoryFilters.empower },
                        { key: "TRAINING", label: g.categoryFilters.training },
                        { key: "PEACE", label: g.categoryFilters.peace },
                      ] as const
                    ).map((f) => (
                      <button
                        key={`cat-fb-${f.key}`}
                        onClick={() => setCatFilter(f.key)}
                        className={cn(
                          "px-3 py-1.5 rounded-full text-xs font-medium border-2 transition",
                          catFilter === f.key
                            ? "filter-btn active"
                            : "bg-white border-brand-100 text-ink-soft hover:bg-brand-50"
                        )}
                      >
                        {f.label}
                      </button>
                    ))}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {/* Type filters */}
                  <div className="flex items-center gap-2">
                    {(
                      [
                        { key: "all", label: g.typeFilters.all },
                        { key: "PHOTO", label: g.typeFilters.photo },
                        { key: "VIDEO", label: g.typeFilters.video },
                      ] as const
                    ).map((f) => (
                      <button
                        key={`type-${f.key}`}
                        onClick={() => setTypeFilter(f.key)}
                        className={cn(
                          "px-3 py-1.5 rounded-full text-xs font-medium border-2 transition",
                          typeFilter === f.key
                            ? "filter-btn active"
                            : "bg-white border-brand-100 text-ink-soft hover:bg-brand-50"
                        )}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  {/* Sort */}
                  <div className="flex items-center gap-2 text-sm">
                    <span className="text-ink-soft font-medium whitespace-nowrap">
                      {t.common.sort}
                    </span>
                    <div className="relative">
                      <select
                        value={sort}
                        onChange={(e) =>
                          setSort(e.target.value as "newest" | "oldest")
                        }
                        className="form-input !py-1.5 !px-3 !text-xs !w-auto appearance-none pe-8"
                        aria-label={t.common.sort}
                      >
                        <option value="newest">{t.common.newest}</option>
                        <option value="oldest">{t.common.oldest}</option>
                      </select>
                      <ArrowDownWideNarrow className="h-3.5 w-3.5 absolute top-1/2 -translate-y-1/2 end-3 text-ink-soft pointer-events-none rtl:rotate-180" />
                    </div>
                  </div>

                  {/* Clear filters */}
                  {hasActiveFilters && (
                    <button
                      onClick={clearFilters}
                      className="text-xs font-semibold text-coral-500 hover:text-coral-600 transition flex items-center gap-1"
                    >
                      <X className="h-3 w-3" />
                      {g.clearFilters}
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Load More button */}
            {/* Content */}
            {loading ? (
              <GallerySkeleton />
            ) : error ? (
              <div className="bg-white rounded-3xl shadow-premium border border-brand-50 p-10 text-center">
                <p className="text-ink-soft mb-4">{g.errorTitle}</p>
                <button
                  onClick={() => setTick((v) => v + 1)}
                  className="btn-primary"
                >
                  <RefreshCw className="h-4 w-4" />
                  {t.blog.errorRetry}
                </button>
              </div>
            ) : renderedItems.length === 0 ? (
              <div className="bg-white rounded-3xl shadow-premium border border-brand-50 p-12 text-center">
                <div className="w-20 h-20 rounded-3xl bg-brand-50 flex items-center justify-center mx-auto mb-5">
                  <FolderOpen className="h-10 w-10 text-brand-300" />
                </div>
                <h3 className="font-display font-bold text-xl text-ink mb-2">
                  {debouncedSearch || hasActiveFilters ? g.noResults : g.empty}
                </h3>
                <p className="text-sm text-ink-soft">{g.pageHeroSubtitle}</p>
              </div>
            ) : (
              <>
                {/* Masonry-style grid: alternating sizes for visual rhythm */}
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 md:gap-4 auto-rows-fr">
                  {renderedItems.map((item, idx) => {
                    const isVideo = item.type === "VIDEO";
                    const thumb = isVideo ? item.thumbnail : item.src;
                    // Make every 7th item a large feature cell
                    const isLarge = idx % 7 === 0;
                    const badgeText = isVideo
                      ? g.typeFilters.video
                      : g.typeFilters.photo;
                    const catColor = getCategoryColor(item.category, categories);
                    const catIconName = getCategoryIcon(item.category, categories);
                    const CatIcon = resolveIcon(catIconName);
                    const catLabel = getCategoryLabel(
                      item.category,
                      categories,
                      locale,
                      g.categoryFilters as unknown as Record<string, string>,
                    );
                    const localizedTitle = pickMediaTitle(item, locale);
                    const localizedLocation = pickMediaLocation(item, locale);
                    const localizedDescription = pickMediaDescription(item, locale);

                    return (
                      <Reveal
                        key={item.id}
                        delay={Math.min(idx * 20, 200)}
                        className={cn(
                          "gallery-item rounded-2xl skeleton-box relative group cursor-pointer",
                          isLarge && "col-span-2 row-span-2 aspect-square",
                          !isLarge && "aspect-square"
                        )}
                      >
                        {thumb ? (
                          <Image
                decoding="async"
                            src={thumb}
                            alt={localizedTitle}
                            fill
                            sizes={
                              isLarge
                                ? "(max-width: 768px) 100vw, 50vw"
                                : "(max-width: 768px) 50vw, 25vw"
                            }
                            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                            loading="lazy"
                          />
                        ) : (
                          <div className="w-full h-full bg-cream-dark/30" />
                        )}
                        {isVideo && (
                          <div className="media-play-icon">
                            <Play className="h-6 w-6" fill="currentColor" />
                          </div>
                        )}
                        <div
                          className={`media-type-badge ${
                            isVideo ? "badge-video" : "badge-photo"
                          }`}
                        >
                          {badgeText}
                        </div>

                        {/* Overlay with full metadata */}
                        <div className="overlay absolute inset-0 flex items-end p-4 md:p-5">
                          <div className="overlay-content text-white">
                            <span
                              className="text-xs px-3 py-1 rounded-full inline-flex items-center gap-1 mb-2"
                              style={{ backgroundColor: catColor }}
                            >
                              <CatIcon className="h-3 w-3" />
                              {catLabel}
                            </span>
                            {localizedTitle && (
                              <h3
                                className={cn(
                                  "font-display font-bold leading-tight",
                                  isLarge
                                    ? "text-xl md:text-2xl"
                                    : "text-sm md:text-base"
                                )}
                              >
                                {localizedTitle}
                              </h3>
                            )}
                            {/* Curated description preview (premium caption) */}
                            {localizedDescription && (
                              <p
                                className={cn(
                                  "text-white/75 leading-relaxed line-clamp-2 drop-shadow-sm",
                                  isLarge
                                    ? "text-xs md:text-sm max-w-md"
                                    : "text-[11px] md:text-xs"
                                )}
                              >
                                {localizedDescription}
                              </p>
                            )}
                            <div className="mt-2 space-y-1">
                              {localizedLocation && (
                                <p className="text-xs text-white/80 flex items-center gap-1">
                                  <MapPin className="h-3 w-3" />
                                  {localizedLocation}
                                </p>
                              )}
                              <p className="text-xs text-white/70 flex items-center gap-1">
                                <CalendarDays className="h-3 w-3" />
                                {formatDate(item.date, locale)}
                              </p>
                            </div>
                          </div>
                        </div>

                        {/* Click target */}
                        <button
                          type="button"
                          aria-label={localizedTitle || catLabel}
                          className="absolute inset-0 w-full h-full cursor-pointer"
                          onClick={() => {
                            // Pass the REAL localized title fields so the
                            // lightbox displays the actual item title.
                            const mediaItem: MediaItem = {
                              id: idx,
                              type: item.type.toLowerCase() as "photo" | "video",
                              category:
                                item.category.toLowerCase() as MediaItem["category"],
                              date: new Date(item.date).getTime(),
                              src: item.src,
                              thumb: item.thumbnail || undefined,
                              title: item.title,
                              titleEn: item.titleEn,
                              description: item.description,
                              descriptionEn: item.descriptionEn,
                              location: item.location,
                              locationEn: item.locationEn,
                            };
                            openLightbox(mediaItem);
                          }}
                        />
                      </Reveal>
                    );
                  })}
                </div>

                {/* Load More / pagination */}
                <div className="mt-12 flex flex-col items-center gap-3">
                  {state.loadingMore ? (
                    <div className="inline-flex items-center gap-2.5 px-7 py-3.5 rounded-full font-bold text-white text-base shadow-lg shadow-brand-500/30 bg-gradient-to-r from-brand-500 via-brand-600 to-gold-500 opacity-90">
                      <Loader2 className="h-5 w-5 animate-spin" />
                      <span>{t.common.loading}</span>
                    </div>
                  ) : hasMore ? (
                    <button
                      onClick={loadMore}
                      className="group inline-flex items-center gap-2.5 px-7 py-3.5 rounded-full font-bold text-white text-base shadow-lg shadow-brand-500/30 transition-all duration-300 hover:shadow-xl hover:-translate-y-0.5 bg-gradient-to-r from-brand-500 via-brand-600 to-gold-500 hover:from-brand-600 hover:via-brand-700 hover:to-gold-600"
                    >
                      <ArrowDownWideNarrow className="h-5 w-5 transition-transform group-hover:translate-y-0.5" />
                      <span>{g.loadMore}</span>
                    </button>
                  ) : (
                    <p className="text-sm text-ink-soft font-medium">
                      {g.showingAll}
                    </p>
                  )}
                </div>
              </>
            )}
          </div>
        </main>

        <Footer />
      </div>

      <BackToTop />

      {/* Lazy-loaded overlay */}
      <Lightbox />
    </>
  );
}

// ============================================================
// Loading skeleton — premium
// ============================================================
function GallerySkeleton() {
  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 md:gap-4 auto-rows-fr">
      {Array.from({ length: 12 }).map((_, idx) => (
        <div
          key={`skeleton-${idx}`}
          className={cn(
            "rounded-2xl skeleton-box",
            idx % 7 === 0
              ? "col-span-2 row-span-2 aspect-square"
              : "aspect-square"
          )}
        />
      ))}
      <div className="col-span-full flex justify-center mt-6">
        <Loader2 className="h-6 w-6 animate-spin text-brand-500" />
      </div>
    </div>
  );
}
