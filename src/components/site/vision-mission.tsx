"use client";

import { Eye, Rocket, Target } from "lucide-react";
import { useLanguage } from "@/components/providers/language-provider";
import { useSiteSection, useIsSectionHidden } from "@/components/providers/site-sections-provider";
import { Reveal } from "./reveal";

export function VisionMission() {
  const { t } = useLanguage();
  const v = t.visionMission;

  // Admin-editable content (Section slugs "vision" + "mission") —
  // dictionary fallback until the sections map resolves post-hydration.
  // Admin Hide/Show: each half disappears when its section is hidden;
  // both hidden → the whole section vanishes from the live site.
  // (All hooks run unconditionally — Rules of Hooks respected.)
  const visionHidden = useIsSectionHidden("vision");
  const missionHidden = useIsSectionHidden("mission");
  const visionSec = useSiteSection("vision");
  const missionSec = useSiteSection("mission");
  if (visionHidden && missionHidden) return null;

  const tag = visionSec?.fields.tag || v.tag;
  const title = visionSec?.fields.title || v.title;
  const subtitle = visionSec?.fields.subtitle || v.subtitle;
  const visionTitle = (visionSec?.title || v.vision).trim() || v.vision;
  const visionDesc = visionSec?.fields.desc || v.visionDesc;
  const visionTags = visionSec?.tagLists.tags || v.visionTags;
  const missionTitle = (missionSec?.title || v.mission).trim() || v.mission;
  const missionDesc = missionSec?.fields.desc || v.missionDesc;
  const missionTags = missionSec?.tagLists.tags || v.missionTags;

  return (
    <section className="py-16 md:py-24 lg:py-28 bg-gradient-to-b from-cream-dark/50 to-cream relative">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto mb-14 md:mb-16">
          <Reveal>
            <span className="section-tag">
              <Target className="h-4 w-4" /> {tag}
            </span>
            <h2 className="font-display font-bold text-3xl md:text-4xl lg:text-5xl text-ink mb-4">
              {title}
            </h2>
            <p className="text-ink-soft text-base md:text-lg">{subtitle}</p>
          </Reveal>
        </div>

        <div className={`grid gap-6 lg:gap-8 ${visionHidden || missionHidden ? "" : "md:grid-cols-2"}`}>
          {/* Vision */}
          {!visionHidden && <Reveal className="card-premium rounded-3xl p-8 md:p-10 relative overflow-hidden">
            <div className="absolute -top-12 -left-12 w-40 h-40 bg-brand-100 rounded-full opacity-50 pointer-events-none" />
            <div className="absolute top-0 right-0 w-32 h-32 pattern-dots opacity-50 pointer-events-none" />
            <div className="relative">
              <div className="w-16 h-16 bg-gradient-to-br from-brand-400 to-brand-500 rounded-2xl flex items-center justify-center text-white mb-6 shadow-lg">
                <Eye className="h-8 w-8" />
              </div>
              <h3 className="font-display font-bold text-2xl md:text-3xl text-ink mb-4">
                {visionTitle}
              </h3>
              <p className="text-ink-soft text-base md:text-lg leading-relaxed mb-6">
                {visionDesc}
              </p>
              <div className="flex flex-wrap gap-2">
                {visionTags.map((tag) => (
                  <span
                    key={tag}
                    className="text-xs bg-brand-50 text-brand-600 px-3 py-1 rounded-full"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </div>
          </Reveal>}

          {/* Mission */}
          {!missionHidden && <Reveal className="card-premium rounded-3xl p-8 md:p-10 relative overflow-hidden">
            <div className="absolute -top-12 -left-12 w-40 h-40 bg-gold-100 rounded-full opacity-50 pointer-events-none" />
            <div className="absolute top-0 right-0 w-32 h-32 pattern-dots opacity-50 pointer-events-none" />
            <div className="relative">
              <div className="w-16 h-16 bg-gradient-to-br from-gold-400 to-gold-500 rounded-2xl flex items-center justify-center text-white mb-6 shadow-lg">
                <Rocket className="h-8 w-8" />
              </div>
              <h3 className="font-display font-bold text-2xl md:text-3xl text-ink mb-4">
                {missionTitle}
              </h3>
              <p className="text-ink-soft text-base md:text-lg leading-relaxed mb-6">
                {missionDesc}
              </p>
              <div className="flex flex-wrap gap-2">
                {missionTags.map((tag) => (
                  <span
                    key={tag}
                    className="text-xs bg-gold-50 text-gold-600 px-3 py-1 rounded-full"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </div>
          </Reveal>}
        </div>
      </div>
    </section>
  );
}
