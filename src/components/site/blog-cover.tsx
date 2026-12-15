"use client";

import Image from "next/image";

// ============================================================
// BlogCover — cover image for blog cards / article heroes.
//
// PERFORMANCE (round 17, fix 1): blog covers were raw <img> tags
// pointing at full-size 1920px JPEGs (~260KB each, up to 2.4MB per
// page on the blog grid) with no dimensions (CLS) and no srcset.
// This component routes LOCAL cover paths through next/image so the
// built-in optimizer serves right-sized, device-appropriate
// AVIF/WebP (~10-25% of the original bytes) with proper layout
// reservation (fill + a sized parent keeps the exact same aspect).
//
// REMOTE FALLBACK: next.config.ts keeps `images.remotePatterns` as
// an EMPTY allowlist on purpose (SSRF hardening — the optimizer
// must never fetch arbitrary hosts). A remote cover URL would make
// the optimizer 400, so http(s)/data: sources keep the plain <img>
// (the site CSP allows img-src https:). The markup/classes are the
// exact ones the previous raw <img> used, so remote covers look
// identical to before.
//
// The parent element MUST be `relative` (all three call sites use
// relative + aspect/height containers) — next/image `fill` requires
// a positioned ancestor.
// ============================================================

function isRemoteSrc(src: string): boolean {
  return /^https?:\/\//i.test(src) || src.startsWith("data:");
}

interface BlogCoverProps {
  /** Cover path from the blog API (local /uploads/... or a URL). */
  src: string;
  alt: string;
  /**
   * Layout slot hint — mirrors the grid the cover renders in, e.g.
   * "(min-width: 1024px) 33vw, 100vw". Required by next/image `fill`
   * and keeps the srcset selection tight (no oversized downloads).
   */
  sizes: string;
  /** Exact classes of the previous <img> (object-cover, hover zoom…). */
  className?: string;
  /**
   * LCP hint. true = preload + eager fetch + fetchpriority=high
   * (next/image `priority`); for the remote fallback it at least
   * keeps the eager loading the old hero <img> had.
   */
  priority?: boolean;
  /** next/image quality (allowlisted in next.config.ts: 70/75/78). */
  quality?: number;
}

export function BlogCover({
  src,
  alt,
  sizes,
  className,
  priority = false,
  quality,
}: BlogCoverProps) {
  if (isRemoteSrc(src)) {
    // Remote/data URL — plain <img>, the optimizer can't handle it
    // (empty remotePatterns allowlist = SSRF hardening).
    return (
      <img
        decoding="async"
        src={src}
        alt={alt}
        className={className}
        loading={priority ? "eager" : "lazy"}
      />
    );
  }

  return (
    <Image
      decoding="async"
      src={src}
      alt={alt}
      fill
      sizes={sizes}
      className={className}
      priority={priority}
      quality={quality}
    />
  );
}
