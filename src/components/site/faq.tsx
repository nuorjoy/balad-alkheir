"use client";

import { HelpCircle } from "lucide-react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { useLanguage } from "@/components/providers/language-provider";
import { useSiteSection, useIsSectionHidden } from "@/components/providers/site-sections-provider";
import { Reveal } from "./reveal";

// ============================================================
// FAQ section — renders the admin "faq" section content as a
// premium accordion. HONORS THE HIDE/SHOW toggle: when the admin
// hides the section in the control panel, it disappears from the
// live site.
//
// Content format:
//   (title = section heading)
//   free paragraph line(s) → intro subtitle
//   س: / Q: line  → question
//   ج: / A: line  → its answer
// ============================================================

interface FaqEntry {
  question: string;
  answer: string;
}

// NOTE: parses `raw` (NOT the generic paragraphs list) because lines
// like "س: ..." / "Q: ..." are classified as generic `key: value`
// fields by the shared parser — full-fidelity raw parsing keeps the
// Q/A structure intact.
function parseFaq(raw: string): { intro: string; entries: FaqEntry[] } {
  const intro: string[] = [];
  const entries: FaqEntry[] = [];

  for (const rawLine of (raw || "").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    const qMatch = line.match(/^(?:س|Q)\s*[:.]\s*(.+)$/i);
    const aMatch = line.match(/^(?:ج|A)\s*[:.]\s*(.+)$/i);

    if (qMatch) {
      entries.push({ question: qMatch[1].trim(), answer: "" });
      continue;
    }
    if (aMatch && entries.length > 0) {
      entries[entries.length - 1].answer = aMatch[1].trim();
      continue;
    }
    // Regular paragraph — intro only while no Q has started.
    if (entries.length === 0) intro.push(line);
  }

  return { intro: intro.join(" "), entries: entries.filter((e) => e.question) };
}

export function FaqSection() {
  const { locale } = useLanguage();
  const hidden = useIsSectionHidden("faq");
  const sec = useSiteSection("faq");

  if (hidden) return null;
  if (!sec) return null;

  const title = (sec.title || "").trim();
  const { intro, entries } = parseFaq(sec.raw);
  if (!title && !intro && entries.length === 0) return null;

  const kicker = locale === "ar" ? "أسئلة متكررة" : "FAQ";

  return (
    <section id="faq" className="py-16 md:py-24 lg:py-28 bg-gradient-to-b from-cream to-cream-dark/40 relative">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto mb-10 md:mb-12">
          <Reveal>
            <span className="section-tag">
              <HelpCircle className="h-4 w-4" /> {kicker}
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

        {entries.length > 0 && (
          <Reveal delay={120}>
            <Accordion type="single" collapsible className="card-premium rounded-3xl p-4 md:p-6 space-y-2">
              {entries.map((entry, idx) => (
                <AccordionItem
                  key={`faq-${idx}`}
                  value={`faq-${idx}`}
                  className="border border-brand-100 rounded-2xl px-4 md:px-5 data-[state=open]:border-brand-300 data-[state=open]:bg-brand-50/50 transition-colors"
                >
                  <AccordionTrigger className="py-4 text-start font-display font-bold text-base md:text-lg text-ink hover:no-underline">
                    <span className="flex items-start gap-3 text-start">
                      <span
                        className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 text-white text-sm font-bold ${
                          idx % 2 === 0
                            ? "bg-gradient-to-br from-brand-400 to-brand-600"
                            : "bg-gradient-to-br from-gold-400 to-gold-600"
                        }`}
                        aria-hidden
                      >
                        {locale === "ar" ? "س" : "Q"}
                      </span>
                      <span className="pt-1">{entry.question}</span>
                    </span>
                  </AccordionTrigger>
                  <AccordionContent className="text-ink-soft text-sm md:text-base leading-relaxed ps-11 pb-4">
                    {entry.answer}
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </Reveal>
        )}
      </div>
    </section>
  );
}
