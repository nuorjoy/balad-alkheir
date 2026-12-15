"use client";

import { useEffect, useMemo } from "react";
import { useSiteSettings } from "@/components/providers/site-settings-provider";

// ============================================================
// FontLoader — admin-configured web fonts for the public site.
//
// ARCHITECTURE (round 17, fix 3 — double font loading):
//   • Tajawal + Reem Kufi are SELF-HOSTED via next/font in the root
//     layout (src/app/layout.tsx declares --font-tajawal /
//     --font-reem-kufi on <body>). They are the single source of
//     truth for those two variables — this component NEVER loads
//     them from Google Fonts and NEVER overwrites their vars. The
//     previous implementation fetched all four configured families
//     (Tajawal, Reem Kufi, Inter, Poppins × 4 weights) from Google
//     on every page load AND overwrote the two self-hosted vars,
//     double-downloading fonts and causing FOUT on slow 3G.
//   • The admin Appearance tab (/admin/settings) still offers
//     selectable families (Cairo, Amiri, Inter, Poppins, …). This
//     loader keeps that mechanism: when the admin picks a family
//     that differs from the self-hosted/default one, it loads that
//     family from Google Fonts and points the legacy CSS variables
//     at it. Defaults therefore cost ZERO network requests.
//   • The English pair (font_primary_en / font_display_en) maps to
//     --font-primary-en / --font-display-en, which no site CSS
//     currently references — the DEFAULT values (Inter/Poppins)
//     are never downloaded. A deliberately selected non-default
//     family is still loaded (mechanism preserved).
//   • The variable overrides are applied as inline styles on
//     <body> — inline beats the next/font class on the same
//     element, so an admin-selected family actually takes effect,
//     while skipping the override (self-hosted case) lets the
//     next/font value apply untouched.
//
// Implementation notes:
//  - The Google Fonts URL + CSS-var declarations are computed
//    with `useMemo` (derived state, no setState needed).
//  - The CSS variables are applied to <body> in a useEffect
//    that ONLY touches the DOM (no setState call).
// ============================================================

// Families self-hosted by next/font in the root layout — never
// fetched from Google Fonts at runtime.
const SELF_HOSTED_PRIMARY = "Tajawal";
const SELF_HOSTED_DISPLAY = "Reem Kufi";

// Default English families (seeded settings). They are selectable
// in the admin Appearance tab, but no site CSS consumes their
// variables — loading them by default is pure dead weight.
const DEFAULT_EN_BODY = "Inter";
const DEFAULT_EN_DISPLAY = "Poppins";

interface FontSettings {
  font_primary: string;
  font_display: string;
  font_primary_en: string;
  font_display_en: string;
}

function buildFontsUrl(s: FontSettings): string | null {
  const families: string[] = [];
  // Admin-selected families that are NOT the self-hosted ones.
  if (s.font_primary && s.font_primary !== SELF_HOSTED_PRIMARY) {
    families.push(s.font_primary);
  }
  if (s.font_display && s.font_display !== SELF_HOSTED_DISPLAY) {
    families.push(s.font_display);
  }
  // English pair — only when deliberately non-default.
  if (s.font_primary_en && s.font_primary_en !== DEFAULT_EN_BODY) {
    families.push(s.font_primary_en);
  }
  if (s.font_display_en && s.font_display_en !== DEFAULT_EN_DISPLAY) {
    families.push(s.font_display_en);
  }
  const unique = Array.from(new Set(families));
  if (unique.length === 0) return null;
  const parts = unique
    .map((f) => `family=${encodeURIComponent(f)}:wght@400;500;600;700`)
    .join("&");
  return `https://fonts.googleapis.com/css2?${parts}&display=swap`;
}

function buildCssVars(s: FontSettings): string {
  const decls: string[] = [
    // Generic aliases (+ the English pair). Setting these alone
    // downloads nothing — they only matter if CSS consumes them.
    `--font-primary-en: "${s.font_primary_en}", sans-serif`,
    `--font-display-en: "${s.font_display_en}", sans-serif`,
  ];
  decls.push(
    s.font_primary === SELF_HOSTED_PRIMARY
      ? `--font-primary: var(--font-tajawal), sans-serif`
      : `--font-primary: "${s.font_primary}", sans-serif`,
  );
  decls.push(
    s.font_display === SELF_HOSTED_DISPLAY
      ? `--font-display: var(--font-reem-kufi), serif`
      : `--font-display: "${s.font_display}", serif`,
  );
  // Legacy aliases (--font-tajawal / --font-reem-kufi) are only
  // overridden when the admin picked a DIFFERENT family. In the
  // default case the next/font value on <body> stays authoritative.
  if (s.font_primary && s.font_primary !== SELF_HOSTED_PRIMARY) {
    decls.push(`--font-tajawal: "${s.font_primary}", sans-serif`);
  }
  if (s.font_display && s.font_display !== SELF_HOSTED_DISPLAY) {
    decls.push(`--font-reem-kufi: "${s.font_display}", serif`);
  }
  return decls.join(";\n");
}

// Every custom property this component may write — used to clean up
// stale values (e.g. the admin switched back to a self-hosted
// family) so the next/font class value applies again.
const MANAGED_VARS = [
  "--font-primary",
  "--font-display",
  "--font-primary-en",
  "--font-display-en",
  "--font-tajawal",
  "--font-reem-kufi",
] as const;

export function FontLoader() {
  const { settings, loading } = useSiteSettings();

  // Derived state — pure functions of `settings`, no need for setState.
  const { href, cssVars } = useMemo(() => {
    if (loading) return { href: null as string | null, cssVars: "" };
    return {
      href: buildFontsUrl(settings),
      cssVars: buildCssVars(settings),
    };
  }, [loading, settings]);

  // Apply CSS variables to <body> — DOM-only effect, no setState.
  useEffect(() => {
    const target = document.body;
    if (!target) return;
    const declarations = cssVars ? cssVars.split(";\n").filter(Boolean) : [];
    const present = new Set<string>();
    for (const decl of declarations) {
      const [prop, ...rest] = decl.split(":");
      if (prop && rest.length) {
        const name = prop.trim();
        present.add(name);
        target.style.setProperty(name, rest.join(":").trim());
      }
    }
    // Remove managed vars this run no longer declares.
    for (const name of MANAGED_VARS) {
      if (!present.has(name)) target.style.removeProperty(name);
    }
  }, [cssVars]);

  if (!href) return null;

  return (
    <>
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      <link rel="stylesheet" href={href} />
    </>
  );
}
