"use client";

import Image from "next/image";
import { Home, Headset } from "lucide-react";
import { useLanguage } from "@/components/providers/language-provider";
import { useSocialLinks } from "./social-links";

type ErrorCode = "401" | "403" | "404" | "429" | "500" | "503" | "default";

interface ErrorDisplayProps {
  code?: ErrorCode;
}

/**
 * Unified error display page — preserves the 401.html visual design.
 * Works for 401, 403, 404, 429, 500, 503.
 * Supports Arabic RTL + English LTR via LanguageProvider.
 */
export function ErrorDisplay({ code = "404" }: ErrorDisplayProps) {
  const { t, dir } = useLanguage();
  const errorData = t.errors[code] ?? t.errors.default;
  // Social links — resolved from the CONTROL-PANEL settings (same
  // source as the footer) so a 404 page always shows exactly the
  // platforms/URLs the admin configured, with visibility respected.
  const socialLinks = useSocialLinks();

  return (
    <div
      className="relative min-h-screen flex items-center justify-center overflow-hidden"
      style={{ backgroundColor: "#0A2A24", color: "#FBF7F1" }}
      dir={dir}
    >
      {/* Background patterns */}
      <div className="absolute inset-0 pattern-grid-dark opacity-50 pointer-events-none" />
      <div className="absolute top-0 right-0 w-96 h-96 bg-brand-500 rounded-full shape-blob pointer-events-none" />
      <div className="absolute bottom-0 left-0 w-96 h-96 bg-gold-500 rounded-full shape-blob pointer-events-none" />

      {/* Content */}
      <div className="relative z-10 text-center max-w-2xl mx-auto px-6 flex flex-col items-center py-20">
        <Image
          src="/logo.jpeg"
          alt={t.nav.brandName}
          width={80}
          height={80}
          className="w-20 h-20 object-contain rounded-full bg-white p-2 shadow-lg mx-auto mb-8"
          priority
        />

        <div className="glitch-text font-display">{code}</div>

        <h1 className="font-display font-bold text-3xl md:text-4xl text-white mt-4 mb-4">
          {errorData.title}
        </h1>
        <p className="text-white/70 text-base md:text-lg leading-relaxed mb-8 max-w-xl">
          {errorData.desc}
        </p>

        <div className="flex flex-col sm:flex-row gap-4 justify-center">
          <a href="/" className="btn-gold">
            <Home className="h-5 w-5" />
            {t.common.backToHome}
          </a>
          <a
            href="/#contact"
            className="btn-secondary"
            style={{
              background: "transparent",
              border: "2px solid #E89947",
              color: "#E89947",
              boxShadow: "none",
            }}
          >
            <Headset className="h-5 w-5" />
            {t.common.contactUs}
          </a>
        </div>

        {/* Social links — driven by the admin panel's social settings */}
        {socialLinks.length > 0 && (
          <div className="mt-12 pt-8 border-t border-white/10 w-full max-w-md">
            <p className="text-white/50 text-sm mb-4">
              {t.common.orContactSocial}
            </p>
            <div className="flex items-center justify-center gap-3">
              {socialLinks.map(({ Icon, label, href }) => (
                <a
                  key={label}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="social-icon"
                  aria-label={label}
                >
                  <Icon className="h-5 w-5" />
                </a>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
