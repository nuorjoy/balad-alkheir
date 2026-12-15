import type { Metadata } from "next";
import { PolicyPage } from "@/components/site/policy-page";
import { getServerLocale } from "@/lib/server-locale";

// Locale-aware metadata (mirrors the privacy page): the title and
// description follow the visitor's saved language cookie — one
// language only per visitor, never dual-language. `absolute`
// prevents the root template from double-branding the string.
export async function generateMetadata(): Promise<Metadata> {
  const locale = await getServerLocale();
  return locale === "en"
    ? {
        title: {
          absolute: "Terms & Conditions - Balad Alkheir For Peace & Development",
        },
        description:
          "Terms and conditions for using the Balad Alkheir For Peace & Development website: donations, intellectual property, usage and more.",
        robots: { index: true, follow: true },
        alternates: { canonical: "/terms" },
      }
    : {
        title: {
          absolute: "الشروط والأحكام - منظمة بلد الخير للسلام والتنمية",
        },
        description:
          "الشروط والأحكام لاستخدام موقع منظمة بلد الخير للسلام والتنمية. التبرعات، الملكية الفكرية، الاستخدام، والمزيد.",
        robots: { index: true, follow: true },
        alternates: { canonical: "/terms" },
      };
}

export default function TermsPage() {
  return <PolicyPage type="terms" />;
}
