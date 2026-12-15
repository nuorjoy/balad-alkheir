"use client";

import {
  Heart,
  Eye,
  ShieldCheck,
  Handshake,
  Sprout,
  Scale,
  BookOpen,
  Gem,
  Sparkles,
} from "lucide-react";
import { useLanguage } from "@/components/providers/language-provider";
import { useSiteSection, useIsSectionHidden } from "@/components/providers/site-sections-provider";
import { Reveal } from "./reveal";

// ============================================================
// Values section — renders the admin "values" section content.
// HONORS THE HIDE/SHOW toggle: when the admin hides the section
// in the control panel, it disappears from the live site.
//
// Content format:
//   (title = section heading)
//   free paragraph line  → intro subtitle
//   • Value: description → value card
// ============================================================

const VALUE_ICONS = [Heart, Eye, ShieldCheck, Handshake, Sprout, Scale, BookOpen, Gem, Sparkles];

interface ValueItem {
  title: string;
  desc: string;
}

function parseValues(paragraphs: string[]): { intro: string; values: ValueItem[] } {
  const values: ValueItem[] = [];
  const intro: string[] = [];
  for (const line of paragraphs) {
    if (/^[•\-*]\s*/.test(line)) {
      const bullet = line.replace(/^[•\-*]\s*/, "").trim();
      const splitAt = bullet.indexOf(":");
      if (splitAt > 0) {
        values.push({
          title: bullet.slice(0, splitAt).trim(),
          desc: bullet.slice(splitAt + 1).trim(),
        });
        continue;
      }
      values.push({ title: bullet, desc: "" });
      continue;
    }
    intro.push(line);
  }
  return { intro: intro.join(" "), values };
}

export function ValuesSection() {
  const { locale } = useLanguage();
  const hidden = useIsSectionHidden("values");
  const sec = useSiteSection("values");

  if (hidden) return null;
  if (!sec) return null; // absent in DB → nothing to render (no dictionary fallback)

  const { intro, values } = parseValues(sec.paragraphs);
  const title = (sec.title || "").trim();
  if (!title && !intro && values.length === 0) return null;

  const kicker = locale === "ar" ? "قيم مؤسسية" : "Institutional Values";

  return (
    <section id="values" className="py-16 md:py-24 lg:py-28 bg-gradient-to-b from-cream to-cream-dark/40 relative">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto mb-12 md:mb-14">
          <Reveal>
            <span className="section-tag">
              <Gem className="h-4 w-4" /> {kicker}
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

        {values.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 md:gap-5">
            {values.map((value, idx) => {
              const Icon = VALUE_ICONS[idx % VALUE_ICONS.length];
              return (
                <Reveal
                  key={`${value.title}-${idx}`}
                  delay={idx * 60}
                  className="card-premium rounded-2xl p-5 md:p-6 relative overflow-hidden group"
                >
                  <div className="absolute -top-10 -end-10 w-28 h-28 bg-brand-100 rounded-full opacity-40 group-hover:opacity-70 transition-opacity pointer-events-none" />
                  <div className="relative">
                    <div
                      className={`w-12 h-12 rounded-xl flex items-center justify-center text-white mb-4 shadow-lg ${
                        idx % 3 === 0
                          ? "bg-gradient-to-br from-brand-400 to-brand-600"
                          : idx % 3 === 1
                            ? "bg-gradient-to-br from-gold-400 to-gold-600"
                            : "bg-gradient-to-br from-coral-400 to-coral-500"
                      }`}
                    >
                      <Icon className="h-6 w-6" />
                    </div>
                    <h3 className="font-display font-bold text-lg text-ink mb-2">
                      {value.title}
                    </h3>
                    <p className="text-ink-soft text-sm leading-relaxed">{value.desc}</p>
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
