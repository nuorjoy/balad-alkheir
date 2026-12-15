// ============================================================
// Seed site sections from the live website content.
//
// Imports the REAL dictionary (`src/lib/i18n/dictionaries.ts`) and
// program data (`src/lib/programs-data.ts`) — the exact modules the
// website renders — and mirrors their content into the Section
// table so the admin panel's "الأقسام" (Sections) page contains a
// complete, high-fidelity, editable copy of the live site content.
//
// Content format (understood by the public site via
// /api/site-sections + SiteSectionsProvider):
//   label: value      → named field (tag / subtitle / p1 / …)
//   Title | Desc      → list item (objectives / methods grids)
//   free text line    → paragraph
//
// Idempotent: re-running updates content in place (upsert by slug)
// and never deletes anything. Sections already in the DB that are
// NOT site sections (team, partners, faq…) are left untouched.
//
// Run: bun run scripts/seed-site-sections.ts
// ============================================================

import { db } from "../src/lib/db";
import { dictionary } from "../src/lib/i18n/dictionaries";
import { policies, type PolicyDocument } from "../src/lib/i18n/policies";
import { PROGRAMS, PROGRAM_LIST } from "../src/lib/programs-data";

const ar = dictionary.ar;
const en = dictionary.en;

interface SeedSection {
  slug: string;
  name: string;
  sortOrder: number;
  titleAr: string;
  titleEn: string;
  contentAr: string;
  contentEn: string;
}

function lines(...parts: (string | null | undefined)[]): string {
  return parts.filter((p) => p != null && p !== "").join("\n");
}

const items = (list: { title: string; desc: string }[]): string =>
  list.map((i) => `${i.title} | ${i.desc}`).join("\n");

const tagChips = (list: readonly string[], separator: string): string =>
  list.join(separator);

// ------------------------------------------------------------
// Homepage + shared site sections
// ------------------------------------------------------------

const SEEDS: SeedSection[] = [
  {
    slug: "home",
    name: "Hero / الواجهة الرئيسية",
    sortOrder: 1,
    titleAr: `${ar.hero.titleLine1} ${ar.hero.titleLine2} ${ar.hero.titleLine3}`,
    titleEn: `${en.hero.titleLine1} ${en.hero.titleLine2} ${en.hero.titleLine3}`,
    contentAr: lines(
      `badge: ${ar.hero.badge}`,
      `title1: ${ar.hero.titleLine1}`,
      `title2: ${ar.hero.titleLine2}`,
      `title3: ${ar.hero.titleLine3}`,
      `desc: ${ar.hero.description}`,
    ),
    contentEn: lines(
      `badge: ${en.hero.badge}`,
      `title1: ${en.hero.titleLine1}`,
      `title2: ${en.hero.titleLine2}`,
      `title3: ${en.hero.titleLine3}`,
      `desc: ${en.hero.description}`,
    ),
  },
  {
    slug: "about",
    name: "About / عن المنظمة",
    sortOrder: 2,
    titleAr: ar.about.title,
    titleEn: en.about.title,
    contentAr: lines(
      `tag: ${ar.about.tag}`,
      `p1: ${ar.about.p1}`,
      `p2: ${ar.about.p2}`,
      `headquarters: ${ar.about.headquartersValue}`,
      `subOffice: ${ar.about.subOfficeValue}`,
      `license: ${ar.about.licenseValue}`,
      `orgType: ${ar.about.orgTypeValue}`,
    ),
    contentEn: lines(
      `tag: ${en.about.tag}`,
      `p1: ${en.about.p1}`,
      `p2: ${en.about.p2}`,
      `headquarters: ${en.about.headquartersValue}`,
      `subOffice: ${en.about.subOfficeValue}`,
      `license: ${en.about.licenseValue}`,
      `orgType: ${en.about.orgTypeValue}`,
    ),
  },
  {
    slug: "objectives",
    name: "Objectives / الأهداف",
    sortOrder: 3,
    titleAr: ar.objectives.title,
    titleEn: en.objectives.title,
    contentAr: lines(
      `tag: ${ar.objectives.tag}`,
      `subtitle: ${ar.objectives.subtitle}`,
      items([...ar.objectives.items]),
    ),
    contentEn: lines(
      `tag: ${en.objectives.tag}`,
      `subtitle: ${en.objectives.subtitle}`,
      items([...en.objectives.items]),
    ),
  },
  {
    slug: "methods",
    name: "Methods / المنهجية",
    sortOrder: 4,
    titleAr: ar.methods.title,
    titleEn: en.methods.title,
    contentAr: lines(
      `tag: ${ar.methods.tag}`,
      `subtitle: ${ar.methods.subtitle}`,
      items([...ar.methods.items]),
    ),
    contentEn: lines(
      `tag: ${en.methods.tag}`,
      `subtitle: ${en.methods.subtitle}`,
      items([...en.methods.items]),
    ),
  },
  {
    slug: "gallery",
    name: "Media Gallery / المعرض الإعلامي",
    sortOrder: 5,
    titleAr: ar.mediaGallery.title,
    titleEn: en.mediaGallery.title,
    contentAr: lines(
      `tag: ${ar.mediaGallery.tag}`,
      `subtitle: ${ar.mediaGallery.subtitle}`,
    ),
    contentEn: lines(
      `tag: ${en.mediaGallery.tag}`,
      `subtitle: ${en.mediaGallery.subtitle}`,
    ),
  },
  {
    slug: "contact",
    name: "Contact / تواصل معنا",
    sortOrder: 6,
    titleAr: ar.contact.title,
    titleEn: en.contact.title,
    contentAr: lines(
      `tag: ${ar.contact.tag}`,
      `subtitle: ${ar.contact.subtitle}`,
      `headquarters: ${ar.contact.headquartersValue}`,
      `subOffice: ${ar.contact.subOfficeValue}`,
    ),
    contentEn: lines(
      `tag: ${en.contact.tag}`,
      `subtitle: ${en.contact.subtitle}`,
      `headquarters: ${en.contact.headquartersValue}`,
      `subOffice: ${en.contact.subOfficeValue}`,
    ),
  },
  {
    slug: "vision",
    name: "Vision / الرؤية",
    sortOrder: 9,
    titleAr: ar.visionMission.vision,
    titleEn: en.visionMission.vision,
    contentAr: lines(
      `tag: ${ar.visionMission.tag}`,
      `title: ${ar.visionMission.title}`,
      `subtitle: ${ar.visionMission.subtitle}`,
      `desc: ${ar.visionMission.visionDesc}`,
      `tags: ${tagChips(ar.visionMission.visionTags, "،")}`,
    ),
    contentEn: lines(
      `tag: ${en.visionMission.tag}`,
      `title: ${en.visionMission.title}`,
      `subtitle: ${en.visionMission.subtitle}`,
      `desc: ${en.visionMission.visionDesc}`,
      `tags: ${tagChips(en.visionMission.visionTags, ", ")}`,
    ),
  },
  {
    slug: "mission",
    name: "Mission / الرسالة",
    sortOrder: 10,
    titleAr: ar.visionMission.mission,
    titleEn: en.visionMission.mission,
    contentAr: lines(
      `desc: ${ar.visionMission.missionDesc}`,
      `tags: ${tagChips(ar.visionMission.missionTags, "،")}`,
    ),
    contentEn: lines(
      `desc: ${en.visionMission.missionDesc}`,
      `tags: ${tagChips(en.visionMission.missionTags, ", ")}`,
    ),
  },
  {
    slug: "donate",
    name: "Donate / التبرع",
    sortOrder: 16,
    titleAr: ar.donate.heading,
    titleEn: en.donate.heading,
    contentAr: lines(
      `tag: ${ar.donate.tag}`,
      `heading: ${ar.donate.heading}`,
      `description: ${ar.donate.description}`,
      `foodSecurityTitle: ${ar.donate.foodSecurity.title}`,
      `foodSecurityDesc: ${ar.donate.foodSecurity.desc}`,
      `economicEmpowermentTitle: ${ar.donate.economicEmpowerment.title}`,
      `economicEmpowermentDesc: ${ar.donate.economicEmpowerment.desc}`,
      `emergencyResponseTitle: ${ar.donate.emergencyResponse.title}`,
      `emergencyResponseDesc: ${ar.donate.emergencyResponse.desc}`,
      `waysTag: ${ar.donate.waysTag}`,
      `waysTitle: ${ar.donate.waysTitle}`,
      `waysSubtitle: ${ar.donate.waysSubtitle}`,
      `transparency: ${ar.donate.transparency}`,
    ),
    contentEn: lines(
      `tag: ${en.donate.tag}`,
      `heading: ${en.donate.heading}`,
      `description: ${en.donate.description}`,
      `foodSecurityTitle: ${en.donate.foodSecurity.title}`,
      `foodSecurityDesc: ${en.donate.foodSecurity.desc}`,
      `economicEmpowermentTitle: ${en.donate.economicEmpowerment.title}`,
      `economicEmpowermentDesc: ${en.donate.economicEmpowerment.desc}`,
      `emergencyResponseTitle: ${en.donate.emergencyResponse.title}`,
      `emergencyResponseDesc: ${en.donate.emergencyResponse.desc}`,
      `waysTag: ${en.donate.waysTag}`,
      `waysTitle: ${en.donate.waysTitle}`,
      `waysSubtitle: ${en.donate.waysSubtitle}`,
      `transparency: ${en.donate.transparency}`,
    ),
  },
];

// ------------------------------------------------------------
// NEW sections that exist on the site but were missing in the DB
// ------------------------------------------------------------

const NEW_SEEDS: SeedSection[] = [
  {
    slug: "latest-blog",
    name: "Latest Blog / أحدث المقالات",
    sortOrder: 17,
    titleAr: ar.latestBlog.title,
    titleEn: en.latestBlog.title,
    contentAr: lines(
      `tag: ${ar.latestBlog.tag}`,
      `subtitle: ${ar.latestBlog.subtitle}`,
    ),
    contentEn: lines(
      `tag: ${en.latestBlog.tag}`,
      `subtitle: ${en.latestBlog.subtitle}`,
    ),
  },
  {
    slug: "blog",
    name: "Blog Page / صفحة المدونة",
    sortOrder: 18,
    titleAr: ar.blog.title,
    titleEn: en.blog.title,
    contentAr: lines(`subtitle: ${ar.blog.subtitle}`),
    contentEn: lines(`subtitle: ${en.blog.subtitle}`),
  },
  {
    slug: "cta",
    name: "CTA Banner / دعوة التطوع",
    sortOrder: 19,
    titleAr: ar.cta.title,
    titleEn: en.cta.title,
    contentAr: lines(
      `subtitle: ${ar.cta.subtitle}`,
      `joinVolunteer: ${ar.cta.joinVolunteer}`,
    ),
    contentEn: lines(
      `subtitle: ${en.cta.subtitle}`,
      `joinVolunteer: ${en.cta.joinVolunteer}`,
    ),
  },
  {
    slug: "footer",
    name: "Footer / تذييل الموقع",
    sortOrder: 20,
    titleAr: "تذييل الموقع",
    titleEn: "Site Footer",
    contentAr: lines(
      `about: ${ar.footer.about}`,
      `newsletterDesc: ${ar.footer.newsletterDesc}`,
    ),
    contentEn: lines(
      `about: ${en.footer.about}`,
      `newsletterDesc: ${en.footer.newsletterDesc}`,
    ),
  },
];

// ------------------------------------------------------------
// Program sections — mirror programs-data.ts (overview text +
// objectives/activities as list items). The program pages render
// overview paragraphs from these sections when present.
// ------------------------------------------------------------

const PROGRAM_SEEDS: SeedSection[] = PROGRAM_LIST.map((slug, idx) => {
  const p = PROGRAMS[slug];
  return {
    slug,
    name: `Program: ${p.titleEn}`,
    sortOrder: idx + 1,
    titleAr: p.titleAr,
    titleEn: p.titleEn,
    contentAr: lines(
      `tagline: ${p.taglineAr}`,
      p.overviewAr.join("\n"),
      "",
      "--- الأهداف / Objectives ---",
      p.objectives.map((o) => `• ${o.textAr}`).join("\n"),
      "",
      "--- الأنشطة / Activities ---",
      p.activities.map((a) => `${a.titleAr} | ${a.descAr}`).join("\n"),
    ),
    contentEn: lines(
      `tagline: ${p.taglineEn}`,
      p.overviewEn.join("\n"),
      "",
      "--- Objectives ---",
      p.objectives.map((o) => `• ${o.textEn}`).join("\n"),
      "",
      "--- Activities ---",
      p.activities.map((a) => `${a.titleEn} | ${a.descEn}`).join("\n"),
    ),
  };
});

// ------------------------------------------------------------
// Policy sections (privacy / terms) — mirror the FULL policy text
// the site renders (src/lib/i18n/policies.ts), byte-for-byte, in a
// structured format the PolicyPage component parses:
//   lastUpdated / email / whatsapp / address / intro  → named fields
//   `## Heading`                                      → new section
//   blank line                                        → paragraph break
// The contact fields (email/whatsapp/address) drive the contact
// card on the policy pages, so the admin can change them any time
// WITHOUT touching the code.
// ------------------------------------------------------------

const POLICY_CONTACT_DEFAULTS = {
  email: "info@baladalkheir.org",
  whatsapp: "+249 123 456 789",
  addressAr: "شمال دارفور - الفاشر، السودان",
  addressEn: "North Darfur - Al-Fashir, Sudan",
} as const;

function policySection(
  doc: PolicyDocument,
  contact: { email: string; whatsapp: string; address: string },
): string {
  const out: string[] = [
    `lastUpdated: ${doc.lastUpdated}`,
    `email: ${contact.email}`,
    `whatsapp: ${contact.whatsapp}`,
    `address: ${contact.address}`,
    "",
    `intro: ${doc.intro}`,
    "",
  ];
  for (const s of doc.sections) {
    out.push(`## ${s.heading}`, "", s.body, "");
  }
  return out.join("\n").replace(/\n+$/, "\n");
}

const POLICY_SEEDS: SeedSection[] = [
  {
    slug: "privacy",
    name: "Privacy Policy / سياسة الخصوصية",
    sortOrder: 21,
    titleAr: policies.ar.privacy.title,
    titleEn: policies.en.privacy.title,
    contentAr: policySection(policies.ar.privacy, {
      email: POLICY_CONTACT_DEFAULTS.email,
      whatsapp: POLICY_CONTACT_DEFAULTS.whatsapp,
      address: POLICY_CONTACT_DEFAULTS.addressAr,
    }),
    contentEn: policySection(policies.en.privacy, {
      email: POLICY_CONTACT_DEFAULTS.email,
      whatsapp: POLICY_CONTACT_DEFAULTS.whatsapp,
      address: POLICY_CONTACT_DEFAULTS.addressEn,
    }),
  },
  {
    slug: "terms",
    name: "Terms & Conditions / الشروط والأحكام",
    sortOrder: 22,
    titleAr: policies.ar.terms.title,
    titleEn: policies.en.terms.title,
    contentAr: policySection(policies.ar.terms, {
      email: POLICY_CONTACT_DEFAULTS.email,
      whatsapp: POLICY_CONTACT_DEFAULTS.whatsapp,
      address: POLICY_CONTACT_DEFAULTS.addressAr,
    }),
    contentEn: policySection(policies.en.terms, {
      email: POLICY_CONTACT_DEFAULTS.email,
      whatsapp: POLICY_CONTACT_DEFAULTS.whatsapp,
      address: POLICY_CONTACT_DEFAULTS.addressEn,
    }),
  },
];

async function main() {
  const all = [...SEEDS, ...NEW_SEEDS, ...PROGRAM_SEEDS, ...POLICY_SEEDS];
  let created = 0;
  let updated = 0;

  for (const seed of all) {
    const existing = await db.section.findUnique({
      where: { slug: seed.slug },
      select: { id: true, isDeleted: true },
    });

    if (existing) {
      await db.section.update({
        where: { id: existing.id },
        data: {
          name: seed.name,
          titleAr: seed.titleAr,
          titleEn: seed.titleEn,
          contentAr: seed.contentAr,
          contentEn: seed.contentEn,
          // Bring soft-deleted site sections back to life so the admin
          // can actually manage them.
          isDeleted: false,
          deletedAt: null,
        },
      });
      updated++;
      console.log(`↻ updated  ${seed.slug}`);
    } else {
      await db.section.create({
        data: {
          slug: seed.slug,
          name: seed.name,
          titleAr: seed.titleAr,
          titleEn: seed.titleEn,
          contentAr: seed.contentAr,
          contentEn: seed.contentEn,
          isVisible: true,
          sortOrder: seed.sortOrder,
        },
      });
      created++;
      console.log(`+ created  ${seed.slug}`);
    }
  }

  console.log(
    `\nDone: ${created} created, ${updated} updated (of ${all.length} site sections).`,
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
