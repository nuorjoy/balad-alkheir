import type { Metadata, Viewport } from "next";
import { Reem_Kufi, Tajawal } from "next/font/google";
import "./globals.css";
import { PremiumToaster } from "@/components/site/premium-toaster";
import { LanguageProvider } from "@/components/providers/language-provider";
import { SiteSettingsProvider } from "@/components/providers/site-settings-provider";
import { SiteSectionsProvider } from "@/components/providers/site-sections-provider";
import { OfficesProvider } from "@/components/providers/offices-provider";
import { FontLoader } from "@/components/site/font-loader";
import { HashScrollHandler } from "@/components/site/hash-scroll-handler";
import { ServiceWorkerRegister } from "@/components/site/service-worker-register";
import { isIntact } from "@/lib/integrity-verifier";
import { getServerLocale } from "@/lib/server-locale";
import { getPublicSettingsServer } from "@/lib/public-settings";
import { faviconVersion } from "@/lib/favicon";
import { SOCIAL_SETTING_KEYS } from "@/lib/social-setting-keys";
import { buildHtmlStyle } from "@/lib/brand-colors";
import { BrandThemeApplier } from "@/components/site/brand-theme-applier";
import type { SiteSettings } from "@/lib/site-settings";

const reemKufi = Reem_Kufi({
  variable: "--font-reem-kufi",
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const tajawal = Tajawal({
  variable: "--font-tajawal",
  subsets: ["arabic", "latin"],
  weight: ["300", "400", "500", "700", "800", "900"],
  display: "swap",
});

// Brand site URL — same fallback as next.config.ts so the JSON-LD
// `url`/`logo` always resolve to an absolute URL.
const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || "https://baladalkheir.org"
).replace(/\/$/, "");

// Social setting keys that should appear in the Organization `sameAs` array.
// Only http(s) URLs are emitted (wa.me links etc. are not canonical profile URLs).
// Exported for reuse (the JSON-LD builder below + any future consumers).

/**
 * Build the org's `sameAs` array from the live settings map (the
 * admin-configured social links). Returns an empty array when no
 * canonical profile URL is configured (sameAs is optional).
 */
function sameAsFromSettings(
  settings: SiteSettings
): string[] {
  const urls: string[] = [];
  for (const key of SOCIAL_SETTING_KEYS) {
    const v = settings[key]?.trim();
    if (v && /^https?:\/\//i.test(v) && !urls.includes(v)) {
      urls.push(v);
    }
  }
  return urls;
}

// ============================================================
// DYNAMIC CIRCULAR FAVICON: the tab icon is generated live from
// the admin-configured logo (Identity & Logo) as a premium
// circular PNG — see /api/favicon + lib/favicon.ts. The `v=`
// hash changes whenever the logo changes, so browsers fetch the
// NEW circular icon immediately (no stale favicon after an
// identity update). Both locale blocks share the same icons.
function dynamicIcons(logoPath: string): NonNullable<Metadata["icons"]> {
  const v = faviconVersion(logoPath);
  return {
    icon: [
      { url: `/api/favicon?v=${v}`, sizes: "any", type: "image/png" },
      { url: `/api/favicon?s=192&v=${v}`, sizes: "192x192", type: "image/png" },
    ],
    shortcut: `/api/favicon?v=${v}`,
    apple: [
      {
        url: `/api/favicon?mode=apple&s=180&v=${v}`,
        sizes: "180x180",
        type: "image/png",
      },
    ],
  };
}

// ============================================================
// LOCALE-AWARE METADATA — single-language per visitor.
// The title/description/OG/Twitter follow the visitor's saved
// language (locale cookie, resolved server-side). Arabic visitors
// see Arabic-only titles; English visitors see English-only —
// never a dual-language string. The title TEMPLATE brands every
// child page that returns a short title (blog, gallery, programs,
// policy pages…).
// ============================================================
export async function generateMetadata(): Promise<Metadata> {
  const locale = await getServerLocale();
  // Logo for the dynamic circular favicon (one cached DB read —
  // the SAME shared cache the settings PUT invalidates on save,
  // so the favicon URL flips the moment a new logo is saved).
  const serverSettings = await getPublicSettingsServer();
  const icons = dynamicIcons(serverSettings.logo_path);
  if (locale === "en") {
    return {
      metadataBase: new URL(SITE_URL),
      title: {
        default: "Balad Alkheir For Peace & Development",
        template: "%s | Balad Alkheir",
      },
      description:
        "A national non-profit humanitarian organization working in relief and development to serve affected communities in Sudan.",
      keywords: [
        "Balad Alkheir",
        "Peace and Development",
        "humanitarian",
        "Sudan",
        "charity",
        "non-profit",
      ],
      authors: [{ name: "Balad Alkheir For Peace & Development" }],
      manifest: "/manifest.webmanifest",
      alternates: {
        canonical: "/",
        // hreflang: the site is bilingual. Both AR and EN share the same
        // URL (language is a client-side preference), but declaring both
        // tells search engines the page is available in both languages.
        // The `x-default` is the brand's primary language (Arabic).
        languages: {
          ar: "/",
          en: "/",
          "x-default": "/",
        },
      },
      icons,
      appleWebApp: {
        capable: true,
        statusBarStyle: "default",
        title: "Balad Alkheir",
      },
      openGraph: {
        title: "Balad Alkheir For Peace & Development",
        description:
          "A national non-profit humanitarian organization working in relief and development to serve affected communities in Sudan.",
        type: "website",
        locale: "en_US",
        images: [
          {
            url: "/images/hero.jpg",
            width: 1344,
            height: 768,
            alt: "Balad Alkheir For Peace & Development",
          },
        ],
        siteName: "Balad Alkheir For Peace & Development",
      },
      twitter: {
        card: "summary_large_image",
        title: "Balad Alkheir For Peace & Development",
        description:
          "A national non-profit humanitarian organization in Sudan",
        images: ["/images/hero.jpg"],
      },
    };
  }
  return {
    metadataBase: new URL(SITE_URL),
    title: {
      default: "منظمة بلد الخير للسلام والتنمية",
      template: "%s | بلد الخير",
    },
    description:
      "منظمة وطنية غير حكومية غير ربحية تعمل في المجال الإنساني والتنموي لخدمة المجتمعات المتأثرة.",
    keywords: [
      "بلد الخير",
      "السلام والتنمية",
      "منظمة إنسانية",
      "السودان",
      "منظمة خيرية",
      "العمل الخيري",
    ],
    authors: [{ name: "Balad Alkheir For Peace & Development" }],
    manifest: "/manifest.webmanifest",
    alternates: {
      canonical: "/",
      languages: {
        ar: "/",
        en: "/",
        "x-default": "/",
      },
    },
    icons,
    appleWebApp: {
      capable: true,
      statusBarStyle: "default",
      title: "بلد الخير",
    },
    openGraph: {
      title: "منظمة بلد الخير للسلام والتنمية",
      description:
        "منظمة وطنية غير حكومية تعمل في المجال الإنساني والتنموي لخدمة المجتمعات المتأثرة.",
      type: "website",
      locale: "ar_SD",
      images: [
        {
          url: "/images/hero.jpg",
          width: 1344,
          height: 768,
          alt: "بلد الخير للسلام والتنمية — Balad Alkheir For Peace & Development",
        },
      ],
      siteName: "بلد الخير للسلام والتنمية",
    },
    twitter: {
      card: "summary_large_image",
      title: "منظمة بلد الخير للسلام والتنمية",
      description: "منظمة إنسانية تنموية وطنية",
      images: ["/images/hero.jpg"],
    },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#1E6B5C",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Bail early on an integrity failure — the rest of this function
  // (DB-backed sameAs lookup, JSON-LD emission) only runs once the
  // system integrity is confirmed. This is the LAYOUT-LAYER lockdown
  // gate (the DB, middleware, and auth layers have their own gates).
  if (!isIntact()) {
    throw new Error("Application context unavailable");
  }

  // Flicker-free locale: resolve the visitor's language from the
  // locale cookie BEFORE rendering, so the server HTML (and the
  // first client paint) is already in the right language — English
  // visitors no longer see an Arabic flash on refresh.
  const initialLocale = await getServerLocale();

  // PUBLIC SETTINGS — SERVER-RENDERED: one cached DB read (60s TTL)
  // feeds the SiteSettingsProvider its initial values, so the logo,
  // social links etc. are correct from the FIRST paint (the 404 /
  // error pages no longer wait for a client-side fetch to show
  // the admin-configured social links). The provider still fetches
  // fresh values post-mount to self-heal within 60s.
  const serverSettings = await getPublicSettingsServer();

  // ROUND 33 — runtime brand theming (server half): turn the saved
  // brand/accent colors into the --brand-*/--gold-* variable map
  // rendered as an inline style on <html> (see buildHtmlStyle).
  // Defaults / invalid values → undefined → no style attribute →
  // the original hand-tuned palette in globals.css renders as-is.
  const brandHtmlStyle = buildHtmlStyle(
    serverSettings.brand_color,
    serverSettings.accent_color
  );

  // Organization JSON-LD — emitted site-wide so Google can render rich
  // results (knowledge panel) for the NGO. `@type: NGO` is the
  // schema.org subtype of Organization specifically for non-governmental
  // organizations — Google recognizes it for nonprofit/knowledge-panel
  // rich results. `sameAs` is populated from the admin-configured
  // social links (same settings map); the contact data mirrors the
  // seeded settings (org email + WhatsApp + HQ address).
  const sameAs = sameAsFromSettings(serverSettings);
  const organizationJsonLd: Record<string, unknown> = {
    "@context": "https://schema.org",
    // NGO is a schema.org Organization subtype — declare both so
    // every consumer (search engines, validators) resolves the entity.
    "@type": ["NGO", "Organization"],
    "@id": `${SITE_URL}/#organization`,
    name: "بلد الخير / Balad Alkheir",
    alternateName: [
      "بلد الخير للسلام والتنمية",
      "Balad Alkheir For Peace & Development",
    ],
    url: SITE_URL,
    logo: {
      "@type": "ImageObject",
      "@id": `${SITE_URL}/#logo`,
      url: `${SITE_URL}/logo.jpeg`,
      caption: "شعار منظمة بلد الخير للسلام والتنمية",
    },
    image: `${SITE_URL}/logo.jpeg`,
    description:
      "منظمة وطنية غير حكومية غير ربحية تعمل في المجال الإنساني والتنموي لخدمة المجتمعات المتأثرة. A national non-profit humanitarian organization.",
    foundingDate: "2023",
    areaServed: { "@type": "Country", name: "Sudan" },
    address: {
      "@type": "PostalAddress",
      addressCountry: "SD",
      addressRegion: "North Darfur",
      addressLocality: "Al-Fashir",
      streetAddress: "المقر الرئيسي — الفاشر، شمال دارفور",
    },
    contactPoint: [
      {
        "@type": "ContactPoint",
        contactType: "customer support",
        email: serverSettings.org_email || "info@baladalkheir.org",
        availableLanguage: ["ar", "en"],
      },
    ],
    // Field of activity (humanitarian + development NGO taxonomy).
    knowsAbout: [
      "الاستجابة الإنسانية",
      "تمكين النساء",
      "بناء قدرات",
      "التعايش السلمي",
      "Humanitarian response",
      "Women empowerment",
      "Capacity building",
    ],
  };
  if (sameAs.length > 0) {
    organizationJsonLd.sameAs = sameAs;
  }

  return (
    <html
      lang={initialLocale}
      dir={initialLocale === "ar" ? "rtl" : "ltr"}
      suppressHydrationWarning
      // ROUND 33 — runtime brand theming (server half): when the
      // admin's Identity colors differ from the shipped defaults,
      // the generated --brand-*/--gold-* scale is rendered as an
      // inline style on <html> — inline style beats every
      // stylesheet, so the custom theme is live from the first
      // server-rendered byte (zero flash, works with JS off, and
      // covers SSR error/404 pages too). Defaults → no attribute.
      style={brandHtmlStyle}
    >
      <head>
        <script
          type="application/ld+json"
          // JSON-LD is a server-rendered blob, but `sameAs` is populated
          // from admin-configured DB rows — escape "<" (H4) so a crafted
          // value can't break out of the script element (</script> XSS).
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(organizationJsonLd).replace(/</g, "\\u003c"),
          }}
        />
      </head>
      <body
        className={`${reemKufi.variable} ${tajawal.variable} antialiased`}
        style={{
          backgroundColor: "#FBF7F1",
          color: "#15201C",
        }}
      >
        <LanguageProvider initialLocale={initialLocale}>
          <SiteSettingsProvider initialSettings={serverSettings}>
            <SiteSectionsProvider>
              <OfficesProvider>
                <FontLoader />
                {/* Client half of the runtime brand theming — re-applies
                    the saved colors whenever the provider's settings
                    change (post-save refresh), and clears them when the
                    admin returns to the default palette. Renders nothing. */}
                <BrandThemeApplier />
                {/* Reliable /#section anchor scrolling on every page */}
                <HashScrollHandler />
                {/* Service worker registration lives in the ROOT layout
                    (round 17, fix 5) so EVERY public page — not just the
                    homepage — registers /sw.js and gets offline support.
                    Effect-only client component; renders nothing. */}
                <ServiceWorkerRegister />
                {children}
                {/* NOTE: the donate experience now lives at /donate (a
                    real, shareable page). The old full-screen popup and
                    its global overlay mount were removed. */}
              </OfficesProvider>
            </SiteSectionsProvider>
          </SiteSettingsProvider>
        </LanguageProvider>
        <PremiumToaster />
      </body>
    </html>
  );
}
