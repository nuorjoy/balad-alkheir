import type { Metadata } from "next";
import { getServerLocale } from "@/lib/server-locale";

// ============================================================
// Gallery segment layout — SERVER component so the gallery page
// (a "use client" page that cannot export metadata) still gets a
// locale-aware, single-language <title>. Branded by the root
// template: "المعرض الإعلامي الكامل | بلد الخير"
// / "Full Media Gallery | Balad Alkheir".
// ============================================================

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getServerLocale();
  return locale === "en"
    ? {
        title: "Full Media Gallery",
        description:
          "Browse our complete library of photos and videos documenting our humanitarian and developmental activities",
        // SEO FIX: per-segment canonical (root "/" would de-index us).
        alternates: { canonical: "/gallery" },
      }
    : {
        title: "المعرض الإعلامي الكامل",
        description:
          "تصفح مكتبتنا الكاملة من الصور والفيديوهات الموثقة لأنشطتنا الإنسانية والتنموية",
        alternates: { canonical: "/gallery" },
      };
}

export default function GalleryLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
