import Image from "next/image";
import { getServerLocale } from "@/lib/server-locale";
import { dictionary } from "@/lib/i18n/dictionaries";

/**
 * Graceful loading state — shown during route/segment loading.
 * Uses the same preloader design to prevent white screen.
 *
 * LOCALE-AWARE: the site name resolves from the visitor's saved
 * language (locale cookie) on the SERVER, so an English visitor
 * sees "Balad Alkheir" during loading — never an Arabic flash
 * (and vice versa).
 */
export default async function Loading() {
  const locale = await getServerLocale();
  const brandName = dictionary[locale].nav.brandName;

  return (
    <div
      className="fixed inset-0 z-[99999] flex flex-col items-center justify-center"
      style={{ backgroundColor: "#FBF7F1" }}
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <Image
        src="/logo.jpeg"
        alt={brandName}
        width={80}
        height={80}
        className="rounded-full bg-white p-2 shadow-md"
        style={{ animation: "pulseScale 1.5s ease-in-out infinite" }}
        priority
      />
      <div
        className="mt-4 font-bold text-xl"
        style={{ color: "#1E6B5C" }}
        dir={locale === "ar" ? "rtl" : "ltr"}
      >
        {brandName}
      </div>
      <div
        className="mt-6 rounded overflow-hidden"
        style={{
          width: 160,
          height: 4,
          backgroundColor: "#E8F3F0",
        }}
      >
        <div
          style={{
            width: "40%",
            height: "100%",
            backgroundColor: "#1E6B5C",
            animation: "loading 1.5s ease-in-out infinite",
            borderRadius: 4,
          }}
        />
      </div>
    </div>
  );
}
