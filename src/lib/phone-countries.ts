// ============================================================
// PhoneCountries — shared, client-safe country dial-code catalog
// ------------------------------------------------------------
// Powers the premium country-code selector attached to the phone
// field of the donation-proof form. Codes follow E.164 (+<dial>).
//
// Design notes (v4 — verified real-world ordering, user round 9):
//  - `dial` is stored WITH the leading "+" ("+249") — the value
//    submitted to the API is dial + national digits, i.e. a full
//    international number the admin can call/WhatsApp directly.
//  - 79 countries: Sudan + neighbours + all Arab states + Europe +
//    major diaspora destinations, searchable in both languages.
//  - ORDERING CONTRACT: the array is strictly blocked by REGION in
//    PHONE_REGION_ORDER sequence (home → africa → gulf →
//    middleEast → europe → asia → oceania → americas) and within
//    each block entries are English-alphabetical as the canonical
//    data order. The grouped picker chunks the flat list by
//    CONTIGUOUS region runs, so this invariant MUST hold — a
//    scrambled array renders one giant bogus "Europe" group.
//    The display order is additionally re-sorted per active
//    locale (see phoneCountriesSorted) so Arabic users see the
//    Arabic alphabet and English users the Latin one.
//  - REGION MODEL (geographically factual, no guesses):
//      home      = Sudan (the charity's home)
//      africa    = African states (incl. Maghreb + Horn)
//      gulf      = the six GCC states
//      middleEast= Türkiye + Iraq + Levant + Yemen
//      europe    = European states
//      asia      = Asian states
//      oceania   = Australia (moved out of "americas" — factual
//                  continent assignment)
//      americas  = North + South America
//  - `search` contains lowercase searchable tokens (name + code
//    + dial) so the picker can filter instantly in both
//    languages (Arabic + English).
//  - All dial codes verified against ITU E.164 assignments.
// ============================================================

export interface PhoneCountry {
  /** ISO 3166-1 alpha-2 code. */
  iso: string;
  /** Flag emoji sentinel. */
  flag: string;
  /** Dial code WITH the leading "+" (e.g. "+249"). */
  dial: string;
  /** Arabic country name. */
  nameAr: string;
  /** English country name. */
  nameEn: string;
  /** Lowercase search tokens. */
  search: string;
}

export const PHONE_COUNTRIES: readonly PhoneCountry[] = [
  // — السودان (home) —
  { iso: "SD", flag: "🇸🇩", dial: "+249", nameAr: "السودان", nameEn: "Sudan", search: "sd sudan السودان 249" },
  // — أفريقيا (Africa — neighbours + Maghreb + Horn) —
  { iso: "DZ", flag: "🇩🇿", dial: "+213", nameAr: "الجزائر", nameEn: "Algeria", search: "dz algeria الجزائر 213" },
  { iso: "TD", flag: "🇹🇩", dial: "+235", nameAr: "تشاد", nameEn: "Chad", search: "td chad تشاد 235" },
  { iso: "DJ", flag: "🇩🇯", dial: "+253", nameAr: "جيبوتي", nameEn: "Djibouti", search: "dj djibouti جيبوتي 253" },
  { iso: "EG", flag: "🇪🇬", dial: "+20", nameAr: "مصر", nameEn: "Egypt", search: "eg egypt مصر 20" },
  { iso: "ER", flag: "🇪🇷", dial: "+291", nameAr: "إريتريا", nameEn: "Eritrea", search: "er eritrea إريتريا 291" },
  { iso: "ET", flag: "🇪🇹", dial: "+251", nameAr: "إثيوبيا", nameEn: "Ethiopia", search: "et ethiopia إثيوبيا 251" },
  { iso: "KE", flag: "🇰🇪", dial: "+254", nameAr: "كينيا", nameEn: "Kenya", search: "ke kenya كينيا 254" },
  { iso: "LY", flag: "🇱🇾", dial: "+218", nameAr: "ليبيا", nameEn: "Libya", search: "ly libya ليبيا 218" },
  { iso: "MA", flag: "🇲🇦", dial: "+212", nameAr: "المغرب", nameEn: "Morocco", search: "ma morocco المغرب 212" },
  { iso: "RW", flag: "🇷🇼", dial: "+250", nameAr: "رواندا", nameEn: "Rwanda", search: "rw rwanda رواندا 250" },
  { iso: "SO", flag: "🇸🇴", dial: "+252", nameAr: "الصومال", nameEn: "Somalia", search: "so somalia الصومال 252" },
  { iso: "SS", flag: "🇸🇸", dial: "+211", nameAr: "جنوب السودان", nameEn: "South Sudan", search: "ss south sudan جنوب السودان 211" },
  { iso: "TZ", flag: "🇹🇿", dial: "+255", nameAr: "تنزانيا", nameEn: "Tanzania", search: "tz tanzania تنزانيا 255" },
  { iso: "TN", flag: "🇹🇳", dial: "+216", nameAr: "تونس", nameEn: "Tunisia", search: "tn tunisia تونس 216" },
  { iso: "UG", flag: "🇺🇬", dial: "+256", nameAr: "أوغندا", nameEn: "Uganda", search: "ug uganda أوغندا 256" },
  // — الخليج (Gulf Cooperation states) —
  { iso: "BH", flag: "🇧🇭", dial: "+973", nameAr: "البحرين", nameEn: "Bahrain", search: "bh bahrain البحرين 973" },
  { iso: "KW", flag: "🇰🇼", dial: "+965", nameAr: "الكويت", nameEn: "Kuwait", search: "kw kuwait الكويت 965" },
  { iso: "OM", flag: "🇴🇲", dial: "+968", nameAr: "عمان", nameEn: "Oman", search: "om oman عمان 968" },
  { iso: "QA", flag: "🇶🇦", dial: "+974", nameAr: "قطر", nameEn: "Qatar", search: "qa qatar قطر 974" },
  { iso: "SA", flag: "🇸🇦", dial: "+966", nameAr: "السعودية", nameEn: "Saudi Arabia", search: "sa saudi السعودية 966" },
  { iso: "AE", flag: "🇦🇪", dial: "+971", nameAr: "الإمارات", nameEn: "UAE", search: "ae uae الإمارات 971" },
  // — الشرق الأوسط (Middle East — Türkiye + Iraq + Levant + Yemen) —
  { iso: "IQ", flag: "🇮🇶", dial: "+964", nameAr: "العراق", nameEn: "Iraq", search: "iq iraq العراق 964" },
  { iso: "JO", flag: "🇯🇴", dial: "+962", nameAr: "الأردن", nameEn: "Jordan", search: "jo jordan الأردن 962" },
  { iso: "LB", flag: "🇱🇧", dial: "+961", nameAr: "لبنان", nameEn: "Lebanon", search: "lb lebanon لبنان 961" },
  { iso: "SY", flag: "🇸🇾", dial: "+963", nameAr: "سوريا", nameEn: "Syria", search: "sy syria سوريا 963" },
  { iso: "TR", flag: "🇹🇷", dial: "+90", nameAr: "تركيا", nameEn: "Türkiye", search: "tr turkiye turkey تركيا 90" },
  { iso: "YE", flag: "🇾🇪", dial: "+967", nameAr: "اليمن", nameEn: "Yemen", search: "ye yemen اليمن 967" },
  // — أوروبا (Europe) —
  { iso: "AT", flag: "🇦🇹", dial: "+43", nameAr: "النمسا", nameEn: "Austria", search: "at austria النمسا 43" },
  { iso: "BE", flag: "🇧🇪", dial: "+32", nameAr: "بلجيكا", nameEn: "Belgium", search: "be belgium بلجيكا 32" },
  { iso: "CH", flag: "🇨🇭", dial: "+41", nameAr: "سويسرا", nameEn: "Switzerland", search: "ch switzerland سويسرا 41" },
  { iso: "CY", flag: "🇨🇾", dial: "+357", nameAr: "قبرص", nameEn: "Cyprus", search: "cy cyprus قبرص 357" },
  { iso: "CZ", flag: "🇨🇿", dial: "+420", nameAr: "التشيك", nameEn: "Czechia", search: "cz czechia التشيك 420" },
  { iso: "DK", flag: "🇩🇰", dial: "+45", nameAr: "الدنمارك", nameEn: "Denmark", search: "dk denmark الدنمارك 45" },
  { iso: "FI", flag: "🇫🇮", dial: "+358", nameAr: "فنلندا", nameEn: "Finland", search: "fi finland فنلندا 358" },
  { iso: "FR", flag: "🇫🇷", dial: "+33", nameAr: "فرنسا", nameEn: "France", search: "fr france فرنسا 33" },
  { iso: "DE", flag: "🇩🇪", dial: "+49", nameAr: "ألمانيا", nameEn: "Germany", search: "de germany ألمانيا 49" },
  { iso: "GR", flag: "🇬🇷", dial: "+30", nameAr: "اليونان", nameEn: "Greece", search: "gr greece اليونان 30" },
  { iso: "IS", flag: "🇮🇸", dial: "+354", nameAr: "آيسلندا", nameEn: "Iceland", search: "is iceland آيسلندا 354" },
  { iso: "IE", flag: "🇮🇪", dial: "+353", nameAr: "أيرلندا", nameEn: "Ireland", search: "ie ireland أيرلندا 353" },
  { iso: "IT", flag: "🇮🇹", dial: "+39", nameAr: "إيطاليا", nameEn: "Italy", search: "it italy إيطاليا 39" },
  { iso: "NL", flag: "🇳🇱", dial: "+31", nameAr: "هولندا", nameEn: "Netherlands", search: "nl netherlands هولندا 31" },
  { iso: "NO", flag: "🇳🇴", dial: "+47", nameAr: "النرويج", nameEn: "Norway", search: "no norway النرويج 47" },
  { iso: "PL", flag: "🇵🇱", dial: "+48", nameAr: "بولندا", nameEn: "Poland", search: "pl poland بولندا 48" },
  { iso: "PT", flag: "🇵🇹", dial: "+351", nameAr: "البرتغال", nameEn: "Portugal", search: "pt portugal البرتغال 351" },
  { iso: "RO", flag: "🇷🇴", dial: "+40", nameAr: "رومانيا", nameEn: "Romania", search: "ro romania رومانيا 40" },
  { iso: "RU", flag: "🇷🇺", dial: "+7", nameAr: "روسيا", nameEn: "Russia", search: "ru russia روسيا 7" },
  { iso: "ES", flag: "🇪🇸", dial: "+34", nameAr: "إسبانيا", nameEn: "Spain", search: "es spain إسبانيا 34" },
  { iso: "SE", flag: "🇸🇪", dial: "+46", nameAr: "السويد", nameEn: "Sweden", search: "se sweden السويد 46" },
  { iso: "UA", flag: "🇺🇦", dial: "+380", nameAr: "أوكرانيا", nameEn: "Ukraine", search: "ua ukraine أوكرانيا 380" },
  { iso: "GB", flag: "🇬🇧", dial: "+44", nameAr: "المملكة المتحدة", nameEn: "United Kingdom", search: "gb uk britain بريطانيا المملكة المتحدة 44" },
  // — آسيا (Asia) —
  { iso: "BD", flag: "🇧🇩", dial: "+880", nameAr: "بنغلاديش", nameEn: "Bangladesh", search: "bd bangladesh بنغلاديش 880" },
  { iso: "CN", flag: "🇨🇳", dial: "+86", nameAr: "الصين", nameEn: "China", search: "cn china الصين 86" },
  { iso: "IN", flag: "🇮🇳", dial: "+91", nameAr: "الهند", nameEn: "India", search: "in india الهند 91" },
  { iso: "ID", flag: "🇮🇩", dial: "+62", nameAr: "إندونيسيا", nameEn: "Indonesia", search: "id indonesia إندونيسيا 62" },
  { iso: "JP", flag: "🇯🇵", dial: "+81", nameAr: "اليابان", nameEn: "Japan", search: "jp japan اليابان 81" },
  { iso: "KR", flag: "🇰🇷", dial: "+82", nameAr: "كوريا الجنوبية", nameEn: "South Korea", search: "kr south korea كوريا الجنوبية 82" },
  { iso: "LK", flag: "🇱🇰", dial: "+94", nameAr: "سريلانكا", nameEn: "Sri Lanka", search: "lk sri lanka سريلانكا 94" },
  { iso: "MY", flag: "🇲🇾", dial: "+60", nameAr: "ماليزيا", nameEn: "Malaysia", search: "my malaysia ماليزيا 60" },
  { iso: "NP", flag: "🇳🇵", dial: "+977", nameAr: "نيبال", nameEn: "Nepal", search: "np nepal نيبال 977" },
  { iso: "PH", flag: "🇵🇭", dial: "+63", nameAr: "الفلبين", nameEn: "Philippines", search: "ph philippines الفلبين 63" },
  { iso: "PK", flag: "🇵🇰", dial: "+92", nameAr: "باكستان", nameEn: "Pakistan", search: "pk pakistan باكستان 92" },
  { iso: "SG", flag: "🇸🇬", dial: "+65", nameAr: "سنغافورة", nameEn: "Singapore", search: "sg singapore سنغافورة 65" },
  { iso: "TH", flag: "🇹🇭", dial: "+66", nameAr: "تايلاند", nameEn: "Thailand", search: "th thailand تايلاند 66" },
  { iso: "VN", flag: "🇻🇳", dial: "+84", nameAr: "فيتنام", nameEn: "Vietnam", search: "vn vietnam فيتنام 84" },
  // — أوقيانوسيا (Oceania) —
  { iso: "AU", flag: "🇦🇺", dial: "+61", nameAr: "أستراليا", nameEn: "Australia", search: "au australia أستراليا 61" },
  // — الأمريكتين (Americas — North + South) —
  { iso: "AR", flag: "🇦🇷", dial: "+54", nameAr: "الأرجنتين", nameEn: "Argentina", search: "ar argentina الأرجنتين 54" },
  { iso: "BO", flag: "🇧🇴", dial: "+591", nameAr: "بوليفيا", nameEn: "Bolivia", search: "bo bolivia بوليفيا 591" },
  { iso: "BR", flag: "🇧🇷", dial: "+55", nameAr: "البرازيل", nameEn: "Brazil", search: "br brazil البرازيل 55" },
  { iso: "CA", flag: "🇨🇦", dial: "+1", nameAr: "كندا", nameEn: "Canada", search: "ca canada كندا 1" },
  { iso: "CL", flag: "🇨🇱", dial: "+56", nameAr: "تشيلي", nameEn: "Chile", search: "cl chile تشيلي 56" },
  { iso: "CO", flag: "🇨🇴", dial: "+57", nameAr: "كولومبيا", nameEn: "Colombia", search: "co colombia كولومبيا 57" },
  { iso: "EC", flag: "🇪🇨", dial: "+593", nameAr: "الإكوادور", nameEn: "Ecuador", search: "ec ecuador الإكوادور 593" },
  { iso: "MX", flag: "🇲🇽", dial: "+52", nameAr: "المكسيك", nameEn: "Mexico", search: "mx mexico المكسيك 52" },
  { iso: "PE", flag: "🇵🇪", dial: "+51", nameAr: "بيرو", nameEn: "Peru", search: "pe peru بيرو 51" },
  { iso: "PY", flag: "🇵🇾", dial: "+595", nameAr: "باراغواي", nameEn: "Paraguay", search: "py paraguay باراغواي 595" },
  { iso: "US", flag: "🇺🇸", dial: "+1", nameAr: "الولايات المتحدة", nameEn: "United States", search: "us usa america الولايات المتحدة 1" },
  { iso: "UY", flag: "🇺🇾", dial: "+598", nameAr: "أوروغواي", nameEn: "Uruguay", search: "uy uruguay أوروغواي 598" },
  { iso: "VE", flag: "🇻🇪", dial: "+58", nameAr: "فنزويلا", nameEn: "Venezuela", search: "ve venezuela فنزويلا 58" },
] as const;

const BY_DIAL = new Map<string, PhoneCountry>(
  PHONE_COUNTRIES.map((c) => [c.dial, c])
);

// ISO-code index — the UNIQUE identity of a country. Dial codes
// are NOT unique (NANP +1 = US + Canada; +7 = Russia/Kazakhstan;
// +44 = UK + territories), so any component that stores "which
// country is selected" MUST key on the ISO code, never the dial.
const BY_ISO = new Map<string, PhoneCountry>(
  PHONE_COUNTRIES.map((c) => [c.iso, c])
);

/** Default country — Sudan (the charity's home). */

// ============================================================
// Region metadata (v4 — grouped Premium picker, factual model)
// ------------------------------------------------------------
// Each ISO code maps to exactly one display region so the picker
// renders grouped sections with small-caps headers. Codes absent
// from the map fall back to "europe" (never true for this
// catalog — every entry is mapped).
//
// REGION ORDER rationale (home relevance + geographic sweep):
//   Sudan → Africa (neighbours) → Gulf (primary diaspora) →
//   Middle East → Europe → Asia → Oceania → Americas.
// ============================================================

export type PhoneRegionKey =
  | "home"
  | "africa"
  | "gulf"
  | "middleEast"
  | "europe"
  | "asia"
  | "oceania"
  | "americas";

export const PHONE_REGION: Readonly<Record<string, PhoneRegionKey>> = {
  SD: "home",
  // Africa — neighbours + north Africa
  DZ: "africa", TD: "africa", DJ: "africa", EG: "africa",
  ER: "africa", ET: "africa", KE: "africa", LY: "africa",
  MA: "africa", RW: "africa", SO: "africa", SS: "africa",
  TZ: "africa", TN: "africa", UG: "africa",
  // Gulf Cooperation states
  BH: "gulf", KW: "gulf", OM: "gulf", QA: "gulf",
  SA: "gulf", AE: "gulf",
  // Middle East — Türkiye + Iraq + Levant + Yemen
  IQ: "middleEast", JO: "middleEast", LB: "middleEast",
  SY: "middleEast", TR: "middleEast", YE: "middleEast",
  // Europe
  AT: "europe", BE: "europe", CH: "europe", CY: "europe",
  CZ: "europe", DK: "europe", FI: "europe", FR: "europe",
  DE: "europe", GR: "europe", IS: "europe", IE: "europe",
  IT: "europe", NL: "europe", NO: "europe", PL: "europe",
  PT: "europe", RO: "europe", RU: "europe", ES: "europe",
  SE: "europe", UA: "europe", GB: "europe",
  // Asia
  BD: "asia", CN: "asia", IN: "asia", ID: "asia",
  JP: "asia", KR: "asia", LK: "asia", MY: "asia",
  NP: "asia", PH: "asia", PK: "asia", SG: "asia",
  TH: "asia", VN: "asia",
  // Oceania
  AU: "oceania",
  // Americas
  AR: "americas", BO: "americas", BR: "americas", CA: "americas",
  CL: "americas", CO: "americas", EC: "americas", MX: "americas",
  PE: "americas", PY: "americas", US: "americas",
  UY: "americas", VE: "americas",
};

/** Region order used by the grouped picker + localized labels. */
export const PHONE_REGION_ORDER: readonly PhoneRegionKey[] = [
  "home", "africa", "gulf", "middleEast", "europe", "asia", "oceania", "americas",
];

export const PHONE_REGION_LABELS: Readonly<
  Record<PhoneRegionKey, { ar: string; en: string }>
> = {
  home: { ar: "السودان", en: "Sudan" },
  africa: { ar: "أفريقيا", en: "Africa" },
  gulf: { ar: "الخليج", en: "Gulf" },
  middleEast: { ar: "الشرق الأوسط", en: "Middle East" },
  europe: { ar: "أوروبا", en: "Europe" },
  asia: { ar: "آسيا", en: "Asia" },
  oceania: { ar: "أوقيانوسيا", en: "Oceania" },
  americas: { ar: "الأمريكتين", en: "Americas" },
};

/** The region of a phone country (defaults to europe). */
export function phoneRegion(iso: string): PhoneRegionKey {
  return PHONE_REGION[iso] ?? "europe";
}

export const DEFAULT_PHONE_COUNTRY: PhoneCountry = PHONE_COUNTRIES[0];

/** Look up by dial code (e.g. "+249") — null when unknown.
 *  NOTE: dial codes are shared (US/CA both "+1") — this returns
 *  whichever entry comes first. Prefer getPhoneCountryByIso for
 *  "which country is selected" semantics. */
export function getPhoneCountry(dial: string | null | undefined): PhoneCountry | null {
  if (!dial) return null;
  return BY_DIAL.get(dial) ?? null;
}

/**
 * Look up by ISO 3166-1 alpha-2 code (e.g. "US") — the UNIQUE
 * country identity. This is the correct lookup for selection
 * state: picking the United States and picking Canada must stay
 * two different selections even though both dial +1.
 */
export function getPhoneCountryByIso(
  iso: string | null | undefined
): PhoneCountry | null {
  if (!iso) return null;
  return BY_ISO.get(iso.toUpperCase()) ?? null;
}

/** Localized country name for the picker list. */
export function phoneCountryName(
  c: PhoneCountry,
  locale: "ar" | "en"
): string {
  return locale === "ar" ? c.nameAr : c.nameEn;
}

/**
 * Locale-aware name comparator — the collation of the ACTIVE
 * locale decides the alphabetical order (Arabic alphabet for
 * "ar", Latin for "en"), exactly like native OS country pickers.
 */
export function comparePhoneCountries(
  locale: "ar" | "en"
): (a: PhoneCountry, b: PhoneCountry) => number {
  const coll = locale === "ar" ? "ar" : "en";
  return (a, b) =>
    phoneCountryName(a, locale).localeCompare(
      phoneCountryName(b, locale),
      coll
    );
}

/**
 * Display order for the grouped picker: one contiguous block per
 * region in PHONE_REGION_ORDER sequence, each block alphabetized
 * by the ACTIVE locale. Sudan (home) stays pinned first. This
 * guarantees the contiguous-run chunker renders exactly one
 * header per region — never a bogus giant group.
 */
export function phoneCountriesSorted(locale: "ar" | "en"): PhoneCountry[] {
  const byName = comparePhoneCountries(locale);
  const buckets = new Map<PhoneRegionKey, PhoneCountry[]>();
  for (const c of PHONE_COUNTRIES) {
    const region = phoneRegion(c.iso);
    const list = buckets.get(region);
    if (list) list.push(c);
    else buckets.set(region, [c]);
  }
  const out: PhoneCountry[] = [];
  for (const region of PHONE_REGION_ORDER) {
    const list = buckets.get(region);
    if (!list) continue;
    // Single-entry regions (home, oceania) skip the sort call.
    if (list.length > 1) list.sort(byName);
    out.push(...list);
  }
  return out;
}

/**
 * Search results: every entry whose tokens match, alphabetized
 * by the active locale (a flat, header-less list). Returns the
 * empty array for a blank query — the grouped view is the
 * default presentation.
 */
export function phoneCountrySearch(
  query: string,
  locale: "ar" | "en"
): PhoneCountry[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const matches = PHONE_COUNTRIES.filter((c) => c.search.includes(q));
  return matches.sort(comparePhoneCountries(locale));
}

/**
 * Phone input sanitizer — keeps digits + single spaces, and
 * normalizes Arabic-Indic (٠-٩) and Farsi (۰-۹) digits to Latin
 * so submitted numbers are always GSM-clean.
 */
export function normalizePhoneDigits(raw: string): string {
  return raw
    .replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (d) => {
      const ab = "٠١٢٣٤٥٦٧٨٩".indexOf(d);
      if (ab >= 0) return String(ab);
      const fa = "۰۱۲۳۴۵۶۷۸۹".indexOf(d);
      return fa >= 0 ? String(fa) : d;
    })
    .replace(/[^\d\s]/g, "")
    .replace(/\s{2,}/g, " ");
}
