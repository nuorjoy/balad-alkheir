"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  Menu,
  HandHeart,
  ChevronDown,
  LayoutGrid,
  ArrowLeft,
  ArrowRight,
} from "lucide-react";
import { useLanguage } from "@/components/providers/language-provider";
import { useSiteSettings } from "@/components/providers/site-settings-provider";
import { useUIStore } from "@/lib/store/ui-store";
import { LanguageSwitcher } from "./language-switcher";
import { PROGRAM_LIST, PROGRAMS } from "@/lib/programs-data";
import { cn } from "@/lib/utils";

// Top-level anchor links. All homepage sections use root-absolute hash
// URLs (`/#about`) so the links work from ANY page of the site — on the
// homepage they behave as regular same-page anchors (smooth scroll), and
// from any other route they client-navigate home and scroll to the
// section. Previously these were bare `#about` anchors, which silently
// did nothing on sub-pages (the sections only exist on `/`).
// The `objectives` link is kept because it scrolls to the homepage's
// 8-objective grid section — that grid now ALSO links into the 5
// dedicated program pages.
// Donations is a REAL page now (/donate) — clickable + shareable,
// replacing the old full-screen popup.
const NAV_LINKS = [
  { key: "home", href: "/#home", isRoute: true },
  { key: "about", href: "/#about", isRoute: true },
  { key: "objectives", href: "/#objectives", isRoute: true },
  { key: "methods", href: "/#methods", isRoute: true },
  { key: "gallery", href: "/gallery", isRoute: true },
  { key: "contact", href: "/#contact", isRoute: true },
] as const;

export function Navbar() {
  const { t, locale } = useLanguage();
  const { logoPath } = useSiteSettings();
  const { openMobileMenu } = useUIStore();
  const [scrolled, setScrolled] = useState(false);

  // Programs dropdown open/close — hover + focus triggered.
  const [programsOpen, setProgramsOpen] = useState(false);
  const programsTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isRtl = locale === "ar";
  const ProgramsChevron = isRtl ? ArrowLeft : ArrowRight;

  // Clear any pending close timeout on unmount.
  useEffect(() => {
    return () => {
      if (programsTimeout.current) clearTimeout(programsTimeout.current);
    };
  }, []);

  const openPrograms = () => {
    if (programsTimeout.current) {
      clearTimeout(programsTimeout.current);
      programsTimeout.current = null;
    }
    setProgramsOpen(true);
  };
  const closePrograms = (delayMs = 120) => {
    if (programsTimeout.current) clearTimeout(programsTimeout.current);
    programsTimeout.current = setTimeout(() => setProgramsOpen(false), delayMs);
  };

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 10);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <nav
      className={cn(
        "fixed top-0 right-0 left-0 z-40 border-b border-brand-100/30 transition-all duration-300",
        "bg-cream/80 backdrop-blur-xl",
        scrolled && "shadow-sm"
      )}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 md:h-20">
          {/* Brand — min-w-0 + truncate keep the row from ever
              overflowing on very narrow phones now that the language
              pill is always visible next to the hamburger. */}
          <Link
            href="/#home"
            className="flex items-center gap-3 min-w-0"
            aria-label={t.nav.brandName}
          >
            <Image
              src={logoPath}
              alt={t.nav.brandName}
              width={56}
              height={56}
              className="w-12 h-12 md:w-14 md:h-14 object-contain rounded-full bg-white p-1 shadow-sm shrink-0"
              priority
            />
            <div className="min-w-0">
              <div className="font-display font-bold text-base md:text-lg text-brand-500 leading-tight truncate">
                {t.nav.brandName}
              </div>
              <div className="text-[10px] md:text-xs text-ink-soft leading-tight truncate">
                {t.nav.brandTagline}
              </div>
            </div>
          </Link>

          {/* Desktop nav */}
          <div className="hidden lg:flex items-center gap-1">
            {/* Render nav links up to and including "methods" — splice
                the Programs dropdown in between "objectives" and "methods"
                so Programs sits right next to its parent Objectives link. */}
            {NAV_LINKS.map((link) => {
              // Inject the Programs dropdown AFTER the objectives link.
              const showProgramsAfter = link.key === "objectives";
              // All nav links are route links now (`/#section` or `/gallery`)
              // so they work from any page, not just the homepage.
              const linkEl = (
                <Link
                  key={link.key}
                  href={link.href}
                  className="px-4 py-2 rounded-lg text-ink hover:bg-brand-50 hover:text-brand-500 transition font-medium"
                >
                  {t.nav[link.key]}
                </Link>
              );

              if (!showProgramsAfter) return linkEl;

              return (
                <div key={`${link.key}-wrap`} className="flex items-center gap-1">
                  {linkEl}
                  {/* Programs dropdown */}
                  <div
                    className="relative"
                    onMouseEnter={openPrograms}
                    onMouseLeave={() => closePrograms()}
                    // A11Y (keyboard): the trigger's onBlur used to close the
                    // dropdown 120ms later, before keyboard focus could move
                    // into the panel. Closing now checks whether focus is
                    // moving INSIDE this wrapper — only then it closes.
                    onBlur={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                        closePrograms();
                      }
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setProgramsOpen((v) => !v)}
                      onFocus={openPrograms}
                      aria-haspopup="menu"
                      aria-expanded={programsOpen}
                      className="px-4 py-2 rounded-lg text-ink hover:bg-brand-50 hover:text-brand-500 transition font-medium inline-flex items-center gap-1.5"
                    >
                      {t.programs.nav}
                      <ChevronDown
                        className={cn(
                          "h-3.5 w-3.5 transition-transform duration-200",
                          programsOpen && "rotate-180"
                        )}
                      />
                    </button>

                    {/* Dropdown panel */}
                    {programsOpen && (
                      <div
                        // Position the dropdown under the trigger, aligned
                        // to the start edge (left in LTR, right in RTL).
                        className={cn(
                          "absolute top-full mt-2 w-72 bg-white rounded-2xl shadow-premium border border-brand-50 p-2 z-50",
                          isRtl ? "right-0" : "left-0"
                        )}
                        role="menu"
                        onMouseEnter={openPrograms}
                        onMouseLeave={() => closePrograms()}
                      >
                        {/* Header link to the homepage objectives grid */}
                        <Link
                          href="/#objectives"
                          role="menuitem"
                          onClick={() => setProgramsOpen(false)}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-bold text-brand-600 bg-brand-50/60 hover:bg-brand-50 transition mb-1"
                        >
                          <span className="inline-flex items-center gap-2">
                            <LayoutGrid className="h-3.5 w-3.5" />
                            {t.objectives.title}
                          </span>
                          <ProgramsChevron className="h-3.5 w-3.5 opacity-70" />
                        </Link>

                        {/* Program links — show only the current locale's name */}
                        <div className="space-y-0.5">
                          {PROGRAM_LIST.map((slug) => {
                            const program = PROGRAMS[slug];
                            const label =
                              locale === "ar" ? program.titleAr : program.titleEn;
                            return (
                              <Link
                                key={slug}
                                href={`/programs/${slug}`}
                                role="menuitem"
                                onClick={() => setProgramsOpen(false)}
                                className="block px-3 py-2 rounded-lg hover:bg-brand-50 transition group"
                              >
                                <div className="text-sm font-semibold text-ink group-hover:text-brand-600 transition">
                                  {label}
                                </div>
                              </Link>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            <Link
              href="/blog"
              className="px-4 py-2 rounded-lg text-ink hover:bg-brand-50 hover:text-brand-500 transition font-medium"
            >
              {t.nav.blog}
            </Link>
            <Link
              href="/donate"
              className="px-4 py-2 rounded-lg text-ink hover:bg-brand-50 hover:text-brand-500 transition font-medium"
            >
              {t.nav.donate}
            </Link>
          </div>

          {/* Actions */}
          <div className="flex items-center gap-2 md:gap-3">
            {/* Language switcher — visible at EVERY breakpoint (round 28:
                it was hidden below sm, forcing phone users into the
                drawer just to change the language). flex-shrink-0 keeps
                the premium pill intact next to the brand. */}
            <LanguageSwitcher />
            <Link
              href="/donate"
              className="hidden md:inline-flex btn-gold text-sm py-2.5 px-5"
            >
              <HandHeart className="h-4 w-4" />
              {t.common.donateNow}
            </Link>
            <button
              onClick={openMobileMenu}
              aria-label={t.nav.menu}
              className="lg:hidden w-10 h-10 flex items-center justify-center rounded-xl bg-brand-500 text-white hover:bg-brand-600 transition shadow-lg"
            >
              <Menu className="h-5 w-5" />
            </button>
          </div>
        </div>
      </div>
    </nav>
  );
}
