"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useLanguage } from "@/components/providers/language-provider";
import { useSiteSettings } from "@/components/providers/site-settings-provider";
import { useSiteSection } from "@/components/providers/site-sections-provider";
import { useSocialLinks } from "./social-links";
import { toast } from "sonner";
import { PROGRAM_LIST, PROGRAMS } from "@/lib/programs-data";
import { DEV_NAME_AR, DEV_NAME_EN, DEV_WHATSAPP_URL, creditGuard } from "@/lib/dev-attribution";

// Quick links — all homepage sections use root-absolute hash URLs
// (`/#about`) so they work from any page (on `/` they scroll smoothly,
// on other routes they navigate home then scroll).
const NAV_LINKS = [
  { key: "home", href: "/#home", isRoute: true },
  { key: "about", href: "/#about", isRoute: true },
  { key: "objectives", href: "/#objectives", isRoute: true },
  { key: "methods", href: "/#methods", isRoute: true },
  { key: "gallery", href: "/gallery", isRoute: true },
  { key: "contact", href: "/#contact", isRoute: true },
] as const;

export function Footer() {
  const { t, dir, locale } = useLanguage();
  const isAr = locale === "ar";
  const { logoPath } = useSiteSettings();
  // Social links — resolved by the shared hook (same source as the
  // 404/error pages) so every surface matches the admin settings.
  const socialLinks = useSocialLinks();
  const [subscribing, setSubscribing] = useState(false);

  // Admin-editable content (Section slug "footer").
  const sec = useSiteSection("footer");
  const aboutText = sec?.fields.about || t.footer.about;
  const newsletterDesc = sec?.fields.newsletterDesc || t.footer.newsletterDesc;

  const handleNewsletter = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const email = (new FormData(form).get("email") as string | null)?.trim() ?? "";
    if (!email) return;

    // Fast client-side check — server still re-validates, but this avoids
    // a network round-trip for obviously-malformed input.
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      toast.error(t.contact.validation.emailInvalid);
      return;
    }

    setSubscribing(true);
    try {
      const res = await fetch("/api/newsletter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        success?: boolean;
        message?: string;
      };

      if (res.ok) {
        toast.success(t.common.subscribed);
        form.reset();
      } else if (res.status === 429) {
        toast.error(
          data.error ||
            (isAr ? "طلبات كثيرة جداً، حاول لاحقاً" : "Too many requests, try later"),
        );
      } else if (res.status === 400) {
        toast.error(data.error || t.contact.validation.emailInvalid);
      } else {
        toast.error(
          data.error ||
            (isAr ? "تعذّر الاشتراك، حاول لاحقاً" : "Failed to subscribe, try later"),
        );
      }
    } catch {
      toast.error(
        isAr
          ? "تعذّر الاتصال بالخادم، حاول لاحقاً"
          : "Failed to reach the server, try later",
      );
    } finally {
      setSubscribing(false);
    }
  };

  return (
    <footer className="bg-brand-900 text-white pt-16 pb-8 relative overflow-hidden mt-auto">
      <div className="absolute inset-0 pattern-grid-dark opacity-20 pointer-events-none" />
      <div className="absolute -top-20 -right-20 w-96 h-96 bg-gold-400 rounded-full shape-blob opacity-15 pointer-events-none" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative">
        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-8 lg:gap-12 mb-12">
          {/* Brand */}
          <div>
            <div className="flex items-center gap-3 mb-4">
              <Image
                src={logoPath}
                alt={t.nav.brandName}
                width={48}
                height={48}
                className="w-12 h-12 object-contain rounded-full bg-white p-1"
              />
              <div>
                <div className="font-display font-bold text-lg">
                  {t.nav.brandName}
                </div>
                <div className="text-xs text-white/60">{t.nav.brandTagline}</div>
              </div>
            </div>
            <p className="text-white/70 text-sm leading-relaxed mb-4">
              {aboutText}
            </p>
            <div className="flex items-center gap-2 flex-wrap">
              {socialLinks.map(({ Icon, label, href }) => {
                const inner = (
                  <span
                    aria-hidden="true"
                    className="w-9 h-9 bg-white/10 hover:bg-gold-400 rounded-lg flex items-center justify-center transition"
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                );
                return (
                  <a
                    key={label}
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={label}
                  >
                    {inner}
                  </a>
                );
              })}
            </div>
          </div>

          {/* Quick links */}
          <div>
            <h4 className="font-display font-bold text-lg mb-4">
              {t.footer.quickLinks}
            </h4>
            <ul className="space-y-2 text-sm">
              {NAV_LINKS.map((link) => (
                <li key={link.key}>
                  {link.isRoute ? (
                    <Link
                      href={link.href}
                      className="text-white/70 hover:text-gold-300 transition"
                    >
                      {t.nav[link.key]}
                    </Link>
                  ) : (
                    <a
                      href={link.href}
                      className="text-white/70 hover:text-gold-300 transition"
                    >
                      {t.nav[link.key]}
                    </a>
                  )}
                </li>
              ))}
              <li>
                <Link
                  href="/blog"
                  className="text-white/70 hover:text-gold-300 transition"
                >
                  {t.nav.blog}
                </Link>
              </li>
              <li>
                <Link
                  href="/donate"
                  className="text-white/70 hover:text-gold-300 transition"
                >
                  {t.nav.donate}
                </Link>
              </li>
            </ul>
          </div>

          {/* Programs */}
          <div>
            <h4 className="font-display font-bold text-lg mb-4">
              {t.footer.programs}
            </h4>
            <ul className="space-y-2 text-sm">
              {PROGRAM_LIST.map((slug) => {
                const program = PROGRAMS[slug];
                const label = dir === "rtl" ? program.titleAr : program.titleEn;
                return (
                  <li key={slug}>
                    <Link
                      href={`/programs/${slug}`}
                      className="text-white/70 hover:text-gold-300 transition"
                    >
                      {label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Newsletter */}
          <div>
            <h4 className="font-display font-bold text-lg mb-4">
              {t.footer.newsletter}
            </h4>
            <p className="text-white/70 text-sm leading-relaxed mb-4">
              {newsletterDesc}
            </p>
            <form className="space-y-3" onSubmit={handleNewsletter}>
              <input
                type="email"
                name="email"
                placeholder={t.footer.emailPlaceholder}
                required
                maxLength={100}
                disabled={subscribing}
                // A11Y: the input had no programmatic label (placeholder
                // only) — screen readers announced it as unlabeled.
                aria-label={t.footer.emailPlaceholder}
                className="w-full px-4 py-2.5 bg-white/10 border border-white/15 rounded-lg text-white placeholder-white/50 text-sm focus:bg-white/15 focus:border-gold-400 transition disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={subscribing}
                className="w-full bg-gradient-to-l from-gold-400 to-gold-500 hover:from-gold-500 hover:to-gold-600 text-white py-2.5 rounded-lg font-medium transition text-sm disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {subscribing ? t.common.loading : t.common.subscribe}
              </button>
            </form>
          </div>
        </div>

        {/* Bottom bar */}
        <div className="border-t border-white/10 pt-6 flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="text-white/60 text-sm text-center md:text-start">
            {t.footer.rights}
          </div>
          <div className="flex items-center gap-4 text-xs text-white/50">
            <Link
              href="/privacy"
              className="hover:text-white transition"
            >
              {t.footer.privacy}
            </Link>
            <span>•</span>
            <Link
              href="/terms"
              className="hover:text-white transition"
            >
              {t.footer.terms}
            </Link>
            <span>•</span>
            {/* Developer credit — premium badge with WhatsApp link */}
            {creditGuard() && (
              <a
                href={DEV_WHATSAPP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/5 border border-white/10 hover:bg-white/10 hover:border-white/20 transition group"
                title={isAr ? "تواصل مع المطور" : "Contact the developer"}
              >
                <svg
                  className="w-3 h-3 text-green-400 group-hover:scale-110 transition"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.263.489 1.694.625.712.227 1.36.195 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/>
                </svg>
                <span className="text-white/70 group-hover:text-white transition">
                  {isAr ? "تطوير" : "Developed by"}
                </span>
                <span className="font-semibold text-white">
                  {isAr ? DEV_NAME_AR : DEV_NAME_EN}
                </span>
              </a>
            )}
          </div>
        </div>
      </div>
    </footer>
  );
}
