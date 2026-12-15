// ============================================================
// Brand theming engine — makes the admin "Identity & Logo →
// Color settings" ACTUALLY work.
// ------------------------------------------------------------
// ROUND 33 (this file's origin): the Identity tab has always
// SAVED brand_color / accent_color to the DB (and the public
// settings loader happily served them), but NOTHING ever
// applied them — the whole site rendered the static Tailwind
// palette from globals.css. The user changed the color, hit
// save, and… nothing happened anywhere.
//
// THE MECHANISM (three layers, zero FOUC):
//
//   1) globals.css exposes the palette as RAW runtime variables
//      (--brand-50…--brand-900, --gold-50…--gold-700) and
//      @theme inline maps the Tailwind utilities onto them
//      (--color-brand-500: var(--brand-500)), so every
//      bg-brand-*/text-brand-*/border-gold-* utility resolves
//      through a variable that CAN be overridden at runtime.
//
//   2) The ROOT layout (server) renders the html element with
//      style="--brand-500:#…;--gold-400:#…;…" whenever the
//      saved colors differ from the shipped defaults — inline
//      style beats every stylesheet, so the custom theme is
//      present from the FIRST server-rendered byte (no flash,
//      works with JS disabled, works for SSR 404/error pages).
//      When the colors are the DEFAULTS no style is rendered at
//      all — the original hand-tuned palette ships untouched.
//
//   3) <BrandThemeApplier/> (client, mounted in the root layout
//      inside SiteSettingsProvider) re-applies the same vars
//      whenever the provider's settings change (post-save,
//      post-refresh, post-navigation), and the Identity tab
//      paints a LIVE preview of unsaved edits onto the document
//      root and reverts them if the admin leaves without saving.
//
// Pure helpers in this module are shared by server (layout) and
// client (applier, settings page) code. The single DOM-touching
// helper is guarded with typeof-document checks so importing it
// from a server component stays safe.
//
// Color math: hex → HSL, then a hand-tuned lightness/saturation
// curve per shade anchored at the admin's chosen base (500 for
// the brand scale, 400 for the accent/gold scale). The curve was
// validated against the original hand-crafted palette — feeding
// it the default #1E6B5C reproduces the shipped scale within a
// few points of lightness, so custom colors keep the same visual
// rhythm (soft pastel 50s, deep 900s) as the original design.
// ============================================================

export type BrandShade =
  | "50"
  | "100"
  | "200"
  | "300"
  | "400"
  | "500"
  | "600"
  | "700"
  | "800"
  | "900";

export type AccentShade =
  | "50"
  | "100"
  | "200"
  | "300"
  | "400"
  | "500"
  | "600"
  | "700";

export const DEFAULT_BRAND_COLOR = "#1E6B5C";
export const DEFAULT_ACCENT_COLOR = "#E89947";

export const BRAND_SHADES: BrandShade[] = [
  "50",
  "100",
  "200",
  "300",
  "400",
  "500",
  "600",
  "700",
  "800",
  "900",
];

export const ACCENT_SHADES: AccentShade[] = [
  "50",
  "100",
  "200",
  "300",
  "400",
  "500",
  "600",
  "700",
];

// Managed CSS variable names — everything this engine may write
// to the document root. Used both for applying AND for cleanly
// removing a previous custom theme (revert-to-default must leave
// zero leftovers).
export const MANAGED_BRAND_VARS: string[] = BRAND_SHADES.map(
  (s) => `--brand-${s}`
);
export const MANAGED_ACCENT_VARS: string[] = ACCENT_SHADES.map(
  (s) => `--gold-${s}`
);
export const MANAGED_THEME_VARS: string[] = [
  ...MANAGED_BRAND_VARS,
  ...MANAGED_ACCENT_VARS,
];

// ---------- hex / HSL conversion (dependency-free) ----------

interface Hsl {
  h: number; // 0..360
  s: number; // 0..1
  l: number; // 0..1
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/**
 * Parse a user color into a canonical uppercase `#RRGGBB`.
 * Accepts `#RGB` and `#RRGGBB` (case-insensitive, surrounding
 * whitespace tolerated). Returns null for anything else — the
 * callers treat null as "not a color we can theme with" and keep
 * the previous/default theme instead of vomiting garbage into
 * the CSS cascade.
 */
export function normalizeHexColor(input: string | null | undefined): string | null {
  if (!input) return null;
  let v = input.trim().toLowerCase();
  if (!v.startsWith("#")) v = "#" + v;
  if (/^#[0-9a-f]{3}$/.test(v)) {
    v = "#" + v[1] + v[1] + v[2] + v[2] + v[3] + v[3];
  }
  if (!/^#[0-9a-f]{6}$/.test(v)) return null;
  return v.toUpperCase();
}

function hexToHsl(hex: string): Hsl {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
    else if (max === g) h = ((b - r) / d + 2) * 60;
    else h = ((r - g) / d + 4) * 60;
  }
  return { h, s, l };
}

function hslToHex({ h, s, l }: Hsl): string {
  const hh = ((h % 360) + 360) % 360 / 360;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const channel = (t: number): number => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const toHex = (x: number): string =>
    Math.round(clamp(x, 0, 1) * 255)
      .toString(16)
      .padStart(2, "0");
  return (
    "#" +
    toHex(channel(hh + 1 / 3)) +
    toHex(channel(hh)) +
    toHex(channel(hh - 1 / 3))
  ).toUpperCase();
}

// ---------- scale generation ----------

// Brand scale — anchored at shade 500 = the admin's base color.
// [lightness delta, saturation multiplier] per shade. The deltas
// were reverse-engineered from the original hand-tuned palette
// (#1E6B5C: 50=+66pp … 900=−21pp) so generated scales keep the
// exact visual rhythm of the shipped design.
const BRAND_CURVE: Record<BrandShade, [number, number]> = {
  "50": [0.66, 0.35],
  "100": [0.56, 0.5],
  "200": [0.4, 0.68],
  "300": [0.24, 0.84],
  "400": [0.1, 0.94],
  "500": [0, 1],
  "600": [-0.1, 1.02],
  "700": [-0.125, 1.04],
  "800": [-0.17, 1.06],
  "900": [-0.21, 1.08],
};

// Accent (gold) scale — anchored at shade 400 = the admin's base.
const ACCENT_CURVE: Record<AccentShade, [number, number]> = {
  "50": [0.38, 0.55],
  "100": [0.3, 0.68],
  "200": [0.2, 0.82],
  "300": [0.1, 0.92],
  "400": [0, 1],
  "500": [-0.055, 1.04],
  "600": [-0.13, 1.08],
  "700": [-0.19, 1.1],
};

/**
 * Full 50–900 brand scale derived from a base color.
 * Achromatic bases (s=0) produce a clean gray ramp.
 */
export function generateBrandScale(baseHex: string): Record<BrandShade, string> {
  const base = hexToHsl(baseHex);
  const out = {} as Record<BrandShade, string>;
  for (const shade of BRAND_SHADES) {
    const [dl, sm] = BRAND_CURVE[shade];
    out[shade] = hslToHex({
      h: base.h,
      s: clamp(base.s * sm, 0, 1),
      l: clamp(base.l + dl, 0.04, 0.97),
    });
  }
  return out;
}

/**
 * Full 50–700 accent scale derived from a base color.
 */
export function generateAccentScale(baseHex: string): Record<AccentShade, string> {
  const base = hexToHsl(baseHex);
  const out = {} as Record<AccentShade, string>;
  for (const shade of ACCENT_SHADES) {
    const [dl, sm] = ACCENT_CURVE[shade];
    out[shade] = hslToHex({
      h: base.h,
      s: clamp(base.s * sm, 0, 1),
      l: clamp(base.l + dl, 0.045, 0.965),
    });
  }
  return out;
}

// ---------- theme variable maps ----------

export function isDefaultBrandColor(v: string | null | undefined): boolean {
  return !v || normalizeHexColor(v) === DEFAULT_BRAND_COLOR;
}

export function isDefaultAccentColor(v: string | null | undefined): boolean {
  return !v || normalizeHexColor(v) === DEFAULT_ACCENT_COLOR;
}

/**
 * The CSS custom properties for a brand+accent pair.
 * Returns {} when BOTH are the shipped defaults (or invalid) —
 * an empty map means "render no overrides, keep the original
 * hand-tuned palette in globals.css", which is exactly what we
 * want for a fresh install. Invalid values are ignored so a bad
 * row in the DB can never nuke the site's colors.
 */
export function buildThemeVars(
  brand: string | null | undefined,
  accent: string | null | undefined
): Record<string, string> {
  const vars: Record<string, string> = {};
  const b = normalizeHexColor(brand);
  const a = normalizeHexColor(accent);
  if (b && !isDefaultBrandColor(b)) {
    for (const [shade, hex] of Object.entries(generateBrandScale(b))) {
      vars[`--brand-${shade}`] = hex;
    }
  }
  if (a && !isDefaultAccentColor(a)) {
    for (const [shade, hex] of Object.entries(generateAccentScale(a))) {
      vars[`--gold-${shade}`] = hex;
    }
  }
  return vars;
}

/**
 * buildThemeVars → React inline `style` object for the <html>
 * element (server render). `undefined` when nothing to apply so
 * React emits no style attribute at all.
 */
export function buildHtmlStyle(
  brand: string | null | undefined,
  accent: string | null | undefined
): Record<string, string> | undefined {
  const vars = buildThemeVars(brand, accent);
  return Object.keys(vars).length > 0 ? vars : undefined;
}

// ---------- DOM application (client only) ----------

/**
 * Apply (or revert) the theme variables on the document root.
 * Safe to call from client components; a no-op on the server.
 *
 * Passing null/undefined/defaults REMOVES every managed variable
 * so the static palette in globals.css takes over again — used
 * by the Identity tab to discard an unsaved live preview and by
 * the applier when the saved colors return to the defaults.
 *
 * Returns the applied map (useful for tests/assertions).
 */
export function applyThemeVarsToDocument(
  brand: string | null | undefined,
  accent: string | null | undefined
): Record<string, string> {
  if (typeof document === "undefined") return {};
  const root = document.documentElement;
  const vars = buildThemeVars(brand, accent);
  const applied = new Set(Object.keys(vars));
  for (const name of MANAGED_THEME_VARS) {
    if (applied.has(name)) {
      root.style.setProperty(name, vars[name]);
    } else {
      root.style.removeProperty(name);
    }
  }
  return vars;
}
