"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  Images,
  Play,
  FolderOpen,
  ArrowRight,
  ArrowLeft,
  Sparkles,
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
  Star,
  Calendar,
  Clock,
  ShieldCheck,
} from "lucide-react";
import { useLanguage } from "@/components/providers/language-provider";
import { useSiteSection, useIsSectionHidden } from "@/components/providers/site-sections-provider";
import { useUIStore, type MediaItem } from "@/lib/store/ui-store";
import { Reveal } from "./reveal";
import { cn } from "@/lib/utils";

type MediaType = "PHOTO" | "VIDEO";

// Categories are now dynamic — fetched from /api/media-categories.
export interface PublicMediaCategory {
  name: string;
  nameAr: string;
  nameEn: string;
  color: string;
  icon: string;
}

export interface ApiMediaItem {
  id: string;
  title: string;
  titleEn: string | null;
  description: string | null;
  descriptionEn: string | null;
  type: MediaType;
  category: string;
  src: string;
  thumbnail: string | null;
  location: string | null;
  locationEn: string | null;
  date: string;
  views: number;
}

// Fallback color/icon for categories not in the dynamic list (e.g. legacy
// fallback media items). Kept in sync with the original 4 default categories.
export const DEFAULT_CATEGORY_VISUALS: Record<string, { color: string; icon: string }> = {
  RELIEF: { color: "#E89947", icon: "HeartHandshake" },
  EMPOWER: { color: "#D45D3E", icon: "Sprout" },
  TRAINING: { color: "#1E6B5C", icon: "GraduationCap" },
  PEACE: { color: "#2D8B6E", icon: "Users" },
};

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

// Resolve an icon component by name. Falls back to Tag, then Sparkles.
function resolveIcon(name: string): React.ComponentType<{ className?: string }> {
  return ICONS[name] || Tag || Sparkles;
}

// Legacy badge styles — the 4 default categories. Real items use dynamic
// colors via getCategoryStyle.
export const BADGE_STYLES: Record<string, string> = {
  RELIEF: "bg-gold-400",
  EMPOWER: "bg-coral-400",
  TRAINING: "bg-brand-400",
  PEACE: "bg-gold-400",
};


/**
 * Detect machine-generated / filename-derived "titles" that must NEVER be
 * shown on the public site (premium presentation).
 * Matches conservatively — only strings that strongly look like filenames:
 *  - "IMG_20240115_103025.jpg"      (camera dumps)
 *  - "WhatsApp Image 2024-01-15…"   (messenger dumps)
 *  - "93f9c87bc1779bb1f5e293d06014" (server hash names)
 *  - "video 2024-01-15 10-30-25"   (screen recordings)
 * Curated titles such as "توزيع المساعدات الغذائية - الفاشر" or
 * "Women Handicraft Training" never match.
 */
const FILENAME_LIKE_PATTERNS: RegExp[] = [
  /\.(jpe?g|png|webp|gif|bmp|heic|avif|mp4|webm|mov|avi|mkv|3gp)$/i, // file extension
  /\b(img|dsc|dscn|dcim|vid|vid_|pxl|pxc|mvc|mvi|gx01|go0|screen|screenshot|capture|recording|untitle[d]?|new\s?(image|photo|video|file|folder))[_\s.-]*\d{2,}/i, // device prefixes + digits
  /\b[0-9a-f]{12,}\b/i, // hex hash tokens (server-generated names)
  /\bwhats ?app\b/i, // messenger dumps
  /\b\d{4}[-_.]\d{1,2}[-_.]\d{1,2}\b/, // ISO date runs: 2024-01-15
  /\b\d{1,2}[.:]\d{2}([.:]\d{2})?\s*(am|pm)?\s*(at|في|عند)?\s*\d{1,2}[.:]\d{2}/i, // "at 10.30" time runs
  /^[\d\s._-]{6,}$/, // mostly digits/separators
];

export function isFilenameLike(title: string | null | undefined): boolean {
  if (!title) return false;
  const t = title.trim();
  if (t.length === 0) return false;
  return FILENAME_LIKE_PATTERNS.some((re) => re.test(t));
}

/**
 * Resolve a localized title (Arabic primary, English fallback or vice-versa).
 * Filename-derived "titles" are suppressed (return "") so the public site
 * never exposes uploaded file names — a curated bilingual title shows, or
 * nothing at all (clean premium presentation).
 */
export function pickMediaTitle(
  item: Pick<ApiMediaItem, "title" | "titleEn">,
  locale: "ar" | "en",
): string {
  const raw =
    locale === "ar"
      ? item.title || item.titleEn || ""
      : item.titleEn || item.title || "";
  return isFilenameLike(raw) ? "" : raw;
}

/** Resolve a localized location. */
export function pickMediaLocation(
  item: Pick<ApiMediaItem, "location" | "locationEn">,
  locale: "ar" | "en",
): string | null {
  if (locale === "ar") return item.location || item.locationEn || null;
  return item.locationEn || item.location || null;
}

/**
 * Resolve a localized description (Arabic primary, English fallback — or
 * vice-versa). Filename-like strings are suppressed just like titles.
 */
export function pickMediaDescription(
  item: Pick<ApiMediaItem, "description" | "descriptionEn">,
  locale: "ar" | "en",
): string {
  const raw =
    locale === "ar"
      ? item.description || item.descriptionEn || ""
      : item.descriptionEn || item.description || "";
  return isFilenameLike(raw) ? "" : raw;
}

/**
 * Resolve the display label for a category. If the dynamic list is loaded
 * and contains the category, return its localized name; otherwise fall back
 * to the static categoryFilters dictionary entries (kept for the 4 default
 * categories) or the raw key.
 */
export function getCategoryLabel(
  category: string,
  categories: PublicMediaCategory[],
  locale: "ar" | "en",
  fallbackDict?: Record<string, string>,
): string {
  const found = categories.find((c) => c.name === category);
  if (found) return locale === "ar" ? found.nameAr : found.nameEn;
  if (fallbackDict) {
    const lower = category.toLowerCase();
    if (fallbackDict[lower]) return fallbackDict[lower];
  }
  return category;
}

/**
 * Resolve the badge color for a category. Uses the dynamic list when
 * available, otherwise the DEFAULT_CATEGORY_VISUALS fallback.
 */
export function getCategoryColor(
  category: string,
  categories: PublicMediaCategory[],
): string {
  const found = categories.find((c) => c.name === category);
  if (found) return found.color;
  return DEFAULT_CATEGORY_VISUALS[category]?.color || "#1E6B5C";
}

export function getCategoryIcon(
  category: string,
  categories: PublicMediaCategory[],
): string {
  const found = categories.find((c) => c.name === category);
  if (found) return found.icon;
  return DEFAULT_CATEGORY_VISUALS[category]?.icon || "Tag";
}

export function MediaGallery() {
  const { t, locale, dir } = useLanguage();
  const { openLightbox } = useUIStore();
  const isRtl = dir === "rtl";
  const ViewAllIcon = isRtl ? ArrowLeft : ArrowRight;

  const [catFilter, setCatFilter] = useState<"all" | string>("all");
  const [typeFilter, setTypeFilter] = useState<"all" | MediaType>("all");
  const [items, setItems] = useState<ApiMediaItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Fetch dynamic categories once on mount — fall back to an empty list
  // (uncategorized items use DEFAULT_CATEGORY_VISUALS).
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
        /* silent — fallback visuals will be used */
      });
    return () => {
      active = false;
    };
  }, []);

  // Homepage preview — fetch the latest 9 items ONCE (no filter refetch).
  // The filters apply client-side to the 9 already-loaded items.
  useEffect(() => {
    let active = true;
    fetch("/api/media?limit=5&sort=newest", { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        if (data.items && data.items.length > 0) {
          setItems(data.items);
        } else {
          setItems([]);
        }
      })
      .catch(() => {
        if (active) setItems([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const g = t.mediaGallery;

  // Admin-editable content (Section slug "gallery").
  const sec = useSiteSection("gallery");
  const gTag = sec?.fields.tag || g.tag;
  const gTitle = (sec?.title || g.title).trim() || g.title;
  const gSubtitle = sec?.fields.subtitle || g.subtitle;

  // Build the dynamic category filter list: "All" + every fetched category.
  const categoryFilters = useMemo(() => {
    return [
      { key: "all", label: g.categoryFilters.all, color: "#1E6B5C", icon: "Tag" },
      ...categories.map((c) => ({
        key: c.name,
        label: locale === "ar" ? c.nameAr : c.nameEn,
        color: c.color,
        icon: c.icon,
      })),
    ];
  }, [categories, locale, g.categoryFilters.all]);

  // Client-side filtering (within the 9 fetched items). The homepage
  // preview always shows the LATEST items first (as fetched) — the
  // sort/order control intentionally lives only on the full /gallery
  // page, not on the homepage.
  const filtered = useMemo(() => {
    return items.filter((item) => {
      const catMatch = catFilter === "all" || item.category === catFilter;
      const typeMatch = typeFilter === "all" || item.type === typeFilter;
      return catMatch && typeMatch;
    });
  }, [items, catFilter, typeFilter]);

  // Admin Hide/Show: the section vanishes from the live site when the
  // admin hides it in the control panel (placed after ALL hooks).
  const hidden = useIsSectionHidden("gallery");
  if (hidden) return null;

  return (
    <section
      id="gallery"
      className="py-16 md:py-24 lg:py-28 bg-gradient-to-b from-cream-dark/50 to-cream relative"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="text-center max-w-2xl mx-auto mb-10 md:mb-12">
          <Reveal>
            <span className="section-tag">
              <Images className="h-4 w-4" /> {gTag}
            </span>
            <h2 className="font-display font-bold text-3xl md:text-4xl lg:text-5xl text-ink mb-4">
              {gTitle}
            </h2>
            <p className="text-ink-soft text-base md:text-lg">{gSubtitle}</p>
          </Reveal>
        </div>

        {/* Filters bar */}
        <Reveal className="flex flex-col gap-4 mb-10">
          {/* Category filters — dynamic colors + icons */}
          <div className="flex flex-wrap justify-center gap-2">
            {categoryFilters.map((f) => {
              const Icon = resolveIcon(f.icon);
              const active = catFilter === f.key;
              return (
                <button
                  key={`cat-${f.key}`}
                  onClick={() => setCatFilter(f.key)}
                  className={cn(
                    "px-4 py-2 rounded-full text-sm font-medium border-2 transition flex items-center gap-1.5",
                    active
                      ? "border-transparent text-white shadow-md"
                      : "bg-white border-brand-100 text-ink hover:bg-brand-50"
                  )}
                  style={
                    active
                      ? { backgroundColor: f.color, borderColor: f.color }
                      : undefined
                  }
                >
                  <Icon className="h-3.5 w-3.5" />
                  {f.label}
                </button>
              );
            })}
          </div>

          {/* Type filters (homepage preview — no sort control here;
              ordering stays "latest first" as delivered by the API) */}
          <div className="flex flex-wrap items-center justify-center gap-2">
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
        </Reveal>

        {/* Grid */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 md:gap-4 auto-rows-fr">
          {loading
            ? // Skeleton state
              Array.from({ length: 8 }).map((_, idx) => (
                <div
                  key={`skeleton-${idx}`}
                  className={cn(
                    "rounded-2xl skeleton-box",
                    idx === 0
                      ? "col-span-2 row-span-2 aspect-square"
                      : "aspect-square"
                  )}
                />
              ))
            : filtered.length === 0 ? (
              <div className="col-span-full text-center py-12 text-ink-soft">
                <FolderOpen className="h-12 w-12 mx-auto mb-4 opacity-50" />
                {g.empty}
              </div>
            ) : (
              filtered.map((item, idx) => {
                const isVideo = item.type === "VIDEO";
                const thumb = isVideo ? item.thumbnail : item.src;
                const isFirst = idx === 0;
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
                const localizedDescription = pickMediaDescription(item, locale);

                return (
                  <Reveal
                    key={item.id}
                    delay={idx * 30}
                    className={cn(
                      "gallery-item rounded-2xl skeleton-box relative",
                      isFirst && "col-span-2 row-span-2 aspect-square",
                      !isFirst && "aspect-square"
                    )}
                  >
                    {thumb && (
                      <Image
                decoding="async"
                        src={thumb}
                        alt={localizedTitle}
                        fill
                        sizes={
                          isFirst
                            ? "(max-width: 768px) 100vw, 50vw"
                            : "(max-width: 768px) 50vw, 25vw"
                        }
                        className="w-full h-full object-cover"
                        loading="lazy"
                      />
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
                    <div className="overlay absolute inset-0 flex items-end p-4 md:p-5">
                      <div className="overlay-content text-white">
                        <span
                          className="text-xs px-3 py-1 rounded-full inline-flex items-center gap-1"
                          style={{ backgroundColor: catColor }}
                        >
                          <CatIcon className="h-3 w-3" />
                          {catLabel}
                        </span>
                        {localizedTitle && (
                          <h3
                            className={cn(
                              "font-display font-bold mt-2",
                              isFirst ? "text-xl md:text-2xl" : "text-sm md:text-base"
                            )}
                          >
                            {localizedTitle}
                          </h3>
                        )}
                        {/* Curated description preview (premium caption) */}
                        {localizedDescription && (
                          <p
                            className={cn(
                              "text-white/75 leading-relaxed mt-1 drop-shadow-sm",
                              "line-clamp-2",
                              isFirst
                                ? "text-xs md:text-sm max-w-md"
                                : "text-[11px] md:text-xs"
                            )}
                          >
                            {localizedDescription}
                          </p>
                        )}
                        {item.location && (
                          <p className="text-xs text-white/80 mt-1">
                            {pickMediaLocation(item, locale)}
                          </p>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label={localizedTitle || catLabel}
                      className="absolute inset-0 w-full h-full cursor-pointer"
                      onClick={() => {
                        // Build a MediaItem compatible with the lightbox.
                        // Pass the REAL localized title fields from the API
                        // item so the lightbox displays the actual title
                        // (previously a `titleKey` index was passed that
                        // looked up the wrong dictionary entry).
                        const mediaItem: MediaItem = {
                          id: idx,
                          type: item.type.toLowerCase() as "photo" | "video",
                          category: item.category.toLowerCase() as MediaItem["category"],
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
              })
            )}
        </div>

        {/* Premium "View All" button — links to /gallery */}
        {!loading && items.length > 0 && (
          <div className="mt-12 text-center">
            <Link
              href="/gallery"
              className="group inline-flex items-center gap-2.5 px-7 py-3.5 rounded-full font-bold text-white text-base shadow-lg shadow-brand-500/30 transition-all duration-300 hover:shadow-xl hover:shadow-brand-500/40 hover:-translate-y-0.5 bg-gradient-to-r from-brand-500 via-brand-600 to-gold-500 hover:from-brand-600 hover:via-brand-700 hover:to-gold-600"
            >
              <Images className="h-5 w-5 transition-transform group-hover:scale-110" />
              <span>{g.viewAll}</span>
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-white/20 group-hover:bg-white/30 transition-all">
                <ViewAllIcon className="h-3.5 w-3.5 group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5 transition-transform" />
              </span>
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}
