import type { Metadata } from "next";
import { ProgramPage } from "@/components/site/program-page";
import { buildProgramMetadataLocalized } from "@/lib/programs-data";
import { getServerLocale } from "@/lib/server-locale";

// Locale-aware metadata — ONE language per visitor (their saved
// locale, resolved server-side). Title branded by the root template.
export async function generateMetadata(): Promise<Metadata> {
  const locale = await getServerLocale();
  const { title, description } = buildProgramMetadataLocalized(
    "capacity-building",
    locale
  );
  return {
    title,
    description,
    robots: { index: true, follow: true },
    // SEO FIX: per-page canonical (root layout canonical "/" would
    // otherwise mark this page a homepage duplicate).
    alternates: { canonical: "/programs/capacity-building" },
    openGraph: {
      title,
      description,
      type: "article",
      locale: locale === "en" ? "en_US" : "ar_SD",
    },
  };
}

export default function CapacityBuildingPage() {
  return <ProgramPage slug="capacity-building" />;
}
