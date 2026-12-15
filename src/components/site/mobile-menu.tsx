"use client";

import { useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  X,
  Home,
  Info,
  ListChecks,
  Route,
  Images,
  Mail,
  HandHeart,
  Newspaper,
  HandCoins,
  LayoutGrid,
  ChevronLeft,
} from "lucide-react";
import { useLanguage } from "@/components/providers/language-provider";
import { useUIStore } from "@/lib/store/ui-store";
import { LanguageSwitcher } from "./language-switcher";
import { PROGRAM_LIST, PROGRAMS } from "@/lib/programs-data";
import { cn } from "@/lib/utils";

// Mobile links — root-absolute hash URLs (`/#section`) so they work from
// any page: on the homepage they smooth-scroll, from other routes they
// navigate home then scroll. Previously bare `#section` anchors did
// nothing on sub-pages.
const MOBILE_LINKS = [
  { key: "home", href: "/#home", icon: Home },
  { key: "about", href: "/#about", icon: Info },
  { key: "objectives", href: "/#objectives", icon: ListChecks },
  { key: "methods", href: "/#methods", icon: Route },
  { key: "gallery", href: "/gallery", icon: Images },
  { key: "contact", href: "/#contact", icon: Mail },
] as const;

export function MobileMenu() {
  const { t, locale } = useLanguage();
  const { isMobileMenuOpen, closeMobileMenu } = useUIStore();

  // Lock body scroll + close on Escape
  useEffect(() => {
    if (isMobileMenuOpen) {
      document.body.style.overflow = "hidden";
      const onKey = (e: KeyboardEvent) => {
        if (e.key === "Escape") closeMobileMenu();
      };
      window.addEventListener("keydown", onKey);
      return () => {
        document.body.style.overflow = "";
        window.removeEventListener("keydown", onKey);
      };
    }
    document.body.style.overflow = "";
  }, [isMobileMenuOpen, closeMobileMenu]);

  return (
    <>
      {/* Overlay */}
      <div
        className={cn(
          "fixed inset-0 bg-black/50 backdrop-blur-sm z-30 lg:hidden transition-opacity duration-300",
          isMobileMenuOpen ? "opacity-100" : "opacity-0 pointer-events-none"
        )}
        onClick={closeMobileMenu}
        aria-hidden="true"
      />

      {/* Menu panel */}
      <div
        className={cn(
          "mobile-menu fixed top-0 bottom-0 w-full sm:w-96 max-w-full lg:hidden p-6 flex flex-col",
          "right-0",
          isMobileMenuOpen && "open"
        )}
        role="dialog"
        aria-modal="true"
        aria-label={t.nav.menu}
      >
        {/* Decorative background */}
        <div className="absolute inset-0 pattern-grid-dark opacity-50 pointer-events-none" />
        <div className="absolute -top-20 -left-20 w-72 h-72 bg-brand-400 rounded-full shape-blob opacity-20 pointer-events-none" />
        <div className="absolute -bottom-20 -right-20 w-80 h-80 bg-gold-400 rounded-full shape-blob opacity-15 pointer-events-none" />

        {/* Header */}
        <div className="relative z-10 flex items-center justify-between mb-12 mt-2">
          <div className="flex items-center gap-3">
            <Image
              src="/logo.jpeg"
              alt={t.nav.brandName}
              width={40}
              height={40}
              className="w-10 h-10 object-contain rounded-full bg-white p-1"
            />
            <span className="font-display font-bold text-white text-lg">
              {t.nav.menu}
            </span>
          </div>
          <button
            onClick={closeMobileMenu}
            aria-label={t.nav.close}
            className="w-10 h-10 flex items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20 transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Links */}
        <div className="relative z-10 flex flex-col flex-1 overflow-y-auto">
          {MOBILE_LINKS.map((link) => {
            const Icon = link.icon;
            const inner = (
              <>
                <Icon className="h-5 w-5" />
                {t.nav[link.key]}
              </>
            );
            return link.href.startsWith("/") ? (
              <Link
                key={link.key}
                href={link.href}
                className="mobile-link"
                onClick={closeMobileMenu}
              >
                {inner}
              </Link>
            ) : (
              <a
                key={link.key}
                href={link.href}
                className="mobile-link"
                onClick={closeMobileMenu}
              >
                {inner}
              </a>
            );
          })}
          <Link
            href="/blog"
            className="mobile-link"
            onClick={closeMobileMenu}
          >
            <Newspaper className="h-5 w-5" />
            {t.nav.blog}
          </Link>
          <Link
            href="/donate"
            className="mobile-link"
            onClick={closeMobileMenu}
          >
            <HandCoins className="h-5 w-5" />
            {t.nav.donate}
          </Link>

          {/* Programs sub-section */}
          <div className="mt-4 pt-4 border-t border-white/10">
            <div className="flex items-center gap-2 px-3 mb-2 text-gold-300 text-xs font-bold uppercase tracking-wider">
              <LayoutGrid className="h-4 w-4" />
              {t.programs.nav}
            </div>
            {PROGRAM_LIST.map((slug) => {
              const program = PROGRAMS[slug];
              const label = locale === "ar" ? program.titleAr : program.titleEn;
              return (
                <Link
                  key={slug}
                  href={`/programs/${slug}`}
                  className="mobile-link !py-2.5 !ps-9 flex items-center justify-between"
                  onClick={closeMobileMenu}
                >
                  <span className="text-sm font-semibold">{label}</span>
                  <ChevronLeft
                    className={cn(
                      "h-4 w-4 opacity-50",
                      locale === "en" && "rotate-180"
                    )}
                  />
                </Link>
              );
            })}
          </div>
        </div>

        {/* Footer actions */}
        <div className="relative z-10 flex flex-col gap-3 mt-auto pt-4">
          <LanguageSwitcher className="justify-center" />
          <Link
            href="/donate"
            onClick={closeMobileMenu}
            className="btn-gold justify-center w-full"
          >
            <HandHeart className="h-5 w-5" />
            {t.common.donateNow}
          </Link>
        </div>
      </div>
    </>
  );
}
