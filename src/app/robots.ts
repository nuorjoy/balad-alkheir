import type { MetadataRoute } from "next";

// The public site URL (same source as next.config.ts / layout.tsx /
// sitemap.ts). Was previously hardcoded to baladalkheir.org, which
// broke preview/staging hosts.
const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ||
  "https://baladalkheir.org";

/**
 * Dynamic robots.txt — controls crawler access.
 * Security: blocks /api/ and all dynamic/private paths from indexing.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/api/",
          "/_next/",
          "/private/",
          "/admin/",
          "/*.env$",
          "/*.json$",
          "/*.log$",
        ],
      },
    ],
    sitemap: "/sitemap.xml",
    host: SITE_URL,
  };
}
