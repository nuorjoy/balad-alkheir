"use client";

import Link from "next/link";
import {
  ShieldCheck,
  Sprout,
  Coins,
  GraduationCap,
  Lightbulb,
  Ambulance,
  Users,
  Globe,
  ListChecks,
  ArrowLeft,
  ArrowRight,
} from "lucide-react";
import { useLanguage } from "@/components/providers/language-provider";
import { useSiteSection, useIsSectionHidden } from "@/components/providers/site-sections-provider";
import { Reveal } from "./reveal";

const OBJECTIVE_ICONS = [
  ShieldCheck,
  Sprout,
  Coins,
  GraduationCap,
  Lightbulb,
  Ambulance,
  Users,
  Globe,
];

const ICON_COLORS = [
  "text-brand-200 group-hover:text-brand-400",
  "text-gold-300 group-hover:text-gold-400",
  "text-coral-400 group-hover:text-coral-500",
  "text-brand-200 group-hover:text-brand-400",
  "text-gold-300 group-hover:text-gold-400",
  "text-coral-400 group-hover:text-coral-500",
  "text-brand-200 group-hover:text-brand-400",
  "text-gold-300 group-hover:text-gold-400",
];

// Each of the 8 homepage objectives maps to its closest dedicated
// program page (only 5 have dedicated pages; the other 3 — دعم سبل
// العيش, التدريب المهني, التنمية المستدامة — map to the most relevant
// of those 5). Indexes correspond 1:1 to t.objectives.items.
const OBJECTIVE_HREFS = [
  "/programs/womens-empowerment", // 0: تعزيز الحماية → women's empowerment (protection focus)
  "/programs/womens-empowerment", // 1: التمكين الاقتصادي → women's empowerment (economic empowerment)
  "/programs/entrepreneurship", // 2: دعم سبل العيش → entrepreneurship (livelihoods)
  "/programs/capacity-building", // 3: التدريب المهني → capacity building (vocational training)
  "/programs/entrepreneurship", // 4: ريادة الأعمال → entrepreneurship (direct match)
  "/programs/humanitarian-response", // 5: الاستجابة الإنسانية → humanitarian response (direct match)
  "/programs/peaceful-coexistence", // 6: التعايش السلمي → peaceful coexistence (direct match)
  "/programs/capacity-building", // 7: التنمية المستدامة → capacity building (sustainability)
] as const;

export function Objectives() {
  const { t, locale } = useLanguage();
  const o = t.objectives;
  const isAr = locale === "ar";
  const LearnMoreIcon = isAr ? ArrowLeft : ArrowRight;
  const learnMoreLabel = t.programs.learnMore;

  // Admin-editable content (Section slug "objectives") — items come
  // from "Title | Desc" lines; dictionary fallback pre-hydration.
  const sec = useSiteSection("objectives");

  // Admin Hide/Show: the section vanishes from the live site
  // when the admin hides it in the control panel (all hooks above
  // run unconditionally — Rules of Hooks respected).
  const hidden = useIsSectionHidden("objectives");
  if (hidden) return null;
  const tag = sec?.fields.tag || o.tag;
  const title = (sec?.title || o.title).trim() || o.title;
  const subtitle = sec?.fields.subtitle || o.subtitle;
  const objItems =
    sec && sec.items.length > 0
      ? sec.items
      : (o.items as readonly { title: string; desc: string }[]);

  return (
    <section id="objectives" className="py-16 md:py-24 lg:py-28 relative overflow-hidden">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto mb-14 md:mb-16">
          <Reveal>
            <span className="section-tag">
              <ListChecks className="h-4 w-4" /> {tag}
            </span>
            <h2 className="font-display font-bold text-3xl md:text-4xl lg:text-5xl text-ink mb-4">
              {title}
            </h2>
            <p className="text-ink-soft text-base md:text-lg">{subtitle}</p>
          </Reveal>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {objItems.map((item, idx) => {
            // Modulo fallbacks: if an admin adds more than 8 objectives,
            // icons/links cycle instead of breaking (undefined icon/href).
            const Icon =
              OBJECTIVE_ICONS[idx % OBJECTIVE_ICONS.length] ?? ListChecks;
            const num = String(idx + 1).padStart(2, "0");
            const href = OBJECTIVE_HREFS[idx % OBJECTIVE_HREFS.length];
            return (
              <Reveal
                key={idx}
                delay={idx * 50}
                className="h-full"
              >
                <Link
                  href={href}
                  className="card-premium rounded-2xl p-6 group relative overflow-hidden block h-full
                             hover:scale-[1.02] transition-all duration-300 focus:outline-none
                             focus-visible:ring-2 focus-visible:ring-brand-400 focus-visible:ring-offset-2"
                  aria-label={`${item.title} — ${learnMoreLabel}`}
                >
                  <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-l from-brand-500 to-gold-400 transform -translate-y-full group-hover:translate-y-0 transition-transform duration-300" />
                  <div className="flex items-center justify-between mb-4">
                    <div className="number-badge group-hover:scale-110 group-hover:rotate-3 transition">
                      {num}
                    </div>
                    <Icon
                      className={`h-8 w-8 ${ICON_COLORS[idx]} transition`}
                    />
                  </div>
                  <h3 className="font-display font-bold text-lg text-ink mb-2 group-hover:text-brand-600 transition">
                    {item.title}
                  </h3>
                  <p className="text-sm text-ink-soft leading-relaxed">
                    {item.desc}
                  </p>

                  {/* Learn-more hint — appears on hover */}
                  <div className="mt-4 flex items-center gap-1.5 text-xs font-semibold text-brand-500 opacity-0 -translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-300">
                    {learnMoreLabel}
                    <LearnMoreIcon className="h-3.5 w-3.5 rtl:rotate-0" />
                  </div>
                </Link>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}
