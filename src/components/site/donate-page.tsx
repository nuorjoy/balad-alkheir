"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Utensils,
  Briefcase,
  Cross,
  Landmark,
  Wallet,
  CreditCard,
  HandHeart,
  Globe,
  ShieldCheck,
  Copy,
  Check,
  Loader2,
  X,
  FileCheck2,
  ChevronLeft,
  ChevronRight,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Upload,
  Phone,
  Smartphone,
  Send,
  Clock,
  PhoneCall,
  Hash,
  Search,
  AlertCircle,
  type LucideIcon,
} from "lucide-react";
import { useLanguage } from "@/components/providers/language-provider";
import { useSiteSection } from "@/components/providers/site-sections-provider";
import { getCurrency, isValidAmountInput } from "@/lib/currencies";
import {
  DEFAULT_PHONE_COUNTRY,
  getPhoneCountryByIso,
  normalizePhoneDigits,
} from "@/lib/phone-countries";
import { Navbar } from "./navbar";
import { MobileMenu } from "./mobile-menu";
import { Footer } from "./footer";
import { BackToTop } from "./back-to-top";
import { PhoneCountrySelect } from "./phone-country-select";
import { CurrencySelect } from "./currency-select";
import { PayPalIcon, StripeIcon } from "./icons";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

// ============================================================
// DonatePage — the donations experience as a REAL, navigable
// page (replaces the old full-screen popup). Bilingual, fully
// responsive, admin-editable copy (Section slug "donate"), live
// accounts from /api/donations, and a centered "send donation
// proof" CTA that opens a premium submission form.
// ============================================================

interface DonationAccount {
  id: string;
  type: "BANK" | "WALLET" | "ONLINE";
  bankName: string | null;
  bankNameEn: string | null;
  walletName: string | null;
  walletNameEn: string | null;
  accountName: string;
  accountNameEn: string | null;
  accountNumber: string | null;
  iban: string | null;
  phoneNumber: string | null;
  onlineProvider: string | null;
  onlineUrl: string | null;
  iconColor: string | null;
  logo: string | null;
}

// Source-file cap (BEFORE compression). Real phone photos run
// 3-8MB; anything above 15MB is rejected outright. Everything
// below is compressed in the browser before upload (see
// compressProofImage) so the actual network payload is bounded
// at ~600KB no matter what the donor picks.
const MAX_PROOF_IMAGE_BYTES = 15 * 1024 * 1024;
// Mirrors the server pipeline exactly: the API re-encodes every
// proof image via sharp to width<=1600 JPEG q80 — so compressing
// to the same geometry client-side loses NOTHING in the final
// stored image while shrinking the upload 8-12x.
const PROOF_IMAGE_MAX_WIDTH = 1600;
// Adaptive ladder: start at 0.85; if the result still exceeds the
// payload budget, step the quality down, then finally downscale.
// Guarantees a bounded upload even for worst-case (incompressible)
// images — the #1 defense against slow-network submission freezes.
const PROOF_IMAGE_QUALITY_LADDER = [0.85, 0.7, 0.55];
const PROOF_IMAGE_TARGET_BYTES = 600 * 1024; // binary budget
// Submit timeout, payload-aware: never abort an upload that is
// merely SLOW — only one that is truly stalled. Floor bandwidth
// of 12.5KB/s covers 2G-era uplinks; 30s floor, 120s hard cap.
const SUBMIT_TIMEOUT_FLOOR_MS = 30_000;
const SUBMIT_TIMEOUT_CAP_MS = 120_000;
const SUBMIT_TIMEOUT_MIN_BPS = 12_500;
// Compression ceiling — never let the donor wait more than 10s on
// the in-browser re-encode. If the canvas pipeline can't finish in
// time (pathological image, very high resolution, CMYK JPEG), we
// abort the compression and upload the RAW file — the server still
// validates caps and re-encodes via sharp, so the stored image is
// bounded and the donor is never trapped in a frozen spinner.
const COMPRESSION_TIMEOUT_MS = 10_000;

/** Either an ImageBitmap (preferred — async, off-main-thread
 *  decode on most modern browsers) or an HTMLImageElement (the
 *  fallback for older Safari and any browser where the bitmap
 *  decode rejects on exotic codecs). Both expose width/height
 *  and are accepted by ctx.drawImage. */
type DrawableImageSource = ImageBitmap | HTMLImageElement;

/** Yield to the UI thread so the browser can paint the spinner
 *  and respond to user input between heavy canvas iterations. */
const yieldToUI = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0));

/** Read a File as a base64 data URL — the raw fallback when the
 *  in-browser compression fails or times out. The server still
 *  validates size + magic bytes and re-encodes via sharp. */
function readRawDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("read-failed"));
    reader.readAsDataURL(file);
  });
}

/**
 * Compress a donor-picked image IN THE BROWSER before upload.
 *
 * WHY (root-cause fix for the reported "page freezes and refuses
 * to send"): a 3.5MB phone photo becomes a 4.7MB base64 JSON body —
 * on a typical mobile uplink (~200kbps) that upload needs ~3
 * minutes while the submit timeout was 30s, so the submission can
 * NEVER complete: the donor sees an endless spinner (the dialog
 * also locks page scroll → "the page froze") followed by a timeout
 * failure ("refuses to send"), and retries then trip the 3/min
 * rate limit. Compressing first — exactly like WhatsApp / banking
 * apps — turns the payload into a few hundred KB, which finishes
 * in seconds even on slow 3G.
 *
 * Geometry mirrors the SERVER pipeline (width capped at 1600,
 * re-encoded to JPEG): the stored image is byte-for-byte the same
 * quality as before, so this is purely a transport optimization.
 * An adaptive quality ladder keeps even pathological images inside
 * the payload budget.
 *
 * DECODE (v15 — freeze fix): uses createImageBitmap (async, off-
 * main-thread on most browsers) for the fastest decode path, and
 * falls back to <Image> + object URL for older Safari. A yield
 * between ladder iterations lets the browser paint the visible
 * "compressing…" spinner and stay responsive on slow phones — no
 * more multi-second dead freeze during canvas work.
 *
 * Failure-safe: if the browser can't decode/canvas the file (very
 * old device, CMYK JPEG, exotic codec), we fall back to the
 * original raw data-URL — the donor is never blocked, and the
 * server still validates caps. The caller also wraps the whole
 * pipeline in a 10s Promise.race timeout so a pathological image
 * can never trap the donor in a frozen spinner (see COMPRESSION_
 * TIMEOUT_MS above).
 */
async function compressProofImage(file: File): Promise<string> {
  // Decode the picked image. Prefer createImageBitmap (async,
  // off-main-thread decode on most modern browsers, no <Image>
  // URL hop). Fall back to <Image> + object URL for older Safari
  // and any browser where the bitmap decode rejects (CMYK JPEG,
  // exotic codecs).
  let source: DrawableImageSource | null = null;
  let bitmap: ImageBitmap | null = null;
  let objectUrl: string | null = null;

  if (typeof createImageBitmap === "function") {
    try {
      bitmap = await createImageBitmap(file);
      source = bitmap;
    } catch {
      // Fall through to the <Image> path below.
      bitmap = null;
    }
  }
  if (!source) {
    objectUrl = URL.createObjectURL(file);
    try {
      source = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new window.Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("decode-failed"));
        el.src = objectUrl as string;
      });
    } catch {
      // Both decode paths failed — fall through to the raw read
      // at the end. Never block the donor.
      source = null;
    }
  }

  let best: string | null = null;
  if (source) {
    // Local non-null binding so TypeScript narrows the union
    // through the closures in the draw() helper below.
    const src = source;
    const naturalW =
      ("naturalWidth" in src ? src.naturalWidth : src.width) || 1;
    const naturalH =
      ("naturalHeight" in src ? src.naturalHeight : src.height) || 1;

    const draw = (width: number, quality: number): string | null => {
      // Same rule as the server's sharp resize: cap WIDTH, never
      // enlarge.
      const scale = Math.min(1, width / naturalW);
      const w = Math.max(1, Math.round(naturalW * scale));
      const h = Math.max(1, Math.round(naturalH * scale));

      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      // Flatten alpha onto white — JPEG has no transparency, and
      // receipts/transfer screenshots are white-background anyway.
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, h);
      // Modern browsers apply EXIF orientation when drawing (the
      // server's sharp .rotate() handles it too — consistent).
      ctx.drawImage(src, 0, 0, w, h);
      return canvas.toDataURL("image/jpeg", quality);
    };

    try {
      // Adaptive ladder: quality steps first, then a final
      // downscale. A yield between iterations lets the browser
      // paint the "compressing…" spinner and respond to user
      // input — never a 2-3s dead freeze on a phone photo.
      for (const quality of PROOF_IMAGE_QUALITY_LADDER) {
        const out = draw(PROOF_IMAGE_MAX_WIDTH, quality);
        if (!out) break;
        best = out;
        if (dataUrlBytes(out) <= PROOF_IMAGE_TARGET_BYTES) break;
        await yieldToUI();
      }
      if (best && dataUrlBytes(best) > PROOF_IMAGE_TARGET_BYTES) {
        // Still over budget (pathological noise-like image): final
        // downscale to 1200px + lowest quality tier. Yield once
        // more so the user sees the spinner stay alive.
        await yieldToUI();
        const downscaled = draw(
          1200,
          PROOF_IMAGE_QUALITY_LADDER[PROOF_IMAGE_QUALITY_LADDER.length - 1]
        );
        if (downscaled && dataUrlBytes(downscaled) < dataUrlBytes(best)) {
          best = downscaled;
        }
      }
    } catch {
      // Decode/canvas threw mid-flight — fall through to the raw
      // read below. Never block the donor.
      best = null;
    }
  }

  // Release decode resources ASAP — ImageBitmap holds a substantial
  // GPU/memory footprint on a phone until close().
  if (bitmap && typeof bitmap.close === "function") {
    try {
      bitmap.close();
    } catch {
      /* ignore — already closed */
    }
  }
  if (objectUrl) URL.revokeObjectURL(objectUrl);

  // Keep whichever is smaller (tiny sources may not compress).
  const rawEstimate = Math.ceil((file.size * 4) / 3); // base64 size
  if (best && best.length > 0 && best.length < rawEstimate) {
    return best;
  }

  // Fallback: original bytes as a data-URL (pre-compression path).
  return readRawDataUrl(file);
}

/** Approximate decoded binary size of a data-URL string. */
function dataUrlBytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(",");
  if (comma < 0) return 0;
  const b64 = dataUrl.length - comma - 1;
  // base64 → bytes, accounting for padding.
  return Math.floor((b64 * 3) / 4);
}

export function DonatePage() {
  const { t, locale } = useLanguage();
  const isAr = locale === "ar";
  const sec = useSiteSection("donate");
  const [accounts, setAccounts] = useState<DonationAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [proofOpen, setProofOpen] = useState(false);

  const d = {
    ...t.donate,
    ...(sec
      ? {
          title: sec.fields.title || t.donate.title,
          tag: sec.fields.tag || t.donate.tag,
          heading: sec.fields.heading || t.donate.heading,
          description: sec.fields.description || t.donate.description,
          transparency: sec.fields.transparency || t.donate.transparency,
          waysTag: sec.fields.waysTag || t.donate.waysTag,
          waysTitle: sec.fields.waysTitle || t.donate.waysTitle,
          waysSubtitle: sec.fields.waysSubtitle || t.donate.waysSubtitle,
          foodSecurity: {
            title: sec.fields.foodSecurityTitle || t.donate.foodSecurity.title,
            desc: sec.fields.foodSecurityDesc || t.donate.foodSecurity.desc,
          },
          economicEmpowerment: {
            title:
              sec.fields.economicEmpowermentTitle ||
              t.donate.economicEmpowerment.title,
            desc:
              sec.fields.economicEmpowermentDesc ||
              t.donate.economicEmpowerment.desc,
          },
          emergencyResponse: {
            title:
              sec.fields.emergencyResponseTitle ||
              t.donate.emergencyResponse.title,
            desc:
              sec.fields.emergencyResponseDesc ||
              t.donate.emergencyResponse.desc,
          },
        }
      : {}),
  };
  const p = t.donate.proof;

  // Fetch the live donation accounts on mount
  useEffect(() => {
    let active = true;
    fetch("/api/donations", { cache: "no-store" })
      .then((r) => r.json())
      .then((data: { items?: DonationAccount[] }) => {
        if (!active) return;
        if (data.items && data.items.length > 0) {
          setAccounts(data.items);
        }
      })
      .catch(() => {
        /* keep empty — the empty-state shows below */
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const bankAccounts = accounts.filter((a) => a.type === "BANK");
  const walletAccounts = accounts.filter((a) => a.type === "WALLET");
  const onlineAccounts = accounts.filter((a) => a.type === "ONLINE");

  const handleCopy = async (text: string, key: string) => {
    const cleanText = text.replace(/\s+/g, "");
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(cleanText);
      } else {
        const textArea = document.createElement("textarea");
        textArea.value = cleanText;
        textArea.style.position = "fixed";
        textArea.style.opacity = "0";
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        document.execCommand("copy");
        document.body.removeChild(textArea);
      }
      setCopiedKey(key);
      toast.success(t.common.copied);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      toast.error(t.common.copyFailed);
    }
  };

  const BackIcon = isAr ? ArrowRight : ArrowLeft;
  const ChevronIcon = isAr ? ChevronLeft : ChevronRight;

  return (
    <>
      <Navbar />
      <MobileMenu />

      <div className="min-h-screen flex flex-col pt-16 md:pt-20">
        <main className="flex-1">
          {/* ============================================================
              HERO — compact gradient header (consistent with the
              gallery / blog pages)
              ============================================================ */}
          <section className="relative overflow-hidden">
            <div
              className="absolute inset-0"
              style={{
                background:
                  "linear-gradient(135deg, #0A2A24 0%, #0F3D34 50%, #155448 100%)",
              }}
            />
            <div className="absolute inset-0 pattern-grid-dark opacity-30 pointer-events-none" />
            <div className="absolute -top-20 -right-20 w-96 h-96 bg-gold-400 rounded-full shape-blob opacity-20 pointer-events-none" />
            <div className="absolute -bottom-20 -left-20 w-80 h-80 bg-brand-400 rounded-full shape-blob opacity-25 pointer-events-none" />

            <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 md:py-16">
              {/* Breadcrumb */}
              <nav
                aria-label="breadcrumb"
                className="flex items-center gap-2 text-xs md:text-sm text-white/80 mb-6 flex-wrap"
              >
                <Link
                  href="/"
                  className="hover:text-gold-300 transition inline-flex items-center gap-1.5"
                >
                  <BackIcon className="h-3.5 w-3.5" />
                  {t.common.backToHome}
                </Link>
                <ChevronIcon className="h-3.5 w-3.5 opacity-60" />
                <span className="text-gold-300 font-semibold">{d.title}</span>
              </nav>

              <div className="flex items-center gap-4 mb-4">
                <div className="w-14 h-14 md:w-16 md:h-16 bg-gradient-to-br from-gold-400 to-gold-500 rounded-2xl flex items-center justify-center text-white shadow-glow flex-shrink-0">
                  <HandHeart className="h-7 w-7 md:h-8 md:w-8" />
                </div>
                <div>
                  <span className="inline-block text-xs font-bold text-gold-300 bg-gold-400/10 px-3 py-1 rounded-full mb-2">
                    {d.tag}
                  </span>
                  <h1 className="font-display font-bold text-3xl md:text-4xl lg:text-5xl text-white leading-tight">
                    {d.heading}
                  </h1>
                </div>
              </div>
              <p className="text-white/70 text-base md:text-lg leading-relaxed max-w-2xl">
                {d.description}
              </p>
            </div>
          </section>

          {/* Impact cards */}
          <section className="py-12 md:py-16 bg-cream">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="grid md:grid-cols-3 gap-6">
                <ImpactCard
                  icon={<Utensils className="h-8 w-8" />}
                  iconBg="bg-brand-50 text-brand-500"
                  title={d.foodSecurity.title}
                  desc={d.foodSecurity.desc}
                />
                <ImpactCard
                  icon={<Briefcase className="h-8 w-8" />}
                  iconBg="bg-gold-100 text-gold-500"
                  title={d.economicEmpowerment.title}
                  desc={d.economicEmpowerment.desc}
                />
                <ImpactCard
                  icon={<Cross className="h-8 w-8" />}
                  iconBg="bg-coral-400/20 text-coral-500"
                  title={d.emergencyResponse.title}
                  desc={d.emergencyResponse.desc}
                />
              </div>
            </div>
          </section>

          {/* Ways to donate */}
          <section className="py-12 md:py-16 relative overflow-hidden">
            <div className="absolute top-0 inset-inline-end-0 w-80 h-80 bg-brand-100 rounded-full shape-blob opacity-20 pointer-events-none" />
            <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 relative">
              <div className="text-center max-w-2xl mx-auto mb-12">
                <span className="section-tag">
                  <CreditCard className="h-4 w-4" /> {d.waysTag}
                </span>
                <h2 className="font-display font-bold text-3xl md:text-4xl text-ink mb-4">
                  {d.waysTitle}
                </h2>
                <p className="text-ink-soft">{d.waysSubtitle}</p>
              </div>

              {loading ? (
                <MethodsSkeleton />
              ) : accounts.length === 0 ? (
                <MethodsEmpty />
              ) : (
                <PremiumMethodsCard
                  bankAccounts={bankAccounts}
                  walletAccounts={walletAccounts}
                  onlineAccounts={onlineAccounts}
                  copiedKey={copiedKey}
                  handleCopy={handleCopy}
                  isAr={isAr}
                />
              )}
            </div>
          </section>

          {/* ============================================================
              DONATION PROOF — centered CTA (the requested feature)
              ============================================================ */}
          <section className="py-12 md:py-16 bg-gradient-to-b from-cream to-white">
            <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
              <span className="section-tag">
                <FileCheck2 className="h-4 w-4" /> {p.tag}
              </span>
              <h2 className="font-display font-bold text-2xl md:text-3xl text-ink mt-4 mb-3">
                {p.heading}
              </h2>
              <p className="text-ink-soft text-sm md:text-base leading-relaxed mb-8 max-w-xl mx-auto">
                {p.description}
              </p>

              {/* THE centered button */}
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => setProofOpen(true)}
                  className="btn-gold !px-8 !py-4 !text-base inline-flex items-center gap-2.5 shadow-lg hover:shadow-xl transition-all hover:-translate-y-0.5"
                >
                  <BadgeCheck className="h-5 w-5" />
                  {p.button}
                </button>
              </div>
            </div>
          </section>

          {/* ============================================================
              PREMIUM TRACK BAR (round 22) — positioned BELOW the
              donation proof CTA. The user explicitly requested "اجعل
              تتبع الحالة تحت إرسال إثبات التبرع بطريقة احترافية"
              (make the status tracking BELOW the donation proof
              submission, professionally). A returning donor who
              already has a tracking code naturally scrolls past the
              proof submission CTA to find the tracker — this is the
              logical reading order: learn how to donate → submit a
              proof → track its status. A subtle gradient hair-line
              divider precedes the card so it reads as its own
              premium section.
              ============================================================ */}
          <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
            <div
              aria-hidden
              className="h-px bg-gradient-to-r from-transparent via-gold-200/70 to-transparent my-2"
            />
          </div>
          <TrackBar />

          {/* Transparency note */}
          <section className="pb-12 md:pb-16">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="text-center bg-brand-50 rounded-2xl p-6 md:p-8">
                <p className="text-ink-soft text-sm md:text-base flex items-center justify-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-brand-500 flex-shrink-0" />
                  {d.transparency}
                </p>
              </div>
            </div>
          </section>
        </main>

        <Footer />
      </div>

      <BackToTop />

      {/* Proof submission modal */}
      {proofOpen && (
        <ProofDialog
          accounts={accounts}
          isAr={isAr}
          onClose={() => setProofOpen(false)}
        />
      )}
    </>
  );
}

// ============================================================
// PremiumMethodsCard — Task 26 / Job A
// ------------------------------------------------------------
// Unified premium card housing ALL donation methods behind a
// tabbed interface (Banks / Wallets / Online). Replaces the old
// two-column layout (banks-left, wallets+online-right) with a
// single cohesive surface — donors navigate between methods
// without losing context.
//
// Design tokens:
//   • Brand-emerald (banks) / gold (wallets) / coral (online) —
//     each tab carries its own accent but the card chrome stays
//     consistent (white surface, soft border, premium shadow).
//   • Per-tab icons (Landmark / Wallet / Globe) tinted by the
//     accent; the active tab chip + an underline rail share the
//     same accent so the eye instantly knows which surface it's
//     on.
//   • Each tab carries a small counter (e.g. "بنوك · 3") so the
//     donor knows up-front how many options live behind the tab.
//
// Accessibility (WAI-ARIA tabs):
//   • role="tablist" / role="tab" / aria-selected / aria-controls
//   • Keyboard: ArrowLeft / ArrowRight moves focus between tabs,
//     Home / End jumps to first / last, Tab leaves the widget
//     onto the panel content (the active panel is in the tab
//     order via tabIndex=0 + role="tabpanel").
//   • RTL-aware: ArrowLeft/right are flipped visually but the
//     key handler stays symmetric — Left always means "visual
//     left" so a single handler covers both locales.
// ============================================================
type MethodTab = "banks" | "wallets" | "online";

interface MethodTabMeta {
  key: MethodTab;
  label: string;
  count: number;
  Icon: LucideIcon;
  activeBg: string;
  activeBorder: string;
  railBg: string;
}

function PremiumMethodsCard({
  bankAccounts,
  walletAccounts,
  onlineAccounts,
  copiedKey,
  handleCopy,
  isAr,
}: {
  bankAccounts: DonationAccount[];
  walletAccounts: DonationAccount[];
  onlineAccounts: DonationAccount[];
  copiedKey: string | null;
  handleCopy: (text: string, key: string) => void;
  isAr: boolean;
}) {
  // Pull the dictionary directly from the language context so the
  // component re-renders cleanly on locale switch (the merge in the
  // parent DonatePage widens some keys to `string`, which would
  // break the literal-type-safe param type — so we sidestep the
  // merge entirely here and read the raw dictionary instead).
  const { t } = useLanguage();
  const d = t.donate;
  // Default tab — Banks if present, else Wallets, else Online
  // (spec). The default is computed ONCE from the initial data
  // (we don't recompute when accounts change because the donor
  // has already started interacting; the data is fetched once on
  // mount, so this is fine).
  const [activeTab, setActiveTab] = useState<MethodTab>(
    bankAccounts.length > 0
      ? "banks"
      : walletAccounts.length > 0
        ? "wallets"
        : "online"
  );

  const tabs: MethodTabMeta[] = (
    [
      {
        key: "banks" as const,
        label: d.methodsTabBanks,
        count: bankAccounts.length,
        Icon: Landmark,
        activeBg: "bg-gradient-to-br from-brand-500 to-brand-700 text-white",
        activeBorder: "border-brand-500",
        railBg: "bg-brand-500",
      },
      {
        key: "wallets" as const,
        label: d.methodsTabWallets,
        count: walletAccounts.length,
        Icon: Wallet,
        activeBg: "bg-gradient-to-br from-gold-400 to-gold-500 text-white",
        activeBorder: "border-gold-500",
        railBg: "bg-gold-500",
      },
      {
        key: "online" as const,
        label: d.methodsTabOnline,
        count: onlineAccounts.length,
        Icon: Globe,
        activeBg: "bg-gradient-to-br from-coral-400 to-coral-500 text-white",
        activeBorder: "border-coral-500",
        railBg: "bg-coral-500",
      },
    ] satisfies MethodTabMeta[]
  ).filter((tab) => tab.count > 0);

  const tablistRef = useRef<HTMLDivElement>(null);

  // Keyboard navigation for the tablist (WAI-ARIA pattern):
  // Arrow keys move focus between adjacent tabs, Home/End jump to
  // the first/last tab. We focus the tab button directly so a
  // single Tab keystroke then enters the panel below.
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const idx = tabs.findIndex((tab) => tab.key === activeTab);
    if (idx < 0) return;
    let next = idx;
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      // RTL: ArrowLeft visually means "next" → flip the direction.
      const dir = isAr ? -1 : 1;
      // Without e.preventDefault, ArrowRight/Left also scroll the
      // page horizontally; we never want that here.
      if (e.key === "ArrowRight") next = idx + dir;
      else next = idx - dir;
      e.preventDefault();
    } else if (e.key === "Home") {
      next = 0;
      e.preventDefault();
    } else if (e.key === "End") {
      next = tabs.length - 1;
      e.preventDefault();
    } else {
      return;
    }
    next = (next + tabs.length) % tabs.length;
    setActiveTab(tabs[next].key);
    // Move DOM focus to the newly-active tab button.
    const btns = tablistRef.current?.querySelectorAll<HTMLButtonElement>(
      '[role="tab"]'
    );
    btns?.[next]?.focus();
  };

  return (
    <div className="rounded-3xl bg-white border border-brand-100 shadow-premium overflow-hidden">
      {/* Tabs header */}
      <div
        role="tablist"
        aria-label={d.waysTitle}
        aria-orientation="horizontal"
        ref={tablistRef}
        onKeyDown={onKeyDown}
        className="flex items-stretch gap-1 p-1.5 sm:p-2 bg-gradient-to-b from-cream/70 to-white border-b border-brand-100"
      >
        {tabs.map((tab) => {
          const active = tab.key === activeTab;
          return (
            <button
              key={tab.key}
              role="tab"
              type="button"
              id={`method-tab-${tab.key}`}
              aria-selected={active}
              aria-controls={`method-panel-${tab.key}`}
              tabIndex={active ? 0 : -1}
              onClick={() => setActiveTab(tab.key)}
              className={cn(
                "flex-1 min-w-0 inline-flex items-center justify-center gap-1.5 sm:gap-2.5 px-2 sm:px-4 py-2.5 sm:py-3 rounded-2xl text-xs sm:text-sm font-bold transition-all border-2",
                active
                  ? cn(tab.activeBg, tab.activeBorder, "shadow-md")
                  : "bg-white text-ink-soft border-transparent hover:bg-brand-50/60 hover:text-brand-700"
              )}
            >
              <tab.Icon
                className="h-4 w-4 sm:h-5 sm:w-5 flex-shrink-0"
                strokeWidth={2.25}
              />
              {/* Label span — NOT truncated on mobile so the Arabic
                  text stays readable. The flex-1 on the button gives
                  the label room; on narrow screens the icon + label
                  + count all stack. The previous `truncate` class
                  was clipping "محافظ" / "إنترنت" to ~25px (the user
                  reported "only بنوك is readable"). Removing the
                  truncation + reducing the gap on mobile lets the
                  full Arabic label render at a readable size. */}
              <span className="whitespace-nowrap">{tab.label}</span>
              <span
                className={cn(
                  "inline-flex items-center justify-center min-w-[20px] sm:min-w-[22px] h-5 px-1 sm:px-1.5 rounded-full text-[10px] font-bold tabular-nums",
                  active
                    ? "bg-white/25 text-white"
                    : "bg-brand-50 text-brand-700"
                )}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Panels — fade + slight slide transition between tabs.
          The `key` on the wrapper forces a re-mount per tab so the
          CSS transition re-plays cleanly (no jank from a stale
          transition-state from the previous tab). */}
      <div className="p-4 sm:p-6 md:p-8">
        <div
          key={activeTab}
          role="tabpanel"
          id={`method-panel-${activeTab}`}
          aria-labelledby={`method-tab-${activeTab}`}
          tabIndex={0}
          className="animate-methods-fade outline-none"
        >
          {activeTab === "banks" && (
            <BanksPanel
              banks={bankAccounts}
              copiedKey={copiedKey}
              handleCopy={handleCopy}
              isAr={isAr}
            />
          )}
          {activeTab === "wallets" && (
            <WalletsPanel
              wallets={walletAccounts}
              copiedKey={copiedKey}
              handleCopy={handleCopy}
              isAr={isAr}
            />
          )}
          {activeTab === "online" && (
            <OnlinePanel onlines={onlineAccounts} isAr={isAr} />
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================
// BanksPanel — premium bank cards in a 2-column grid
// ------------------------------------------------------------
// Each bank is a larger card with a gradient header strip (the
// bank's iconColor, falling back to brand-default), a logo or a
// Landmark icon in a white circle, the bank's name in bold, and
// below: account name, account number (with copy), IBAN (with
// copy) — each as a clean label + monospaced value + copy btn.
// Hover lift + shadow increase for a premium tactile feel.
// 2-column grid inside the tab so 3 banks show as 2+1 (not a
// single column).
// ============================================================
function BanksPanel({
  banks,
  copiedKey,
  handleCopy,
  isAr,
}: {
  banks: DonationAccount[];
  copiedKey: string | null;
  handleCopy: (text: string, key: string) => void;
  isAr: boolean;
}) {
  const { t } = useLanguage();
  const d = t.donate;
  return (
    <div className="grid sm:grid-cols-2 gap-4 sm:gap-5">
      {banks.map((bank, idx) => {
        const bankLabel = isAr
          ? bank.bankName || bank.bankNameEn || ""
          : bank.bankNameEn || bank.bankName || "";
        const accountLabel = isAr
          ? bank.accountName || bank.accountNameEn || ""
          : bank.accountNameEn || bank.accountName || "";
        const accent = bank.iconColor || "#1E6B5C";
        return (
          <div
            key={bank.id}
            className="group rounded-2xl bg-white border border-brand-100 shadow-premium overflow-hidden transition-all duration-300 hover:-translate-y-1 hover:shadow-xl hover:border-brand-200"
          >
            {/* Gradient header strip (bank's iconColor or brand) */}
            <div
              className="h-1.5 w-full"
              style={{
                background: `linear-gradient(90deg, ${accent} 0%, ${accent}88 100%)`,
              }}
              aria-hidden
            />
            <div className="p-4 sm:p-5">
              {/* Bank header: logo (or Landmark in a white circle) + name */}
              <div className="flex items-center gap-3 mb-4">
                {bank.logo ? (
                  <span
                    className="w-12 h-12 rounded-full bg-white shadow-md flex items-center justify-center overflow-hidden flex-shrink-0 ring-2 ring-brand-50"
                    style={{ borderColor: accent }}
                  >
                    <img
                      src={bank.logo}
                      alt={bankLabel}
                      className="w-9 h-9 object-contain"
                      loading="lazy"
                    />
                  </span>
                ) : (
                  <span
                    className="w-12 h-12 rounded-full bg-white shadow-md flex items-center justify-center flex-shrink-0 ring-2 ring-brand-50"
                    style={{ color: accent }}
                  >
                    <Landmark className="h-5 w-5" strokeWidth={2.25} />
                  </span>
                )}
                <h4
                  className="font-display font-bold text-base sm:text-lg leading-tight flex-1 min-w-0"
                  style={{ color: accent }}
                >
                  <span className="truncate block">{bankLabel}</span>
                </h4>
              </div>

              {/* Account rows — every label + value hugs the far
                  edge for the active locale (right in Arabic,
                  left in English). See PremiumAccountRow's
                  ALIGNMENT CONTRACT for the dir=ltr subtlety. */}
              <div className="space-y-2.5">
                {/* Account name (not copyable — it's the org name) */}
                <PremiumAccountRow
                  label={d.accountName}
                  value={accountLabel}
                  isAr={isAr}
                />
                {bank.accountNumber && (
                  <PremiumAccountRow
                    label={d.accountNumber}
                    value={bank.accountNumber}
                    copyable
                    mono
                    copied={copiedKey === `bban-${idx}`}
                    onCopy={() =>
                      handleCopy(bank.accountNumber || "", `bban-${idx}`)
                    }
                    isAr={isAr}
                    ariaLabel={t.common.copy}
                    copiedLabel={t.common.copied}
                  />
                )}
                {bank.iban && (
                  <PremiumAccountRow
                    label={d.iban}
                    value={bank.iban}
                    copyable
                    mono
                    copied={copiedKey === `iban-${idx}`}
                    onCopy={() => handleCopy(bank.iban || "", `iban-${idx}`)}
                    isAr={isAr}
                    ariaLabel={t.common.copy}
                    copiedLabel={t.common.copied}
                  />
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ============================================================
// WalletsPanel — premium wallet cards (round 23 redesign)
// ------------------------------------------------------------
// Mirrors the bank cards exactly for visual consistency:
// gradient accent strip, logo header with the wallet's brand
// name, then TWO account rows using the SAME premium row
// component as the banks:
//   • اسم صاحب المحفظة  → منظمة بلد الخير  (the org name)
//   • رقم المحفظة        → +249…           (copyable, mono)
//
// BILINGUAL ALIGNMENT (the user's exact requirement):
//   • ARABIC  — full Arabic formatting: the wallet name, the
//     org name AND the wallet number ALL hug the FAR RIGHT edge;
//     the wallet number sits DIRECTLY under the org name on the
//     exact same right edge (high-precision stacked alignment).
//   • ENGLISH — English formatting: everything hugs the FAR LEFT
//     edge with the number exactly under the name.
// The copy button sits on the OPPOSITE edge so it never pushes
// the values away from their far edge.
// ============================================================
function WalletsPanel({
  wallets,
  copiedKey,
  handleCopy,
  isAr,
}: {
  wallets: DonationAccount[];
  copiedKey: string | null;
  handleCopy: (text: string, key: string) => void;
  isAr: boolean;
}) {
  const { t } = useLanguage();
  const d = t.donate;
  return (
    <div className="grid sm:grid-cols-2 gap-4 sm:gap-5">
      {wallets.map((wallet, idx) => {
        const accent = wallet.iconColor || "#E89947";
        // Wallet brand name (e.g. ماي كاشي / My Cashy) — localized.
        const brandLabel = isAr
          ? wallet.walletName || wallet.walletNameEn
          : wallet.walletNameEn || wallet.walletName;
        // The org name (account holder) — منظمة بلد الخير.
        const holderLabel = isAr
          ? wallet.accountName || wallet.accountNameEn || ""
          : wallet.accountNameEn || wallet.accountName || "";
        const copied = copiedKey === `wallet-${idx}`;
        return (
          <div
            key={wallet.id}
            className="group rounded-2xl bg-white border border-brand-100 shadow-premium overflow-hidden transition-all duration-300 hover:-translate-y-1 hover:shadow-xl hover:border-gold-200"
          >
            {/* Gradient header strip (wallet's iconColor or gold) */}
            <div
              className="h-1.5 w-full"
              style={{
                background: `linear-gradient(90deg, ${accent} 0%, ${accent}88 100%)`,
              }}
              aria-hidden
            />
            <div className="p-4 sm:p-5">
              {/* Wallet header: logo (or Smartphone tile) + brand name */}
              <div className="flex items-center gap-3 mb-4">
                {wallet.logo ? (
                  <span
                    className="w-12 h-12 rounded-full bg-white shadow-md flex items-center justify-center overflow-hidden flex-shrink-0 ring-2 ring-gold-100"
                    style={{ borderColor: accent }}
                  >
                    <img
                      src={wallet.logo}
                      alt={brandLabel || ""}
                      className="w-9 h-9 object-contain"
                      loading="lazy"
                    />
                  </span>
                ) : (
                  <span
                    className="w-12 h-12 rounded-full bg-white shadow-md flex items-center justify-center flex-shrink-0 ring-2 ring-gold-100"
                    style={{ color: accent }}
                  >
                    <Smartphone className="h-5 w-5" strokeWidth={2.25} />
                  </span>
                )}
                <h4
                  className="font-display font-bold text-base sm:text-lg leading-tight flex-1 min-w-0"
                  style={{ color: accent }}
                >
                  <span className="truncate block">{brandLabel}</span>
                </h4>
              </div>

              {/* Account rows — the org name then the wallet number
                  DIRECTLY under it, both on the locale's far edge
                  (right in Arabic, left in English). */}
              <div className="space-y-2.5">
                {/* Wallet holder (the org name — not copyable) */}
                {holderLabel && (
                  <PremiumAccountRow
                    label={d.walletHolder}
                    value={holderLabel}
                    isAr={isAr}
                  />
                )}
                {/* Wallet number — EXACTLY under the holder name,
                    copyable, monospaced, far-edge aligned. */}
                {wallet.phoneNumber && (
                  <PremiumAccountRow
                    label={d.walletNumber}
                    value={wallet.phoneNumber}
                    copyable
                    mono
                    copied={copied}
                    onCopy={() =>
                      handleCopy(wallet.phoneNumber || "", `wallet-${idx}`)
                    }
                    isAr={isAr}
                    ariaLabel={t.common.copy}
                    copiedLabel={t.common.copied}
                  />
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ============================================================
// OnlinePanel — premium online donation cards
// ------------------------------------------------------------
// Each provider (PayPal/Stripe) gets a card with the provider's
// icon, name, and a "Donate now" button that opens the URL.
// Provider's brand color as accent. 2-col grid.
// ============================================================
function OnlinePanel({
  onlines,
  isAr,
}: {
  onlines: DonationAccount[];
  isAr: boolean;
}) {
  const { t } = useLanguage();
  const d = t.donate;
  return (
    <div className="grid sm:grid-cols-2 gap-4 sm:gap-5">
      {onlines.map((online) => {
        const isPayPal = online.onlineProvider === "PayPal";
        // SECURITY (render layer): href must be an absolute
        // http(s) URL — anything else (javascript:, data:…)
        // renders as a dead "#" link instead of executing.
        const safeUrl =
          online.onlineUrl && /^https?:\/\//i.test(online.onlineUrl)
            ? online.onlineUrl
            : "#";
        const accent = isPayPal ? "#0070BA" : "#635BFF";
        return (
          <div
            key={online.id}
            className="group rounded-2xl bg-white border shadow-premium overflow-hidden transition-all duration-300 hover:-translate-y-1 hover:shadow-xl"
            style={{ borderColor: `${accent}40` }}
          >
            <div
              className="h-1.5 w-full"
              style={{
                background: `linear-gradient(90deg, ${accent} 0%, ${accent}88 100%)`,
              }}
              aria-hidden
            />
            <div className="p-4 sm:p-5">
              <div className="flex items-center gap-3 mb-4">
                <span
                  className="w-12 h-12 rounded-2xl flex items-center justify-center flex-shrink-0 shadow-md text-white ring-2 ring-white"
                  style={{ background: accent }}
                >
                  {isPayPal ? (
                    <PayPalIcon className="h-6 w-6" />
                  ) : (
                    <StripeIcon className="h-6 w-6" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-display font-bold text-sm sm:text-base text-ink truncate">
                    {isPayPal ? d.donatePaypal : d.donateStripe}
                  </div>
                  <div className="text-[11px] text-ink-soft mt-0.5">
                    {isPayPal
                      ? isAr
                        ? "ادفع بأمان عبر PayPal"
                        : "Pay securely with PayPal"
                      : isAr
                        ? "ادفع ببطاقتك البنكية عبر Stripe"
                        : "Pay with your bank card via Stripe"}
                  </div>
                </div>
              </div>
              <a
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full justify-center !py-3 !text-sm flex items-center gap-2 rounded-xl font-bold transition shadow-md hover:shadow-lg"
                style={{
                  background: `linear-gradient(135deg, ${accent} 0%, ${accent}cc 100%)`,
                  color: "#ffffff",
                }}
              >
                {isPayPal ? (
                  <PayPalIcon className="h-4 w-4" />
                ) : (
                  <StripeIcon className="h-4 w-4" />
                )}
                {d.methodsDonateNow}
              </a>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ============================================================
// PremiumAccountRow — label + value + copy button (bilingual)
// ------------------------------------------------------------
// Cleaner than the legacy .account-row CSS: explicit Tailwind
// tokens, monospaced value (tabular-nums), copy button that flips
// to a green "Copied" state with a Check icon. Used by BanksPanel
// and WalletsPanel.
//
// ALIGNMENT CONTRACT (round 23 — user-requested premium fix):
// In ARABIC the label, the value and the copy target all hug the
// FAR RIGHT edge of the row; in ENGLISH they hug the FAR LEFT.
// The subtle trap: numeric values (BBAN / IBAN / phone) render
// with dir="ltr" so Latin digits keep their exact order — but
// `text-align: start` resolves against the VALUE's own
// direction (ltr ⇒ left), which previously pushed the number to
// the opposite edge from its right-aligned Arabic label. The fix
// is an EXPLICIT physical text-align on the value (right when
// isAr, left otherwise) so the number sits EXACTLY under its
// label on the same physical edge in both languages.
// ============================================================
function PremiumAccountRow({
  label,
  value,
  copyable,
  copied,
  onCopy,
  isAr,
  ariaLabel,
  copiedLabel,
  mono,
}: {
  label: string;
  value: string;
  copyable?: boolean;
  copied?: boolean;
  onCopy?: () => void;
  isAr?: boolean;
  ariaLabel?: string;
  copiedLabel?: string;
  mono?: boolean;
}) {
  // Far edge for THIS locale: Arabic ⇒ far right, English ⇒ far
  // left. Applied as a physical text-align (not the logical
  // `start`) so it survives the dir="ltr" number contexts.
  const farEdge = isAr ? "right" : "left";
  return (
    <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-cream/50 border border-brand-50 hover:border-brand-100 transition">
      {/* Value container — flex-1 so it takes all available space
          (the copy button is flex-shrink-0). The label sits on
          top, the value below it, BOTH on the locale's far edge. */}
      <div className="min-w-0 flex-1" style={{ textAlign: farEdge }}>
        <p className="text-[10px] font-bold text-ink-soft uppercase tracking-wide mb-0.5">
          {label}
        </p>
        <p
          className={cn(
            "text-sm font-bold text-ink tabular-nums break-words",
            // Account numbers + IBAN + wallet numbers (mono) →
            // font-mono + dir=ltr so the Latin digits keep their
            // exact order, while the EXPLICIT text-align above
            // pins them to the same far edge as their label.
            mono && "font-mono tracking-wide"
          )}
          dir={mono ? "ltr" : undefined}
        >
          {value}
        </p>
      </div>
      {copyable && (
        <button
          onClick={onCopy}
          aria-label={copied ? copiedLabel : ariaLabel}
          type="button"
          className={cn(
            "flex-shrink-0 w-8 h-8 rounded-lg flex items-center justify-center transition-all border",
            copied
              ? "bg-brand-500 border-brand-500 text-white"
              : "bg-white border-brand-100 text-brand-600 hover:bg-brand-50 hover:border-brand-200"
          )}
        >
          {copied ? (
            <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
          ) : (
            <Copy className="h-3.5 w-3.5" />
          )}
        </button>
      )}
    </div>
  );
}

// ============================================================
// MethodsSkeleton — premium loading skeleton
// ------------------------------------------------------------
// Mirrors the tabbed layout: 3 skeleton tab chips up top, then a
// 3-up skeleton card row, so the donor sees the SHAPE of what's
// coming instead of a single spinner.
// ============================================================
function MethodsSkeleton() {
  return (
    <div className="rounded-3xl bg-white border border-brand-100 shadow-premium overflow-hidden">
      <div className="flex items-stretch gap-1 p-1.5 sm:p-2 bg-gradient-to-b from-cream/70 to-white border-b border-brand-100">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="flex-1 h-12 rounded-2xl bg-cream/80 animate-pulse"
          />
        ))}
      </div>
      <div className="p-4 sm:p-6 md:p-8">
        <div className="grid sm:grid-cols-2 gap-4 sm:gap-5">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="rounded-2xl bg-white border border-brand-100 overflow-hidden"
            >
              <div className="h-1.5 w-full bg-cream animate-pulse" />
              <div className="p-4 sm:p-5 space-y-3">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-full bg-cream animate-pulse" />
                  <div className="flex-1 space-y-1.5">
                    <div className="h-3.5 w-3/4 rounded bg-cream animate-pulse" />
                  </div>
                </div>
                <div className="h-12 rounded-xl bg-cream animate-pulse" />
                <div className="h-12 rounded-xl bg-cream animate-pulse" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ============================================================
// MethodsEmpty — premium "no methods available" empty state
// ------------------------------------------------------------
// When the org hasn't configured any donation methods yet, we
// show a friendly message directing the donor to contact the
// organization. The CTA is a link to the site's primary contact
// page (not a raw email, so the routing stays consistent and the
// donor can pick their preferred channel).
// ============================================================
function MethodsEmpty() {
  const { t } = useLanguage();
  const d = t.donate;
  return (
    <div className="rounded-3xl bg-white border border-brand-100 shadow-premium p-10 sm:p-14 text-center">
      <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-brand-50 to-gold-50 flex items-center justify-center mx-auto mb-5">
        <CreditCard className="h-8 w-8 text-brand-400" strokeWidth={1.75} />
      </div>
      <h3 className="font-display font-bold text-lg text-ink mb-2">
        {d.methodsEmptyTitle}
      </h3>
      <p className="text-sm text-ink-soft leading-relaxed max-w-md mx-auto mb-6">
        {d.methodsEmptyBody}
      </p>
      <Link
        // FIX: /contact does not exist (the contact form is the
        // #contact section on the homepage) — this link 404'd.
        href="/#contact"
        className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-l from-brand-500 to-brand-600 text-white text-sm font-bold hover:from-brand-600 hover:to-brand-700 transition shadow-md"
      >
        {t.common.contactUs}
      </Link>
    </div>
  );
}

// ============================================================
// TrackBar — premium gold-accented card on the donate page that
// lets a donor who already has a tracking code jump straight to
// /track?code=XXX. Hard navigation (window.location.href) — same
// behavior as the "track status" link in the receipt, so the
// donor's history stack stays clean (Back returns them to /donate).
//
// Design: matches the receipt's tracking-code card (gold border,
// gold gradient, Hash + Search icons, mono input with letter
// spacing). Inline error (no toast) — the user explicitly asked
// for a small, inline validation message instead of a popup.
// Accessibility: ARIA labels, keyboard-navigable (form submit on
// Enter), dir-aware (RTL flips the input + button order).
// ============================================================
const TRACK_CODE_LENGTH = 8;
const TRACK_CODE_REGEX = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/;
const TRACK_CODE_FILTER = /[^ABCDEFGHJKMNPQRSTUVWXYZ23456789]/g;

function TrackBar() {
  const { t, locale } = useLanguage();
  const isAr = locale === "ar";
  const isRtl = isAr;
  const [code, setCode] = useState("");
  const [error, setError] = useState(false);

  const d = t.donate;

  // Auto-uppercase + filter to the same alphabet the API accepts
  // (no ambiguous 0/O/1/I/L) — single pass, matches the /track
  // page filter + the API Zod regex (source of truth).
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (error) setError(false);
    const upper = e.target.value.toUpperCase();
    const filtered = upper.replace(TRACK_CODE_FILTER, "");
    setCode(filtered.slice(0, TRACK_CODE_LENGTH));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = code.trim();
    if (!TRACK_CODE_REGEX.test(trimmed)) {
      setError(true);
      return;
    }
    // HARD navigation (not router.push) — matches the track link
    // in the receipt. The donor's history stack stays clean.
    window.location.href = `/track?code=${encodeURIComponent(trimmed)}`;
  };

  return (
    <section className="pb-12 md:pb-16">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="rounded-3xl border-2 border-gold-200 bg-gradient-to-br from-gold-50 via-white to-cream shadow-premium overflow-hidden">
          {/* Header band — gold gradient circle icon + bilingual
              heading + subtitle. */}
          <div className="px-5 py-4 md:px-8 md:py-5 border-b border-gold-200 bg-gold-100/40">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 md:w-12 md:h-12 rounded-2xl flex items-center justify-center bg-gradient-to-br from-gold-400 to-gold-500 text-white shadow-md flex-shrink-0">
                <Search className="h-5 w-5" strokeWidth={2.5} />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="font-display font-bold text-lg md:text-xl text-ink leading-tight">
                  {d.trackBarTitle}
                </h3>
                <p className="text-[11px] md:text-xs text-ink-soft leading-relaxed mt-0.5">
                  {d.trackBarSubtitle}
                </p>
              </div>
            </div>
          </div>

          {/* Form — input + button in a flex row, RTL-aware. */}
          <div className="px-5 py-5 md:px-8 md:py-6">
            <form onSubmit={handleSubmit} noValidate>
              <div className="flex items-stretch gap-2">
                <div className="flex-1 relative min-w-0">
                  <Hash
                    className="absolute top-1/2 -translate-y-1/2 h-4 w-4 md:h-5 md:w-5 text-gold-500 ltr:left-3.5 rtl:right-3.5 pointer-events-none"
                    aria-hidden
                  />
                  <input
                    type="text"
                    value={code}
                    onChange={handleChange}
                    placeholder={d.trackBarPlaceholder}
                    maxLength={TRACK_CODE_LENGTH}
                    autoComplete="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    dir="ltr"
                    aria-label={d.trackBarTitle}
                    aria-invalid={error}
                    className="w-full h-12 lg:h-14 bg-white border-2 border-gold-200 rounded-xl ltr:pl-10 rtl:pr-10 ltr:pr-3 rtl:pl-3 font-mono text-lg lg:text-xl font-black text-brand-800 tracking-[0.2em] text-center outline-none focus:border-gold-500 focus:ring-2 focus:ring-gold-200 transition placeholder:text-ink-soft/30 placeholder:tracking-widest placeholder:font-bold"
                  />
                </div>
                <button
                  type="submit"
                  aria-label={d.trackBarButton}
                  className="px-5 lg:px-6 rounded-xl bg-gradient-to-l from-gold-400 to-gold-500 text-white font-bold text-sm hover:from-gold-500 hover:to-gold-600 transition shadow-md inline-flex items-center justify-center gap-2 flex-shrink-0"
                >
                  <Search className="h-5 w-5" strokeWidth={2.5} />
                  <span>{d.trackBarButton}</span>
                </button>
              </div>
              {/* Inline error / hint — no toast (per the spec).
                  Error: coral AlertCircle + message. Hint: ink-soft
                  explanation of the allowed alphabet. */}
              <div className="mt-2.5 min-h-[18px] text-[11px] leading-relaxed">
                {error ? (
                  <p className="text-coral-600 font-bold flex items-center gap-1.5">
                    <AlertCircle className="h-3.5 w-3.5 flex-shrink-0" />
                    {d.trackBarError}
                  </p>
                ) : (
                  <div className="min-h-[18px]" />
                )}
              </div>
            </form>
          </div>
        </div>
      </div>
    </section>
  );
}

// ============================================================
// Impact card
// ============================================================
function ImpactCard({
  icon,
  iconBg,
  title,
  desc,
}: {
  icon: React.ReactNode;
  iconBg: string;
  title: string;
  desc: string;
}) {
  return (
    <div className="bg-white p-6 rounded-2xl shadow-premium border border-brand-50 text-center">
      <div
        className={cn(
          "w-16 h-16 rounded-2xl flex items-center justify-center text-2xl mx-auto mb-4",
          iconBg
        )}
      >
        {icon}
      </div>
      <h3 className="font-display font-bold text-xl text-ink mb-2">{title}</h3>
      <p className="text-ink-soft text-sm leading-relaxed">{desc}</p>
    </div>
  );
}

// ============================================================
// ProofDialog — donation proof submission form (v9 — PREMIUM)
// ------------------------------------------------------------
// REDESIGN (user spec, round 8):
//   • Phone → joined input group: PREMIUM country dial-code
//     selector (79 countries, region-grouped + searchable,
//     defaults to 🇸🇩 +249) + national number field. The full
//     international number is composed on submit (dial +
//     national digits); Arabic-Indic digits normalized to Latin.
//     SELECTION IDENTITY (v10, US/CA fix): the picker stores the
//     country's UNIQUE ISO code — dial codes are shared (+1 =
//     US/CA), so the dial is derived from the ISO ONLY here at
//     submit time.
//   • Amount → full-width hero number field with an attached
//     PREMIUM currency picker (70 ISO 4217 codes, region-grouped
//     + searchable, defaults to SDG). The selected code is sent
//     to the API and validated against the shared whitelist.
//   • After a successful submission the form is replaced by a
//     PREMIUM confirmation receipt: animated success seal, a
//     summary of the submitted proof (name / method / amount +
//     currency / reference / date), and a "what happens next"
//     3-step timeline — plus a "send another proof" reset.
//   • Same brand header, same receipt-image upload, same privacy
//     footer, same design tokens (colors / radius / typography).
// ============================================================
interface ProofReceipt {
  name: string;
  method: string;
  amount: string;
  currency: string;
  reference: string;
  date: Date;
  // trackingCode (round 19) — the 8-char code the donor uses to
  // check their proof status later via /track?code=XXX. Returned
  // by the proof API on submission, displayed prominently in the
  // premium receipt with copy + track buttons.
  trackingCode: string;
}

function ProofDialog({
  accounts,
  isAr,
  onClose,
}: {
  accounts: DonationAccount[];
  isAr: boolean;
  onClose: () => void;
}) {
  const { t, locale } = useLanguage();
  const p = t.donate.proof;

  const [name, setName] = useState("");
  // Country selection stored as the UNIQUE ISO code ("SD", "US",
  // "CA"…) — never the dial code, which is shared across NANP
  // countries. The dial is derived at submit time.
  const [phoneCountry, setPhoneCountry] = useState<string>(
    DEFAULT_PHONE_COUNTRY.iso
  );
  const [phone, setPhone] = useState("");
  const [method, setMethod] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("SDG");
  const [reference, setReference] = useState("");
  const [imageData, setImageData] = useState<string>("");
  const [imageName, setImageName] = useState<string>("");
  // v15 freeze fix — `compressing` drives the visible spinner
  // overlay on the upload area + the disabled submit button so
  // the donor ALWAYS sees that the canvas work is in progress
  // (instead of the old behavior where a multi-MB photo blocked
  // the UI for 1-3s with no feedback — perceived as "frozen").
  const [compressing, setCompressing] = useState(false);
  // Immediate preview URL — created with URL.createObjectURL so the
  // donor sees their picked photo INSTANTLY (no decode/canvas wait,
  // no Next.js Image dev overhead on a base64 data URL). Revoked
  // once compression finishes (or on remove / unmount).
  const [previewUrl, setPreviewUrl] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Premium confirmation receipt — replaces the form once set.
  const [receipt, setReceipt] = useState<ProofReceipt | null>(null);
  // Tracking-code copy state — flips to "Copied" for 2s after the
  // donor clicks the copy button (round 19 premium receipt).
  const [codeCopied, setCodeCopied] = useState(false);

  // Selected currency metadata (for the live hint under the
  // amount hero field).
  const selectedCurrency = getCurrency(currency);

  // Build the method options from the LIVE accounts (localized
  // labels) so the proof matches exactly what the donor used.
  const methodOptions: string[] = [];
  for (const a of accounts) {
    const label =
      a.type === "BANK"
        ? isAr
          ? a.bankName || a.bankNameEn
          : a.bankNameEn || a.bankName
        : a.type === "WALLET"
          ? isAr
            ? a.walletName || a.walletNameEn
            : a.walletNameEn || a.walletName
          : a.onlineProvider || "Online";
    if (label) methodOptions.push(label);
  }

  // Lock scroll + Escape to close
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      // Block Escape while the image is being processed too —
      // closing mid-compression leaks the object URL and the
      // in-flight canvas work has no way to clean up.
      if (e.key === "Escape" && !submitting && !compressing) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose, submitting, compressing]);

  // Defensive cleanup — if the dialog unmounts while an object URL
  // is still alive (e.g. the donor used a router back button during
  // compression), revoke it. The handleImage finally block also
  // revokes on the happy path; this is the safety net.
  useEffect(() => {
    if (!previewUrl) return;
    return () => {
      URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleImage = async (file: File) => {
    setError(null);
    if (file.size > MAX_PROOF_IMAGE_BYTES) {
      setError(p.imageTooLarge);
      return;
    }
    if (!/^image\/(jpeg|png)$/i.test(file.type)) {
      setError(p.imageInvalid);
      return;
    }

    // IMMEDIATE preview — URL.createObjectURL is synchronous and
    // gives the donor a thumbnail of their pick in the same frame,
    // BEFORE the (potentially slow) canvas decode + re-encode.
    // Replaces the old <Image> from next/image which has dev-mode
    // overhead on large base64 data URLs.
    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl(objectUrl);
    setImageName(file.name);
    setCompressing(true);

    try {
      let dataUrl: string;
      try {
        // Race the compression against a hard 10s ceiling. If the
        // canvas pipeline can't finish in time (pathological image,
        // very high resolution, CMYK JPEG on an old phone), we
        // abort and upload the RAW file — the server still
        // validates caps + re-encodes via sharp, so the stored
        // image is bounded. Never let the donor wait forever.
        const timeoutPromise = new Promise<never>((_, reject) =>
          window.setTimeout(
            () => reject(new Error("compression-timeout")),
            COMPRESSION_TIMEOUT_MS
          )
        );
        dataUrl = await Promise.race([
          compressProofImage(file),
          timeoutPromise,
        ]);
      } catch (err) {
        // Compression failed or timed out — fall back to the raw
        // FileReader path. This is the same fallback the previous
        // code used internally; we now also surface it on timeout
        // so the donor is never trapped in a frozen spinner.
        console.warn(
          "[proof] compression failed/timed out, using raw upload:",
          err instanceof Error ? err.message : err
        );
        dataUrl = await readRawDataUrl(file);
      }
      setImageData(dataUrl);
      setImageName(file.name);
    } catch (err) {
      // Both compression AND the raw FileReader failed — treat as
      // invalid (the donor can retry with a standard JPG/PNG).
      console.error(
        "[proof] image processing failed entirely:",
        err instanceof Error ? err.message : err
      );
      setError(p.imageInvalid);
    } finally {
      // Revoke our preview URL (the cleanup effect would also
      // catch this, but revoking eagerly frees the memory now).
      URL.revokeObjectURL(objectUrl);
      setPreviewUrl("");
      setCompressing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    // Never submit while an image is still being processed —
    // imageData would be empty (the compressed bytes haven't been
    // set yet) and the donor would send a proof without their
    // receipt by accident. The submit button is also disabled.
    if (compressing) return;
    // National number digits only (Arabic-Indic digits normalized
    // to Latin by the input sanitizer as the user types). The
    // country dial code comes from the picker segment.
    const nationalDigits = phone.replace(/\D/g, "");
    if (
      !name.trim() ||
      nationalDigits.length < 6 ||
      nationalDigits.length > 13 ||
      !method
    ) {
      setError(p.required);
      return;
    }
    // The transferred amount is MANDATORY — a proof without the
    // amount cannot be verified. The currency code comes from the
    // attached premium picker (validated server-side against the
    // shared ISO whitelist).
    if (!amount.trim()) {
      setError(p.amountRequired);
      return;
    }
    if (!isValidAmountInput(amount)) {
      setError(p.amountInvalid);
      return;
    }
    setSubmitting(true);
    // AbortController timeout — a dropped connection must never
    // freeze the submit button forever. The budget is PAYLOAD-
    // AWARE: with browser-side compression payloads are ~600KB,
    // and the timeout scales so a merely-slow uplink (2G floor
    // 12.5KB/s + 1.25 safety) still completes; only a genuinely
    // stalled connection is aborted (30s floor, 120s hard cap).
    const controller = new AbortController();
    const payloadBytes = imageData ? imageData.length + 512 : 512;
    const timeoutMs = Math.min(
      SUBMIT_TIMEOUT_CAP_MS,
      Math.max(
        SUBMIT_TIMEOUT_FLOOR_MS,
        Math.ceil((payloadBytes / SUBMIT_TIMEOUT_MIN_BPS) * 1000 * 1.25)
      )
    );
    const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
    // Derive the dial code from the UNIQUE ISO selection (defensive
    // fallback to the home country — the state is only ever set by
    // the picker, which emits valid ISO codes).
    const country =
      getPhoneCountryByIso(phoneCountry) ?? DEFAULT_PHONE_COUNTRY;
    try {
      const res = await fetch("/api/donations/proof", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          // Full international number: dial (derived from the
          // selected country's ISO code) + national digits (e.g.
          // "+124912345678" for US) — the admin can call/WhatsApp
          // it directly from the proofs inbox.
          phone: `${country.dial}${nationalDigits}`,
          method,
          amount: amount.trim(),
          currency,
          reference: reference.trim(),
          image: imageData,
        }),
        signal: controller.signal,
      });
      const data = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        error?: string;
        trackingCode?: string;
      };
      if (res.ok && data.success) {
        // PREMIUM confirmation — swap the form for a receipt panel
        // (animated success seal + submitted summary + next-steps
        // timeline + tracking code). The toast complements it.
        toast.success(p.success);
        setReceipt({
          name: name.trim(),
          method,
          amount: amount.trim(),
          currency,
          reference: reference.trim(),
          date: new Date(),
          trackingCode: data.trackingCode || "",
        });
      } else {
        setError(data.error || p.failed);
      }
    } catch (err) {
      // Timeout / network failure — recoverable, never a freeze.
      setError(
        err instanceof DOMException && err.name === "AbortError"
          ? p.timeout
          : p.failed
      );
    } finally {
      window.clearTimeout(timeout);
      setSubmitting(false);
    }
  };

  /** Reset the form for a SECOND proof submission (keeps the
   *  picked country (ISO) + currency — same donor context). */
  const resetForAnother = () => {
    setName("");
    setPhone("");
    setMethod("");
    setAmount("");
    setReference("");
    setImageData("");
    setImageName("");
    // Defensive — a second proof should never start with a stale
    // preview URL or a hung compressing flag. (handleImage's
    // finally block already clears both, but this guards against
    // a donor who hits "send another" mid-compress.)
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl("");
    setCompressing(false);
    setError(null);
    setReceipt(null);
    setCodeCopied(false);
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={p.formTitle}
    >
      {/* Overlay */}
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-md"
        onClick={() => {
          if (!submitting && !compressing) onClose();
        }}
      />

      {/* Card */}
      <div className="relative w-full max-w-lg lg:max-w-2xl max-h-[92vh] overflow-y-auto bg-white rounded-3xl shadow-2xl">
        {/* Header */}
        <div
          className="sticky top-0 z-10 px-6 pt-6 pb-5"
          style={{
            background:
              "linear-gradient(135deg, #0A2A24 0%, #1E6B5C 55%, #2D8B6E 100%)",
            color: "white",
          }}
        >
          <button
            type="button"
            onClick={() => {
              if (!submitting && !compressing) onClose();
            }}
            disabled={submitting || compressing}
            aria-label={p.close}
            className="absolute top-3 ltr:right-3 rtl:left-3 w-9 h-9 rounded-xl flex items-center justify-center bg-white/10 hover:bg-white/20 text-white transition disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
          <div className="w-12 h-12 rounded-2xl flex items-center justify-center mb-3 bg-gradient-to-br from-gold-400 to-gold-500 shadow-lg">
            <FileCheck2 className="h-6 w-6 text-white" />
          </div>
          <h2 className="font-display font-bold text-lg">{p.formTitle}</h2>
          <p className="text-xs text-white/75 mt-1 leading-relaxed">
            {p.description}
          </p>
        </div>

        {/* Form / receipt — desktop premium: wider card + 2-column
            grid + taller, bolder fields (lg = "computer view").
            After a successful submission the form is replaced by
            the PREMIUM confirmation receipt. */}
        {receipt ? (
          /* ============================================================
             PREMIUM CONFIRMATION RECEIPT (user spec, round 8)
             — animated success seal, submitted-proof summary,
             "what happens next" 3-step timeline, actions.
             ============================================================ */
          <div className="p-6 lg:p-8" role="status" aria-live="polite">
            {/* Success seal */}
            <div className="flex flex-col items-center text-center mb-6">
              <span className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-gradient-to-br from-brand-500 to-brand-700 shadow-[0_14px_34px_-12px_rgba(30,107,92,0.55)] animate-in zoom-in-75 fade-in-0 duration-300">
                <Check className="h-10 w-10 text-white" strokeWidth={3} />
              </span>
              <h3 className="font-display font-bold text-xl lg:text-2xl text-ink mt-4">
                {p.successTitle}
              </h3>
              <p className="text-sm text-ink-soft leading-relaxed mt-2 max-w-md">
                {p.successBody}
              </p>
            </div>

            {/* Submitted-proof summary */}
            <div className="rounded-2xl border border-brand-100 bg-cream/60 overflow-hidden mb-6 animate-in fade-in-0 slide-in-from-bottom-2 duration-300">
              <div className="px-4 py-2.5 bg-brand-50 border-b border-brand-100 flex items-center justify-between gap-3">
                <span className="text-[11px] font-bold text-brand-700 tracking-wide">
                  {p.receiptTitle}
                </span>
                <span
                  className="text-[10px] text-ink-soft/80 font-semibold tabular-nums"
                  dir={isAr ? "rtl" : "ltr"}
                >
                  {new Intl.DateTimeFormat(isAr ? "ar" : "en-GB", {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  }).format(receipt.date)}
                </span>
              </div>
              <div className="divide-y divide-brand-100/60">
                <ReceiptRow label={p.receiptName} value={receipt.name} />
                <ReceiptRow label={p.receiptMethod} value={receipt.method} />
                <ReceiptRow
                  label={p.receiptAmount}
                  value={`${receipt.amount} ${receipt.currency}`}
                  strong
                  ltr
                />
                <ReceiptRow
                  label={p.receiptReference}
                  value={receipt.reference || p.receiptNoReference}
                  ltr
                  muted={!receipt.reference}
                />
              </div>
            </div>

            {/* ============================================================
                PREMIUM TRACKING CODE (round 19) — the donor's personal
                code to check their proof status later. Displayed in a
                dedicated, gold-accented card with:
                  • A large, monospaced, easy-to-read 8-char code
                  • A "copy" button (clipboard) with success state
                  • A "track status" button that opens /track?code=XXX
                  • Bilingual helper text explaining what the code is for
                The card is the visual anchor of the receipt — the
                donor's eye is drawn to it, so they don't lose the code.
                ============================================================ */}
            {receipt.trackingCode && (
              <div className="rounded-2xl border-2 border-gold-200 bg-gradient-to-br from-gold-50 to-cream overflow-hidden mb-6 animate-in fade-in-0 slide-in-from-bottom-2 duration-300">
                <div className="px-4 py-2.5 bg-gold-100/60 border-b border-gold-200 flex items-center gap-2">
                  <Hash className="h-3.5 w-3.5 text-gold-700" />
                  <span className="text-[11px] font-bold text-gold-800 tracking-wide">
                    {isAr ? "كود المتابعة" : "Tracking Code"}
                  </span>
                </div>
                <div className="p-4">
                  {/* The code itself — large, monospaced, letter-spaced
                      for maximum readability + easy verbal sharing. */}
                  <div
                    className="font-mono text-2xl lg:text-3xl font-black text-brand-800 tracking-[0.2em] text-center py-2 select-all"
                    dir="ltr"
                    aria-label={isAr ? "كود المتابعة" : "Tracking code"}
                  >
                    {receipt.trackingCode}
                  </div>
                  <p className="text-[11px] text-ink-soft text-center mt-1 mb-3 leading-relaxed">
                    {isAr
                      ? "احتفظ بهذا الكود لمتابعة حالة تبرعك لاحقاً"
                      : "Keep this code to check your donation status later"}
                  </p>
                  {/* Action row — copy + track buttons */}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard
                          .writeText(receipt.trackingCode)
                          .then(() => {
                            toast.success(isAr ? "تم نسخ الكود" : "Code copied");
                            setCodeCopied(true);
                            setTimeout(() => setCodeCopied(false), 2000);
                          })
                          .catch(() => {
                            toast.error(
                              isAr ? "تعذّر نسخ الكود" : "Failed to copy"
                            );
                          });
                      }}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-white border border-gold-200 text-xs font-bold text-gold-800 hover:bg-gold-50 transition"
                    >
                      {codeCopied ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          {isAr ? "تم النسخ" : "Copied"}
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          {isAr ? "نسخ الكود" : "Copy code"}
                        </>
                      )}
                    </button>
                    <a
                      href={`/track?code=${receipt.trackingCode}`}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-gradient-to-l from-brand-500 to-brand-600 text-xs font-bold text-white hover:from-brand-600 hover:to-brand-700 transition shadow-sm"
                    >
                      <Search className="h-3.5 w-3.5" />
                      {isAr ? "تتبع الحالة" : "Track status"}
                    </a>
                  </div>
                </div>
              </div>
            )}

            {/* What happens next — 3-step timeline */}
            <div className="mb-6">
              <p className="text-xs font-bold text-ink-soft mb-3 uppercase tracking-wide flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-gold-500" />
                {p.stepsTitle}
              </p>
              <div className="relative">
                {/* Connecting rail between the step seals */}
                <span
                  aria-hidden
                  className="absolute top-5 bottom-5 start-[17px] w-0.5 rounded-full bg-brand-100/80"
                />
                <ol className="space-y-4">
                  <StepItem
                    state="done"
                    icon={<Check className="h-4.5 w-4.5" strokeWidth={3} />}
                    title={p.step1Title}
                    desc={p.step1Desc}
                    doneLabel={p.stepDone}
                  />
                  <StepItem
                    state="active"
                    icon={<Clock className="h-4.5 w-4.5" />}
                    title={p.step2Title}
                    desc={p.step2Desc}
                    doneLabel={p.stepDone}
                  />
                  <StepItem
                    state="todo"
                    icon={<PhoneCall className="h-4.5 w-4.5" />}
                    title={p.step3Title}
                    desc={p.step3Desc}
                    doneLabel={p.stepDone}
                  />
                </ol>
              </div>
            </div>

            {/* Actions */}
            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="btn-gold flex-1 !py-3.5 !text-sm inline-flex items-center justify-center gap-2"
              >
                <BadgeCheck className="h-4 w-4" />
                {p.done}
              </button>
              <button
                type="button"
                onClick={resetForAnother}
                className="flex-1 py-3.5 px-4 rounded-xl bg-cream hover:bg-cream-dark text-ink font-bold text-sm transition"
              >
                {p.sendAnother}
              </button>
            </div>
          </div>
        ) : (
        <form onSubmit={handleSubmit} className="p-6 lg:p-7 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs lg:text-[13px] font-bold text-ink-soft mb-1.5">
                {p.name} <span className="text-coral-500">*</span>
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="form-input !h-[46px] lg:!h-[52px] !py-2.5 !text-sm lg:!text-[15px]"
                dir={isAr ? "rtl" : "ltr"}
                maxLength={100}
                required
              />
            </div>
            <div>
              <label className="block text-xs lg:text-[13px] font-bold text-ink-soft mb-1.5">
                {p.phone} <span className="text-coral-500">*</span>
              </label>
              {/* PREMIUM phone group (round 8): joined control —
                  country dial-code selector (79 countries,
                  region-grouped + searchable, defaults to 🇸🇩 +249)
                  attached to the national-number input. The picker
                  stores the country's UNIQUE ISO code (US and CA
                  stay distinct despite sharing +1); the dial is
                  composed at submit. Digits normalized
                  (Arabic-Indic → Latin) as the user types so the
                  submitted number is always GSM-clean. */}
              <div
                className="flex items-stretch h-[46px] lg:h-[52px] rounded-xl border-2 border-brand-100 bg-white overflow-hidden transition-all hover:border-brand-300 focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-200 focus-within:shadow-[0_0_0_4px_rgba(45,139,110,0.08)]"
                dir="ltr"
              >
                <div className="w-[104px] sm:w-[118px] flex-shrink-0 border-e-2 border-brand-100 bg-cream flex">
                  <PhoneCountrySelect
                    variant="attached"
                    value={phoneCountry}
                    onChange={setPhoneCountry}
                    locale={isAr ? "ar" : "en"}
                    ariaLabel={p.phoneCountryLabel}
                    searchPlaceholder={p.phoneCountrySearch}
                    id="proof-phone-country"
                    disabled={submitting}
                  />
                </div>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => {
                    // Keep digits and spaces only; normalize
                    // Arabic-Indic and Farsi digits to Latin so the
                    // submitted number is always GSM-clean.
                    const normalized = normalizePhoneDigits(e.target.value);
                    setPhone(normalized);
                  }}
                  className="flex-1 min-w-0 bg-transparent px-3.5 text-sm lg:text-[15px] font-semibold text-ink tabular-nums outline-none placeholder:text-ink-soft/50"
                  dir="ltr"
                  inputMode="tel"
                  autoComplete="tel-national"
                  maxLength={14}
                  placeholder={p.phonePlaceholder}
                  aria-label={p.phone}
                  required
                />
              </div>
              <p className="text-[10px] text-ink-soft/70 mt-1">
                {p.phoneHint}
              </p>
            </div>
          </div>

          {/* Desktop premium row: transfer method + operation
              reference side-by-side on lg (stacked on mobile). */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs lg:text-[13px] font-bold text-ink-soft mb-1.5">
                {p.method} <span className="text-coral-500">*</span>
              </label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value)}
                className="form-input !h-[46px] lg:!h-[52px] !py-2.5 !text-sm lg:!text-[15px]"
                required
              >
                <option value="">{p.methodPlaceholder}</option>
                {methodOptions.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs lg:text-[13px] font-bold text-ink-soft mb-1.5">
                {p.reference}
              </label>
              <input
                type="text"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                className="form-input !h-[46px] lg:!h-[52px] !py-2.5 !text-sm lg:!text-[15px]"
                dir="ltr"
                maxLength={80}
              />
            </div>
          </div>

          {/* Amount — PREMIUM hero field (round 8): full-width
              joined group — bank-style transfer amount row + the
              attached currency picker (70 ISO 4217 codes,
              region-grouped + searchable, defaults to SDG). The
              selected code is submitted with the proof and
              validated server-side against the shared whitelist.
              DESKTOP (lg): 58px tall, text-lg font-black tabular
              numerals — reads like a bank transfer amount row. */}
          <div>
            <label
              htmlFor="proof-amount"
              className="block text-xs lg:text-[13px] font-bold text-ink-soft mb-1.5"
            >
              {p.amount} <span className="text-coral-500">*</span>
            </label>
            <div
              className="flex items-stretch h-[46px] lg:h-[58px] rounded-xl border-2 border-brand-100 bg-cream overflow-hidden transition-all hover:border-brand-300 focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-200 focus-within:shadow-[0_0_0_4px_rgba(45,139,110,0.08)]"
              dir="ltr"
            >
              <input
                id="proof-amount"
                type="text"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="flex-1 min-w-0 bg-transparent px-3.5 lg:px-5 text-base lg:text-lg font-extrabold lg:font-black tracking-wide text-ink tabular-nums outline-none placeholder:text-ink-soft/40"
                dir="ltr"
                maxLength={40}
                placeholder="0"
                autoComplete="off"
                required
              />
              <div className="w-[96px] sm:w-[110px] flex-shrink-0 border-s-2 border-brand-100 bg-white flex">
                <CurrencySelect
                  variant="attached"
                  value={currency}
                  onChange={setCurrency}
                  placeholder={p.currencyLabel}
                  ariaLabel={p.currencyLabel}
                  searchPlaceholder={p.currencySearch}
                  id="proof-currency"
                  disabled={submitting}
                  locale={locale}
                />
              </div>
            </div>
            <p
              className="text-[10px] text-ink-soft/70 mt-1"
              dir={isAr ? "rtl" : "ltr"}
            >
              {p.amountHint}
              {selectedCurrency
                ? ` — ${selectedCurrency.code} · ${
                    isAr ? selectedCurrency.nameAr : selectedCurrency.nameEn
                  }`
                : ""}
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink-soft mb-1.5">
              {p.image}
            </label>
            <label
              className={cn(
                "relative flex flex-col items-center justify-center gap-2 p-5 rounded-xl border-2 border-dashed transition",
                compressing
                  ? "cursor-wait border-brand-300 bg-brand-50/40"
                  : (previewUrl || imageData)
                    ? "cursor-pointer border-brand-400 bg-brand-50/50"
                    : "cursor-pointer border-brand-100 bg-cream hover:border-brand-300"
              )}
              aria-busy={compressing}
            >
              {compressing ? (
                <div className="flex flex-col items-center gap-2 text-brand-600">
                  <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                  <span className="text-xs font-bold text-brand-700">
                    {p.processing}
                  </span>
                  <span className="text-[10px] text-ink-soft/60">
                    {p.processingHint}
                  </span>
                </div>
              ) : (
                <>
                  <Upload className="h-5 w-5 text-brand-500" aria-hidden="true" />
                  <span className="text-xs text-ink-soft text-center">
                    {imageName || p.image}
                  </span>
                  <span className="text-[10px] text-ink-soft/60">{p.imageHint}</span>
                </>
              )}
              <input
                type="file"
                accept="image/jpeg,image/png"
                className="sr-only"
                disabled={compressing}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleImage(f);
                }}
              />
            </label>
            {(previewUrl || imageData) && (
              <div className="mt-2 flex items-center gap-3 p-2.5 bg-cream rounded-lg">
                {/* Plain <img> — avoids the next/image dev-mode
                    overhead on a base64 data URL and works equally
                    well with the temporary object: URL preview. */}
                <img
                  src={previewUrl || imageData}
                  alt={imageName}
                  className="w-12 h-12 rounded-lg object-cover border border-brand-100"
                />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold text-ink truncate">
                    {imageName}
                  </p>
                  <p
                    className="text-[10px] text-ink-soft/70 flex items-center gap-1"
                    dir={isAr ? "rtl" : "ltr"}
                  >
                    {compressing ? (
                      <>
                        <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                        {p.processingHint}
                      </>
                    ) : (
                      <>
                        <Check
                          className="h-3 w-3 text-brand-500"
                          aria-hidden="true"
                        />
                        {p.imageReady}
                      </>
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (previewUrl) URL.revokeObjectURL(previewUrl);
                    setPreviewUrl("");
                    setImageData("");
                    setImageName("");
                  }}
                  disabled={compressing}
                  className="text-xs text-coral-500 hover:text-coral-600 font-semibold disabled:opacity-50 disabled:hover:text-coral-500"
                >
                  {isAr ? "إزالة" : "Remove"}
                </button>
              </div>
            )}
          </div>

          {/* Error */}
          {error && (
            <p className="text-xs font-bold text-coral-600 bg-coral-400/10 rounded-xl px-3 py-2.5 flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-coral-500 flex-shrink-0" />
              {error}
            </p>
          )}

          {/* Footer */}
          <div className="flex items-center gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting || compressing}
              className="flex-1 py-3 px-4 rounded-xl bg-cream hover:bg-cream-dark text-ink font-bold text-sm transition disabled:opacity-50"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={submitting || compressing}
              className="flex-1 py-3 px-4 rounded-xl text-white font-bold text-sm transition disabled:opacity-60 flex items-center justify-center gap-2 btn-primary"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {p.submitting}
                </>
              ) : compressing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {p.processing}
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  {p.submit}
                </>
              )}
            </button>
          </div>

          <p className="text-[10px] text-ink-soft/60 text-center flex items-center justify-center gap-1.5">
            <Phone className="h-3 w-3" />
            {p.privacy}
          </p>
        </form>
        )}
      </div>
    </div>
  );
}

// ============================================================
// ReceiptRow — one label/value row of the confirmation receipt
// summary card.
// ============================================================
function ReceiptRow({
  label,
  value,
  strong = false,
  ltr = false,
  muted = false,
}: {
  label: string;
  value: string;
  strong?: boolean;
  ltr?: boolean;
  muted?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-2.5">
      <span className="text-xs font-bold text-ink-soft flex-shrink-0">
        {label}
      </span>
      <span
        dir={ltr ? "ltr" : undefined}
        className={cn(
          "text-end min-w-0 truncate",
          strong
            ? "text-base font-extrabold text-brand-700 tabular-nums"
            : "text-sm font-bold text-ink",
          muted && "text-ink-soft/60 font-semibold"
        )}
      >
        {value}
      </span>
    </div>
  );
}

// ============================================================
// StepItem — one step of the "what happens next" timeline.
//   • done   → filled brand seal (green) + "تم" chip
//   • active → filled gold seal (in progress)
//   • todo   → outlined neutral seal
// All seals sit on the same vertical rail (rendered by the
// parent) so the timeline reads left-to-right of progress.
// ============================================================
function StepItem({
  state,
  icon,
  title,
  desc,
  doneLabel,
}: {
  state: "done" | "active" | "todo";
  icon: React.ReactNode;
  title: string;
  desc: string;
  doneLabel: string;
}) {
  return (
    <li className="relative flex items-start gap-3">
      <span
        className={cn(
          "relative z-10 w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0",
          state === "done" &&
            "bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-[0_4px_14px_-6px_rgba(30,107,92,0.55)]",
          state === "active" &&
            "bg-gradient-to-br from-gold-400 to-gold-500 text-white shadow-[0_4px_14px_-6px_rgba(232,153,71,0.55)]",
          state === "todo" &&
            "bg-white border-2 border-brand-100 text-ink-soft"
        )}
      >
        {icon}
      </span>
      <div className="min-w-0 pt-0.5">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-bold text-ink">{title}</span>
          {state === "done" && (
            <span className="text-[9px] font-bold text-brand-700 bg-brand-50 border border-brand-100 rounded-full px-2 py-0.5">
              {doneLabel}
            </span>
          )}
        </div>
        <p className="text-xs text-ink-soft mt-0.5 leading-relaxed">{desc}</p>
      </div>
    </li>
  );
}
