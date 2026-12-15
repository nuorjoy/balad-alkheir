import type { Metadata } from "next";
import { getServerLocale } from "@/lib/server-locale";

// ============================================================
// Blog segment layout — SERVER component so the blog listing
// (a "use client" page that cannot export metadata) still gets a
// locale-aware, single-language <title>. The title is SHORT —
// the root layout's template brands it as
// "المدونة | بلد الخير" / "Blog | Balad Alkheir".
// ============================================================

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getServerLocale();
  return locale === "en"
    ? {
        title: {
          default: "Blog",
          // Re-declare the root template here: an intermediate segment
          // that defines its own title resets template inheritance, so
          // article pages ([slug] layout) need it re-applied for
          // "Post title | Balad Alkheir".
          template: "%s | Balad Alkheir",
        },
        description:
          "News, articles, and activities of the organization in the humanitarian and development field",
        // SEO FIX: per-segment canonical. Without it this layout
        // inherits the root layout's canonical "/" and tells Google
        // the blog listing is a duplicate of the homepage.
        alternates: { canonical: "/blog" },
      }
    : {
        title: {
          default: "المدونة",
          template: "%s | بلد الخير",
        },
        description:
          "أخبار ومقالات وأنشطة المنظمة في المجال الإنساني والتنموي",
        alternates: { canonical: "/blog" },
      };
}

export default function BlogLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
