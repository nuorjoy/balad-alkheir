import type { Metadata } from "next";
import { ProgramPage } from "@/components/site/program-page";
import { buildProgramMetadataLocalized } from "@/lib/programs-data";
import { getServerLocale } from "@/lib/server-locale";

// Locale-aware metadata — ONE language per visitor (their saved
// locale, resolved server-side from the cookie). The short title is
// branded by the root layout's template: "الاستجابة الإنسانية | بلد الخير"
// / "Humanitarian Response | Balad Alkheir" — never dual-language.
export async function generateMetadata(): Promise<Metadata> {
  const locale = await getServerLocale();
  const { title, description } = buildProgramMetadataLocalized(
    "humanitarian-response",
    locale
  );
  return {
    title,
    description,
    robots: { index: true, follow: true },
    // SEO FIX: per-page canonical (root layout canonical "/" would
    // otherwise mark this page a homepage duplicate).
    alternates: { canonical: "/programs/humanitarian-response" },
    openGraph: {
      title,
      description,
      type: "article",
      locale: locale === "en" ? "en_US" : "ar_SD",
    },
  };
}

export default function HumanitarianResponsePage() {
  return <ProgramPage slug="humanitarian-response" />;
}
