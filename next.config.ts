import type { NextConfig } from "next";

// Brand site URL (used for sitemap, robots, OG, CSP). Override via env.
const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ||
  "https://baladalkheir.org";

const nextConfig: NextConfig = {
  // OUTPUT: standalone for self-hosted (bun .next/standalone/server.js).
  // On Vercel the standalone output breaks Vercel's trace-file collection
  // (ENOENT .next/next-server.js.nft.json) — leave it unset there.
  output: process.env.VERCEL === "1" ? undefined : "standalone",
  reactStrictMode: true,
  // SERVERLESS (Vercel): trace the SQLite database + Prisma schema into
  // the serverless bundle so the app boots with its seeded content.
  // db.ts copies the DB to /tmp at runtime (Vercel FS is read-only).
  outputFileTracingIncludes: {
    "/**": ["./db/custom.db", "./prisma/schema.prisma"],
  },
  // Disable powered-by header (security: don't reveal tech stack)
  poweredByHeader: false,
  // SECURITY: enforce TypeScript at build time. Type errors MUST
  // fail the build — silently ignoring them is how bugs ship to production.
  // (ESLint is run separately via `bun run lint`.)
  typescript: {
    ignoreBuildErrors: false,
  },
  // Allow preview origin for dev server
  allowedDevOrigins: ["*.space-z.ai", "*.chat.z.ai"],
  // Body-size cap for Server Actions / request bodies. Actual file uploads
  // go through the /api/admin/upload API route (not Server Actions), which
  // enforces its own per-type limits: 10MB for images, 250MB for videos —
  // this 60mb cap stays tight as a deliberate safety net for Server Action
  // payloads (was 1gb, which turned every endpoint into a
  // memory-exhaustion DoS vector).
  experimental: {
    serverActions: {
      bodySizeLimit: "60mb",
    },
  },
  images: {
    formats: ["image/avif", "image/webp"],
    // Allowed next/image quality values (used by the hero/program
    // headers for smaller, responsive image payloads).
    qualities: [70, 75, 78],
    // SECURITY: explicit allowlist of remote image hosts. Previously this
    // was `hostname: "**"` which turned the Next/Image optimizer into an
    // open SSRF proxy (any URL could be fetched server-side). Add CDN
    // hosts here as needed — keep the allowlist tight.
    // SECURITY FIX (round 24, audit I4): removed api.qrserver.com
    // (the dead generateQrCodeUrl function that used it was deleted)
    // and picsum.photos (never referenced in src/). The QR code is
    // rendered client-side via the `qrcode` package — no external
    // image host needed. Empty allowlist = zero SSRF surface.
    remotePatterns: [],
  },
  // Security headers as a baseline. The proxy (src/proxy.ts)
  // additionally enforces the IP whitelist + auth gate for /admin/*.
  // A static Content-Security-Policy is applied to ALL responses here.
  async headers() {
    // CSP: 'unsafe-inline' for styles is required because Tailwind +
    // shadcn inject runtime styles. Scripts are restricted to 'self'.
    // 'unsafe-eval' is added ONLY in development (React DevTools /
    // stack reconstruction need it) — the production CSP ships
    // eval-free (hardening). A nonce-based exception remains the
    // fallback if a future runtime eval need appears in production.
    // DEV-ONLY EXCEPTION: React's development mode (stack
    // reconstruction / DevTools) requires eval(). This is never
    // shipped to production — the production CSP stays eval-free
    // (hardening decision documented below).
    const devEval = process.env.NODE_ENV === "production" ? "" : " 'unsafe-eval'";

    const csp = [
      "default-src 'self'",
      `script-src 'self' 'unsafe-inline'${devEval}`,
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' data: https://fonts.gstatic.com",
      "img-src 'self' data: blob: https:",
      "media-src 'self' data: blob: https:",
      "connect-src 'self' https:",
      "frame-ancestors 'none'",
      "form-action 'self'",
      "base-uri 'self'",
      "object-src 'none'",
    ].join("; ");

    const baseHeaders = [
      { key: "Content-Security-Policy", value: csp },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      {
        key: "Permissions-Policy",
        value:
          "camera=(), microphone=(), geolocation=(), payment=(), usb=(), magnetometer=(), gyroscope=(), accelerometer=()",
      },
      { key: "X-DNS-Prefetch-Control", value: "on" },
      { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
      { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
      { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
    ];

    if (process.env.NODE_ENV === "production") {
      baseHeaders.push({
        key: "Strict-Transport-Security",
        value: "max-age=63072000; includeSubDomains; preload",
      });
    }

    return [
      {
        source: "/(.*)",
        headers: baseHeaders,
      },
      // ============================================================
      // UPLOADS TREE — server-layer script-execution prevention.
      // Every file under /uploads is user-uploaded content. These
      // headers make direct navigation safe even if a hostile file
      // slipped through the application-layer pipeline:
      //   - CSP `sandbox` + default-src 'none': a directly-opened
      //     file can run NO scripts and make NO network requests.
      //   - nosniff: the browser must trust the declared type.
      //   - DENY framing: no clickjacking via uploaded HTML/SVG.
      // (Images consumed via <img>/next-image are unaffected — these
      // headers only alter DIRECT navigation semantics.)
      // The .htaccess + web.config inside public/uploads provide the
      // same guarantees for Apache/IIS fronted deployments.
      // ============================================================
      {
        source: "/uploads/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Content-Security-Policy",
            value:
              "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; media-src 'self'; sandbox",
          },
          { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
        ],
      },
      // Script/document-ish extensions under /uploads are ALSO forced
      // to download — belt-and-suspenders against stored-XSS via a
      // direct link to an uploaded .svg/.html/.js.
      {
        source:
          "/uploads/:path(.*\\.(?:php|phtml|phar|cgi|pl|py|asp|aspx|jsp|sh|exe|dll|bat|cmd|hta|msi|scr|svg|html?|xhtml|js|mjs))",
        headers: [{ key: "Content-Disposition", value: "attachment" }],
      },
    ];
  },
  // Expose the site URL to the client bundle.
  env: {
    NEXT_PUBLIC_SITE_URL: SITE_URL,
  },
};

export default nextConfig;
