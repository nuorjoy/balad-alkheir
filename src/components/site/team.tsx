"use client";

import { Users, Briefcase, GraduationCap, UserRoundSearch } from "lucide-react";
import { useLanguage } from "@/components/providers/language-provider";
import { useSiteSection, useIsSectionHidden } from "@/components/providers/site-sections-provider";
import { Reveal } from "./reveal";

// ============================================================
// Team section — renders the admin "team" section content.
// HONORS THE HIDE/SHOW toggle: when the admin hides the section
// in the control panel, it disappears from the live site.
//
// Content format:
//   (title = section heading)
//   free paragraph lines → intro (first) + one card per paragraph
// ============================================================

const CARD_ICONS = [Users, Briefcase, GraduationCap, UserRoundSearch];

export function TeamSection() {
  const { locale } = useLanguage();
  const hidden = useIsSectionHidden("team");
  const sec = useSiteSection("team");

  if (hidden) return null;
  if (!sec) return null;

  const title = (sec.title || "").trim();
  const paragraphs = sec.paragraphs.filter((p) => p.trim().length > 0);
  if (!title && paragraphs.length === 0) return null;

  const kicker = locale === "ar" ? "فريق العمل" : "Our Team";
  const intro = paragraphs[0] || "";
  const cards = paragraphs.slice(1);

  return (
    <section id="team" className="py-16 md:py-24 lg:py-28 bg-gradient-to-b from-cream-dark/40 to-cream relative overflow-hidden">
      {/* Decorative background accents */}
      <div className="absolute top-0 inset-inline-start-0 w-80 h-80 bg-brand-100 rounded-full shape-blob opacity-20 pointer-events-none" />
      <div className="absolute bottom-0 inset-inline-end-0 w-72 h-72 bg-gold-100 rounded-full shape-blob opacity-20 pointer-events-none" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative">
        <div className="text-center max-w-2xl mx-auto mb-12 md:mb-14">
          <Reveal>
            <span className="section-tag">
              <Users className="h-4 w-4" /> {kicker}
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
          <div className="grid md:grid-cols-2 gap-5 md:gap-6 lg:gap-8 max-w-5xl mx-auto">
            {cards.map((text, idx) => {
              const Icon = CARD_ICONS[idx % CARD_ICONS.length];
              return (
                <Reveal
                  key={`team-card-${idx}`}
                  delay={idx * 80}
                  className="card-premium rounded-2xl p-6 md:p-8 relative overflow-hidden group"
                >
                  <div className="absolute top-0 inset-inline-start-0 w-1.5 h-full bg-gradient-to-b from-brand-500 to-gold-400 rounded-full opacity-70" />
                  <div className="relative flex items-start gap-4">
                    <div
                      className={`w-14 h-14 rounded-2xl flex items-center justify-center text-white shadow-lg flex-shrink-0 ${
                        idx % 2 === 0
                          ? "bg-gradient-to-br from-brand-400 to-brand-600"
                          : "bg-gradient-to-br from-gold-400 to-gold-600"
                      }`}
                    >
                      <Icon className="h-7 w-7" />
                    </div>
                    <p className="text-ink-soft text-sm md:text-base leading-relaxed pt-1.5">
                      {text}
                    </p>
                  </div>
                </Reveal>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
