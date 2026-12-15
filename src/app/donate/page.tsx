import type { Metadata } from "next";
import { DonatePage } from "@/components/site/donate-page";
import { getServerLocale } from "@/lib/server-locale";

// ============================================================
// /donate — the public donations page (replaces the old popup).
// Server component: locale-aware metadata + the client page.
// ============================================================

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getServerLocale();
  if (locale === "en") {
    return {
      title: "Donate",
      description:
        "Support Balad Alkheir — donate via bank transfer, e-wallets, or secure online payment links. Send your donation proof afterwards for verification.",
      alternates: { canonical: "/donate" },
    };
  }
  return {
    title: "التبرع",
    description:
      "ادعم منظمة بلد الخير — تبرع عبر الحوالة البنكية أو المحافظ الإلكترونية أو روابط الدفع الآمنة عبر الإنترنت، وأرسل إثبات تبرعك للتحقق.",
    alternates: { canonical: "/donate" },
  };
}

export default function Donate() {
  return <DonatePage />;
}
