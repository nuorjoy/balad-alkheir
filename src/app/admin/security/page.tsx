"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
  X,
} from "lucide-react";
import { useAdminLanguage } from "@/lib/admin/admin-language-provider";
import { adminApiUrl, adminPath } from "@/lib/admin/admin-path";
import { cn } from "@/lib/utils";
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  PASSWORD_RULE_LABELS,
  PASSWORD_STRENGTH_LABELS,
  scorePasswordStrength,
  validatePasswordPolicy,
  type PasswordRuleCode,
} from "@/lib/password-policy";

// ============================================================
// First-run password rotation page (/security) — PREMIUM
// ------------------------------------------------------------
// SERVER-ENFORCED FLOW: while an admin still uses the seeded default
// password, EVERY admin API call outside the auth endpoints returns
// 403 { code: PASSWORD_MUST_CHANGE } (requireAdmin gate). This page
// is the landing target of that flow: a standalone, data-fetch-free
// rotation form (the change-password API is exempt from the gate by
// design) so a default-password admin is never dead-ended.
//
// STRICT POLICY (round 28): the rotation enforces the shared
// password policy (src/lib/password-policy.ts) — 10+ chars, upper +
// lower case, digit, symbol, no spaces, not common/predictable,
// different from the current password. The exact same rules run
// SERVER-SIDE in the change-password API (a crafted request can
// never install a weak password), and the server additionally
// verifies the password does not contain the account's username /
// email — surfaced bilingually when it rejects.
//
// ROUND 30 — PREMIUM REDESIGN + ICON ALIGNMENT FIX:
//   • FIELD ICONS: the previous `absolute inset-y-0 … h-4` was
//     over-constrained (CSS resolves top+height and IGNORES
//     `bottom` for absolutely-positioned elements) → the Lock/
//     KeyRound/ShieldCheck icons painted at the TOP of each input.
//     Every in-field element now uses `top-1/2 -translate-y-1/2`
//     (icon seats, eye toggles, match-check) — pixel-dead vertical
//     centering in every field, both directions, at every width.
//   • Icon "seats": each field's glyph sits in a tinted rounded
//     seat that brightens on focus (peer-focus) — premium and it
//     makes the vertical centering obvious.
//   • Ambient background (clipped orbs + dot grid), halo emblem
//     with gold lock badge, gradient card accent, entrance/success
//     animations (globals.css `sec-*` keyframes, reduced-motion
//     safe), strength pill, refined checklist + submit.
//   • Logic untouched: same validation, submit handler, structured
//     server rejections, bilingual strings, RTL/LTR parity.
//
// ROUND 31 — LIVE SERVER VALIDATION + PRO MOTION:
//   • STRENGTH FIX: scorePasswordStrength was mathematically
//     capped at 80 while "strong" starts at 85 — the meter could
//     NEVER show قوية/Strong. The policy module is recalibrated
//     (length 45 + classes 40 + variety 15) so a genuinely strong
//     password now lights the 4th emerald segment.
//   • LIVE SERVER CHECK: NEW debounced companion endpoint
//     /api/admin/auth/validate-password runs the STRICT policy
//     SERVER-SIDE (with the account's username/email context —
//     rules the client physically cannot evaluate) ~550ms after
//     typing pauses. The checklist reflects the server's verdict
//     in real time; submit still re-validates (defense-in-depth).
//   • PRO ANIMATIONS: staggered field entrances, checklist
//     state-flip pops, live server-check pulse, requirements
//     progress counter, submit shimmer sweep, strong-meter glow,
//     flowing accent bar — all prefers-reduced-motion safe.
// ============================================================

type RotationStrings = {
  title: string;
  subtitle: string;
  current: string;
  next: string;
  confirm: string;
  submit: string;
  submitting: string;
  mismatch: string;
  currentWrong: string;
  successTitle: string;
  successBody: string;
  note: string;
  requirementsTitle: string;
  serverVerified: string;
  capsLock: string;
  rateLimited: string;
  serverRejected: string;
  backToLogin: string;
  serverChecking: string;
  serverOk: string;
  serverIssue: string;
};

const STRINGS: Record<"ar" | "en", RotationStrings> = {
  ar: {
    title: "تغيير كلمة المرور الإلزامي",
    subtitle:
      "لأمان حسابك، يجب تغيير كلمة المرور الافتراضية قبل الوصول إلى أي بيانات أو عمليات إدارية.",
    current: "كلمة المرور الحالية",
    next: "كلمة المرور الجديدة",
    confirm: "تأكيد كلمة المرور الجديدة",
    submit: "تغيير كلمة المرور والمتابعة",
    submitting: "جارٍ التغيير…",
    mismatch: "كلمتا المرور الجديدتان غير متطابقتين",
    currentWrong: "كلمة المرور الحالية غير صحيحة",
    successTitle: "تم تغيير كلمة المرور بنجاح",
    successBody: "جارٍ تحويلك إلى لوحة القيادة…",
    note: "احتفظ بكلمة المرور الجديدة في مكان آمن — لن تتمكن من استعادتها إلا عبر مدير النظام.",
    requirementsTitle: "متطلبات كلمة المرور",
    serverVerified: "يتحقق منه الخادم",
    capsLock: "تنبيه: مفتاح Caps Lock مفعّل",
    rateLimited: "محاولات كثيرة — انتظر دقيقة ثم أعد المحاولة",
    serverRejected: "رفض الخادم كلمة المرور للأسباب التالية:",
    backToLogin: "الخروج والعودة لتسجيل الدخول",
    serverChecking: "يتحقق الخادم…",
    serverOk: "تم التحقق من الخادم",
    serverIssue: "الخادم رصد مخالفة",
  },
  en: {
    title: "Mandatory password change",
    subtitle:
      "For your account's security, the default password must be changed before accessing any admin data or operations.",
    current: "Current password",
    next: "New password",
    confirm: "Confirm new password",
    submit: "Change password & continue",
    submitting: "Changing…",
    mismatch: "The new passwords do not match",
    currentWrong: "Current password is incorrect",
    successTitle: "Password changed successfully",
    successBody: "Redirecting you to the dashboard…",
    note: "Keep the new password safe — it can only be reset by a system admin.",
    requirementsTitle: "Password requirements",
    serverVerified: "Server-verified",
    capsLock: "Heads up: Caps Lock is on",
    rateLimited: "Too many attempts — wait a minute and try again",
    serverRejected: "The server rejected the password for these reasons:",
    backToLogin: "Sign out & back to login",
    serverChecking: "Server checking…",
    serverOk: "Server verified",
    serverIssue: "Server flagged an issue",
  },
};

// Checklist order = the policy module's evaluation order. The
// not_username rule needs account context the page intentionally
// does not fetch — the server enforces it; the row stays neutral
// (locked badge) until a submission reports otherwise.
const CHECKLIST_ORDER: PasswordRuleCode[] = [
  "length",
  "lowercase",
  "uppercase",
  "number",
  "symbol",
  "no_space",
  "not_common",
  "not_username",
  "not_current",
];

interface PasswordPolicyError {
  error?: string;
  code?: string;
  rules?: PasswordRuleCode[];
}

// Shared in-field styling. `peer` powers the icon-seat focus glow
// (the seat is the input's next sibling). h-12 = 48px premium field.
const FIELD_INPUT_BASE =
  "peer w-full h-12 ps-12 pe-12 rounded-xl border bg-cream/40 text-ink text-base placeholder:text-ink-soft/50 " +
  "focus:outline-none focus:ring-4 focus:ring-brand-500/15 focus:border-brand-400 focus:bg-white " +
  "transition disabled:opacity-60";
// The field icon seat — `top-1/2 -translate-y-1/2` is THE fix: the
// icon is vertically dead-centered inside the 48px field (the old
// `inset-y-0 + h-4` pinned it to the top of the input).
const FIELD_ICON_SEAT =
  "absolute top-1/2 -translate-y-1/2 start-2 w-8 h-8 rounded-[10px] " +
  "bg-brand-50/80 border border-brand-100/70 flex items-center justify-center " +
  "pointer-events-none transition-colors duration-200 " +
  "peer-focus:bg-brand-100/90 peer-focus:border-brand-200";
// The eye toggle — same vertical-centering contract.
const FIELD_EYE_TOGGLE =
  "absolute top-1/2 -translate-y-1/2 end-2 flex items-center justify-center w-9 h-9 rounded-lg " +
  "text-ink-soft/70 hover:text-brand-600 hover:bg-cream/70 transition";

export default function SecurityPage() {
  const { locale, dir } = useAdminLanguage();
  const s = STRINGS[locale];

  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNext, setShowNext] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [serverFailedRules, setServerFailedRules] = useState<
    PasswordRuleCode[]
  >([]);
  const [done, setDone] = useState(false);

  // ---- LIVE SERVER VALIDATION (round 31) ------------------------
  // Debounced (~550ms after typing pauses) check against
  // /api/admin/auth/validate-password — the server runs the SAME
  // strict policy WITH the account's username/email context (rules
  // the client cannot evaluate). Stale responses are double-guarded
  // (a monotonic sequence ref + a forPassword/forCurrent match at
  // render), network/rate-limit trouble degrades silently to
  // "idle", and the submit endpoint re-validates regardless.
  const [rawServerCheck, setRawServerCheck] = useState<{
    status: "idle" | "checking" | "pass" | "fail";
    rules: PasswordRuleCode[];
    forPassword: string;
    forCurrent: string;
  }>({ status: "idle", rules: [], forPassword: "", forCurrent: "" });
  const liveSeq = useRef(0);

  // DERIVED verdict (never stored): a result only applies to the
  // exact inputs it was computed for — any later edit, a submit in
  // flight, or success quietly renders as "idle" until the fresh
  // check lands. This is why the effect below never has to reset
  // state synchronously.
  const serverCheck = useMemo(() => {
    if (next.length === 0 || busy || done) {
      return { status: "idle" as const, rules: [] as PasswordRuleCode[] };
    }
    if (
      rawServerCheck.forPassword !== next ||
      rawServerCheck.forCurrent !== current
    ) {
      return { status: "idle" as const, rules: [] as PasswordRuleCode[] };
    }
    return rawServerCheck;
  }, [next, current, busy, done, rawServerCheck]);

  useEffect(() => {
    if (next.length === 0 || busy || done) {
      liveSeq.current += 1; // invalidate any in-flight response
      return;
    }
    const seq = ++liveSeq.current;
    const timer = setTimeout(async () => {
      setRawServerCheck({
        status: "checking",
        rules: [],
        forPassword: next,
        forCurrent: current,
      });
      try {
        const res = await fetch(adminApiUrl("/auth/validate-password"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            password: next,
            currentPassword: current || undefined,
          }),
        });
        if (seq !== liveSeq.current) return; // stale — a newer edit won
        if (!res.ok) {
          // 401 / 429 / 5xx — degrade silently, never nag the user.
          setRawServerCheck({
            status: "idle",
            rules: [],
            forPassword: next,
            forCurrent: current,
          });
          return;
        }
        const json = (await res.json()) as {
          valid?: boolean;
          rules?: PasswordRuleCode[];
        };
        if (seq !== liveSeq.current) return;
        const rules = Array.isArray(json.rules) ? json.rules : [];
        setRawServerCheck({
          status: json.valid ? "pass" : "fail",
          rules,
          forPassword: next,
          forCurrent: current,
        });
      } catch {
        if (seq === liveSeq.current) {
          setRawServerCheck({
            status: "idle",
            rules: [],
            forPassword: next,
            forCurrent: current,
          });
        }
      }
    }, 550);
    return () => clearTimeout(timer);
    // `current` is a dependency on purpose: not_current is verified
    // server-side too, so editing the current field re-checks.
  }, [next, current, busy, done]);

  // ---- Live policy evaluation (client-side rules) ----------------
  const failed = useMemo(
    () =>
      next.length === 0
        ? []
        : validatePasswordPolicy(next, { currentPassword: current }),
    [next, current]
  );
  const failedSet = useMemo(() => new Set(failed), [failed]);
  const allClientRulesPass =
    next.length > 0 && failedSet.size === 0;

  const passwordsMatch = next === confirm && next.length > 0;
  // A live server "fail" blocks the CTA (the server's verdict is
  // authoritative); "checking" does NOT — a slow network must never
  // freeze the form (submit re-validates server-side regardless).
  const canSubmit =
    current.length > 0 &&
    allClientRulesPass &&
    passwordsMatch &&
    serverCheck.status !== "fail" &&
    !busy &&
    !done;

  // ---- Strength meter -------------------------------------------
  const { score, level } = useMemo(
    () => scorePasswordStrength(next),
    [next]
  );
  const strengthSegments = 4;
  const filledSegments =
    level === "empty"
      ? 0
      : level === "weak"
        ? 1
        : level === "fair"
          ? 2
          : level === "good"
            ? 3
            : 4;
  const strengthBarColor =
    level === "weak"
      ? "bg-red-400"
      : level === "fair"
        ? "bg-gold-400"
        : level === "good"
          ? "bg-brand-500"
          : level === "strong"
            ? "bg-emerald-500"
            : "bg-brand-100";
  const strengthLabelColor =
    level === "weak"
      ? "text-red-600"
      : level === "fair"
        ? "text-gold-600"
        : level === "good"
          ? "text-brand-600"
          : level === "strong"
            ? "text-emerald-600"
            : "text-ink-soft/60";
  const strengthPillBg =
    level === "weak"
      ? "bg-red-50"
      : level === "fair"
        ? "bg-gold-50"
        : level === "good"
          ? "bg-brand-50"
          : level === "strong"
            ? "bg-emerald-50"
            : "bg-cream";

  const toggleLabel = (show: boolean) =>
    locale === "ar"
      ? show
        ? "إخفاء كلمة المرور"
        : "إظهار كلمة المرور"
      : show
        ? "Hide password"
        : "Show password";

  const onKeyDetectCaps = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.getModifierState) setCapsLock(e.getModifierState("CapsLock"));
  };

  const ruleLabel = (code: PasswordRuleCode) =>
    locale === "ar"
      ? PASSWORD_RULE_LABELS[code].ar
      : PASSWORD_RULE_LABELS[code].en;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setServerFailedRules([]);

    // Defense-in-depth (the submit gate already blocks these).
    if (failedSet.size > 0) return;
    if (!passwordsMatch) {
      setError(s.mismatch);
      return;
    }

    setBusy(true);
    let res: Response;
    try {
      // Plain same-origin fetch — the /security page is data-fetch-free
      // by design, and apiCall() flattens structured errors. The change-
      // password route is exempt from the rotation gate + CSRF-passes
      // same-origin requests.
      res = await fetch(adminApiUrl("/auth/change-password"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: current, newPassword: next }),
      });
    } catch {
      setBusy(false);
      setError(
        locale === "ar" ? "تعذر الاتصال بالخادم" : "Could not reach the server"
      );
      return;
    }
    setBusy(false);

    if (res.ok) {
      // Clear the topbar's default-password banner flag.
      try {
        sessionStorage.removeItem("ba_default_pw");
      } catch {
        /* sessionStorage unavailable — banner simply won't clear */
      }
      setDone(true);
      // Hard navigation: fresh SSR + every admin API unlocked.
      setTimeout(() => {
        window.location.href = adminPath("/");
      }, 1400);
      return;
    }

    // Structured failures.
    let json: PasswordPolicyError | null = null;
    try {
      json = (await res.json()) as PasswordPolicyError;
    } catch {
      json = null;
    }

    if (res.status === 429) {
      setError(s.rateLimited);
      return;
    }

    if (json?.code === "PASSWORD_POLICY" && Array.isArray(json.rules)) {
      // Server-only rules (username/email containment) or a policy the
      // client somehow let through — surface the exact failed rules.
      setServerFailedRules(json.rules);
      setError(s.serverRejected);
      return;
    }

    const msg = json?.error || "";
    if (res.status === 401 || /current|الحالية|incorrect/i.test(msg)) {
      setError(s.currentWrong);
      return;
    }
    setError(msg || s.currentWrong);
  };

  // Checklist row state: passed / failed / neutral. Client rules
  // react instantly; the live server verdict (and any structured
  // submit rejection) overrides/adds — the UI can never claim a
  // rule passes when the server says it fails.
  const ruleState = (code: PasswordRuleCode): "pass" | "fail" | "neutral" => {
    if (next.length === 0 && code !== "not_username") return "neutral";
    if (code === "not_username") {
      // Server-only rule — driven by the live server verdict.
      if (serverCheck.status === "pass") return "pass";
      if (
        serverCheck.rules.includes(code) ||
        serverFailedRules.includes(code)
      ) {
        return "fail";
      }
      return "neutral";
    }
    if (serverCheck.status === "fail" && serverCheck.rules.includes(code)) {
      return "fail";
    }
    if (serverFailedRules.includes(code)) return "fail";
    if (next.length === 0) return "neutral";
    return failedSet.has(code) ? "fail" : "pass";
  };

  // Requirements progress counter (live, animated).
  const passedRuleCount = CHECKLIST_ORDER.reduce(
    (acc, code) => acc + (ruleState(code) === "pass" ? 1 : 0),
    0
  );

  const iconFor = (kind: "current" | "next" | "confirm") => {
    if (kind === "current") return <Lock className="h-4 w-4 text-brand-500" />;
    if (kind === "next") return <KeyRound className="h-4 w-4 text-brand-500" />;
    return <ShieldCheck className="h-4 w-4 text-brand-500" />;
  };

  const eyeButton = (
    show: boolean,
    onToggle: () => void,
    label: string
  ) => (
    <button type="button" onClick={onToggle} className={FIELD_EYE_TOGGLE} aria-label={label}>
      {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
    </button>
  );

  return (
    <div
      dir={dir}
      className="relative min-h-[70vh] flex items-center justify-center px-4 py-10 overflow-hidden"
    >
      {/* ---- Ambient premium background (decorative, clipped) ---- */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none select-none"
      >
        <div
          className="sec-anim-orb-a absolute -top-24 -start-24 w-80 h-80 rounded-full blur-3xl opacity-70"
          style={{
            background:
              "radial-gradient(circle, rgba(45,139,110,0.22), transparent 70%)",
          }}
        />
        <div
          className="sec-anim-orb-b absolute -bottom-28 -end-24 w-96 h-96 rounded-full blur-3xl opacity-70"
          style={{
            background:
              "radial-gradient(circle, rgba(232,153,71,0.18), transparent 70%)",
          }}
        />
        <div
          className="absolute inset-0"
          style={{
            backgroundImage:
              "radial-gradient(rgba(21,84,72,0.07) 1px, transparent 1px)",
            backgroundSize: "22px 22px",
          }}
        />
      </div>

      <div className="w-full max-w-md relative">
        {/* ---- Brand header ---- */}
        <div className="flex flex-col items-center text-center mb-7">
          <div className="relative mb-4">
            {/* Halo — breathing security pulse */}
            <div
              aria-hidden="true"
              className="sec-anim-halo absolute -inset-4 rounded-[28px]"
              style={{
                background:
                  "radial-gradient(circle, rgba(45,139,110,0.35), transparent 70%)",
              }}
            />
            <div
              className={cn(
                "relative w-16 h-16 rounded-2xl flex items-center justify-center shadow-lg",
                done ? "bg-emerald-600" : "text-white"
              )}
              style={
                done
                  ? undefined
                  : {
                      background: "linear-gradient(135deg, #1E6B5C, #2D8B6E)",
                    }
              }
              aria-hidden="true"
            >
              {done ? (
                <CheckCircle2 className="h-8 w-8 text-white" />
              ) : (
                <ShieldCheck className="h-8 w-8" />
              )}
            </div>
            {/* Gold lock badge — premium corner accent */}
            {!done && (
              <span
                aria-hidden="true"
                className="absolute -bottom-1 -end-1 w-6 h-6 rounded-full bg-gold-400 border-[3px] border-cream flex items-center justify-center shadow"
              >
                <Lock className="h-2.5 w-2.5 text-white" />
              </span>
            )}
          </div>
          <h1 className="text-2xl font-bold text-ink flex items-center justify-center gap-2">
            {done ? s.successTitle : s.title}
          </h1>
          <p className="text-sm text-ink-soft mt-2 leading-relaxed max-w-sm break-words">
            {done ? s.successBody : s.subtitle}
          </p>
        </div>

        {/* ---- Form / success card ---- */}
        <div
          className="sec-anim-card relative bg-white rounded-2xl border border-brand-100 shadow-[0_24px_60px_-24px_rgba(21,84,72,0.35)] overflow-hidden"
        >
          {/* Gradient accent — brand → gold (flows slowly) */}
          <div
            aria-hidden="true"
            className="sec-anim-accent absolute top-0 inset-x-0 h-1"
            style={{
              background:
                "linear-gradient(90deg, #1E6B5C, #2D8B6E, #E89947, #2D8B6E, #1E6B5C)",
            }}
          />

          <div className="p-6 sm:p-7 pt-7">
            {done ? (
              <div className="flex flex-col items-center gap-4 py-7 text-center">
                <div className="relative">
                  <div
                    className="sec-anim-pop w-20 h-20 rounded-full bg-emerald-100 flex items-center justify-center"
                    aria-hidden="true"
                  >
                    <CheckCircle2 className="h-10 w-10 text-emerald-600" />
                  </div>
                  <span
                    aria-hidden="true"
                    className="absolute -inset-1.5 rounded-full ring-4 ring-emerald-100/50"
                  />
                </div>
                <h2 className="text-lg font-bold text-emerald-700 break-words">
                  {s.successTitle}
                </h2>
                <div className="flex items-center gap-2 text-sm text-ink-soft">
                  <Loader2 className="h-4 w-4 animate-spin text-brand-600 shrink-0" />
                  <span className="break-words">{s.successBody}</span>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-5" noValidate>
                {/* Current password — staggered entrance #1 */}
                <div
                  className="sec-anim-field space-y-1.5"
                  style={{ animationDelay: "60ms" }}
                >
                  <label
                    htmlFor="cur-pw"
                    className="text-sm font-semibold text-ink"
                  >
                    {s.current}
                  </label>
                  <div className="relative">
                    <input
                      id="cur-pw"
                      type={showCurrent ? "text" : "password"}
                      value={current}
                      onChange={(e) => setCurrent(e.target.value)}
                      onKeyUp={onKeyDetectCaps}
                      autoComplete="current-password"
                      disabled={busy}
                      required
                      maxLength={PASSWORD_MAX_LENGTH}
                      className={FIELD_INPUT_BASE}
                    />
                    <span className={FIELD_ICON_SEAT} aria-hidden="true">
                      {iconFor("current")}
                    </span>
                    {eyeButton(
                      showCurrent,
                      () => setShowCurrent((v) => !v),
                      toggleLabel(showCurrent)
                    )}
                  </div>
                </div>

                {/* New password — staggered entrance #2 */}
                <div
                  className="sec-anim-field space-y-1.5"
                  style={{ animationDelay: "120ms" }}
                >
                  <label htmlFor="new-pw" className="text-sm font-semibold text-ink">
                    {s.next}
                  </label>
                  <div className="relative">
                    <input
                      id="new-pw"
                      type={showNext ? "text" : "password"}
                      value={next}
                      onChange={(e) => setNext(e.target.value)}
                      onKeyUp={onKeyDetectCaps}
                      autoComplete="new-password"
                      disabled={busy}
                      required
                      minLength={PASSWORD_MIN_LENGTH}
                      maxLength={PASSWORD_MAX_LENGTH}
                      className={FIELD_INPUT_BASE}
                    />
                    <span className={FIELD_ICON_SEAT} aria-hidden="true">
                      {iconFor("next")}
                    </span>
                    {eyeButton(
                      showNext,
                      () => setShowNext((v) => !v),
                      toggleLabel(showNext)
                    )}
                  </div>

                  {/* Strength meter — 4 animated segments + localized pill */}
                  <div className="pt-1" aria-live="polite">
                    <div className="flex items-center gap-2">
                      <div
                        className="flex-1 flex gap-1.5"
                        role="meter"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={score}
                        aria-label={
                          locale === "ar" ? "قوة كلمة المرور" : "Password strength"
                        }
                      >
                        {Array.from({ length: strengthSegments }).map((_, i) => (
                          <span
                            key={i}
                            className={cn(
                              "h-2 flex-1 rounded-full transition-all duration-300",
                              i < filledSegments ? strengthBarColor : "bg-brand-100",
                              // The final lit segment breathes emerald when
                              // the password is genuinely STRONG (round 31
                              // recalibration makes this reachable).
                              level === "strong" &&
                                i === filledSegments - 1 &&
                                "sec-anim-meter-glow"
                            )}
                          />
                        ))}
                      </div>
                      <span
                        className={cn(
                          "shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-md text-center min-w-14 transition-colors duration-300",
                          strengthPillBg,
                          strengthLabelColor
                        )}
                      >
                        {next.length === 0
                          ? ""
                          : locale === "ar"
                            ? PASSWORD_STRENGTH_LABELS[level].ar
                            : PASSWORD_STRENGTH_LABELS[level].en}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Confirm — staggered entrance #3 */}
                <div
                  className="sec-anim-field space-y-1.5"
                  style={{ animationDelay: "180ms" }}
                >
                  <label
                    htmlFor="conf-pw"
                    className="text-sm font-semibold text-ink"
                  >
                    {s.confirm}
                  </label>
                  <div className="relative">
                    <input
                      id="conf-pw"
                      type={showConfirm ? "text" : "password"}
                      value={confirm}
                      onChange={(e) => setConfirm(e.target.value)}
                      onKeyUp={onKeyDetectCaps}
                      autoComplete="new-password"
                      disabled={busy}
                      required
                      maxLength={PASSWORD_MAX_LENGTH}
                      className={cn(
                        FIELD_INPUT_BASE,
                        confirm.length > 0 && !passwordsMatch
                          ? "border-red-300 focus:border-red-400 focus:ring-red-200/40"
                          : "border-brand-100"
                      )}
                    />
                    <span
                      className={cn(FIELD_ICON_SEAT, confirm.length > 0 && !passwordsMatch && "bg-red-50/80 border-red-200/70")}
                      aria-hidden="true"
                    >
                      {confirm.length > 0 && !passwordsMatch ? (
                        <X className="h-4 w-4 text-red-400" />
                      ) : (
                        iconFor("confirm")
                      )}
                    </span>
                    {eyeButton(
                      showConfirm,
                      () => setShowConfirm((v) => !v),
                      toggleLabel(showConfirm)
                    )}
                    {confirm.length > 0 && passwordsMatch && (
                      <span
                        className="absolute top-1/2 -translate-y-1/2 end-12 flex items-center pointer-events-none"
                        aria-hidden="true"
                      >
                        <Check className="h-4 w-4 text-emerald-500" />
                      </span>
                    )}
                  </div>
                </div>

                {/* Caps-lock warning — slim, amber, icon-aligned */}
                {capsLock && (
                  <div
                    role="status"
                    className="flex items-center gap-2 rounded-lg bg-gold-50 border border-gold-200/70 px-3 py-2 text-xs font-semibold text-gold-700"
                  >
                    <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="break-words">{s.capsLock}</span>
                  </div>
                )}

                {/* Live requirements checklist — staggered entrance #4.
                    Header carries the LIVE server verdict pill + an
                    animated progress counter. */}
                <div
                  className="sec-anim-field rounded-xl border border-brand-100 bg-cream/30 px-3.5 py-3 space-y-2"
                  style={{ animationDelay: "240ms" }}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-ink-soft uppercase tracking-wide">
                      <ShieldCheck
                        className="h-3.5 w-3.5 text-brand-500 shrink-0"
                        aria-hidden="true"
                      />
                      {s.requirementsTitle}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {/* Progress counter — flips on every change */}
                      <span
                        key={passedRuleCount}
                        className={cn(
                          "sec-anim-flip shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-md tabular-nums",
                          passedRuleCount === CHECKLIST_ORDER.length
                            ? "bg-emerald-50 text-emerald-600"
                            : "bg-brand-50 text-brand-600"
                        )}
                        aria-live="polite"
                      >
                        {passedRuleCount}/{CHECKLIST_ORDER.length}
                      </span>
                      {/* Live server verdict pill */}
                      {next.length > 0 &&
                        serverCheck.status !== "idle" && (
                          <span
                            role="status"
                            className={cn(
                              "shrink-0 inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md transition-colors duration-300",
                              serverCheck.status === "checking" &&
                                "bg-gold-50 text-gold-600",
                              serverCheck.status === "pass" &&
                                "bg-emerald-50 text-emerald-600",
                              serverCheck.status === "fail" &&
                                "bg-red-50 text-red-600"
                            )}
                          >
                            {serverCheck.status === "checking" && (
                              <span
                                className="sec-anim-pulse-dot h-1.5 w-1.5 rounded-full bg-gold-500 shrink-0"
                                aria-hidden="true"
                              />
                            )}
                            {serverCheck.status === "pass" && (
                              <Check
                                className="h-3 w-3 shrink-0"
                                aria-hidden="true"
                              />
                            )}
                            {serverCheck.status === "fail" && (
                              <X
                                className="h-3 w-3 shrink-0"
                                aria-hidden="true"
                              />
                            )}
                            {serverCheck.status === "checking"
                              ? s.serverChecking
                              : serverCheck.status === "pass"
                                ? s.serverOk
                                : s.serverIssue}
                          </span>
                        )}
                    </div>
                  </div>
                  <ul className="space-y-1.5">
                    {CHECKLIST_ORDER.map((code, idx) => {
                      const state = ruleState(code);
                      return (
                        <li
                          key={code}
                          className="sec-anim-field flex items-start gap-2.5 min-w-0"
                          style={{ animationDelay: `${300 + idx * 35}ms` }}
                        >
                          <span
                            // key remount = the pop animation replays the
                            // instant a rule flips pass/fail.
                            key={`${code}-${state}`}
                            className={cn(
                              "sec-anim-icon-pop shrink-0 mt-[2px] flex items-center justify-center h-4 w-4 rounded-full transition-colors duration-200",
                              state === "pass" && "bg-emerald-100",
                              state === "fail" && "bg-red-100"
                            )}
                            aria-hidden="true"
                          >
                            {state === "pass" && (
                              <Check className="h-3 w-3 text-emerald-600" />
                            )}
                            {state === "fail" && (
                              <X className="h-3 w-3 text-red-500" />
                            )}
                            {state === "neutral" && (
                              <span className="block h-1.5 w-1.5 rounded-full bg-brand-200" />
                            )}
                          </span>
                          <span
                            className={cn(
                              "text-xs leading-snug break-words min-w-0",
                              state === "pass" && "text-ink",
                              state === "fail" && "text-red-600 font-semibold",
                              state === "neutral" && "text-ink-soft/80"
                            )}
                          >
                            {ruleLabel(code)}
                            {/* The server-only rule carries a LIVE
                                server-state badge instead of the old
                                static lock. */}
                            {code === "not_username" && (
                              <span
                                className={cn(
                                  "ms-1.5 inline-flex items-center gap-1 align-middle text-[10px]",
                                  serverCheck.status === "pass"
                                    ? "text-emerald-600"
                                    : serverCheck.status === "fail"
                                      ? "text-red-500"
                                      : "text-ink-soft/60"
                                )}
                              >
                                {serverCheck.status === "checking" ? (
                                  <span
                                    className="sec-anim-pulse-dot h-1.5 w-1.5 rounded-full bg-gold-500 shrink-0"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <Lock
                                    className="h-2.5 w-2.5 shrink-0"
                                    aria-hidden="true"
                                  />
                                )}
                                {serverCheck.status === "pass"
                                  ? s.serverOk
                                  : serverCheck.status === "fail"
                                    ? s.serverIssue
                                    : s.serverVerified}
                              </span>
                            )}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>

                {error && (
                  <div
                    role="alert"
                    className="rounded-xl bg-red-50 border border-red-200/70 px-4 py-3 text-sm text-red-700 flex items-start gap-2.5 min-w-0"
                  >
                    <span
                      className="shrink-0 mt-0.5 flex items-center justify-center h-4 w-4 rounded-full bg-red-100"
                      aria-hidden="true"
                    >
                      <X className="h-3 w-3 text-red-600" />
                    </span>
                    <div className="min-w-0 break-words">
                      <span>{error}</span>
                      {serverFailedRules.length > 0 && (
                        <ul className="mt-1.5 space-y-1">
                          {serverFailedRules.map((code) => (
                            <li
                              key={code}
                              className="flex items-start gap-1.5"
                            >
                              <span
                                className="shrink-0 mt-1 h-1.5 w-1.5 rounded-full bg-red-400"
                                aria-hidden="true"
                              />
                              <span className="text-xs leading-snug break-words">
                                {ruleLabel(code)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                )}

                {/* Submit — staggered entrance #5 + shimmer sweep
                    whenever the CTA becomes actionable. */}
                <button
                  type="submit"
                  disabled={!canSubmit}
                  style={{ animationDelay: "340ms", background: "linear-gradient(135deg, #1E6B5C, #2D8B6E)" }}
                  className={cn(
                    "sec-anim-field-lift relative overflow-hidden w-full h-12 rounded-xl text-white font-bold text-base flex items-center justify-center gap-2 transition-all duration-200",
                    "focus:outline-none focus:ring-4 focus:ring-brand-500/25",
                    canSubmit
                      ? "shadow-lg shadow-brand-600/30 hover:shadow-xl hover:shadow-brand-600/40 hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.99]"
                      : "opacity-60 cursor-not-allowed"
                  )}
                >
                  {canSubmit && !busy && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 overflow-hidden rounded-xl pointer-events-none"
                    >
                      <span
                        className="sec-anim-shimmer absolute top-0 bottom-0 w-1/3 bg-white/15 blur-[2px]"
                      />
                    </span>
                  )}
                  <span className="relative flex items-center justify-center gap-2">
                    {busy ? (
                      <>
                        <Loader2 className="h-5 w-5 animate-spin shrink-0" />
                        {s.submitting}
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="h-5 w-5 shrink-0" />
                        {s.submit}
                      </>
                    )}
                  </span>
                </button>

                <p
                  className="sec-anim-field text-xs text-ink-soft/80 text-center leading-relaxed pt-1 break-words"
                  style={{ animationDelay: "400ms" }}
                >
                  {s.note}
                </p>
              </form>
            )}
          </div>
        </div>

        {/* Back-to-login escape hatch */}
        <div className="mt-5 flex justify-center">
          <a
            href={adminPath("/login")}
            className="text-sm text-ink-soft hover:text-brand-600 transition inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg hover:bg-white/60"
          >
            <ArrowLeft className="h-4 w-4 rtl:rotate-180 shrink-0" />
            {s.backToLogin}
          </a>
        </div>
      </div>
    </div>
  );
}
