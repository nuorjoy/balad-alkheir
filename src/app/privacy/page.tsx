import type { Metadata } from "next";
import { PolicyPage } from "@/components/site/policy-page";
import { getServerLocale } from "@/lib/server-locale";

// Locale-aware metadata: the <title>/<description> follow the
// visitor's saved language (cookie) so an English visitor sees an
// English result in search engines and the browser tab — and an
// Arabic visitor sees Arabic only (never a dual-language title).
// `absolute` prevents the root layout's title template from
// double-branding the string.
export async function generateMetadata(): Promise<Metadata> {
  const locale = await getServerLocale();
  return locale === "en"
    ? {
        title: {
          absolute: "Privacy Policy - Balad Alkheir For Peace & Development",
        },
        description:
          "The privacy policy of Balad Alkheir For Peace & Development. Learn how your data is collected, protected, and how event photos are handled.",
        robots: { index: true, follow: true },
        alternates: { canonical: "/privacy" },
      }
    : {
        title: {
          absolute: "سياسة الخصوصية - منظمة بلد الخير للسلام والتنمية",
        },
        description:
          "سياسة الخصوصية لمنظمة بلد الخير للسلام والتنمية. تعرف على كيفية جمع بياناتك وحمايتها وصور الفاعليات والمستفيدين.",
        robots: { index: true, follow: true },
        alternates: { canonical: "/privacy" },
      };
}

export default function PrivacyPage() {
  return <PolicyPage type="privacy" />;
}
