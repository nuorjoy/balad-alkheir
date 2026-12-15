"use client";

import { useMemo, type ComponentType } from "react";
import { useSiteSettings } from "@/components/providers/site-settings-provider";
import {
  FacebookIcon,
  InstagramIcon,
  XTwitterIcon,
  TikTokIcon,
  WhatsAppIcon,
  YouTubeIcon,
  TelegramIcon,
  LinkedInIcon,
  SnapchatIcon,
  ThreadsIcon,
  PinterestIcon,
  DiscordIcon,
} from "./icons";

// ============================================================
// Shared social-links resolver — the single source of truth that
// maps the admin "Social Links" settings (URL + visibility flags)
// to the ordered list the site renders.
//
// Both the site Footer and the error/404 pages consume this hook,
// so the links shown on a 404 page ALWAYS match the control-panel
// configuration with pixel-level precision:
//   • Only platforms with a non-empty URL are returned.
//   • Platforms toggled OFF (visibility "false") are excluded.
//   • WhatsApp resolves to whatsapp_url, falling back to a
//     wa.me link built from the org's WhatsApp number.
// ============================================================

export interface SocialLinkEntry {
  Icon: ComponentType<{ className?: string }>;
  label: string;
  href: string;
}

interface RawSocialLink extends SocialLinkEntry {
  visible: boolean;
}

const ALL_PLATFORMS = [
  "facebook",
  "twitter",
  "instagram",
  "tiktok",
  "youtube",
  "telegram",
  "linkedin",
  "snapchat",
  "threads",
  "pinterest",
  "discord",
] as const;

type Platform = (typeof ALL_PLATFORMS)[number];

const PLATFORM_ICON: Record<Platform, ComponentType<{ className?: string }>> = {
  facebook: FacebookIcon,
  twitter: XTwitterIcon,
  instagram: InstagramIcon,
  tiktok: TikTokIcon,
  youtube: YouTubeIcon,
  telegram: TelegramIcon,
  linkedin: LinkedInIcon,
  snapchat: SnapchatIcon,
  threads: ThreadsIcon,
  pinterest: PinterestIcon,
  discord: DiscordIcon,
};

/**
 * Resolve the admin-configured social links (ordered, visible-only).
 * Returns an empty array when no platform is configured.
 */
export function useSocialLinks(): SocialLinkEntry[] {
  const { settings } = useSiteSettings();

  return useMemo(() => {
    const raw: RawSocialLink[] = ALL_PLATFORMS.map((platform) => ({
      Icon: PLATFORM_ICON[platform],
      label:
        platform === "twitter" ? "X" : platform.charAt(0).toUpperCase() + platform.slice(1),
      href: settings[`${platform}_url`] || "",
      visible: settings[`${platform}_visible`] !== "false",
    }));

    // WhatsApp: dedicated URL first, then wa.me link from the org number.
    const whatsappHref =
      settings.whatsapp_url ||
      (settings.org_whatsapp ? `https://wa.me/${settings.org_whatsapp}` : "");
    raw.push({
      Icon: WhatsAppIcon,
      label: "WhatsApp",
      href: whatsappHref,
      visible: settings.whatsapp_visible !== "false",
    });

    return raw
      .filter(({ href, visible }) => !!href && visible)
      // SECURITY (render layer — defense layer 3): only absolute
      // http(s) URLs may become <a href>. javascript:/data:/vbscript:
      // values (from a legacy row, imported data or a compromised
      // settings write) are dropped at render time — never clickable.
      .map(({ Icon, label, href }) => ({
        Icon,
        label,
        href: /^https?:\/\//i.test(href) ? href : "",
      }))
      .filter(({ href }) => !!href);
  }, [settings]);
}
