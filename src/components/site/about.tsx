"use client";

import Image from "next/image";
import {
  MapPin,
  Building2,
  BadgeCheck,
  Users,
  HandHeart,
  Info,
} from "lucide-react";
import { useLanguage } from "@/components/providers/language-provider";
import { useSiteSettings } from "@/components/providers/site-settings-provider";
import { useSiteSection, useIsSectionHidden } from "@/components/providers/site-sections-provider";
import {
  useOffices,
  officeAddress,
} from "@/components/providers/offices-provider";
import { Reveal } from "./reveal";
import { renderWithHighlights } from "@/lib/i18n/highlight";

export function About() {
  const { t, dir } = useLanguage();
  const { settings, loading } = useSiteSettings();
  const a = t.about;
  const isAr = dir === "rtl";
  const locale: "ar" | "en" = isAr ? "ar" : "en";

  // Admin-editable content (Section slug "about") — dictionary fallback
  // until the sections map resolves post-hydration.
  const sec = useSiteSection("about");

  // Admin Hide/Show: the section vanishes from the live site
  // when the admin hides it in the control panel (all hooks above
  // run unconditionally — Rules of Hooks respected).
  const hidden = useIsSectionHidden("about");

  // Office locations — same single source of truth as the contact
  // section (/admin/offices): the HQ card renders the managed
  // headquarters and the branch card summarizes the branch list
  // (first two + "+N"). Legacy section fields stay as fallback so
  // the card grid never gaps while loading.
  const { offices: officeList } = useOffices();
  const managedHq = officeList.find((o) => o.isHeadquarters) || null;
  const managedBranches = officeList.filter((o) => !o.isHeadquarters);

  if (hidden) return null;
  const tag = sec?.fields.tag || a.tag;
  const title = (sec?.title || a.title).trim() || a.title;
  const p1 = sec?.fields.p1 || a.p1;
  const p2 = sec?.fields.p2 || a.p2;
  const legacyHq = sec?.fields.headquarters || a.headquartersValue;
  const legacySubOffice = sec?.fields.subOffice || a.subOfficeValue;

  const headquartersValue =
    managedHq && officeList.length > 0
      ? officeAddress(managedHq, locale)
      : legacyHq;
  const subOfficeValue =
    managedBranches.length > 0
      ? managedBranches
          .slice(0, 2)
          .map((o) => officeAddress(o, locale))
          .join(isAr ? "، " : ", ") +
        (managedBranches.length > 2
          ? ` +${managedBranches.length - 2}`
          : "")
      : legacySubOffice;
  const licenseValue = sec?.fields.license || a.licenseValue;
  const orgTypeValue = sec?.fields.orgType || a.orgTypeValue;

  // Don't render the <Image> until settings are loaded — avoids
  // flashing the default image before the custom one arrives.
  const aboutSrc = settings.about_image || "/images/about.jpg";

  return (
    <section id="about" className="py-16 md:py-24 lg:py-28 relative overflow-hidden">
      {/* Decorative blobs */}
      <div className="absolute top-0 left-0 w-96 h-96 bg-brand-100 rounded-full shape-blob opacity-30 pointer-events-none" />
      <div className="absolute bottom-0 right-0 w-80 h-80 bg-gold-100 rounded-full shape-blob opacity-30 pointer-events-none" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative">
        <div className="grid lg:grid-cols-2 gap-12 lg:gap-20 items-center">
          {/* Image side */}
          <Reveal className="relative">
            <div className="relative rounded-3xl overflow-hidden shadow-deep skeleton-box">
              {!loading && (
                <Image
                decoding="async"
                  src={aboutSrc}
                  alt={title}
                  width={800}
                  height={700}
                  sizes="(max-width: 1024px) 100vw, 50vw"
                  className="w-full h-[400px] md:h-[520px] object-cover"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-brand-900/60 to-transparent" />
            </div>

            {/* Founded year badge */}
            <div className="absolute -bottom-6 -left-6 md:-left-10 bg-white p-5 md:p-6 rounded-2xl shadow-premium border border-brand-50">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 bg-gradient-to-br from-brand-500 to-brand-600 rounded-2xl flex items-center justify-center text-white">
                  <HandHeart className="h-7 w-7" />
                </div>
                <div>
                  <div className="font-display font-bold text-2xl text-brand-500">
                    {a.foundedYear}
                  </div>
                  <div className="text-xs text-ink-soft">{a.foundedLabel}</div>
                </div>
              </div>
            </div>

            {/* Decorative shapes */}
            <div className="absolute -top-4 -right-4 w-24 h-24 bg-gold-300 rounded-2xl opacity-25 -z-10" />
            <div className="absolute -bottom-8 -right-8 w-32 h-32 pattern-dots opacity-60 -z-10" />
          </Reveal>

          {/* Text side */}
          <Reveal>
            <span className="section-tag">
              <Info className="h-4 w-4" /> {tag}
            </span>
            <h2 className="font-display font-bold text-3xl md:text-4xl lg:text-5xl text-ink mb-6 leading-tight">
              {title}
            </h2>
            <p className="text-ink-soft text-base md:text-lg leading-relaxed mb-5">
              {renderWithHighlights(p1, a.highlights)}
            </p>
            <p className="text-ink-soft text-base leading-relaxed mb-8">
              {renderWithHighlights(p2, a.highlights)}
            </p>

            <div className="grid sm:grid-cols-2 gap-4">
              <InfoCard
                icon={<MapPin className="h-5 w-5" />}
                iconBg="bg-brand-50 text-brand-500"
                label={a.headquarters}
                value={headquartersValue}
              />
              <InfoCard
                icon={<Building2 className="h-5 w-5" />}
                iconBg="bg-gold-100 text-gold-500"
                label={a.subOffice}
                value={subOfficeValue}
              />
              <InfoCard
                icon={<BadgeCheck className="h-5 w-5" />}
                iconBg="bg-coral-400/20 text-coral-500"
                label={a.license}
                value={licenseValue}
              />
              <InfoCard
                icon={<Users className="h-5 w-5" />}
                iconBg="bg-brand-50 text-brand-500"
                label={a.orgType}
                value={orgTypeValue}
              />
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

function InfoCard({
  icon,
  iconBg,
  label,
  value,
}: {
  icon: React.ReactNode;
  iconBg: string;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-start gap-3 p-4 bg-white rounded-xl border border-brand-50 card-premium">
      <div
        className={`w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 ${iconBg}`}
      >
        {icon}
      </div>
      <div>
        <div className="font-bold text-ink text-sm">{label}</div>
        <div className="text-xs text-ink-soft">{value}</div>
      </div>
    </div>
  );
}
