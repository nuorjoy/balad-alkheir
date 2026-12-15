"use client";

import Link from "next/link";
import { ArrowLeft, ArrowRight, ShieldCheck, FileText, Mail, Clock, Home, MapPin } from "lucide-react";
import { useLanguage } from "@/components/providers/language-provider";
import { useSiteSection } from "@/components/providers/site-sections-provider";
import { useSiteSettings } from "@/components/providers/site-settings-provider";
import { Navbar } from "./navbar";
import { MobileMenu } from "./mobile-menu";
import { Footer } from "./footer";
import { BackToTop } from "./back-to-top";
import { WhatsAppIcon } from "./icons";

type PolicyType = "privacy" | "terms";

interface PolicyPageProps {
  type: PolicyType;
}

// ============================================================
// Policy page — Privacy Policy or Terms & Conditions.
//
// The content is ADMIN-EDITABLE: it renders the matching Section
// (slug "privacy" / "terms") from the control panel, falling back
// to the built-in dictionary when the section is absent. The
// contact card (email / WhatsApp / address) reads the structured
// `email:` / `whatsapp:` / `address:` fields from the section
// content — so the admin can change the contact info any time
// WITHOUT touching the code.
//
// Section content format (documented in the admin guide):
//   lastUpdated: آخر تحديث: …
//   email: info@example.org
//   whatsapp: +249 123 456 789
//   address: …
//   intro: …
//   ## 1. Heading
//   body… (blank line = new paragraph, single lines keep bullets)
// ============================================================

interface ParsedPolicySection {
  heading: string;
  body: string;
}

interface ParsedPolicy {
  title: string;
  lastUpdated: string;
  intro: string;
  sections: ParsedPolicySection[];
  contactEmail: string;
  contactWhatsapp: string;
  contactAddress: string;
}

/** Normalize a displayed WhatsApp number into a wa.me link. */
function whatsappLink(value: string, fallbackNumber: string): string {
  const digits = value.replace(/[^\d]/g, "");
  if (digits.length >= 8) return `https://wa.me/${digits}`;
  if (fallbackNumber) return `https://wa.me/${fallbackNumber.replace(/[^\d]/g, "")}`;
  return "";
}

/** Parse the admin section content into a policy document. */
function parsePolicyContent(raw: string): Omit<ParsedPolicy, "title"> {
  const lines = (raw || "").split(/\r?\n/);
  const fields: Record<string, string> = {};
  const sections: ParsedPolicySection[] = [];
  let current: { heading: string; bodyLines: string[] } | null = null;

  for (const line of lines) {
    const trimmed = line.trim();

    // `## Heading` starts a new numbered policy section.
    if (trimmed.startsWith("##") && trimmed.length > 2) {
      if (current) {
        sections.push({
          heading: current.heading,
          body: current.bodyLines.join("\n").trim(),
        });
      }
      current = { heading: trimmed.replace(/^##\s*/, "").trim(), bodyLines: [] };
      continue;
    }

    // Inside a section: preserve every line verbatim (bullets, blank
    // lines between paragraphs) so the renderer keeps the structure.
    if (current) {
      current.bodyLines.push(line);
      continue;
    }

    // Top region: named fields only.
    if (!trimmed) continue;
    const fieldMatch = trimmed.match(/^([\w\u0600-\u06FF-]{1,40}):\s*(.*)$/);
    if (fieldMatch) {
      fields[fieldMatch[1].trim().toLowerCase()] = fieldMatch[2].trim();
    }
  }
  if (current) {
    sections.push({
      heading: current.heading,
      body: current.bodyLines.join("\n").trim(),
    });
  }

  return {
    lastUpdated: fields["lastupdated"] || fields["lastupdated-ar"] || "",
    intro: fields["intro"] || "",
    sections: sections.filter((s) => s.heading && s.body),
    contactEmail: fields["email"] || "",
    contactWhatsapp: fields["whatsapp"] || "",
    contactAddress: fields["address"] || "",
  };
}

/** Build the policy view from the dictionary fallback. */
function fromDictionary(
  dict: { title: string; lastUpdated: string; intro: string; sections: readonly { heading: string; body: string }[] },
  contact: { email: string; whatsapp: string; address: string }
): ParsedPolicy {
  return {
    title: dict.title,
    lastUpdated: dict.lastUpdated,
    intro: dict.intro,
    sections: dict.sections.map((s) => ({ heading: s.heading, body: s.body })),
    contactEmail: contact.email,
    contactWhatsapp: contact.whatsapp,
    contactAddress: contact.address,
  };
}

/**
 * Full policy page — displays Privacy Policy or Terms & Conditions
 * as a navigable route with the site's navbar and footer.
 */
export function PolicyPage({ type }: PolicyPageProps) {
  const { t, dir } = useLanguage();
  const isAr = dir === "rtl";
  const BackIcon = isAr ? ArrowRight : ArrowLeft;
  const Icon = type === "privacy" ? ShieldCheck : FileText;

  // Admin-editable policy content (Section slug "privacy"/"terms").
  // Falls back to the built-in dictionary when the section is absent
  // or hidden — a legal page must always render its content.
  const sec = useSiteSection(type);
  const { settings } = useSiteSettings();

  const dictPolicy = type === "privacy" ? t.policies.privacy : t.policies.terms;

  // Parse the admin section ONCE (fields + `##` sections).
  const parsed = sec ? parsePolicyContent(sec.raw) : null;

  // Contact fallbacks: section fields → panel settings (org email /
  // WhatsApp) → dictionary defaults.
  const fallbackEmail = settings.org_email || "info@baladalkheir.org";
  const fallbackWhatsapp = settings.org_whatsapp || "+249 123 456 789";
  const fallbackAddress = isAr
    ? "شمال دارفور - الفاشر، السودان"
    : "North Darfur - Al-Fashir, Sudan";

  // Build the policy view: admin section first (with per-field
  // fallbacks so a missing field never blanks the page), then the
  // built-in dictionary when the section itself is absent/empty.
  const policy: ParsedPolicy = parsed
    ? {
        title: sec?.title || dictPolicy.title,
        lastUpdated: parsed.lastUpdated || dictPolicy.lastUpdated,
        intro: parsed.intro || dictPolicy.intro,
        sections: parsed.sections,
        contactEmail: parsed.contactEmail || fallbackEmail,
        contactWhatsapp: parsed.contactWhatsapp || fallbackWhatsapp,
        contactAddress: parsed.contactAddress || fallbackAddress,
      }
    : fromDictionary(dictPolicy, {
        email: fallbackEmail,
        whatsapp: fallbackWhatsapp,
        address: fallbackAddress,
      });

  // Prefer the dictionary body when the parsed section came out empty
  // (e.g. content was cleared) — never render a blank legal page.
  const effectivePolicy =
    policy.sections.length > 0
      ? policy
      : {
          ...fromDictionary(dictPolicy, {
            email: policy.contactEmail,
            whatsapp: policy.contactWhatsapp,
            address: policy.contactAddress,
          }),
        };

  const waLink = whatsappLink(
    effectivePolicy.contactWhatsapp,
    settings.org_whatsapp
  );

  return (
    <>
      <Navbar />
      <MobileMenu />

      <div className="min-h-screen flex flex-col pt-16 md:pt-20">
        <main className="flex-1 py-12 md:py-16 lg:py-20 relative overflow-hidden">
          {/* Decorative background */}
          <div className="absolute top-0 inset-inline-start-0 w-96 h-96 bg-brand-100 rounded-full shape-blob opacity-20 pointer-events-none" />
          <div className="absolute bottom-0 inset-inline-end-0 w-80 h-80 bg-gold-100 rounded-full shape-blob opacity-20 pointer-events-none" />

          <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 relative">
            {/* Back link */}
            <Link
              href="/"
              className="inline-flex items-center gap-2 text-brand-600 hover:text-brand-700 transition font-medium text-sm mb-8 group"
            >
              <BackIcon className="h-4 w-4 group-hover:-translate-x-0.5 rtl:group-hover:translate-x-0.5 transition" />
              {isAr ? "العودة للرئيسية" : "Back to Home"}
            </Link>

            {/* Header card */}
            <div
              className="relative rounded-3xl overflow-hidden shadow-premium mb-10"
              style={{
                background:
                  "linear-gradient(135deg, #0A2A24 0%, #0F3D34 50%, #155448 100%)",
              }}
            >
              <div className="absolute inset-0 pattern-grid-dark opacity-40 pointer-events-none" />
              <div className="absolute -top-12 inset-inline-end-[-3rem] w-48 h-48 bg-gold-400 rounded-full shape-blob opacity-25 pointer-events-none" />
              <div className="absolute -bottom-12 inset-inline-start-[-3rem] w-56 h-56 bg-brand-400 rounded-full shape-blob opacity-30 pointer-events-none" />

              <div className="relative p-6 md:p-10 lg:p-12 flex items-center gap-5 md:gap-6">
                <div className="w-16 h-16 md:w-20 md:h-20 bg-gradient-to-br from-gold-400 to-gold-500 rounded-2xl flex items-center justify-center text-white flex-shrink-0 shadow-glow">
                  <Icon className="h-8 w-8 md:h-10 md:w-10" />
                </div>
                <div className="min-w-0 flex-1">
                  <h1 className="font-display font-bold text-2xl md:text-3xl lg:text-4xl text-white leading-tight mb-2">
                    {effectivePolicy.title}
                  </h1>
                  {effectivePolicy.lastUpdated && (
                    <p className="text-white/60 text-xs md:text-sm flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5" />
                      {effectivePolicy.lastUpdated}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Content */}
            <div className="bg-white rounded-3xl shadow-premium border border-brand-50 p-6 md:p-8 lg:p-10">
              {/* Intro */}
              <p className="text-ink text-base md:text-lg leading-relaxed bg-brand-50/50 p-4 md:p-5 rounded-xl border border-brand-100 mb-8">
                {effectivePolicy.intro}
              </p>

              {/* Sections */}
              <div className="space-y-7">
                {effectivePolicy.sections.map((section, idx) => (
                  <section key={idx} className="space-y-3">
                    <h2 className="font-display font-bold text-lg md:text-xl text-brand-600 flex items-center gap-2.5">
                      <span className="inline-block w-1.5 h-6 rounded-full bg-gradient-to-b from-brand-500 to-gold-400 flex-shrink-0" />
                      {section.heading}
                    </h2>
                    <div className="text-ink-soft text-sm md:text-base leading-relaxed ps-4 space-y-3">
                      {section.body.split("\n\n").map((para, pIdx) => (
                        <p key={pIdx} className="whitespace-pre-line">
                          {para}
                        </p>
                      ))}
                    </div>
                  </section>
                ))}
              </div>

              {/* Contact footer — fully admin-editable (email/whatsapp/
                  address fields of the section content). */}
              <div className="mt-10 p-5 md:p-6 bg-gradient-to-br from-brand-50 to-gold-50/50 rounded-2xl border border-brand-100">
                <div className="flex items-center gap-2 mb-3">
                  <Mail className="h-5 w-5 text-brand-500 flex-shrink-0" />
                  <span className="font-display font-bold text-ink">
                    {isAr ? "تواصل معنا" : "Contact Us"}
                  </span>
                </div>
                <div className="flex flex-wrap gap-x-6 gap-y-2.5 text-sm">
                  {effectivePolicy.contactEmail && (
                    <a
                      href={`mailto:${effectivePolicy.contactEmail}`}
                      className="text-brand-600 hover:underline flex items-center gap-2"
                      dir="ltr"
                    >
                      <Mail className="h-4 w-4" />
                      {effectivePolicy.contactEmail}
                    </a>
                  )}
                  {waLink && (
                    <a
                      href={waLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-brand-600 hover:underline flex items-center gap-2"
                      dir="ltr"
                    >
                      <WhatsAppIcon className="h-4 w-4" />
                      {effectivePolicy.contactWhatsapp}
                    </a>
                  )}
                  {effectivePolicy.contactAddress && (
                    <span
                      className="text-ink-soft flex items-center gap-2"
                    >
                      <MapPin className="h-4 w-4 text-gold-500 flex-shrink-0" />
                      {effectivePolicy.contactAddress}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Bottom navigation */}
            <div className="mt-8 flex justify-center">
              <Link
                href="/"
                className="btn-primary group"
              >
                <Home className="h-5 w-5" />
                {isAr ? "العودة للرئيسية" : "Back to Home"}
                <BackIcon className="h-4 w-4 group-hover:-translate-x-0.5 rtl:group-hover:translate-x-0.5 transition" />
              </Link>
            </div>
          </div>
        </main>

        <Footer />
      </div>

      <BackToTop />
    </>
  );
}
