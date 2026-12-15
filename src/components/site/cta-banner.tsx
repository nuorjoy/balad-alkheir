"use client";

import Link from "next/link";
import { Heart, UserPlus } from "lucide-react";
import { useLanguage } from "@/components/providers/language-provider";
import { useSiteSection, useIsSectionHidden } from "@/components/providers/site-sections-provider";
import { Reveal } from "./reveal";

export function CtaBanner() {
  const { t } = useLanguage();

  // Admin-editable content (Section slug "cta").
  const sec = useSiteSection("cta");

  // Admin Hide/Show: the section vanishes from the live site
  // when the admin hides it in the control panel (all hooks above
  // run unconditionally — Rules of Hooks respected).
  const hidden = useIsSectionHidden("cta");
  if (hidden) return null;
  const title = (sec?.title || t.cta.title).trim() || t.cta.title;
  const subtitle = sec?.fields.subtitle || t.cta.subtitle;
  const joinVolunteer = sec?.fields.joinVolunteer || t.cta.joinVolunteer;

  return (
    <section className="py-12 md:py-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <Reveal className="relative bg-gradient-to-br from-brand-600 via-brand-500 to-brand-600 rounded-3xl p-8 md:p-12 lg:p-16 overflow-hidden shadow-premium">
          <div className="absolute inset-0 pattern-grid-dark opacity-20 pointer-events-none" />
          <div className="absolute -top-12 -right-12 w-64 h-64 bg-gold-400 rounded-full shape-blob opacity-40 pointer-events-none" />
          <div className="absolute -bottom-12 -left-12 w-80 h-80 bg-gold-300 rounded-full shape-blob opacity-30 pointer-events-none" />

          <div className="relative grid md:grid-cols-2 gap-8 items-center">
            <div>
              <h2 className="font-display font-bold text-3xl md:text-4xl lg:text-5xl text-white mb-4 leading-tight">
                {title}
              </h2>
              <p className="text-white/80 text-base md:text-lg leading-relaxed">
                {subtitle}
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-4 md:justify-end">
              <Link href="/donate" className="btn-gold">
                <Heart className="h-5 w-5" />
                {t.common.donateNow}
              </Link>
              <a
                href="/#contact"
                className="btn-secondary bg-white/10 backdrop-blur-md text-white border-white/30 hover:bg-white hover:text-brand-600"
              >
                <UserPlus className="h-5 w-5" />
                {joinVolunteer}
              </a>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
