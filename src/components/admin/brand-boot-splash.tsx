"use client";

import Image from "next/image";
import { useAdminLanguage } from "@/lib/admin/admin-language-provider";

// ============================================================
// BrandBootSplash — premium full-screen boot state for the admin
// panel. Replaces the old plain "جارٍ التحميل..." spinner that
// showed while the auth check ran on every /admin refresh.
//
// Design (matches the panel's dark brand identity):
//   • Deep teal gradient backdrop + faint dot pattern
//   • The logo on a white disc, breathing softly with a warm glow
//   • A gold arc orbiting the disc (premium motion cue)
//   • Brand name + panel label + a shimmering progress bar
// Accessibility: role=status + aria-busy; all motion is disabled
// under prefers-reduced-motion (CSS). Unmounts as soon as the
// auth check resolves (parent swaps it for the shell).
// ============================================================

export function BrandBootSplash() {
  const { locale, dir } = useAdminLanguage();

  const brandName = locale === "ar" ? "بلد الخير" : "Balad Alkheir";
  const panelLabel = locale === "ar" ? "لوحة التحكم" : "Control Panel";
  const loadingLabel = locale === "ar" ? "جارٍ التحميل" : "Loading";

  return (
    <div
      className="brand-boot-splash fixed inset-0 z-99999 flex flex-col items-center justify-center overflow-hidden"
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label={loadingLabel}
      dir={dir}
    >
      {/* Backdrop */}
      <div className="absolute inset-0 brand-boot-bg" />

      {/* Soft ambient glows */}
      <div className="absolute top-1/4 start-1/4 w-72 h-72 rounded-full brand-boot-glow brand-boot-glow-a" />
      <div className="absolute bottom-1/4 end-1/4 w-80 h-80 rounded-full brand-boot-glow brand-boot-glow-b" />

      {/* Logo + orbiting arc */}
      <div className="relative flex items-center justify-center mb-6">
        {/* Orbit ring (gold arc) */}
        <div className="absolute w-32 h-32 rounded-full brand-boot-orbit">
          <span className="brand-boot-orbit-dot" />
        </div>

        {/* Halo pulse behind the disc */}
        <div className="absolute w-24 h-24 rounded-full brand-boot-halo" />

        {/* White disc + logo */}
        <div className="relative w-20 h-20 rounded-full bg-white flex items-center justify-center shadow-2xl brand-boot-disc">
          <Image
            src="/logo.jpeg"
            alt={brandName}
            width={64}
            height={64}
            className="rounded-full object-cover brand-boot-logo"
            priority
          />
        </div>
      </div>

      {/* Brand name */}
      <div
        className="relative text-2xl font-bold text-[#FBF7F1] brand-boot-name"
        style={{ fontFamily: "var(--font-reem-kufi), sans-serif" }}
      >
        {brandName}
      </div>
      <div className="relative mt-1 text-xs font-medium tracking-wide text-gold-400">
        {panelLabel}
      </div>

      {/* Progress bar */}
      <div className="relative mt-7 w-48 h-1 rounded-full overflow-hidden bg-white/10">
        <div className="absolute inset-0 brand-boot-bar" />
      </div>
    </div>
  );
}
