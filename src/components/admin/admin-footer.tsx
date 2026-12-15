"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  ExternalLink,
  Sparkles,
  Heart,
} from "lucide-react";
import { useAdminLanguage } from "@/lib/admin/admin-language-provider";
import { adminPath } from "@/lib/admin/admin-path";
import { cn } from "@/lib/utils";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  WhatsAppIcon,
  FacebookIcon,
  InstagramIcon,
} from "@/components/site/icons";
import {
  DEV_NAME_AR,
  DEV_NAME_EN,
  DEV_WHATSAPP_URL,
  DEV_FACEBOOK_URL,
  DEV_INSTAGRAM_URL,
  DEV_SOCIAL_USERNAME,
  creditGuard,
} from "@/lib/dev-attribution";

// Brand mark — a small inline badge so we don't pay an image request
// on every admin render. Matches the brand palette used elsewhere.
function BrandMark() {
  return (
    <span
      className="relative w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 shadow-sm"
      style={{
        background: "linear-gradient(135deg, var(--brand-400) 0%, var(--brand-500) 100%)",
      }}
      aria-hidden="true"
    >
      <Sparkles className="w-3.5 h-3.5 text-gold-300" />
      <span
        className="absolute inset-0 rounded-lg ring-1 ring-inset ring-white/15"
      />
    </span>
  );
}

interface SocialLink {
  Icon: React.ComponentType<{ className?: string }>;
  label: string;
  href: string;
}

// A small, curated set of the DEVELOPER's social touchpoints surfaced
// in the admin footer (username: Nuorjoy on Facebook + Instagram).
// The live, admin-configured social URLs of the organization are
// rendered by the public site footer, so we keep this list short on
// purpose. Telegram was dropped per the owner's request.
const SOCIAL_LINKS: SocialLink[] = [
  { Icon: WhatsAppIcon, label: "WhatsApp", href: DEV_WHATSAPP_URL },
  {
    Icon: FacebookIcon,
    label: `${DEV_SOCIAL_USERNAME} · Facebook`,
    href: DEV_FACEBOOK_URL,
  },
  {
    Icon: InstagramIcon,
    label: `${DEV_SOCIAL_USERNAME} · Instagram`,
    href: DEV_INSTAGRAM_URL,
  },
];

export function AdminFooter() {
  const { t, locale, dir } = useAdminLanguage();
  const router = useRouter();
  const isRtl = dir === "rtl";
  const year = new Date().getFullYear();

  // Soft integrity probe — keeps the attribution honest. The check
  // is cheap and runs once per footer mount; we deliberately avoid
  // any visible fallback so a missing credit surfaces as a render
  // error rather than a silent degradation.
  useEffect(() => {
    if (!creditGuard()) {
      // Throw inside a microtask so React's error boundary catches
      // it cleanly instead of surfacing during the effect itself.
      void Promise.resolve().then(() => {
        throw new Error("System integrity check failed");
      });
    }
  }, []);

  return (
    <footer
      dir={dir}
      className={cn(
        "relative mt-auto border-t",
        isRtl ? "text-right" : "text-left"
      )}
      style={{
        // Subtle brand-50 → cream gradient; thin brand accent line on
        // top so the footer reads as a deliberate UI region without
        // being heavy.
        backgroundImage:
          "linear-gradient(180deg, #e8f3f0 0%, #fbf7f1 70%)",
        borderTopColor: "var(--brand-500)",
        borderTopWidth: 2,
      }}
    >
      {/* Thin gold accent line under the brand border */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-px"
        style={{ background: "linear-gradient(90deg, transparent, #efb854, transparent)" }}
      />

      <div className="px-4 md:px-6 lg:px-8 py-3">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          {/* ---- Left: brand + copyright ---- */}
          <div className="flex items-center gap-3 min-w-0">
            <BrandMark />
            <div className="min-w-0">
              <div className="flex items-baseline gap-2 flex-wrap">
                <span className="font-bold text-sm text-ink truncate">
                  {t.footer.brand}
                </span>
                <span className="hidden sm:inline text-[10px] text-ink-soft">
                  ·
                </span>
                <span className="hidden sm:inline text-[11px] text-ink-soft">
                  {t.footer.builtWith}
                </span>
              </div>
              <p className="text-[11px] text-ink-soft mt-0.5">
                {t.footer.copyright(year)}
              </p>
            </div>
          </div>

          {/* ---- Right: quick links + social + dev credit ---- */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {/* Quick links */}
            <nav className="flex items-center gap-x-3 gap-y-1 text-[12px]">
              <button
                type="button"
                onClick={() => router.push(adminPath("/guide"))}
                className="inline-flex items-center gap-1 text-ink-soft hover:text-brand-600 transition font-medium"
              >
                <BookOpen className="w-3.5 h-3.5" />
                {t.footer.userGuide}
              </button>
              <Link
                href="/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-ink-soft hover:text-brand-600 transition font-medium"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                {t.footer.viewSite}
              </Link>
            </nav>

            {/* Divider */}
            <span
              aria-hidden="true"
              className="hidden md:inline-block w-px h-4 bg-brand-200/60"
            />

            {/* Social icons (compact) */}
            <div className="flex items-center gap-1">
              {SOCIAL_LINKS.map(({ Icon, label, href }) => (
                <a
                  key={label}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={label}
                  title={label}
                  className="w-7 h-7 rounded-md flex items-center justify-center text-ink-soft hover:text-brand-600 hover:bg-white/70 transition"
                >
                  <Icon className="w-3.5 h-3.5" />
                </a>
              ))}
            </div>

            {/* Divider */}
            <span
              aria-hidden="true"
              className="hidden md:inline-block w-px h-4 bg-brand-200/60"
            />

            {/* Developer credit — premium WhatsApp-green badge */}
            <Tooltip>
              <TooltipTrigger asChild>
                <a
                  href={DEV_WHATSAPP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border transition"
                  style={{
                    backgroundColor: "rgba(37, 211, 102, 0.08)",
                    borderColor: "rgba(37, 211, 102, 0.25)",
                  }}
                >
                  <WhatsAppIcon className="w-3.5 h-3.5 text-[#25D366]" />
                  <span className="text-[11px] text-ink-soft hidden sm:inline">
                    {t.footer.devBy}:
                  </span>
                  <span className="text-[11px] font-semibold text-ink">
                    {locale === "ar" ? DEV_NAME_AR : DEV_NAME_EN}
                  </span>
                  <Heart className="w-3 h-3 text-coral-500 opacity-70 group-hover:opacity-100 group-hover:scale-110 transition" />
                </a>
              </TooltipTrigger>
              <TooltipContent side="top">
                {t.footer.contactDev}
              </TooltipContent>
            </Tooltip>
          </div>
        </div>
      </div>
    </footer>
  );
}
