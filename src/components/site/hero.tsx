"use client";

import Image from "next/image";
import Link from "next/link";
import { ChevronDown, HandHeart, Images } from "lucide-react";
import { useLanguage } from "@/components/providers/language-provider";
import { useSiteSettings } from "@/components/providers/site-settings-provider";
import { useSiteSection, useIsSectionHidden } from "@/components/providers/site-sections-provider";

export function Hero() {
  const { t } = useLanguage();
  const { settings, loading } = useSiteSettings();

  // Admin-editable content (Section slug "home"). Falls back to the
  // built-in dictionary until the sections map loads post-hydration —
  // SSR and the first client render always use the dictionary, so
  // there is never a hydration mismatch.
  const sec = useSiteSection("home");

  // Admin Hide/Show: the section vanishes from the live site
  // when the admin hides it in the control panel (all hooks above
  // run unconditionally — Rules of Hooks respected).
  const hidden = useIsSectionHidden("home");
  if (hidden) return null;
  const badge = sec?.fields.badge || t.hero.badge;
  const title1 = sec?.fields.title1 || t.hero.titleLine1;
  const title2 = sec?.fields.title2 || t.hero.titleLine2;
  const title3 = sec?.fields.title3 || t.hero.titleLine3;
  const description = sec?.fields.desc || t.hero.description;

  // Render the <Image> whenever settings are loaded. The root layout
  // server-renders the settings into the provider (initialSettings),
  // so SSR + hydration start with `loading: false` and the LCP image
  // is in the very first paint — it STAYS mounted through hydration
  // (the provider skips its "start" dispatch when server data was
  // provided; see site-settings-provider). The gate only matters when
  // no server settings exist (defensive path): the skeleton shows
  // until the fetch lands, then the Image renders with the correct
  // src. If the fresh /api/settings response changes hero_image, the
  // Image re-renders in place with the new src.
  const heroSrc = settings.hero_image || "/images/hero.jpg";

  return (
    <section
      id="home"
      className="relative min-h-[62vh] md:min-h-[72vh] flex items-center pt-16 md:pt-20 overflow-hidden"
    >
      {/* Background image with skeleton fallback — compact, responsive
          hero (no full-screen stretch): shorter on mobile, balanced on
          desktop, consistent with the program pages' header height. */}
      <div className="absolute inset-0 skeleton-box">
        {!loading && (
          <Image
            decoding="async"
            src={heroSrc}
            alt=""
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
      <div className="absolute top-20 left-10 w-72 h-72 bg-gold-400 rounded-full shape-blob animate-drift pointer-events-none" />
      <div
        className="absolute bottom-20 right-10 w-96 h-96 bg-brand-400 rounded-full shape-blob animate-drift pointer-events-none"
        style={{ animationDelay: "-10s" }}
      />

      {/* Content */}
      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 md:py-20 w-full">
        <div className="max-w-3xl">
          <div className="hero-text-1 inline-flex items-center gap-2 bg-white/10 backdrop-blur-md border border-white/20 text-white px-4 py-2 rounded-full text-sm font-medium mb-6">
            <span className="w-2 h-2 bg-gold-300 rounded-full animate-pulse" />
            {badge}
          </div>

          <h1 className="hero-text-2 font-display font-bold text-white text-4xl sm:text-5xl md:text-6xl lg:text-7xl leading-[1.1] mb-6">
            {title1}{" "}
            <span className="block text-gold-300">{title2}</span>
            <span className="block">{title3}</span>
          </h1>

          <p className="hero-text-3 text-white/90 text-base md:text-xl leading-relaxed mb-8 max-w-2xl">
            {description}
          </p>

          <div className="hero-text-4 flex flex-wrap gap-3 md:gap-4">
            <Link href="/donate" className="btn-primary">
              <HandHeart className="h-5 w-5" />
              {t.common.donateNow}
            </Link>
            <a
              href="/#gallery"
              className="btn-secondary bg-white/10 backdrop-blur-md text-white border-white/30 hover:bg-white hover:text-brand-500"
            >
              {t.hero.seeAchievements}
              <Images className="h-5 w-5" />
            </a>
          </div>
        </div>
      </div>

      {/* Scroll indicator */}
      <div className="absolute bottom-6 left-1/2 -translate-x-1/2 hidden md:flex flex-col items-center text-white/70">
        <span className="text-xs mb-2">{t.common.discoverMore}</span>
        <ChevronDown className="h-4 w-4 animate-bounce" />
      </div>
    </section>
  );
}
