"use client";

import { useLanguage } from "@/components/providers/language-provider";
import { Languages } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Language switcher — toggles between Arabic and English.
 * Styled to match the existing navbar design.
 *
 * ROUND 28 (mobile topbar): the switcher is now visible at EVERY
 * breakpoint (it used to be `hidden sm:inline-flex` — invisible on
 * phones unless the drawer was opened). Touch-friendly 40px height,
 * `flex-shrink-0` so the brand logo/name can never squeeze it out
 * of the topbar, and a premium bordered pill that reads clearly on
 * the translucent cream navbar in both directions.
 */
export function LanguageSwitcher({ className }: { className?: string }) {
  const { locale, toggleLocale } = useLanguage();

  return (
    <button
      onClick={toggleLocale}
      aria-label={locale === "ar" ? "التبديل إلى الإنجليزية" : "Switch to Arabic"}
      title={locale === "ar" ? "Switch to English" : "التبديل إلى العربية"}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 h-10 rounded-xl px-3 text-sm font-bold transition select-none flex-shrink-0",
        "bg-white/80 text-brand-600 border border-brand-100 shadow-sm",
        "hover:border-brand-300 hover:bg-brand-50 active:scale-95",
        "focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40",
        className
      )}
    >
      <Languages className="h-4 w-4" aria-hidden="true" />
      <span aria-hidden="true">{locale === "ar" ? "EN" : "ع"}</span>
    </button>
  );
}
