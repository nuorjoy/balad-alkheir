"use client";

import {
  GraduationCap,
  Microscope,
  Hammer,
  Headset,
  HandCoins,
  Zap,
  Handshake,
  Route,
} from "lucide-react";
import { useLanguage } from "@/components/providers/language-provider";
import { useSiteSection, useIsSectionHidden } from "@/components/providers/site-sections-provider";
import { Reveal } from "./reveal";

const METHOD_ICONS = [
  GraduationCap,
  Microscope,
  Hammer,
  Headset,
  HandCoins,
  Zap,
  Handshake,
];

export function Methods() {
  const { t } = useLanguage();
  const m = t.methods;

  // Admin-editable content (Section slug "methods") — items come from
  // "Title | Desc" lines; dictionary fallback pre-hydration.
  const sec = useSiteSection("methods");

  // Admin Hide/Show: the section vanishes from the live site
  // when the admin hides it in the control panel (all hooks above
  // run unconditionally — Rules of Hooks respected).
  const hidden = useIsSectionHidden("methods");
  if (hidden) return null;
  const tag = sec?.fields.tag || m.tag;
  const title = (sec?.title || m.title).trim() || m.title;
  const subtitle = sec?.fields.subtitle || m.subtitle;
  const methodItems =
    sec && sec.items.length > 0
      ? sec.items
      : (m.items as readonly { title: string; desc: string }[]);

  return (
    <section
      id="methods"
      className="py-16 md:py-24 lg:py-28 bg-gradient-to-br from-brand-700 to-brand-900 text-white relative overflow-hidden"
    >
      <div className="absolute inset-0 pattern-grid-dark opacity-50 pointer-events-none" />
      <div className="absolute -top-20 -right-20 w-96 h-96 bg-gold-400 rounded-full shape-blob opacity-25 pointer-events-none" />
      <div className="absolute -bottom-20 -left-20 w-96 h-96 bg-brand-400 rounded-full shape-blob opacity-30 pointer-events-none" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative">
        <div className="text-center max-w-2xl mx-auto mb-14 md:mb-16">
          <Reveal>
            <span className="inline-flex items-center gap-2 bg-white/10 backdrop-blur-md border border-white/20 text-white px-4 py-2 rounded-full text-sm font-medium mb-4">
              <Route className="h-4 w-4" /> {tag}
            </span>
            <h2 className="font-display font-bold text-3xl md:text-4xl lg:text-5xl mb-4">
              {title}
            </h2>
            <p className="text-white/80 text-base md:text-lg">{subtitle}</p>
          </Reveal>
        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
          {methodItems.map((item, idx) => {
            // Modulo fallback: extra admin-added items cycle icons safely.
            const Icon = METHOD_ICONS[idx % METHOD_ICONS.length] ?? Route;
            const isLast = idx === methodItems.length - 1;
            return (
              <Reveal
                key={idx}
                delay={idx * 50}
                className={`bg-white/5 backdrop-blur-md border border-white/10 rounded-2xl p-6 hover:bg-white/10 hover:border-gold-400/30 transition group ${
                  isLast ? "md:col-span-2 lg:col-span-3" : ""
                }`}
              >
                {isLast ? (
                  <div className="flex flex-col md:flex-row items-start gap-4">
                    <div className="w-12 h-12 bg-gradient-to-br from-gold-300 to-gold-500 rounded-xl flex items-center justify-center text-white flex-shrink-0 shadow-glow">
                      <Icon className="h-6 w-6" />
                    </div>
                    <div>
                      <h3 className="font-display font-bold text-xl mb-2">
                        {item.title}
                      </h3>
                      <p className="text-white/70 text-sm leading-relaxed">
                        {item.desc}
                      </p>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="w-12 h-12 bg-gradient-to-br from-gold-300 to-gold-500 rounded-xl flex items-center justify-center text-white mb-4 group-hover:scale-110 transition shadow-glow">
                      <Icon className="h-6 w-6" />
                    </div>
                    <h3 className="font-display font-bold text-xl mb-2">
                      {item.title}
                    </h3>
                    <p className="text-white/70 text-sm leading-relaxed">
                      {item.desc}
                    </p>
                  </>
                )}
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}
