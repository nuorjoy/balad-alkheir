"use client";

import { HandHeart, ArrowLeft, ArrowRight, Clock } from "lucide-react";
import Link from "next/link";
import { useLanguage } from "@/components/providers/language-provider";
import { useSiteSection, useIsSectionHidden } from "@/components/providers/site-sections-provider";
import { Reveal } from "./reveal";

// ============================================================
// Volunteer section — renders the admin "volunteer" section
// content as a premium CTA band. HONORS THE HIDE/SHOW toggle:
// when the admin hides the section in the control panel, it
// disappears from the live site.
//
// Content format:
//   (title = section heading)
//   "مجالات التطوع المتاحة: a، b، c" / "Available volunteer areas: ..."
//        → the areas chip row
//   free paragraph lines → intro (first) + info paragraphs
// ============================================================

export function VolunteerSection() {
  const { locale, dir } = useLanguage();
  const hidden = useIsSectionHidden("volunteer");
  const sec = useSiteSection("volunteer");

  if (hidden) return null;
  if (!sec) return null;

  const title = (sec.title || "").trim();
  const rawLines = (sec.raw || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  const areasLineIdx = rawLines.findIndex((l) =>
    /^(مجالات التطوع|Available volunteer areas)/i.test(l)
  );
  let areas: string[] = [];
  if (areasLineIdx >= 0) {
    const line = rawLines[areasLineIdx];
    const after = line.slice(line.indexOf(":") + 1);
    areas = after
      .split(/[،,]/)
      .map((a) => a.trim())
      .filter(Boolean);
  }

  const paragraphs = rawLines.filter((_, i) => i !== areasLineIdx);
  const intro = paragraphs[0] || "";
  const details = paragraphs.slice(1);

  if (!title && !intro && areas.length === 0) return null;

  const kicker = locale === "ar" ? "انضم إلينا" : "Join Us";
  const ctaLabel = locale === "ar" ? "قدّم طلب تطوع" : "Apply to Volunteer";
  const hoursHint =
    locale === "ar"
      ? "يُرجى ذكر المجال المفضل وساعاتك المتاحة"
      : "Mention your preferred area and weekly hours";
  const ArrowIcon = dir === "rtl" ? ArrowLeft : ArrowRight;

  return (
    <section id="volunteer" className="py-16 md:py-24 lg:py-28 relative overflow-hidden">
      {/* Deep brand band */}
      <div className="absolute inset-0 bg-gradient-to-br from-brand-900 via-brand-800 to-brand-700" />
      <div className="absolute inset-0 pattern-grid-dark opacity-25 pointer-events-none" />
      <div className="absolute -top-24 inset-inline-end-[-4rem] w-96 h-96 bg-gold-400 rounded-full shape-blob opacity-20 pointer-events-none" />
      <div className="absolute -bottom-32 inset-inline-start-[-4rem] w-96 h-96 bg-brand-400 rounded-full shape-blob opacity-25 pointer-events-none" />

      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 relative">
        <div className="text-center max-w-2xl mx-auto mb-10 md:mb-12">
          <Reveal>
            <span
              className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-xs font-semibold tracking-wide
                         bg-white/10 text-gold-200 border border-gold-400/30 backdrop-blur-sm"
            >
              <HandHeart className="h-4 w-4" /> {kicker}
            </span>
            {title && (
              <h2 className="font-display font-bold text-3xl md:text-4xl lg:text-5xl text-white mt-5 mb-4">
                {title}
              </h2>
            )}
            {intro && (
              <p className="text-white/75 text-base md:text-lg leading-relaxed">{intro}</p>
            )}
          </Reveal>
        </div>

        {areas.length > 0 && (
          <Reveal delay={100}>
            <div className="flex flex-wrap justify-center gap-2.5 max-w-3xl mx-auto">
              {areas.map((area) => (
                <span
                  key={area}
                  className="px-4 py-2 rounded-full text-sm font-medium bg-white/10 text-white/90 border border-white/15 backdrop-blur-sm hover:bg-white/15 hover:border-gold-400/40 transition"
                >
                  {area}
                </span>
              ))}
            </div>
          </Reveal>
        )}

        {details.length > 0 && (
          <Reveal delay={160}>
            <div className="mt-10 max-w-2xl mx-auto space-y-3">
              {details.map((text, idx) => (
                <p
                  key={`vol-detail-${idx}`}
                  className="text-white/70 text-sm md:text-base leading-relaxed text-center"
                >
                  {text}
                </p>
              ))}
            </div>
          </Reveal>
        )}

        <Reveal delay={220}>
          <div className="mt-10 flex flex-col items-center gap-3">
            <Link
              href="/#contact"
              className="group inline-flex items-center gap-2.5 px-8 py-4 rounded-full font-bold text-base text-brand-900 shadow-2xl shadow-black/25 transition-all duration-300 hover:-translate-y-0.5 bg-gradient-to-r from-gold-300 via-gold-400 to-gold-500 hover:from-gold-400 hover:to-gold-600"
            >
              <HandHeart className="h-5 w-5" />
              <span>{ctaLabel}</span>
              <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-brand-900/20 group-hover:bg-brand-900/30 transition-all">
                <ArrowIcon className="h-4 w-4" />
              </span>
            </Link>
            <p className="flex items-center gap-1.5 text-white/50 text-xs">
              <Clock className="h-3.5 w-3.5" />
              {hoursHint}
            </p>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
