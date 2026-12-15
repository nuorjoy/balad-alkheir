"use client";

import { useState, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ChevronLeft,
  ChevronRight,
  Home,
  ListChecks,
  Target,
  Activity,
  Mail,
  ArrowLeft,
  ArrowRight,
  Sparkles,
  HandHeart,
  Tent,
  Droplets,
  ShieldCheck,
  Handshake,
  Sprout,
  Package,
  Waves,
  Stethoscope,
  Baby,
  Users,
  BookOpen,
  Coins,
  Scale,
  HeartHandshake,
  Scissors,
  Store,
  HeartPulse,
  GraduationCap,
  Laptop,
  Crown,
  Building2,
  Briefcase,
  Award,
  Wrench,
  Heart,
  MessageCircle,
  Megaphone,
  Rocket,
  FileText,
  Lightbulb,
  UserCheck,
} from "lucide-react";
import { useLanguage } from "@/components/providers/language-provider";
import { Navbar } from "./navbar";
import { MobileMenu } from "./mobile-menu";
import { Footer } from "./footer";
import { BackToTop } from "./back-to-top";
import { Reveal } from "./reveal";
import {
  PROGRAMS,
  type ProgramSlug,
  type ProgramData,
} from "@/lib/programs-data";
import { cn } from "@/lib/utils";

// ============================================================
// Icon resolver — lucide icon names are stored as strings in the
// program data file (server-safe). Resolved here on the client
// via the explicit ICONS map (only the icons actually referenced
// by @/lib/programs-data — keeps tree-shaking intact). Same
// pattern as the gallery page.
// ============================================================
type IconComponent = React.ComponentType<{ className?: string }>;

const ICONS: Record<string, IconComponent> = {
  HandHeart,
  Tent,
  Droplets,
  ShieldCheck,
  Handshake,
  Sprout,
  Package,
  Waves,
  Stethoscope,
  Baby,
  Users,
  BookOpen,
  Coins,
  Scale,
  HeartHandshake,
  Scissors,
  Store,
  HeartPulse,
  GraduationCap,
  Laptop,
  Crown,
  Building2,
  Briefcase,
  Award,
  Wrench,
  Heart,
  MessageCircle,
  Megaphone,
  Rocket,
  FileText,
  Lightbulb,
  UserCheck,
};

function resolveIcon(name: string): IconComponent {
  return ICONS[name] || Sparkles;
}

// ============================================================
// Hooks — fetch the custom header image + activity images for
// this program from the public APIs. Falls back gracefully to
// the hardcoded heroImage / text-only activity cards.
// ============================================================

interface ProgramSectionResponse {
  item: {
    slug: string;
    titleAr: string;
    titleEn: string;
    contentAr: string | null;
    contentEn: string | null;
    headerImage: string | null;
    isVisible: boolean;
  } | null;
}

interface ProgramActivityImageItem {
  id: string;
  programSlug: string;
  activityIdx: number;
  imageUrl: string;
}

interface ProgramActivityImagesResponse {
  items: ProgramActivityImageItem[];
}

function useProgramSection(slug: ProgramSlug, locale: "ar" | "en") {
  const [headerImage, setHeaderImage] = useState<string | null>(null);
  const [overviewParas, setOverviewParas] = useState<string[] | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(`/api/programs/${slug}`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as ProgramSectionResponse;
      })
      .then((data) => {
        if (!active) return;
        setHeaderImage(data?.item?.headerImage || null);
        // Admin-editable overview: parse the section content and keep
        // only the free paragraphs that appear BEFORE the first "---"
        // separator line (the seed stores tagline/overview first, then
        // objectives/activities below a separator).
        const item = data?.item;
        const content =
          item && item.isVisible
            ? (locale === "en"
                ? item.contentEn || item.contentAr || null
                : item.contentAr || item.contentEn || null)
            : null;
        if (content) {
          const paras: string[] = [];
          for (const rawLine of content.split(/\r?\n/)) {
            const line = rawLine.trim();
            if (!line) continue;
            if (line.startsWith("---")) break;
            // Skip labeled fields (tagline:) and list items (a | b) —
            // only real overview paragraphs are kept.
            if (/^[^:|\n]{1,40}:\s*/.test(line) && /^[\w\u0600-\u06FF-]+$/.test(line.split(":")[0]))
              continue;
            if (/^(.{1,150})\s*\|\s*(.+)$/.test(line)) continue;
            paras.push(line);
          }
          setOverviewParas(paras.length > 0 ? paras : null);
        } else {
          setOverviewParas(null);
        }
        setLoaded(true);
      })
      .catch(() => {
        if (!active) return;
        setHeaderImage(null);
        setOverviewParas(null);
        setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [slug, locale]);

  return { headerImage, overviewParas, loaded };
}

function useProgramActivityImages() {
  const [images, setImages] = useState<
    Record<string, Record<number, string>>
  >({});
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(`/api/program-activities`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as ProgramActivityImagesResponse;
      })
      .then((data) => {
        if (!active || !data) return;
        const map: Record<string, Record<number, string>> = {};
        for (const it of data.items) {
          if (!map[it.programSlug]) map[it.programSlug] = {};
          map[it.programSlug][it.activityIdx] = it.imageUrl;
        }
        setImages(map);
        setLoaded(true);
      })
      .catch(() => {
        if (!active) return;
        setImages({});
        setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  return { images, loaded };
}

interface ProgramPageProps {
  slug: ProgramSlug;
}

/**
 * Full program landing page — bilingual (Arabic primary + English secondary).
 * Renders inside the global layout (which provides LanguageProvider,
 * SiteSettingsProvider, Toaster). Includes its own Navbar/MobileMenu/Footer
 * so it works as a standalone route.
 */
export function ProgramPage({ slug }: ProgramPageProps) {
  const { t, locale } = useLanguage();
  const isAr = locale === "ar";
  const data: ProgramData = PROGRAMS[slug];
  const p = t.programs;

  // Custom header image (overrides hardcoded heroImage when set) +
  // admin-editable overview paragraphs (DB section content).
  const {
    headerImage: customHeader,
    overviewParas: customOverview,
    loaded: headerLoaded,
  } = useProgramSection(slug, locale);

  // Activity images (one per activity index, optional)
  const { images: activityImages, loaded: activitiesLoaded } =
    useProgramActivityImages();

  // Single-language rendering: only the field matching the current
  // site locale is shown — never both at once. The Impact/الأثر stats
  // section has been removed entirely per spec.
  const title = isAr ? data.titleAr : data.titleEn;
  const tagline = isAr ? data.taglineAr : data.taglineEn;
  // Overview paragraphs: admin-edited DB content wins; otherwise the
  // built-in programs-data text. (Custom content arrives post-hydration —
  // SSR always renders the dictionary data, so no hydration mismatch.)
  const overview =
    customOverview ?? (isAr ? data.overviewAr : data.overviewEn);

  // Pick the hero image: custom header if loaded & set, else default.
  // Until loaded, we render the skeleton-box (matches SSR — no
  // hydration mismatch).
  const heroSrc = headerLoaded
    ? customHeader || data.heroImage
    : data.heroImage;

  // Per-activity image lookup
  const programActivityImages = activityImages[slug] || {};

  const BackIcon = isAr ? ArrowRight : ArrowLeft;
  const ChevronIcon = isAr ? ChevronLeft : ChevronRight;

  return (
    <>
      <Navbar />
      <MobileMenu />

      <div className="min-h-screen flex flex-col pt-16 md:pt-20">
        <main className="flex-1">
          {/* ============================================================
              HERO — full-width background image + bilingual title.
              Compact responsive height (52–60vh) consistent with the
              homepage hero — no oversized full-screen stretch.
              ============================================================ */}
          <section className="relative min-h-[52vh] md:min-h-[60vh] flex items-end overflow-hidden">
            <div className="absolute inset-0 skeleton-box">
              {heroSrc && (
                <Image
                  decoding="async"
                  src={heroSrc}
                  alt={title}
                  fill
                  priority
                  quality={78}
                  sizes="100vw"
                  className="object-cover"
                />
              )}
              <div className="absolute inset-0 hero-overlay" />
            </div>

            {/* Decorative blobs */}
            <div className="absolute top-20 left-10 w-72 h-72 bg-gold-400 rounded-full shape-blob opacity-20 pointer-events-none" />
            <div
              className="absolute bottom-20 right-10 w-80 h-80 bg-brand-400 rounded-full shape-blob opacity-25 pointer-events-none"
              style={{ animationDelay: "-10s" }}
            />

            <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 md:py-16 w-full">
              {/* Breadcrumb */}
              <nav
                aria-label="breadcrumb"
                className="flex items-center gap-2 text-xs md:text-sm text-white/80 mb-6 flex-wrap"
              >
                <Link
                  href="/"
                  className="hover:text-gold-300 transition inline-flex items-center gap-1.5"
                >
                  <Home className="h-3.5 w-3.5" />
                  {p.breadcrumbHome}
                </Link>
                <ChevronIcon className="h-3.5 w-3.5 opacity-60" />
                <Link
                  href="/#objectives"
                  className="hover:text-gold-300 transition"
                >
                  {p.breadcrumbPrograms}
                </Link>
                <ChevronIcon className="h-3.5 w-3.5 opacity-60" />
                <span className="text-gold-300 font-semibold">{title}</span>
              </nav>

              <div className="max-w-3xl">
                <span className="inline-flex items-center gap-2 bg-white/10 backdrop-blur-md border border-white/20 text-white px-4 py-2 rounded-full text-xs md:text-sm font-medium mb-5">
                  <span className="w-2 h-2 bg-gold-300 rounded-full animate-pulse" />
                  {p.nav}
                </span>

                <h1 className="font-display font-bold text-white text-4xl sm:text-5xl md:text-6xl leading-[1.1] mb-4">
                  {title}
                </h1>
                <p className="text-white/90 text-base md:text-lg leading-relaxed">
                  {tagline}
                </p>
              </div>
            </div>
          </section>

          {/* ============================================================
              OVERVIEW — Arabic primary + English summary callout
              ============================================================ */}
          <section
            id="overview"
            className="py-16 md:py-24 relative overflow-hidden"
          >
            <div className="absolute top-0 inset-inline-start-0 w-96 h-96 bg-brand-100 rounded-full shape-blob opacity-20 pointer-events-none" />
            <div className="absolute bottom-0 inset-inline-end-0 w-80 h-80 bg-gold-100 rounded-full shape-blob opacity-20 pointer-events-none" />

            <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 relative">
              <Reveal>
                <SectionHeader
                  icon={<Target className="h-4 w-4" />}
                  tag={p.overviewTag}
                  title={p.overviewTitle}
                />
              </Reveal>

              <Reveal delay={100}>
                <div className="space-y-5 mt-8">
                  {overview.map((para, idx) => (
                    <p
                      key={idx}
                      className="text-ink-soft text-base md:text-lg leading-relaxed"
                    >
                      {para}
                    </p>
                  ))}
                </div>
              </Reveal>
            </div>
          </section>

          {/* ============================================================
              OBJECTIVES — 4-6 bullet points with icons
              ============================================================ */}
          <section
            id="objectives"
            className="py-16 md:py-24 bg-gradient-to-b from-cream to-white relative overflow-hidden"
          >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <Reveal>
                <SectionHeader
                  icon={<ListChecks className="h-4 w-4" />}
                  tag={p.objectivesTag}
                  title={p.objectivesTitle}
                  center
                />
              </Reveal>

              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5 mt-12">
                {data.objectives.map((obj, idx) => {
                  const Icon = resolveIcon(obj.icon);
                  const text = isAr ? obj.textAr : obj.textEn;
                  return (
                    <Reveal
                      key={idx}
                      delay={idx * 60}
                      className="card-premium rounded-2xl p-6 group"
                    >
                      <div className="flex items-start gap-4">
                        <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-brand-500 to-brand-600 text-white flex items-center justify-center flex-shrink-0 shadow-lg group-hover:scale-110 group-hover:rotate-3 transition">
                          <Icon className="h-6 w-6" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-ink text-sm md:text-base font-medium leading-relaxed">
                            {text}
                          </p>
                        </div>
                      </div>
                    </Reveal>
                  );
                })}
              </div>
            </div>
          </section>

          {/* ============================================================
              ACTIVITIES — 4-6 detailed cards (with optional image)
              ============================================================ */}
          <section
            id="activities"
            className="py-16 md:py-24 relative overflow-hidden"
          >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <Reveal>
                <SectionHeader
                  icon={<Activity className="h-4 w-4" />}
                  tag={p.activitiesTag}
                  title={p.activitiesTitle}
                  center
                />
              </Reveal>

              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6 mt-12">
                {data.activities.map((act, idx) => {
                  const Icon = resolveIcon(act.icon);
                  const actTitle = isAr ? act.titleAr : act.titleEn;
                  const desc = isAr ? act.descAr : act.descEn;
                  const num = String(idx + 1).padStart(2, "0");
                  const img = programActivityImages[idx];
                  const hasImage = activitiesLoaded && !!img;
                  return (
                    <Reveal
                      key={idx}
                      delay={idx * 60}
                      className={cn(
                        "card-premium rounded-2xl group relative overflow-hidden h-full flex flex-col",
                        hasImage ? "p-0" : "p-6",
                      )}
                    >
                      {hasImage ? (
                        // Premium image card with overlay
                        <>
                          <div className="relative aspect-[4/3] w-full overflow-hidden">
                            <Image
                decoding="async"
                              src={img!}
                              alt={actTitle}
                              fill
                              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                              className="object-cover transition-transform duration-500 group-hover:scale-105"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/40 to-black/10" />
                          </div>
                          {/* Number badge */}
                          <span className="absolute top-4 ltr:left-4 rtl:right-4 w-10 h-10 rounded-xl bg-white/90 backdrop-blur text-brand-700 font-bold text-sm flex items-center justify-center shadow-md">
                            {num}
                          </span>
                          {/* Icon badge */}
                          <span className="absolute top-4 ltr:right-4 rtl:left-4 w-10 h-10 rounded-xl bg-gradient-to-br from-gold-400 to-gold-500 text-white flex items-center justify-center shadow-md">
                            <Icon className="h-5 w-5" />
                          </span>
                          {/* Content overlay */}
                          <div className="absolute bottom-0 inset-x-0 p-5">
                            <h3 className="font-display font-bold text-lg text-white mb-2 drop-shadow-md">
                              {actTitle}
                            </h3>
                            <p className="text-xs md:text-sm text-white/90 leading-relaxed drop-shadow-sm">
                              {desc}
                            </p>
                          </div>
                        </>
                      ) : (
                        // Default text-only card
                        <>
                          <div className="absolute top-0 inset-inline-0 w-full h-1 bg-gradient-to-l from-brand-500 to-gold-400 transform -translate-y-full group-hover:translate-y-0 transition-transform duration-300" />

                          <div className="flex items-center justify-between mb-4">
                            <div className="w-12 h-12 rounded-xl bg-brand-50 text-brand-500 group-hover:bg-gradient-to-br group-hover:from-gold-400 group-hover:to-gold-500 group-hover:text-white flex items-center justify-center transition-all">
                              <Icon className="h-6 w-6" />
                            </div>
                            <span className="number-badge !w-10 !h-10 !text-sm">
                              {num}
                            </span>
                          </div>

                          <h3 className="font-display font-bold text-lg text-ink mb-2">
                            {actTitle}
                          </h3>
                          <p className="text-sm text-ink-soft leading-relaxed mt-auto">
                            {desc}
                          </p>
                        </>
                      )}
                    </Reveal>
                  );
                })}
              </div>
            </div>
          </section>

          {/* ============================================================
              CTA — partnership invitation
              ============================================================ */}
          <section className="py-12 md:py-16">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <Reveal className="relative bg-gradient-to-br from-gold-500 via-gold-400 to-gold-500 rounded-3xl p-8 md:p-12 lg:p-16 overflow-hidden shadow-premium">
                <div className="absolute inset-0 pattern-grid-dark opacity-15 pointer-events-none" />
                <div className="absolute -top-12 -right-12 w-64 h-64 bg-brand-500 rounded-full shape-blob opacity-30 pointer-events-none" />
                <div className="absolute -bottom-12 -left-12 w-80 h-80 bg-brand-600 rounded-full shape-blob opacity-25 pointer-events-none" />

                <div className="relative grid md:grid-cols-2 gap-8 items-center">
                  <div>
                    <h2 className="font-display font-bold text-2xl md:text-3xl lg:text-4xl text-white mb-4 leading-tight">
                      {p.ctaTitle}
                    </h2>
                    <p className="text-white/85 text-sm md:text-base leading-relaxed">
                      {p.ctaSubtitle}
                    </p>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-3 md:justify-end">
                    <Link href="/#contact" className="btn-primary">
                      <Mail className="h-5 w-5" />
                      {p.partnerCta}
                    </Link>
                  </div>
                </div>
              </Reveal>
            </div>
          </section>

          {/* ============================================================
              Bottom navigation — back to programs / home
              ============================================================ */}
          <section className="pb-12 md:pb-16">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row justify-center items-center gap-4">
              <Link
                href="/#objectives"
                className="inline-flex items-center gap-2 text-brand-600 hover:text-brand-700 transition font-medium text-sm group"
              >
                <BackIcon className="h-4 w-4 group-hover:-translate-x-0.5 rtl:group-hover:translate-x-0.5 transition" />
                {p.backToPrograms}
              </Link>
              <span className="hidden sm:inline text-ink-soft/40">•</span>
              <Link
                href="/"
                className="inline-flex items-center gap-2 text-brand-600 hover:text-brand-700 transition font-medium text-sm group"
              >
                <Home className="h-4 w-4" />
                {t.common.backToHome}
              </Link>
            </div>
          </section>
        </main>

        <Footer />
      </div>

      <BackToTop />
    </>
  );
}

// ============================================================
// Section header — bilingual tag + title
// ============================================================
interface SectionHeaderProps {
  icon?: React.ReactNode;
  tag: string;
  title: string;
  center?: boolean;
  dark?: boolean;
}

function SectionHeader({
  icon,
  tag,
  title,
  center,
  dark,
}: SectionHeaderProps) {
  return (
    <div className={cn(center ? "text-center max-w-2xl mx-auto" : "")}>
      <span
        className={cn(
          "section-tag",
          dark && "bg-white/10 text-gold-300 border-white/20"
        )}
      >
        {icon}
        {tag}
      </span>
      <h2
        className={cn(
          "font-display font-bold text-2xl md:text-3xl lg:text-4xl mt-4 leading-tight",
          dark ? "text-white" : "text-ink"
        )}
      >
        {title}
      </h2>
      <div
        className={cn(
          "mt-4 h-1 w-20 rounded-full bg-gradient-to-l from-brand-500 to-gold-400",
          center ? "mx-auto" : ""
        )}
      />
    </div>
  );
}

// ============================================================
// Re-export the slug type so consumers importing from
// program-page.tsx still get the type. (Function re-exports
// of client-only code are forbidden from server components —
// `buildProgramMetadata` lives in @/lib/programs-data for that
// reason. Types are erased at compile time so they're safe.)
// ============================================================
export type { ProgramSlug };
