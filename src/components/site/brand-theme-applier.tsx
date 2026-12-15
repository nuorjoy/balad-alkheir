"use client";

import { useEffect, useRef } from "react";
import { useSiteSettings } from "@/components/providers/site-settings-provider";
import { applyThemeVarsToDocument } from "@/lib/brand-colors";

// ============================================================
// BrandThemeApplier — the client half of the runtime theming
// engine (see src/lib/brand-colors.ts for the full picture).
//
// The ROOT layout already server-renders the custom palette as
// an inline style on <html>, so this component has NO work to do
// on first paint — it exists for everything that happens AFTER:
//
//   • an admin saves new Identity colors and the provider
//     refreshes → the vars are re-applied instantly (no reload,
//     no waiting out the 60s public-settings cache);
//   • the saved colors return to the defaults → every managed
//     var is REMOVED so the original palette in globals.css
//     takes over again;
//   • a stale localStorage snapshot disagrees with SSR → the
//     post-mount fetch self-heals the applied theme.
//
// Renders nothing. Mounted once in the root layout inside
// SiteSettingsProvider.
// ============================================================

export function BrandThemeApplier() {
  const { settings } = useSiteSettings();
  // Track what we applied last so the DOM is only touched when
  // the theme actually changes (Identity tab live previews also
  // write these vars — avoid stamping over them needlessly).
  const appliedRef = useRef<string>("");

  useEffect(() => {
    const brand = settings.brand_color || "";
    const accent = settings.accent_color || "";
    const signature = `${brand}|${accent}`;
    if (signature === appliedRef.current) return;
    appliedRef.current = signature;
    applyThemeVarsToDocument(brand, accent);
  }, [settings.brand_color, settings.accent_color]);

  return null;
}
