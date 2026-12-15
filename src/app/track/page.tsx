"use client";

import { useState, useEffect, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import {
  Search,
  Hash,
  Check,
  Clock,
  XCircle,
  Ban,
  Loader2,
  RefreshCw,
  ArrowRight,
  ArrowLeft,
  Calendar,
  Wallet,
  Copy,
  AlertCircle,
  FileCheck2,
} from "lucide-react";
import { useLanguage } from "@/components/providers/language-provider";
import { Navbar } from "@/components/site/navbar";
import { MobileMenu } from "@/components/site/mobile-menu";
import { Footer } from "@/components/site/footer";
import { BackToTop } from "@/components/site/back-to-top";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

// ============================================================
// Public Donation Proof Tracking Page — /track?code=XXX
// ------------------------------------------------------------
// Lets a donor check the status of their submitted proof using
// the 8-char tracking code they received in the premium receipt
// after submitting a donation proof on /donate.
//
// The page is fully bilingual, premium-styled, and matches the
// site's design tokens. The donor can:
//   • Enter their code manually (8-char alnum, auto-uppercase)
//   • Or arrive via /track?code=XXX (auto-submits on load)
//   • See a premium status card with the 3-step timeline
//   • See their proof summary (first name, method, amount)
//   • See the admin's rejection note (only when REJECTED)
//   • Copy the code for their records
//   • Submit a new proof (link to /donate)
//
// The lookup hits GET /api/proofs/track?code=XXX (rate limited
// 10/min/IP, indexed, opaque 404 to prevent enumeration).
// ============================================================

interface TimelineStep {
  key: "received" | "review" | "decision";
  state: "done" | "active" | "todo";
  label: string;
  labelEn: string;
}

interface ProofStatus {
  trackingCode: string;
  status: "PENDING" | "REVIEWED" | "CONFIRMED" | "REJECTED" | "CANCELLED";
  donorFirstName: string;
  method: string;
  amount: string | null;
  currency: string | null;
  createdAt: string;
  reviewedAt: string | null;
  adminNote: string | null;
  timeline: TimelineStep[];
}

interface TrackResponse {
  success?: boolean;
  proof?: ProofStatus;
  error?: string;
  remaining?: number;
}

const CODE_LENGTH = 8;
const CODE_REGEX = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/;

export default function TrackPage() {
  const { t, locale, dir } = useLanguage();
  const isAr = locale === "ar";
  const isRtl = dir === "rtl";
  const searchParams = useSearchParams();
  const initialCode = (searchParams.get("code") || "").toUpperCase();

  const [code, setCode] = useState(initialCode);
  const [status, setStatus] = useState<"idle" | "loading" | "found" | "notFound" | "error">(
    initialCode ? "loading" : "idle"
  );
  const [proof, setProof] = useState<ProofStatus | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>("");
  const [codeCopied, setCodeCopied] = useState(false);

  const lookup = useCallback(
    async (codeToLookup: string) => {
      if (!CODE_REGEX.test(codeToLookup)) {
        setStatus("error");
        setErrorMsg(
          isAr ? "الكود يجب أن يكون 8 أحرف من الأبجدية المسموح بها" : "Code must be 8 chars from the allowed alphabet"
        );
        return;
      }
      setStatus("loading");
      setErrorMsg("");
      try {
        const res = await fetch(
          `/api/proofs/track?code=${encodeURIComponent(codeToLookup)}`,
          { cache: "no-store" }
        );
        const data: TrackResponse = await res.json().catch(() => ({}));
        if (res.ok && data.success && data.proof) {
          setProof(data.proof);
          setStatus("found");
        } else if (res.status === 404) {
          setStatus("notFound");
          setErrorMsg(
            isAr
              ? "لم يتم العثور على إثبات بهذا الكود. تأكد من إدخال الكود بشكل صحيح."
              : "No proof found with this code. Make sure you entered it correctly."
          );
        } else if (res.status === 400) {
          setStatus("error");
          setErrorMsg(
            isAr
              ? "صيغة الكود غير صحيحة. يجب أن يكون 8 أحرف."
              : "Invalid code format. Must be 8 characters."
          );
        } else if (res.status === 429) {
          setStatus("error");
          setErrorMsg(
            isAr
              ? "محاولات كثيرة جداً. حاول مرة أخرى بعد دقيقة."
              : "Too many attempts. Try again in a minute."
          );
        } else {
          setStatus("error");
          setErrorMsg(data.error || (isAr ? "حدث خطأ" : "An error occurred"));
        }
      } catch {
        setStatus("error");
        setErrorMsg(
          isAr
            ? "تعذّر الاتصال بالخادم. تحقق من اتصالك بالإنترنت."
            : "Failed to connect to the server. Check your internet."
        );
      }
    },
    [isAr]
  );

  // Auto-lookup when arriving via /track?code=XXX
  useEffect(() => {
    if (initialCode && CODE_REGEX.test(initialCode)) {
      lookup(initialCode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCode]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    lookup(code.toUpperCase());
  };

  const handleCodeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    // Auto-uppercase + filter to the SAME alphabet the API
    // accepts (no ambiguous 0/O/1/I/L). Single pass — the regex
    // matches the API's Zod regex exactly (source of truth), so
    // the client + server agree on what's allowed char-by-char
    // (the previous two-pass `[^A-Z2-9]` then `[01OIL]` filter was
    // functionally equivalent but harder to read + maintain).
    const upper = e.target.value.toUpperCase();
    const filtered = upper.replace(
      /[^ABCDEFGHJKMNPQRSTUVWXYZ23456789]/g,
      ""
    );
    setCode(filtered.slice(0, CODE_LENGTH));
  };

  // copyCode — handles the case where the Clipboard API is
  // unavailable (HTTP context, old browsers, sandboxed iframes)
  // by falling back to the deprecated-but-functional
  // `document.execCommand("copy")` with a hidden <textarea>. The
  // final catch-all surfaces a clear "copy manually" message so
  // the donor is never left wondering why nothing happened.
  const copyCode = async () => {
    if (!proof) return;
    const text = proof.trackingCode;
    // Modern path — async Clipboard API (HTTPS-only in most browsers).
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        toast.success(isAr ? "تم نسخ الكود" : "Code copied");
        setCodeCopied(true);
        setTimeout(() => setCodeCopied(false), 2000);
        return;
      } catch {
        // Fall through to the legacy path — some browsers throw
        // even when the API exists (e.g. permissions denied).
      }
    }
    // Legacy fallback — execCommand. Works in non-HTTPS contexts
    // (older browsers, HTTP preview) and is still functional in
    // all modern engines even though it's deprecated.
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "0";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      if (ok) {
        toast.success(isAr ? "تم نسخ الكود" : "Code copied");
        setCodeCopied(true);
        setTimeout(() => setCodeCopied(false), 2000);
        return;
      }
    } catch {
      // ignore — the final toast below tells the donor.
    }
    toast.error(
      isAr
        ? "تعذّر نسخ الكود تلقائياً — انسخه يدوياً"
        : "Couldn't copy automatically — please copy manually"
    );
  };

  return (
    <>
      <Navbar />
      <MobileMenu />

      <div className="min-h-screen flex flex-col pt-16 md:pt-20">
        {/* ============================================================
            PREMIUM HERO HEADER (Task 26 — Job C) — large gradient
            background (brand → gold) with a subtle pattern overlay,
            a Search icon in a white circle, a large bold bilingual
            heading, and a lighter-weight subtitle. Mirrors the
            donate page's hero so the donor feels continuity: both
            pages deal with the SAME donation tracking flow.
            ============================================================ */}
        <section className="relative overflow-hidden">
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(135deg, #0A2A24 0%, #0F3D34 45%, #155448 75%, #1E6B5C 100%)",
            }}
          />
          <div className="absolute inset-0 pattern-grid-dark opacity-30 pointer-events-none" />
          <div className="absolute -top-24 -right-24 w-96 h-96 bg-gold-400 rounded-full shape-blob opacity-25 pointer-events-none" />
          <div className="absolute -bottom-24 -left-24 w-80 h-80 bg-brand-400 rounded-full shape-blob opacity-30 pointer-events-none" />

          <div className="relative max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-12 md:py-16 text-center">
            {/* Search icon in a white circle */}
            <div className="w-20 h-20 md:w-24 md:h-24 rounded-full bg-white/15 backdrop-blur-sm flex items-center justify-center mx-auto mb-5 shadow-glow ring-4 ring-white/10">
              <div className="w-14 h-14 md:w-16 md:h-16 rounded-full bg-gradient-to-br from-gold-400 to-gold-500 flex items-center justify-center shadow-lg">
                <Search className="h-7 w-7 md:h-8 md:w-8 text-white" strokeWidth={2.5} />
              </div>
            </div>

            {/* Bilingual heading + subtitle */}
            <h1 className="font-display font-bold text-3xl md:text-4xl lg:text-5xl text-white leading-tight mb-3">
              {isAr ? "تتبع حالة تبرعك" : "Track Your Donation"}
            </h1>
            <p className="text-white/75 text-sm md:text-base leading-relaxed max-w-xl mx-auto">
              {isAr
                ? "أدخل كود المتابعة الذي حصلت عليه بعد إرسال إثبات التبرع لمعرفة الحالة الحالية."
                : "Enter the tracking code you received after submitting your donation proof to check its current status."}
            </p>
          </div>
        </section>

        <main className="flex-1 py-10 md:py-14 relative overflow-hidden">
          {/* Decorative blobs */}
          <div className="absolute top-0 inset-inline-end-0 w-80 h-80 bg-brand-100 rounded-full shape-blob opacity-20 pointer-events-none" />
          <div className="absolute bottom-0 inset-inline-start-0 w-72 h-72 bg-gold-100 rounded-full shape-blob opacity-20 pointer-events-none" />

          <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 relative">
            {/* Search form */}
            <form
              onSubmit={handleSubmit}
              className="bg-white rounded-3xl shadow-premium border border-brand-50 p-6 md:p-8 mb-6 -mt-8 md:-mt-12 relative z-10"
            >
              <label
                htmlFor="tracking-code"
                className="block text-xs lg:text-sm font-bold text-ink-soft mb-2"
              >
                {isAr ? "كود المتابعة" : "Tracking Code"}
              </label>
              <div className="flex items-stretch gap-2">
                <div className="flex-1 relative">
                  <Hash className="absolute top-1/2 -translate-y-1/2 h-5 w-5 text-ink-soft ltr:left-4 rtl:right-4 pointer-events-none" />
                  <input
                    id="tracking-code"
                    type="text"
                    value={code}
                    onChange={handleCodeChange}
                    placeholder="ABCDEFGH"
                    maxLength={CODE_LENGTH}
                    autoComplete="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    dir="ltr"
                    className="w-full h-14 lg:h-16 bg-cream border-2 border-brand-100 rounded-xl ltr:pl-12 rtl:pr-12 ltr:pr-4 rtl:pl-4 font-mono text-xl lg:text-2xl font-black text-brand-800 tracking-[0.25em] text-center outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-200 transition placeholder:text-ink-soft/30 placeholder:tracking-widest placeholder:font-bold"
                    aria-label={isAr ? "كود المتابعة" : "Tracking code"}
                    required
                  />
                </div>
                <button
                  type="submit"
                  disabled={code.length !== CODE_LENGTH || status === "loading"}
                  className="px-5 lg:px-6 rounded-xl bg-gradient-to-l from-brand-500 to-brand-600 text-white font-bold text-sm hover:from-brand-600 hover:to-brand-700 transition shadow-md disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-2"
                >
                  {status === "loading" ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <Search className="h-5 w-5" />
                  )}
                  <span className="hidden sm:inline">
                    {isAr ? "تتبع" : "Track"}
                  </span>
                </button>
              </div>
            </form>

            {/* Loading state — premium with fade-in */}
            {status === "loading" && (
              <div className="bg-white rounded-3xl shadow-premium border border-brand-50 p-14 text-center animate-methods-fade">
                <div className="w-20 h-20 rounded-full bg-gradient-to-br from-brand-50 to-gold-50 flex items-center justify-center mx-auto mb-5">
                  <Loader2 className="h-10 w-10 animate-spin text-brand-500" strokeWidth={2} />
                </div>
                <h2 className="font-display font-bold text-base text-ink mb-1">
                  {isAr ? "جاري البحث عن إثباتك..." : "Looking up your proof..."}
                </h2>
                <p className="text-xs text-ink-soft">
                  {isAr
                    ? "لحظة من فضلك، نتحقق من قاعدة البيانات"
                    : "Just a moment — verifying against our records"}
                </p>
              </div>
            )}

            {/* Not found / error — premium with fade-in */}
            {(status === "notFound" || status === "error") && (
              <div className="bg-white rounded-3xl shadow-premium border border-coral-400/30 p-10 text-center animate-methods-fade">
                <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-coral-400/15 to-coral-400/5 flex items-center justify-center mx-auto mb-5 ring-4 ring-coral-400/5">
                  <AlertCircle className="h-10 w-10 text-coral-500" strokeWidth={1.75} />
                </div>
                <h2 className="font-display font-bold text-xl text-ink mb-2">
                  {status === "notFound"
                    ? isAr
                      ? "لم يتم العثور على الإثبات"
                      : "Proof Not Found"
                    : isAr
                      ? "تعذّر البحث"
                      : "Lookup Failed"}
                </h2>
                <p className="text-sm text-ink-soft mb-6 max-w-md mx-auto leading-relaxed">
                  {errorMsg}
                </p>
                <button
                  onClick={() => {
                    setCode("");
                    setStatus("idle");
                    setErrorMsg("");
                  }}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-l from-brand-500 to-brand-600 text-white text-sm font-bold hover:from-brand-600 hover:to-brand-700 transition shadow-md"
                >
                  <RefreshCw className="h-4 w-4" />
                  {isAr ? "محاولة مرة أخرى" : "Try again"}
                </button>
              </div>
            )}

            {/* Found — premium status card */}
            {status === "found" && proof && (
              <div className="space-y-4 animate-methods-fade">
                {/* Status header — premium: larger, more breathing room,
                    larger status chip with icon, prominent tracking
                    code badge. */}
                <div
                  className="rounded-3xl overflow-hidden shadow-premium border border-brand-100"
                >
                  <div
                    className={cn(
                      "px-6 md:px-8 py-6 md:py-7 flex items-center justify-between gap-4",
                      getStatusBg(proof.status)
                    )}
                  >
                    <div className="flex items-center gap-3 md:gap-4 min-w-0">
                      <div className={cn("w-14 h-14 md:w-16 md:h-16 rounded-2xl flex items-center justify-center flex-shrink-0 shadow-md ring-4 ring-white/40", getStatusIconBg(proof.status))}>
                        {getStatusIcon(proof.status)}
                      </div>
                      <div className="min-w-0">
                        <div className={cn("text-[11px] md:text-xs font-bold tracking-wide uppercase", getStatusSubText(proof.status))}>
                          {isAr ? "الحالة الحالية" : "Current Status"}
                        </div>
                        <div className={cn("font-display font-bold text-xl md:text-2xl leading-tight mt-0.5", getStatusText(proof.status))}>
                          {getStatusLabel(proof.status, isAr)}
                        </div>
                      </div>
                    </div>
                    {/* Tracking code badge (always visible) */}
                    <div className="text-end flex-shrink-0">
                      <div className="text-[10px] md:text-[11px] text-ink-soft/70 font-bold tracking-wide uppercase">
                        {isAr ? "الكود" : "Code"}
                      </div>
                      <div className="font-mono text-base md:text-lg font-black text-brand-800 tracking-[0.15em] mt-0.5 px-2 py-1 rounded-lg bg-white/70 border border-brand-100 inline-block" dir="ltr">
                        {proof.trackingCode}
                      </div>
                    </div>
                  </div>

                  {/* Proof summary — premium 2-col grid with subtle dividers */}
                  <div className="p-6 md:p-8 bg-white">
                    <p className="text-[11px] font-bold text-ink-soft uppercase tracking-wide mb-3 flex items-center gap-1.5">
                      <FileCheck2 className="h-3.5 w-3.5 text-brand-500" />
                      {isAr ? "تفاصيل الإثبات" : "Proof Details"}
                    </p>
                    <div className="grid grid-cols-2 gap-3 mb-6">
                      <div className="p-3.5 rounded-xl bg-cream/60 border border-brand-50 hover:border-brand-100 transition">
                        <p className="text-[10px] font-bold text-ink-soft uppercase tracking-wide mb-1">
                          {isAr ? "الاسم" : "Name"}
                        </p>
                        <p className="text-sm font-bold text-ink truncate">
                          {proof.donorFirstName}
                        </p>
                      </div>
                      <div className="p-3.5 rounded-xl bg-cream/60 border border-brand-50 hover:border-brand-100 transition">
                        <p className="text-[10px] font-bold text-ink-soft uppercase tracking-wide mb-1 flex items-center gap-1">
                          <Wallet className="h-3 w-3" />
                          {isAr ? "الوسيلة" : "Method"}
                        </p>
                        <p className="text-sm font-bold text-ink truncate">
                          {proof.method}
                        </p>
                      </div>
                      {proof.amount && (
                        <div className="p-3.5 rounded-xl bg-gold-50 border border-gold-100 hover:border-gold-200 transition">
                          <p className="text-[10px] font-bold text-gold-700 uppercase tracking-wide mb-1">
                            {isAr ? "المبلغ" : "Amount"}
                          </p>
                          <p className="text-sm font-bold text-gold-800 tabular-nums" dir="ltr">
                            {proof.amount}
                          </p>
                        </div>
                      )}
                      <div className={cn("p-3.5 rounded-xl bg-cream/60 border border-brand-50 hover:border-brand-100 transition", !proof.amount && "col-span-2")}>
                        <p className="text-[10px] font-bold text-ink-soft uppercase tracking-wide mb-1 flex items-center gap-1">
                          <Calendar className="h-3 w-3" />
                          {isAr ? "تاريخ الإرسال" : "Submitted"}
                        </p>
                        <p className="text-sm font-bold text-ink" dir={isRtl ? "rtl" : "ltr"}>
                          {new Date(proof.createdAt).toLocaleDateString(
                            isAr ? "ar-SD" : "en-GB",
                            { year: "numeric", month: "short", day: "numeric" }
                          )}
                        </p>
                      </div>
                    </div>

                    {/* Rejection note (only when REJECTED) — premium */}
                    {proof.status === "REJECTED" && proof.adminNote && (
                      <div className="p-4 md:p-5 rounded-2xl bg-gradient-to-br from-coral-400/10 to-coral-400/5 border border-coral-400/30 mb-6">
                        <p className="text-[11px] font-bold text-coral-700 uppercase tracking-wide mb-2 flex items-center gap-1.5">
                          <AlertCircle className="h-3.5 w-3.5" />
                          {isAr ? "ملاحظة من المراجع" : "Reviewer Note"}
                        </p>
                        <p className="text-sm text-ink leading-relaxed whitespace-pre-wrap">
                          {proof.adminNote}
                        </p>
                      </div>
                    )}

                    {/* Premium 3-step timeline — larger polished seals
                        (done=brand gradient, active=gold gradient
                        with pulse, todo=neutral). */}
                    <div className="mb-6">
                      <p className="text-xs font-bold text-ink-soft mb-4 uppercase tracking-wide flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 text-gold-500" />
                        {isAr ? "مراحل المراجعة" : "Review Stages"}
                      </p>
                      <div className="relative">
                        {/* Connecting rail */}
                        <span
                          aria-hidden
                          className="absolute top-6 bottom-6 start-[21px] w-0.5 rounded-full bg-brand-100/80"
                        />
                        <ol className="space-y-4">
                          {proof.timeline.map((step) => (
                            <li key={step.key} className="relative flex items-start gap-3.5">
                              <span
                                className={cn(
                                  "relative z-10 w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0",
                                  step.state === "done" &&
                                    "bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-[0_4px_14px_-6px_rgba(30,107,92,0.55)] ring-4 ring-brand-50",
                                  step.state === "active" &&
                                    "bg-gradient-to-br from-gold-400 to-gold-500 text-white shadow-[0_4px_14px_-6px_rgba(232,153,71,0.55)] ring-4 ring-gold-50 animate-pulse",
                                  step.state === "todo" &&
                                    "bg-white border-2 border-brand-100 text-ink-soft ring-4 ring-white"
                                )}
                              >
                                {step.state === "done" ? (
                                  <Check className="h-5 w-5" strokeWidth={3} />
                                ) : step.state === "active" ? (
                                  <Loader2 className="h-5 w-5 animate-spin" />
                                ) : (
                                  <Clock className="h-5 w-5" />
                                )}
                              </span>
                              <div className="min-w-0 pt-2">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-sm font-bold text-ink">
                                    {isAr ? step.label : step.labelEn}
                                  </span>
                                  {step.state === "done" && (
                                    <span className="text-[10px] font-bold text-brand-700 bg-brand-50 border border-brand-100 rounded-full px-2.5 py-0.5">
                                      {isAr ? "تم" : "Done"}
                                    </span>
                                  )}
                                  {step.state === "active" && (
                                    <span className="text-[10px] font-bold text-gold-700 bg-gold-50 border border-gold-100 rounded-full px-2.5 py-0.5 animate-pulse">
                                      {isAr ? "جارٍ" : "Active"}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </li>
                          ))}
                        </ol>
                      </div>
                    </div>

                    {/* Action row */}
                    <div className="flex flex-col sm:flex-row gap-2.5 pt-3 border-t border-brand-100">
                      <button
                        onClick={copyCode}
                        className="flex-1 inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-white border border-brand-200 text-xs font-bold text-brand-700 hover:bg-brand-50 transition"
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
                        href="/donate"
                        className="flex-1 inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-gradient-to-l from-brand-500 to-brand-600 text-xs font-bold text-white hover:from-brand-600 hover:to-brand-700 transition shadow-sm"
                      >
                        <FileCheck2 className="h-3.5 w-3.5" />
                        {isAr ? "إرسال إثبات جديد" : "Submit new proof"}
                      </a>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Idle state — helpful info, premium with gradient
                numbered circles + CTA at the end */}
            {status === "idle" && (
              <div className="bg-white rounded-3xl shadow-premium border border-brand-50 p-6 md:p-8 animate-methods-fade">
                <h2 className="font-display font-bold text-lg md:text-xl text-ink mb-5 flex items-center gap-2.5">
                  <span className="inline-block w-1.5 h-6 rounded-full bg-gradient-to-b from-brand-500 to-gold-400" />
                  {isAr ? "كيف أحصل على كود المتابعة؟" : "How do I get a tracking code?"}
                </h2>
                <ol className="space-y-4 mb-6">
                  <li className="flex items-start gap-3.5">
                    <span className="flex-shrink-0 w-9 h-9 rounded-full bg-gradient-to-br from-brand-500 to-brand-700 text-white text-sm font-bold flex items-center justify-center shadow-md ring-4 ring-brand-50">
                      1
                    </span>
                    <p className="text-sm text-ink-soft leading-relaxed pt-1.5">
                      {isAr
                        ? "اذهب إلى صفحة التبرع واختر وسيلة التبرع المناسبة."
                        : "Go to the donate page and choose your preferred donation method."}
                    </p>
                  </li>
                  <li className="flex items-start gap-3.5">
                    <span className="flex-shrink-0 w-9 h-9 rounded-full bg-gradient-to-br from-brand-500 to-brand-700 text-white text-sm font-bold flex items-center justify-center shadow-md ring-4 ring-brand-50">
                      2
                    </span>
                    <p className="text-sm text-ink-soft leading-relaxed pt-1.5">
                      {isAr
                        ? "بعد إتمام التحويل، اضغط «إرسال إثبات التبرع» واملأ النموذج."
                        : "After completing the transfer, click \"Send donation proof\" and fill out the form."}
                    </p>
                  </li>
                  <li className="flex items-start gap-3.5">
                    <span className="flex-shrink-0 w-9 h-9 rounded-full bg-gradient-to-br from-gold-400 to-gold-500 text-white text-sm font-bold flex items-center justify-center shadow-md ring-4 ring-gold-50">
                      3
                    </span>
                    <p className="text-sm text-ink-soft leading-relaxed pt-1.5">
                      {isAr
                        ? "بعد الإرسال، ستحصل على كود متابعة من 8 أحرف — احتفظ به."
                        : "After submission, you'll receive an 8-char tracking code — keep it safe."}
                    </p>
                  </li>
                  <li className="flex items-start gap-3.5">
                    <span className="flex-shrink-0 w-9 h-9 rounded-full bg-gradient-to-br from-gold-400 to-gold-500 text-white text-sm font-bold flex items-center justify-center shadow-md ring-4 ring-gold-50">
                      4
                    </span>
                    <p className="text-sm text-ink-soft leading-relaxed pt-1.5">
                      {isAr
                        ? "عد إلى هذه الصفحة لاحقاً، أدخل الكود وتابع حالة تبرعك."
                        : "Return to this page later, enter the code, and track your donation status."}
                    </p>
                  </li>
                </ol>
                <div className="pt-5 border-t border-brand-100">
                  <a
                    href="/donate"
                    className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-gradient-to-l from-brand-500 to-brand-600 text-white text-sm font-bold hover:from-brand-600 hover:to-brand-700 transition shadow-md"
                  >
                    <FileCheck2 className="h-4 w-4" />
                    {isAr ? "اذهب إلى صفحة التبرع" : "Go to donate page"}
                    {isRtl ? <ArrowLeft className="h-4 w-4" /> : <ArrowRight className="h-4 w-4" />}
                  </a>
                </div>
              </div>
            )}
          </div>
        </main>

        <Footer />
      </div>

      <BackToTop />
    </>
  );
}

// ============================================================
// Status helpers — bilingual labels + Tailwind classes per status
// ============================================================
function getStatusLabel(status: string, isAr: boolean): string {
  const map: Record<string, { ar: string; en: string }> = {
    PENDING: { ar: "قيد الانتظار", en: "Pending" },
    REVIEWED: { ar: "قيد المراجعة", en: "Under Review" },
    CONFIRMED: { ar: "تم التأكيد", en: "Confirmed" },
    REJECTED: { ar: "مرفوض", en: "Rejected" },
    CANCELLED: { ar: "ملغي", en: "Cancelled" },
  };
  return map[status] ? (isAr ? map[status].ar : map[status].en) : status;
}

function getStatusBg(status: string): string {
  switch (status) {
    case "CONFIRMED":
      return "bg-gradient-to-r from-brand-50 to-brand-100/50";
    case "REJECTED":
      return "bg-gradient-to-r from-coral-400/10 to-coral-400/5";
    case "CANCELLED":
      return "bg-gradient-to-r from-slate-100 to-slate-50";
    case "REVIEWED":
      return "bg-gradient-to-r from-gold-50 to-gold-100/50";
    default:
      return "bg-gradient-to-r from-cream to-brand-50/50";
  }
}

function getStatusIconBg(status: string): string {
  switch (status) {
    case "CONFIRMED":
      return "bg-gradient-to-br from-brand-500 to-brand-700 text-white";
    case "REJECTED":
      return "bg-gradient-to-br from-coral-500 to-coral-600 text-white";
    case "CANCELLED":
      return "bg-gradient-to-br from-slate-400 to-slate-500 text-white";
    case "REVIEWED":
      return "bg-gradient-to-br from-gold-400 to-gold-500 text-white";
    default:
      return "bg-gradient-to-br from-cream-dark to-cream text-ink-soft";
  }
}

function getStatusIcon(status: string): React.ReactNode {
  switch (status) {
    case "CONFIRMED":
      return <Check className="h-6 w-6" strokeWidth={2.5} />;
    case "REJECTED":
      return <XCircle className="h-6 w-6" strokeWidth={2.5} />;
    case "CANCELLED":
      return <Ban className="h-6 w-6" strokeWidth={2.5} />;
    case "REVIEWED":
      return <Loader2 className="h-6 w-6" />;
    default:
      return <Clock className="h-6 w-6" strokeWidth={2.5} />;
  }
}

function getStatusText(status: string): string {
  switch (status) {
    case "CONFIRMED":
      return "text-brand-700";
    case "REJECTED":
      return "text-coral-700";
    case "CANCELLED":
      return "text-slate-600";
    case "REVIEWED":
      return "text-gold-700";
    default:
      return "text-ink-soft";
  }
}

function getStatusSubText(status: string): string {
  switch (status) {
    case "CONFIRMED":
      return "text-brand-600";
    case "REJECTED":
      return "text-coral-600";
    case "CANCELLED":
      return "text-slate-500";
    case "REVIEWED":
      return "text-gold-600";
    default:
      return "text-ink-soft/70";
  }
}
