// ============================================================
// Currencies — shared, client-safe currency catalog
// ------------------------------------------------------------
// Used by the public /donate proof form (premium currency
// picker) and by the admin "إثباتات التبرع" inbox (display).
// Server-side APIs validate the submitted code against this
// exact whitelist, so the two sides can never drift apart.
//
// Design notes (v5 — 70-code catalog, user round 8):
//  - Catalog expanded to exactly 70 ISO 4217 codes: Sudan +
//    neighbours + all of Africa's major currencies + Gulf +
//    Levant + Europe + Asia + the Americas + the major
//    reserve/diaspora currencies (SDG, USD, EUR, CNY …).
//    Whitelist validation, code lookup, and the picker all
//    derive from this array automatically.
//  - `code` (ISO 4217) is the single source of truth persisted
//    in the DonationProof.currency column AND the ONLY thing
//    rendered next to amounts / in the picker trigger
//    (e.g. "SDG", "EUR", "USD"). Codes are language-neutral,
//    bank-statement-accurate, and never mix scripts — the old
//    Arabic glyph symbols (ج.س …) rendered as a "second
//    language" inside Latin/English UI and vice-versa.
//  - `flag` is the emoji sentinel used in the picker UI.
//  - `nameAr`/`nameEn` are used ONLY as search tokens +
//    secondary labels in the picker list — they power the
//    picker's instant filtering, never the primary labels.
//  - ARRAY ORDER = REGION ORDER (home → africa → gulf →
//    middleEast → europe → asia → americas → international).
//    The grouped picker chunks the flat list by contiguous
//    region runs, so entries MUST stay sorted by region; the
//    display layer re-sorts within each region per locale
//    (currenciesSorted).
// ============================================================

export interface CurrencyInfo {
  /** ISO 4217 code — the persisted value AND the displayed code. */
  code: string;
  /** Emoji flag for the picker. */
  flag: string;
  /** Arabic display name (picker list, secondary label). */
  nameAr: string;
  /** English display name (picker list, secondary label). */
  nameEn: string;
}

// The 70 currencies for the donation-proof form, ordered by
// region group: Sudan first (home), then Africa (neighbours +
// major African currencies), the Gulf, the Levant/Iraq, Europe,
// Asia, the Americas, and finally the major reserve/diaspora
// currencies (USD, EUR, GBP, CHF, CNY …).
// Names serve as searchable tokens — display is ISO code only.
export const CURRENCIES: readonly CurrencyInfo[] = [
  // — السودان (home) —
  { code: "SDG", flag: "🇸🇩", nameAr: "جنيه سوداني", nameEn: "Sudanese Pound" },
  // — Africa: neighbours + major African currencies —
  { code: "SSP", flag: "🇸🇸", nameAr: "جنيه جنوب السودان", nameEn: "South Sudanese Pound" },
  { code: "EGP", flag: "🇪🇬", nameAr: "جنيه مصري", nameEn: "Egyptian Pound" },
  { code: "ETB", flag: "🇪🇹", nameAr: "بير إثيوبي", nameEn: "Ethiopian Birr" },
  { code: "ERN", flag: "🇪🇷", nameAr: "ناكفا إريتري", nameEn: "Eritrean Nakfa" },
  { code: "LYD", flag: "🇱🇾", nameAr: "دينار ليبي", nameEn: "Libyan Dinar" },
  { code: "TND", flag: "🇹🇳", nameAr: "دينار تونسي", nameEn: "Tunisian Dinar" },
  { code: "DZD", flag: "🇩🇿", nameAr: "دينار جزائري", nameEn: "Algerian Dinar" },
  { code: "MAD", flag: "🇲🇦", nameAr: "درهم مغربي", nameEn: "Moroccan Dirham" },
  { code: "GHS", flag: "🇬🇭", nameAr: "سيدي غاني", nameEn: "Ghanaian Cedi" },
  { code: "NGN", flag: "🇳🇬", nameAr: "نيرة نيجيرية", nameEn: "Nigerian Naira" },
  { code: "ZAR", flag: "🇿🇦", nameAr: "راند جنوب أفريقي", nameEn: "South African Rand" },
  { code: "KES", flag: "🇰🇪", nameAr: "شلن كيني", nameEn: "Kenyan Shilling" },
  { code: "TZS", flag: "🇹🇿", nameAr: "شلن تنزاني", nameEn: "Tanzanian Shilling" },
  { code: "UGX", flag: "🇺🇬", nameAr: "شلن أوغندي", nameEn: "Ugandan Shilling" },
  { code: "RWF", flag: "🇷🇼", nameAr: "فرنك رواندي", nameEn: "Rwandan Franc" },
  { code: "SOS", flag: "🇸🇴", nameAr: "شلن صومالي", nameEn: "Somali Shilling" },
  { code: "DJF", flag: "🇩🇯", nameAr: "فرنك جيبوتي", nameEn: "Djiboutian Franc" },
  { code: "XOF", flag: "🇸🇳", nameAr: "فرنك غرب أفريقيا", nameEn: "West African CFA Franc" },
  { code: "XAF", flag: "🇨🇲", nameAr: "فرنك وسط أفريقيا", nameEn: "Central African CFA Franc" },
  { code: "ZMW", flag: "🇿🇲", nameAr: "كواشا زامبي", nameEn: "Zambian Kwacha" },
  { code: "MWK", flag: "🇲🇼", nameAr: "كواشا مالاوي", nameEn: "Malawian Kwacha" },
  { code: "GMD", flag: "🇬🇲", nameAr: "دلاسي غامبي", nameEn: "Gambian Dalasi" },
  // — Gulf Cooperation states —
  { code: "SAR", flag: "🇸🇦", nameAr: "ريال سعودي", nameEn: "Saudi Riyal" },
  { code: "AED", flag: "🇦🇪", nameAr: "درهم إماراتي", nameEn: "UAE Dirham" },
  { code: "QAR", flag: "🇶🇦", nameAr: "ريال قطري", nameEn: "Qatari Riyal" },
  { code: "KWD", flag: "🇰🇼", nameAr: "دينار كويتي", nameEn: "Kuwaiti Dinar" },
  { code: "BHD", flag: "🇧🇭", nameAr: "دينار بحريني", nameEn: "Bahraini Dinar" },
  { code: "OMR", flag: "🇴🇲", nameAr: "ريال عماني", nameEn: "Omani Rial" },
  // — Levant, Iraq & Türkiye —
  { code: "JOD", flag: "🇯🇴", nameAr: "دينار أردني", nameEn: "Jordanian Dinar" },
  { code: "IQD", flag: "🇮🇶", nameAr: "دينار عراقي", nameEn: "Iraqi Dinar" },
  { code: "SYP", flag: "🇸🇾", nameAr: "ليرة سورية", nameEn: "Syrian Pound" },
  { code: "YER", flag: "🇾🇪", nameAr: "ريال يمني", nameEn: "Yemeni Riyal" },
  { code: "TRY", flag: "🇹🇷", nameAr: "ليرة تركية", nameEn: "Turkish Lira" },
  // — Europe —
  { code: "SEK", flag: "🇸🇪", nameAr: "كرونة سويدية", nameEn: "Swedish Krona" },
  { code: "NOK", flag: "🇳🇴", nameAr: "كرونة نرويجية", nameEn: "Norwegian Krone" },
  { code: "DKK", flag: "🇩🇰", nameAr: "كرونة دنماركية", nameEn: "Danish Krone" },
  { code: "ISK", flag: "🇮🇸", nameAr: "كرونة آيسلندية", nameEn: "Icelandic Króna" },
  { code: "HUF", flag: "🇭🇺", nameAr: "فورنت مجري", nameEn: "Hungarian Forint" },
  { code: "CZK", flag: "🇨🇿", nameAr: "كورونا تشيكية", nameEn: "Czech Koruna" },
  { code: "RON", flag: "🇷🇴", nameAr: "ليو روماني", nameEn: "Romanian Leu" },
  { code: "BGN", flag: "🇧🇬", nameAr: "ليف بلغاري", nameEn: "Bulgarian Lev" },
  { code: "RSD", flag: "🇷🇸", nameAr: "دينار صربي", nameEn: "Serbian Dinar" },
  { code: "UAH", flag: "🇺🇦", nameAr: "هريفنيا أوكرانية", nameEn: "Ukrainian Hryvnia" },
  // — Asia —
  { code: "THB", flag: "🇹🇭", nameAr: "بات تايلاندي", nameEn: "Thai Baht" },
  { code: "IDR", flag: "🇮🇩", nameAr: "روبية إندونيسية", nameEn: "Indonesian Rupiah" },
  { code: "PHP", flag: "🇵🇭", nameAr: "بيزو فلبيني", nameEn: "Philippine Peso" },
  { code: "VND", flag: "🇻🇳", nameAr: "دونغ فيتنامي", nameEn: "Vietnamese Dong" },
  { code: "SGD", flag: "🇸🇬", nameAr: "دولار سنغافوري", nameEn: "Singapore Dollar" },
  { code: "HKD", flag: "🇭🇰", nameAr: "دولار هونغ كونغ", nameEn: "Hong Kong Dollar" },
  { code: "BDT", flag: "🇧🇩", nameAr: "تاكا بنغلاديشية", nameEn: "Bangladeshi Taka" },
  // — Americas —
  { code: "BRL", flag: "🇧🇷", nameAr: "ريال برازيلي", nameEn: "Brazilian Real" },
  { code: "MXN", flag: "🇲🇽", nameAr: "بيزو مكسيكي", nameEn: "Mexican Peso" },
  { code: "ARS", flag: "🇦🇷", nameAr: "بيزو أرجنتيني", nameEn: "Argentine Peso" },
  { code: "CLP", flag: "🇨🇱", nameAr: "بيزو تشيلي", nameEn: "Chilean Peso" },
  { code: "COP", flag: "🇨🇴", nameAr: "بيزو كولومبي", nameEn: "Colombian Peso" },
  { code: "PEN", flag: "🇵🇪", nameAr: "سول بيروفي", nameEn: "Peruvian Sol" },
  // — Major reserve / diaspora currencies (international) —
  { code: "USD", flag: "🇺🇸", nameAr: "دولار أمريكي", nameEn: "US Dollar" },
  { code: "EUR", flag: "🇪🇺", nameAr: "يورو", nameEn: "Euro" },
  { code: "GBP", flag: "🇬🇧", nameAr: "جنيه إسترليني", nameEn: "British Pound" },
  { code: "CHF", flag: "🇨🇭", nameAr: "فرنك سويسري", nameEn: "Swiss Franc" },
  { code: "CAD", flag: "🇨🇦", nameAr: "دولار كندي", nameEn: "Canadian Dollar" },
  { code: "AUD", flag: "🇦🇺", nameAr: "دولار أسترالي", nameEn: "Australian Dollar" },
  { code: "NZD", flag: "🇳🇿", nameAr: "دولار نيوزيلندي", nameEn: "New Zealand Dollar" },
  { code: "CNY", flag: "🇨🇳", nameAr: "يوان صيني", nameEn: "Chinese Yuan" },
  { code: "JPY", flag: "🇯🇵", nameAr: "ين ياباني", nameEn: "Japanese Yen" },
  { code: "KRW", flag: "🇰🇷", nameAr: "وون كوري", nameEn: "South Korean Won" },
  { code: "INR", flag: "🇮🇳", nameAr: "روبية هندية", nameEn: "Indian Rupee" },
  { code: "PKR", flag: "🇵🇰", nameAr: "روبية باكستانية", nameEn: "Pakistani Rupee" },
  { code: "MYR", flag: "🇲🇾", nameAr: "رينغيت ماليزي", nameEn: "Malaysian Ringgit" },
] as const;

const BY_CODE = new Map<string, CurrencyInfo>(
  CURRENCIES.map((c) => [c.code, c])
);

/** Whitelist accepted by the public proof API (server reuse). */
export const CURRENCY_CODES: readonly string[] = CURRENCIES.map(
  (c) => c.code
);

/** Look up a currency by ISO code — null for unknown/legacy null. */
export function getCurrency(code: string | null | undefined): CurrencyInfo | null {
  if (!code) return null;
  return BY_CODE.get(code.toUpperCase()) ?? null;
}

// ============================================================
// Region metadata (v5 — grouped Premium picker, 70 codes)
// ------------------------------------------------------------
// Additive: entries above stay untouched; this map assigns each
// ISO code to a display region so the picker can render grouped
// sections ("السودان", "أفريقيا", "الخليج", "المشرق", "أوروبا",
// "آسيا", "الأمريكتين", "عملات دولية") with small-caps headers.
// Codes absent from the map fall back to "international".
// IMPORTANT: the CURRENCIES array order must match
// CURRENCY_REGION_ORDER (the grouped picker chunks the flat list
// by contiguous region runs).
// ============================================================

export type RegionKey =
  | "home"
  | "africa"
  | "gulf"
  | "middleEast"
  | "europe"
  | "asia"
  | "americas"
  | "international";

export const CURRENCY_REGION: Readonly<Record<string, RegionKey>> = {
  SDG: "home",
  // Africa — neighbours + major African currencies
  SSP: "africa", EGP: "africa", ETB: "africa", ERN: "africa",
  LYD: "africa", TND: "africa", DZD: "africa", MAD: "africa",
  GHS: "africa", NGN: "africa", ZAR: "africa", KES: "africa",
  TZS: "africa", UGX: "africa", RWF: "africa", SOS: "africa",
  DJF: "africa", XOF: "africa", XAF: "africa", ZMW: "africa",
  MWK: "africa", GMD: "africa",
  // Gulf
  SAR: "gulf", AED: "gulf", QAR: "gulf", KWD: "gulf",
  BHD: "gulf", OMR: "gulf",
  // Middle East — Levant + Iraq + Yemen + Türkiye
  JOD: "middleEast", IQD: "middleEast", SYP: "middleEast", YER: "middleEast", TRY: "middleEast",
  // Europe
  SEK: "europe", NOK: "europe", DKK: "europe", ISK: "europe",
  HUF: "europe", CZK: "europe", RON: "europe",
  BGN: "europe", RSD: "europe", UAH: "europe",
  // Asia
  THB: "asia", IDR: "asia", PHP: "asia", VND: "asia", SGD: "asia",
  HKD: "asia", BDT: "asia",
  // Americas
  BRL: "americas", MXN: "americas", ARS: "americas", CLP: "americas",
  COP: "americas", PEN: "americas",
  // World reserve / diaspora currencies
  USD: "international", EUR: "international", GBP: "international",
  CHF: "international", CAD: "international", AUD: "international",
  NZD: "international", CNY: "international", JPY: "international",
  KRW: "international", INR: "international", PKR: "international",
  MYR: "international",
};

/** Region order used by the grouped picker + localized labels. */
export const CURRENCY_REGION_ORDER: readonly RegionKey[] = [
  "home", "africa", "gulf", "middleEast", "europe", "asia", "americas", "international",
];

export const REGION_LABELS: Readonly<
  Record<RegionKey, { ar: string; en: string }>
> = {
  home: { ar: "السودان", en: "Sudan" },
  africa: { ar: "أفريقيا", en: "Africa" },
  gulf: { ar: "الخليج", en: "Gulf" },
  middleEast: { ar: "الشرق الأوسط", en: "Middle East" },
  europe: { ar: "أوروبا", en: "Europe" },
  asia: { ar: "آسيا", en: "Asia" },
  americas: { ar: "الأمريكتين", en: "Americas" },
  international: { ar: "عملات دولية", en: "International" },
};

/** The region of a currency code (defaults to international). */
export function currencyRegion(code: string): RegionKey {
  return CURRENCY_REGION[code] ?? "international";
}

// ============================================================
// Locale-aware display ordering (user round 9 — same factual
// ordering contract as the phone picker)
// ------------------------------------------------------------
// The grouped picker chunks the flat list by CONTIGUOUS region
// runs; phoneCountriesSorted-style helpers keep the display
// order locale-correct: one contiguous block per region, each
// block alphabetized by the ACTIVE locale (Arabic collation for
// "ar", Latin for "en"). Search results are flat + alphabetized.
// ============================================================

/** Localized currency name for ordering. */
function currencyName(c: CurrencyInfo, locale: "ar" | "en"): string {
  return locale === "ar" ? c.nameAr : c.nameEn;
}

/** Locale-aware name comparator (collation of the active locale). */
export function compareCurrencies(
  locale: "ar" | "en"
): (a: CurrencyInfo, b: CurrencyInfo) => number {
  const coll = locale === "ar" ? "ar" : "en";
  return (a, b) =>
    currencyName(a, locale).localeCompare(currencyName(b, locale), coll);
}

/** Search haystack per currency — code + both localized names. */
function currencyTokens(c: CurrencyInfo): string {
  return `${c.code} ${c.nameAr} ${c.nameEn}`.toLowerCase();
}

/**
 * Display order for the grouped picker: one contiguous block per
 * region in CURRENCY_REGION_ORDER sequence, each block
 * alphabetized by the active locale (SDG stays pinned first).
 */
export function currenciesSorted(locale: "ar" | "en"): CurrencyInfo[] {
  const byName = compareCurrencies(locale);
  const buckets = new Map<RegionKey, CurrencyInfo[]>();
  for (const c of CURRENCIES) {
    const region = currencyRegion(c.code);
    const list = buckets.get(region);
    if (list) list.push(c);
    else buckets.set(region, [c]);
  }
  const out: CurrencyInfo[] = [];
  for (const region of CURRENCY_REGION_ORDER) {
    const list = buckets.get(region);
    if (!list) continue;
    if (list.length > 1) list.sort(byName);
    out.push(...list);
  }
  return out;
}

/**
 * Search results: every entry matching the query tokens,
 * alphabetized by the active locale (flat, header-less list).
 */
export function currencySearch(
  query: string,
  locale: "ar" | "en"
): CurrencyInfo[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return CURRENCIES.filter((c) => currencyTokens(c).includes(q)).sort(
    compareCurrencies(locale)
  );
}


/**
 * Render "9000" + "SDG" → "9000 SDG" (amount kept as the raw
 * string the donor typed — no numeric coercion, no reformatting).
 * The ISO code is shown instead of a local glyph symbol so the
 * value stays language-neutral in BOTH locales. Unknown/legacy
 * currencies render the plain amount.
 */
export function formatAmountWithCurrency(
  amount: string | null | undefined,
  code: string | null | undefined
): string {
  const value = (amount || "").trim();
  if (!value) return "";
  const c = getCurrency(code);
  return c ? `${value} ${c.code}` : value;
}

/** True when the donor typed a valid-looking amount. */
export function isValidAmountInput(raw: string): boolean {
  // Digits (Latin + Arabic-Indic), separators, and a single
  // optional decimal point/comma — everything else is noise.
  return /^[\d\u0660-\u0669\u06F0-\u06F9.,\s]*$/.test(raw);
}
