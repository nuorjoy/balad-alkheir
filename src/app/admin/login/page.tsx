"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import {
  Activity,
  ArrowRight,
  Check,
  Clock,
  Eye,
  EyeOff,
  Fingerprint,
  Languages,
  Loader2,
  Lock,
  Quote,
  ShieldCheck,
  User,
} from "lucide-react";
import { useAdminLanguage } from "@/lib/admin/admin-language-provider";
import { TwoFactorInput } from "@/components/admin/two-factor-input";
import {
  adminPath,
  adminApiUrl,
  deriveAdminBaseFromLoginUrl,
} from "@/lib/admin/admin-path";
import { cn } from "@/lib/utils";

// localStorage keys for the premium "remember me" experience:
// - ba_remember_login: the saved username/email (only when opted in)
const REMEMBER_LOGIN_KEY = "ba_remember_login";

type LoginPhase = "credentials" | "two-factor";

interface TwoFactorState {
  tempToken: string;
  email: string;
}

// ------------------------------------------------------------------
// Decorative side-panel copy (lg+ storytelling panel).
// Scoped locally to this page — both locales side by side, mirroring
// the file's existing inline bilingual pattern (the shared admin
// dictionary in src/lib/admin/i18n.ts is intentionally untouched).
//
// COPY (reviewed): short, benefit-led sentences that any user — admin
// or visitor — understands at first glance. No jargon, no dual-meaning.
// ------------------------------------------------------------------
const SIDE_COPY = {
  ar: {
    orgName: "بلد الخير",
    kicker: "بوابة الإدارة",
    headlineA: "كل ما تحتاجه",
    headlineB: "لإدارة الموقع",
    subline:
      "حدّث المحتوى، وانشر الأخبار، وتابع فريقك وتقاريرك — من مكان واحد آمن مصمَّم خصيصاً لك.",
    features: [
      { title: "حماية بمصادقة ثنائية", desc: "طبقة أمان إضافية لحسابك" },
      { title: "مراقبة على مدار الساعة", desc: "سجل كامل لكل عملية" },
      { title: "جلسات مشفّرة وموقّعة", desc: "حماية متقدمة لبياناتك" },
    ],
    quote: "خطوة واحدة من هنا… تصل إلى كل زوّار الموقع",
    quoteBy: "فريق بلد الخير",
  },
  en: {
    orgName: "Balad Alkheir",
    kicker: "Admin Portal",
    headlineA: "Everything you need",
    headlineB: "to run the site",
    subline:
      "Update content, publish news, and follow your team and reports — from one secure place built just for you.",
    features: [
      {
        title: "Two-factor protected",
        desc: "An extra security layer for your account",
      },
      {
        title: "24/7 activity monitoring",
        desc: "A complete log of every operation",
      },
      {
        title: "Encrypted & signed sessions",
        desc: "Advanced protection for your data",
      },
    ],
    quote: "One step taken here reaches every visitor out there",
    quoteBy: "Balad Alkheir Team",
  },
} as const;

// Feature rows of the side panel (order matches SIDE_COPY.features)
const SIDE_FEATURE_ICONS = [Fingerprint, Activity, Lock] as const;

export default function AdminLoginPage() {
  const { t, dir, locale, toggleLocale } = useAdminLanguage();
  const isRtl = dir === "rtl";
  const side = isRtl ? SIDE_COPY.ar : SIDE_COPY.en;

  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [loading, setLoading] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState("");
  const [twoFactorError, setTwoFactorError] = useState<string | null>(null);

  const [phase, setPhase] = useState<LoginPhase>("credentials");

  // STEALTH: publish the secret base (derivable from this page's own
  // URL) to adminPath()/adminApiUrl() before any fetch or redirect —
  // the pre-session login page has no injected global yet. Reveals
  // nothing (the visitor is already AT this URL) and keeps the login
  // fetches inside the secret space while the guessable
  // /api/admin/auth/* URLs stay dark (masked 404 for cookie-less
  // direct requests). Idempotent under Strict-Mode double effects.
  useEffect(() => {
    deriveAdminBaseFromLoginUrl();
  }, []);
  const [twoFactor, setTwoFactor] = useState<TwoFactorState | null>(null);

  // "Remember me" — restore the saved login identifier AFTER mount (never
  // during render, which would break SSR hydration). The choice is only
  // persisted again on a successful login, so an unchecked box never lingers.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(REMEMBER_LOGIN_KEY);
      if (saved) {
        setLogin(saved);
        setRememberMe(true);
      }
    } catch {
      /* private-mode browsers — ignore */
    }
  }, []);

  // ---------- Step 1: submit login (username or email) + password ----------
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const res = await fetch(adminApiUrl("/auth/login"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ login, password, rememberMe }),
      });
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || t.auth.invalidCredentials);
        return;
      }

      // If 2FA required, switch to the second screen. The remember-me
      // choice is preserved and replayed with the 2FA verification so
      // the 30-day session applies to the completed login, not just the
      // password step.
      if (data.requiresTwoFactor && data.tempToken) {
        setTwoFactor({ tempToken: data.tempToken, email: data.email });
        setTwoFactorError(null);
        setPhase("two-factor");
        return;
      }

      // Persist the remember-me choice now that login succeeded.
      if (rememberMe) {
        localStorage.setItem(REMEMBER_LOGIN_KEY, login.trim());
      } else {
        localStorage.removeItem(REMEMBER_LOGIN_KEY);
      }

      // No 2FA — session cookie is set, redirect to the dashboard
      // (adminPath keeps the URL inside the stealth base when
      // ADMIN_SECRET_PATH is configured).
      // Remember whether the default password is still in use so the
      // admin topbar can show a security warning banner.
      // SECURITY: while the default password is in effect the server
      // blocks every admin API call (PASSWORD_MUST_CHANGE) — land the
      // admin directly on the settings page where the rotation form
      // lives instead of a dashboard that cannot load its data.
      if (data.usingDefaultPassword) {
        sessionStorage.setItem("ba_default_pw", "1");
        window.location.href = adminPath("/security");
      } else {
        sessionStorage.removeItem("ba_default_pw");
        window.location.href = adminPath("/");
      }
    } catch {
      setError(t.auth.invalidCredentials);
    } finally {
      setLoading(false);
    }
  };

  // ---------- Step 2: submit 2FA code ----------
  const handleTwoFactorSubmit = async (code: string) => {
    if (!twoFactor) return;
    setVerifying(true);
    setTwoFactorError(null);
    try {
      const res = await fetch(adminApiUrl("/2fa/verify-login"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: twoFactor.email,
          tempToken: twoFactor.tempToken,
          token: code,
          rememberMe,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setTwoFactorError(data.error || t.twoFactor.invalidCode);
        setVerifying(false);
        return;
      }
      // Persist the remember-me choice (login is fully verified now).
      if (rememberMe) {
        localStorage.setItem(REMEMBER_LOGIN_KEY, login.trim());
      } else {
        localStorage.removeItem(REMEMBER_LOGIN_KEY);
      }
      // Success — cookie set, redirect (stealth-aware base).
      // Remember the default-password state (same flag as the
      // non-2FA login path) for the topbar banner. Same rotation
      // redirect as the non-2FA path (see comment above).
      if (data.usingDefaultPassword) {
        sessionStorage.setItem("ba_default_pw", "1");
        window.location.href = adminPath("/security");
      } else {
        sessionStorage.removeItem("ba_default_pw");
        window.location.href = adminPath("/");
      }
    } catch {
      setTwoFactorError(t.twoFactor.invalidCode);
      setVerifying(false);
    }
  };

  const handleBackToCredentials = () => {
    setPhase("credentials");
    setTwoFactor(null);
    setTwoFactorError(null);
    setError("");
  };

  return (
    <div className="login-bg min-h-screen relative overflow-hidden">
      {/* ============ Animated premium background (decorative) ============ */}
      <div
        aria-hidden
        className="absolute inset-0 pointer-events-none overflow-hidden"
      >
        {/* Slow-drifting dark grid + masked gold dots */}
        <div className="absolute inset-0 pattern-grid-dark login-grid-drift opacity-70" />
        <div className="absolute inset-0 pattern-dots login-dots-mask opacity-60" />
        {/* Layered floating brand orbs (calm, slow drift) */}
        <div className="login-orb login-orb-a" />
        <div className="login-orb login-orb-b" />
        {/* One slowly rotating dashed ring — subtle depth */}
        <div className="login-ring login-ring-1" />
        {/* Depth vignette */}
        <div className="absolute inset-0 login-vignette" />
      </div>

      {/* ============ Content ============ */}
      <div className="relative z-10 min-h-screen flex items-center justify-center p-4 sm:p-6 lg:p-8">
        <div className="w-full max-w-6xl xl:max-w-7xl grid lg:grid-cols-2 items-center gap-12 xl:gap-20">
          {/* ---------- Decorative brand panel (lg+) ---------- */}
          <aside className="login-side-in relative hidden lg:block max-w-xl">
            {/* Brand row */}
            <div className="login-item login-d-1 flex items-center gap-4 mb-9">
              <div className="relative p-2 rounded-2xl bg-white/10 border border-white/15 backdrop-blur-sm login-logo-ring">
                <Image
                  src="/logo.jpeg"
                  alt="بلد الخير"
                  width={44}
                  height={44}
                  className="rounded-xl"
                />
              </div>
              <div className="min-w-0">
                <p
                  className="text-white font-bold text-xl leading-tight"
                  style={{ fontFamily: "var(--font-reem-kufi)" }}
                >
                  {side.orgName}
                </p>
                <p className="text-white/50 text-xs mt-0.5">{side.kicker}</p>
              </div>
            </div>

            {/* Headline with gold gradient highlight */}
            <h2
              className="login-item login-d-2 text-4xl xl:text-[2.9rem] font-bold text-white leading-[1.25] mb-5"
              style={{ fontFamily: "var(--font-reem-kufi)" }}
            >
              {side.headlineA}{" "}
              <span className="login-gold-text">{side.headlineB}</span>
            </h2>
            <p className="login-item login-d-3 text-white/60 text-lg leading-relaxed mb-10">
              {side.subline}
            </p>

            {/* Feature rows */}
            <ul className="space-y-3.5 mb-10">
              {side.features.map((feature, i) => {
                const FeatureIcon = SIDE_FEATURE_ICONS[i];
                return (
                  <li
                    key={feature.title}
                    className={cn("login-item", `login-d-${i + 4}`)}
                  >
                    <div className="login-side-card flex items-center gap-4 p-4 rounded-2xl bg-white/[0.055] border border-white/10 backdrop-blur-sm">
                      <span className="flex h-11 w-11 rounded-xl items-center justify-center flex-shrink-0 bg-gradient-to-br from-brand-400/25 to-gold-400/20 border border-white/10 text-gold-300">
                        <FeatureIcon className="h-5 w-5" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-white font-bold text-[0.95rem]">
                          {feature.title}
                        </span>
                        <span className="block text-white/50 text-sm mt-0.5">
                          {feature.desc}
                        </span>
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>

            {/* Quote card */}
            <div className="login-item login-d-7 relative p-5 ps-6 rounded-2xl border border-gold-400/25 bg-gradient-to-br from-white/[0.05] to-transparent backdrop-blur-sm overflow-hidden">
              <span
                aria-hidden
                className="absolute inset-y-0 start-0 w-[3px] bg-gradient-to-b from-gold-300 via-gold-400 to-transparent"
              />
              <Quote
                aria-hidden
                className="absolute top-4 end-4 h-7 w-7 text-gold-400/25"
              />
              <p
                className="text-gold-100/90 font-medium text-base leading-relaxed"
                style={{ fontFamily: "var(--font-reem-kufi)" }}
              >
                {side.quote}
              </p>
              <p className="text-white/40 text-xs mt-2.5">— {side.quoteBy}</p>
            </div>
          </aside>

          {/* ---------- Login card ---------- */}
          <div className="relative flex justify-center w-full">
            {/* Ambient halo behind the card */}
            <div aria-hidden className="login-halo" />

            <div
              className="login-card-enter login-card relative w-full max-w-md rounded-3xl shadow-2xl overflow-hidden"
              style={{
                background: "rgba(251, 247, 241, 0.98)",
                backdropFilter: "blur(20px)",
              }}
            >
              {/* Animated gold accent line */}
              <div aria-hidden className="login-card-line" />

              {/* Header */}
              <div className="p-8 text-center border-b border-brand-100">
                <div className="login-item login-d-1 relative inline-flex p-3 rounded-2xl bg-white shadow-lg mb-4 login-logo-ring">
                  <Image
                    src="/logo.jpeg"
                    alt="بلد الخير"
                    width={56}
                    height={56}
                    className="relative rounded-xl"
                  />
                </div>

                {/* ============ Language selector — prominent premium
                    bilingual segmented control (العربية | English).
                    Lives INSIDE the card header so it is impossible to
                    miss on every breakpoint (mobile has no side panel).
                    One tap switches the entire login experience and
                    persists the choice (cookie + localStorage — no
                    flash on reload). Both languages are always visible
                    — no hidden or far-away control. ============ */}
                <div className="login-item login-d-2 mb-4">
                  <div
                    role="radiogroup"
                    aria-label={
                      locale === "ar"
                        ? "اختيار لغة صفحة تسجيل الدخول"
                        : "Login page language"
                    }
                    className="inline-flex items-center gap-1 rounded-full border border-brand-100 bg-white/85 backdrop-blur-sm p-1 shadow-sm"
                  >
                    <Languages
                      className="h-3.5 w-3.5 text-brand-500 mx-1.5 flex-shrink-0"
                      aria-hidden
                    />
                    {(["ar", "en"] as const).map((lng) => {
                      const active = locale === lng;
                      return (
                        <button
                          key={lng}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => {
                            if (!active) toggleLocale();
                          }}
                          className={cn(
                            "min-w-[72px] px-4 py-1.5 rounded-full text-xs font-bold transition-all duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-300 active:scale-95",
                            active
                              ? "bg-gradient-to-b from-brand-500 to-brand-600 text-white shadow-md"
                              : "text-ink-soft hover:text-brand-600 hover:bg-brand-50",
                            lng === "en" && "tracking-wide",
                          )}
                          title={
                            lng === "ar"
                              ? "عرض صفحة تسجيل الدخول بالعربية"
                              : "View the login page in English"
                          }
                        >
                          {lng === "ar" ? "العربية" : "English"}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <h1
                  className="login-item login-d-2 login-title-gradient text-2xl font-bold text-ink mb-1"
                  style={{ fontFamily: "var(--font-reem-kufi)" }}
                >
                  {phase === "credentials"
                    ? t.auth.loginTitle
                    : t.twoFactor.loginTitle}
                </h1>
                <p className="login-item login-d-3 text-sm text-ink-soft">
                  {phase === "credentials"
                    ? t.auth.loginSubtitle
                    : t.twoFactor.loginSubtitle}
                </p>
              </div>

              {/* ---------- Phase 1: Credentials ---------- */}
              {phase === "credentials" && (
                <form onSubmit={handleSubmit} className="p-8 space-y-5">
                  {error && (
                    <div className="login-error p-3 rounded-xl bg-coral-400/10 border border-coral-400/30 text-coral-600 text-sm font-medium text-center">
                      {error}
                    </div>
                  )}

                  <div className="login-item login-d-3">
                    <label className="block text-sm font-medium text-ink mb-2">
                      {isRtl
                        ? "اسم المستخدم أو البريد الإلكتروني"
                        : "Username or Email"}
                    </label>
                    <div className="login-field relative">
                      <User className="login-field-icon absolute top-1/2 -translate-y-1/2 right-3 h-4 w-4 text-ink-soft" />
                      <input
                        type="text"
                        required
                        value={login}
                        onChange={(e) => setLogin(e.target.value)}
                        className="form-input pr-10"
                        placeholder={
                          isRtl
                            ? "admin أو admin@baladalkheir.org"
                            : "admin or admin@baladalkheir.org"
                        }
                        dir="ltr"
                        autoComplete="username"
                      />
                    </div>
                  </div>

                  <div className="login-item login-d-4">
                    <label className="block text-sm font-medium text-ink mb-2">
                      {t.auth.password}
                    </label>
                    <div className="login-field relative">
                      <Lock className="login-field-icon absolute top-1/2 -translate-y-1/2 right-3 h-4 w-4 text-ink-soft" />
                      <input
                        type={showPassword ? "text" : "password"}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="form-input pr-10 pl-10"
                        placeholder="••••••••"
                        dir="ltr"
                        autoComplete="current-password"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="login-field-icon absolute top-1/2 -translate-y-1/2 left-3 text-ink-soft hover:text-ink"
                        aria-label={
                          showPassword
                            ? t.auth.hidePassword
                            : t.auth.showPassword
                        }
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Premium "Remember me" toggle — 30-day session + saved
                      identifier on this device. Matches the dashboard's
                      switch design language (brand green when active). */}
                  <div className="login-item login-d-5">
                    <button
                      type="button"
                      onClick={() => setRememberMe((v) => !v)}
                      role="switch"
                      aria-checked={rememberMe}
                      className={cn(
                        "w-full flex items-center justify-between gap-3 py-2.5 px-3.5 rounded-xl border-2 transition group",
                        rememberMe
                          ? "border-brand-500 bg-brand-50/70"
                          : "border-brand-100 bg-cream/60 hover:border-brand-200",
                      )}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={cn(
                            "w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 transition-colors",
                            rememberMe
                              ? "bg-brand-500 text-white"
                              : "bg-white text-ink-soft group-hover:text-brand-500",
                          )}
                        >
                          {rememberMe ? (
                            <Check className="h-4 w-4" />
                          ) : (
                            <Clock className="h-4 w-4" />
                          )}
                        </span>
                        <span className="text-start min-w-0">
                          <span
                            className={cn(
                              "block text-sm font-bold transition-colors",
                              rememberMe ? "text-brand-700" : "text-ink",
                            )}
                          >
                            {t.auth.rememberMe}
                          </span>
                          <span className="block text-[10px] text-ink-soft truncate">
                            {rememberMe
                              ? t.auth.rememberMeHint
                              : t.auth.rememberMeSession}
                          </span>
                        </span>
                      </span>
                      {/* Switch knob */}
                      <span
                        className={cn(
                          "w-11 h-6 rounded-full relative transition-colors flex-shrink-0",
                          rememberMe ? "bg-brand-500" : "bg-ink-soft/25",
                        )}
                      >
                        <span
                          className={cn(
                            "absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all",
                            isRtl
                              ? rememberMe
                                ? "right-0.5"
                                : "right-[22px]"
                              : rememberMe
                                ? "left-[22px]"
                                : "left-0.5",
                          )}
                        />
                      </span>
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="login-btn login-item login-d-6 btn-primary w-full justify-center disabled:opacity-60"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="h-5 w-5 animate-spin" />
                        {t.auth.loggingIn}
                      </>
                    ) : (
                      t.auth.login
                    )}
                  </button>

                  {/* Demo credentials hint — DEV ONLY. Never shown in production. */}
                  {process.env.NODE_ENV !== "production" && (
                    <div className="login-item login-d-7 text-center pt-2">
                      <p className="text-xs text-ink-soft">
                        {t.auth.demoCredentials}
                      </p>
                    </div>
                  )}
                </form>
              )}

              {/* ---------- Phase 2: 2FA code ---------- */}
              {phase === "two-factor" && (
                <div className="p-8 space-y-5">
                  {/* Shield icon */}
                  <div className="login-item login-d-1 flex justify-center mb-2">
                    <div
                      className="login-logo-ring relative w-16 h-16 rounded-2xl flex items-center justify-center"
                      style={{
                        background:
                          "linear-gradient(135deg, #1E6B5C 0%, #2D8B6E 100%)",
                      }}
                    >
                      <ShieldCheck className="relative h-8 w-8 text-white" />
                    </div>
                  </div>

                  <p className="login-item login-d-2 text-sm text-ink-soft text-center">
                    {t.twoFactor.loginHint}
                  </p>

                  <div className="login-item login-d-3">
                    <TwoFactorInput
                      error={twoFactorError}
                      disabled={verifying}
                      onSubmit={handleTwoFactorSubmit}
                      label={t.twoFactor.enterCode}
                    />
                  </div>

                  {twoFactorError && (
                    <div className="login-error p-3 rounded-xl bg-coral-400/10 border border-coral-400/30 text-coral-600 text-sm font-medium text-center">
                      {twoFactorError}
                    </div>
                  )}

                  {verifying && (
                    <div className="login-item flex items-center justify-center gap-2 text-sm text-ink-soft">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {t.twoFactor.verifying}
                    </div>
                  )}

                  {/* Backup code hint */}
                  <p className="login-item login-d-4 text-[11px] text-ink-soft/70 text-center">
                    {t.twoFactor.orUseBackup}
                  </p>

                  {/* Back button */}
                  <div className="login-item login-d-5">
                    <button
                      type="button"
                      onClick={handleBackToCredentials}
                      disabled={verifying}
                      className="w-full py-3 px-4 rounded-xl bg-cream hover:bg-cream-dark text-ink font-bold text-sm transition disabled:opacity-50 flex items-center justify-center gap-2"
                    >
                      <ArrowRight
                        className={cn(
                          "h-4 w-4",
                          isRtl ? "rotate-0" : "rotate-180",
                        )}
                      />
                      {t.twoFactor.back}
                    </button>
                  </div>
                </div>
              )}

              {/* Footer */}
              <div className="login-item login-d-7 px-8 pb-6 text-center">
                <a
                  href="/"
                  className="login-footer-link text-xs text-brand-600 hover:underline"
                >
                  {t.auth.backToSite}
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
