import type { Metadata } from "next";
import { getServerLocale } from "@/lib/server-locale";

// ============================================================
// /track segment layout — SERVER component providing the metadata
// the client page cannot export. Previously this page had NO
// metadata at all: the root layout's canonical "/" was inherited
// (SEO duplicate signal) and the language toggle reset the tab
// title to the homepage title.
// ============================================================

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getServerLocale();
  const canonical = "/track";
  return locale === "en"
    ? {
        title: {
          absolute: "Track Your Donation Proof - Balad Alkheir",
        },
        description:
          "Check the review status of your donation proof with its tracking code.",
        alternates: { canonical },
        robots: { index: false, follow: true },
      }
    : {
        title: {
          absolute: "تتبع إثبات التبرع - بلد الخير",
        },
        description:
          "تحقق من حالة مراجعة إثبات التبرع الخاص بك عبر رمز التتبع.",
        alternates: { canonical },
        robots: { index: false, follow: true },
      };
}

export default function TrackLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
