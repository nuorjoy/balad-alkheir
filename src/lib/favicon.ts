import { createHash } from "crypto";
import { readFile } from "fs/promises";
import path from "path";
import sharp from "sharp";

// ============================================================
// Dynamic circular favicon renderer (SERVER ONLY).
// ------------------------------------------------------------
// When the admin changes the Identity & Logo, the browser tab
// must show the NEW logo as a premium circular favicon. This
// module renders, on demand and cached in memory:
//
//   • Circular icon: white disc + the logo contained at 86%
//     (never cropped by the circle) + crisp brand-teal ring,
//     plus a subtle gold hairline on sizes >= 192.
//   • Apple touch icon: full-bleed teal-gradient square + gold
//     ring + white disc (iOS composites its own mask —
//     transparency renders black, so it must be full-bleed).
//
// The treatment mirrors scripts/make-circular-icons.ts (the
// static default-brand icons) but works for ANY uploaded logo:
// dimensions are read from the file, not hardcoded.
//
// The favicon <link> URL carries a `v=<hash>` version derived
// from the logo path (see faviconVersion), so replacing the logo
// changes the URL → browsers fetch the fresh icon immediately.
// ============================================================

const BRAND_TEAL = "#1E6B5C";
const BRAND_TEAL_DARK = "#0A2A24";
const BRAND_TEAL_LIGHT = "#2D8B6E";
const GOLD = "#E89947";

const DEFAULT_LOGO = "/logo.jpeg";

// In-memory render cache: `${logoPath}|${size}|${mode}` → PNG buffer.
// Bounded — each entry is a few KB and the key set is tiny (a couple
// of sizes per logo), but stay defensive anyway.
const renderCache = new Map<string, Buffer>();
const MAX_CACHE_ENTRIES = 32;

/**
 * Short, stable version hash for a logo path. Used as the `v=`
 * cache-busting param in the favicon <link> URL: same logo →
 * same URL (browser cache hits); new logo → new URL (instant
 * refresh of the tab icon).
 */
export function faviconVersion(logoPath: string): string {
  return createHash("sha256")
    .update(logoPath || DEFAULT_LOGO)
    .digest("hex")
    .slice(0, 10);
}

/**
 * Resolve a public URL path (/logo.jpeg, /uploads/images/x.jpg)
// to an absolute file path, contained strictly under public/.
 * Returns null for anything unsafe or not starting with "/".
 */
function resolvePublicFile(urlPath: string): string | null {
  if (!urlPath || !urlPath.startsWith("/")) return null;
  if (urlPath.includes("..")) return null;
  const publicDir = path.join(process.cwd(), "public");
  const filePath = path.join(publicDir, urlPath);
  if (!filePath.startsWith(publicDir + path.sep)) return null;
  return filePath;
}

function circleSvg(size: number, fill: string, r?: number): Buffer {
  const radius = r ?? size / 2;
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">` +
      `<circle cx="${size / 2}" cy="${size / 2}" r="${radius}" fill="${fill}"/>` +
      `</svg>`
  );
}

function ringSvg(size: number, stroke: string, width: number): Buffer {
  const r = size / 2 - width / 2;
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">` +
      `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" ` +
      `stroke="${stroke}" stroke-width="${width}"/>` +
      `</svg>`
  );
}

function gradientSquareSvg(size: number): Buffer {
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">` +
      `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
      `<stop offset="0%" stop-color="${BRAND_TEAL_DARK}"/>` +
      `<stop offset="55%" stop-color="${BRAND_TEAL}"/>` +
      `<stop offset="100%" stop-color="${BRAND_TEAL_LIGHT}"/>` +
      `</linearGradient></defs>` +
      `<rect width="${size}" height="${size}" fill="url(#g)"/>` +
      `</svg>`
  );
}

/**
 * Logo layer resized to fit inside `box` px (fit-contain via
 * aspect-aware math — the artwork is never cropped or stretched
 * beyond its ratio). Returns the PNG buffer + placement size.
 */
async function logoLayer(
  filePath: string,
  box: number
): Promise<{ buf: Buffer; w: number; h: number }> {
  const meta = await sharp(filePath).metadata();
  const w0 = meta.width || box;
  const h0 = meta.height || box;
  const scale = Math.min(box / w0, box / h0);
  const w = Math.max(1, Math.round(w0 * scale));
  const h = Math.max(1, Math.round(h0 * scale));
  const buf = await sharp(filePath)
    .resize(w, h, { fit: "fill" })
    .png()
    .toBuffer();
  return { buf, w, h };
}

function cacheGet(key: string): Buffer | null {
  const hit = renderCache.get(key);
  return hit ?? null;
}

function cachePut(key: string, buf: Buffer): void {
  if (renderCache.size >= MAX_CACHE_ENTRIES) {
    // Drop the oldest entry (Map preserves insertion order).
    const oldest = renderCache.keys().next().value;
    if (oldest) renderCache.delete(oldest);
  }
  renderCache.set(key, buf);
}

/**
 * Circular premium favicon: white disc + contained logo + teal
 * ring (+ gold hairline on large sizes). Returns null when the
 * logo file can't be read/rendered (caller serves the static
 * default icon instead).
 */
export async function renderCircularFavicon(
  logoPath: string,
  size: number
): Promise<Buffer | null> {
  const key = `${logoPath}|${size}|circle`;
  const cached = cacheGet(key);
  if (cached) return cached;

  const file = resolvePublicFile(logoPath) ?? resolvePublicFile(DEFAULT_LOGO);
  if (!file) return null;

  try {
    const box = Math.round(size * 0.86);
    const { buf, w, h } = await logoLayer(file, box);
    const left = Math.round((size - w) / 2);
    const top = Math.round((size - h) / 2);

    const ringWidth = Math.max(2, Math.round(size * 0.024));
    const goldWidth = size >= 192 ? Math.max(1, Math.round(size * 0.004)) : 0;

    const out = await sharp(circleSvg(size, "#FFFFFF"))
      .composite([
        { input: buf, left, top },
        { input: ringSvg(size, BRAND_TEAL, ringWidth) },
        ...(goldWidth
          ? [{ input: ringSvg(size, GOLD, goldWidth) }]
          : []),
      ])
      .png()
      .toBuffer();

    cachePut(key, out);
    return out;
  } catch {
    return null;
  }
}

/**
 * Apple touch icon: full-bleed teal gradient square + gold ring
 * + white disc + logo (iOS masks transparency → must be opaque).
 */
export async function renderAppleTouchIcon(
  logoPath: string,
  size = 180
): Promise<Buffer | null> {
  const key = `${logoPath}|${size}|apple`;
  const cached = cacheGet(key);
  if (cached) return cached;

  const file = resolvePublicFile(logoPath) ?? resolvePublicFile(DEFAULT_LOGO);
  if (!file) return null;

  try {
    const box = Math.round(size * 0.78);
    const { buf, w, h } = await logoLayer(file, box);
    const left = Math.round((size - w) / 2);
    const top = Math.round((size - h) / 2);

    const discR = Math.round(size * 0.44);
    const goldWidth = Math.max(2, Math.round(size * 0.018));

    const out = await sharp(gradientSquareSvg(size))
      .composite([
        { input: ringSvg(size, GOLD, goldWidth) },
        { input: circleSvg(size, "#FFFFFF", discR) },
        { input: buf, left, top },
      ])
      .png()
      .toBuffer();

    cachePut(key, out);
    return out;
  } catch {
    return null;
  }
}

/**
 * Fallback: the static default-brand circular icon shipped in
 * public/icons/* — served when dynamic rendering fails.
 */
export async function readStaticIcon(
  size: number
): Promise<Buffer | null> {
  const candidates = [
    size === 32 ? "/icons/favicon-32.png" : null,
    `/icons/icon-${size}.png`,
    "/icons/favicon-32.png",
  ].filter(Boolean) as string[];
  for (const rel of candidates) {
    const file = resolvePublicFile(rel);
    if (!file) continue;
    try {
      return await readFile(file);
    } catch {
      // try next
    }
  }
  return null;
}
