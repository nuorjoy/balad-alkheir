"use client";

import { Handshake, Landmark, Globe2, Mail, ArrowLeft, ArrowRight } from "lucide-react";
import { useLanguage } from "@/components/providers/language-provider";
import { useSiteSection, useIsSectionHidden } from "@/components/providers/site-sections-provider";
import { useSiteSettings } from "@/components/providers/site-settings-provider";
import { Reveal } from "./reveal";

// ============================================================
// Partners section — renders the admin "partners" section
// content. HONORS THE HIDE/SHOW toggle: when the admin hides the
// section in the control panel, it disappears from the live site.
//
// Content format:
//   (title = section heading)
//   free paragraph lines → intro (first) + one card per paragraph
//   any email inside the text is auto-linked (partnership contact)
// ============================================================

const CARD_ICONS = [Landmark, Globe2, Handshake];

/** Wrap emails in the text with mailto links. */
function renderWithEmailLinks(text: string) {
  const parts = text.split(/([\w.+-]+@[\w-]+\.[\w.-]+)/g);
  return parts.map((part, i) =>
    /^[\w.+-]+@[\w-]+\.[\w.-]+$/.test(part) ? (
      <a
        key={`mail-${i}`}
        href={`mailto:${part}`}
        className="text-gold-600 hover:text-gold-700 underline decoration-gold-300 underline-offset-2"
        dir="ltr"
      >
        {part}
      </a>
    ) : (
      <span key={`txt-${i}`}>{part}</span>
    )
  );
}

export function PartnersSection() {
  const { locale, dir } = useLanguage();
  const hidden = useIsSectionHidden("partners");
  const sec = useSiteSection("partners");
  const { settings } = useSiteSettings();

  if (hidden) return null;
  if (!sec) return null;

  const title = (sec.title || "").trim();
  const paragraphs = sec.paragraphs.filter((p) => p.trim().length > 0);
  if (!title && paragraphs.length === 0) return null;

  const kicker = locale === "ar" ? "شركاؤنا" : "Our Partners";
  const intro = paragraphs[0] || "";
  const cards = paragraphs.slice(1);
  const contactEmail =
    (sec.raw.match(/[\w.+-]+@[\w-]+\.[\w.-]+/) || [])[0] ||
    settings.org_email ||
    "info@baladalkheir.org";
  const ArrowIcon = dir === "rtl" ? ArrowLeft : ArrowRight;

  return (
    <section id="partners" className="py-16 md:py-24 lg:py-28 bg-gradient-to-b from-cream to-cream-dark/40 relative">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto mb-12 md:mb-14">
          <Reveal>
            <span className="section-tag">
              <Handshake className="h-4 w-4" /> {kicker}
            </span>
            {title && (
              <h2 className="font-display font-bold text-3xl md:text-4xl lg:text-5xl text-ink mb-4">
                {title}
              </h2>
            )}
            {intro && (
              <p className="text-ink-soft text-base md:text-lg leading-relaxed">{intro}</p>
            )}
          </Reveal>
        </div>

        {cards.length > 0 && (
          <div className="grid md:grid-cols-2 gap-5 md:gap-6 max-w-5xl mx-auto">
            {cards.map((text, idx) => {
              const Icon = CARD_ICONS[idx % CARD_ICONS.length];
              return (
                <Reveal
                  key={`partner-card-${idx}`}
                  delay={idx * 80}
                  className="card-premium rounded-2xl p-6 md:p-8 relative overflow-hidden"
                >
                  <div className="absolute -top-10 -start-10 w-28 h-28 bg-gold-100 rounded-full opacity-50 pointer-events-none" />
                  <div className="relative flex items-start gap-4">
                    <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-gold-400 to-gold-600 flex items-center justify-center text-white shadow-lg flex-shrink-0">
                      <Icon className="h-7 w-7" />
                    </div>
                    <p className="text-ink-soft text-sm md:text-base leading-relaxed pt-2">
                      {renderWithEmailLinks(text)}
                    </p>
                  </div>
                </Reveal>
              );
            })}
          </div>
        )}

        <Reveal delay={cards.length * 80 + 100}>
          <div className="mt-10 max-w-5xl mx-auto">
            <a
              href={`mailto:${contactEmail}`}
              className="group flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-4 px-6 py-5 rounded-2xl border-2 border-dashed border-brand-200 hover:border-gold-400 bg-white/60 hover:bg-gold-50/50 transition-colors"
            >
              <span className="w-12 h-12 rounded-xl bg-gradient-to-br from-brand-500 to-brand-600 text-white flex items-center justify-center shadow-lg group-hover:scale-105 transition-transform">
                <Mail className="h-6 w-6" />
              </span>
              <span className="text-center sm:text-start">
                <span className="block font-display font-bold text-ink text-base md:text-lg">
                  {locale === "ar" ? "شراكة جديدة؟ تواصل معنا" : "New partnership? Contact us"}
                </span>
                <span className="block text-brand-600 text-sm mt-0.5" dir="ltr">
                  {contactEmail}
                </span>
              </span>
              <ArrowIcon className="hidden sm:block h-5 w-5 text-gold-500 group-hover:translate-x-1 rtl:group-hover:-translate-x-1 transition-transform" />
            </a>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
