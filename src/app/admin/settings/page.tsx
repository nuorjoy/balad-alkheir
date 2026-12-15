"use client";

import { useState, useMemo, useCallback, useRef, useEffect, useReducer } from "react";
import { useFetch, apiCall } from "@/lib/admin/use-fetch";
import { useAdminLanguage } from "@/lib/admin/admin-language-provider";
import {
  validatePasswordPolicy,
  PASSWORD_RULE_LABELS,
  type PasswordRuleCode,
} from "@/lib/password-policy";
import { usePinGuard } from "@/components/admin/pin-dialog";
import { useSiteSettings } from "@/components/providers/site-settings-provider";
import {
  normalizeHexColor,
  generateBrandScale,
  generateAccentScale,
  applyThemeVarsToDocument,
  DEFAULT_BRAND_COLOR,
  DEFAULT_ACCENT_COLOR,
} from "@/lib/brand-colors";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { LoadingState, ErrorState } from "@/components/admin/states";
import { premiumToast } from "@/lib/admin/toast";
import { UploadManager } from "@/components/admin/upload-manager";
import { useUploadStore } from "@/lib/admin/upload-store";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  Settings as SettingsIcon,
  Loader2,
  RefreshCw,
  Save,
  Globe,
  Mail,
  MessageCircle,
  Hash,
  Sliders,
  Shield,
  Palette,
  Database,
  Image as ImageIcon,
  Share2,
  Eye,
  EyeOff,
  Check,
  Download,
  Upload,
  Trash2,
  Sun,
  Moon,
  Info,
  Facebook,
  Twitter,
  Instagram,
  Youtube,
  Send,
  Music2,
  Plus,
  X,
  Monitor,
  Smartphone,
  Clock,
  Server,
  HardDrive,
  AlertTriangle,
  KeyRound,
  History,
  RotateCcw,
  Lightbulb,
  FileText,
} from "lucide-react";
import {
  WhatsAppIcon,
  LinkedInIcon,
  SnapchatIcon,
  ThreadsIcon,
  PinterestIcon,
  DiscordIcon,
} from "@/components/site/icons";
import { SecurityTwoFactorCard } from "@/components/admin/security-two-factor-card";
import { SecurityIpWhitelistCard } from "@/components/admin/security-ip-whitelist-card";

// ============================================================
// Settings — Premium bilingual tabbed UI (FULL REBUILD)
// Tabs: General · Security · Appearance · Data · Identity &
// Logo · Social · Email Configuration
// ============================================================

type TabKey =
  | "general"
  | "security"
  | "appearance"
  | "data"
  | "identity"
  | "social"
  | "email";

interface SettingsResponse {
  settings: Record<string, string>;
  count: number;
}

// Re-export the type used by TABS so we can refer to it without circularity.
type SettingsLabels = import("@/lib/admin/i18n").AdminDictionary["settings"];

// labelKey maps the tab to its i18n key in `t.settings`. Most tabs use the
// same key as their `val`, but the email tab's dictionary key is
// `emailConfig` (not `email`) — so we use an explicit override here to
// ensure the tab shows BOTH icon + text label "البريد" / "Email".
const TABS: {
  val: TabKey;
  icon: typeof Globe;
  labelKey: keyof SettingsLabels;
}[] = [
  { val: "general", icon: Sliders, labelKey: "general" },
  { val: "security", icon: Shield, labelKey: "security" },
  { val: "appearance", icon: Palette, labelKey: "appearance" },
  { val: "data", icon: Database, labelKey: "data" },
  { val: "identity", icon: ImageIcon, labelKey: "identity" },
  { val: "social", icon: Share2, labelKey: "social" },
  { val: "email", icon: Mail, labelKey: "emailConfig" },
];

// ---------- Localized helper strings (not in the i18n dictionary) ----------
// These are strings that don't fit the dictionary pattern (templated, hints, etc).
// Picked by current admin locale via `useAdminLanguage().locale`.
interface SettingsStringsBase {
  unsavedSingular: string;
  unsavedPlural: string;
  allSaved: string;
  passwordMismatch: string;
  passwordChanged: string;
  passwordMin: string;
  passwordPolicyHint: string;
  passwordPolicyFailed: string;
  policyTitle: string;
  themeHint: string;
  compactHint: string;
  cacheCleared: string;
  cacheHint: string;
  exportSuccess: string;
  exportHint: (n: number) => string;
  logoUploaded: string;
  logoSavedImmediately: string;
  brandHint: string;
  accentHint: string;
  colorInvalid: string;
  colorPreviewHint: string;
  noChanges: string;
  policyHint: string;
  loginAttemptsHint: string;
  twoFactorHint: string;
  rtlHint: string;
  ipWhitelistHint: string;
  sessionCurrent: string;
  sessionExpired: string;
  sessionRevokeConfirm: string;
  sessionRevokeAllConfirm: string;
  sessionRevoked: string;
  sessionRevokeFailed: string;
  sessionsAllRevoked: string;
  sessionsAllRevokeFailed: string;
  noSessions: string;
  dbSizeHint: string;
  lastBackupValue: string;
  importHint: string;
  importSuccessHint: string;
  importFileLabel: string;
  importFileHint: string;
  importSuccess: string;
  importFailed: string;
  importInvalid: string;
  importRestoredSummary: (r: {
    settings: number;
    sections: number;
    donations: number;
    blog: number;
    media: number;
    subscribers: number;
    messages: number;
    contacts: number;
  }) => string;
  emailInvalid: string;
  emailExists: string;
  emailAdded: string;
  emailRemoved: string;
  emailsSaved: string;
  emailHintNewsletter: string;
  emailHintContact: string;
  logoApplyHint: string;
  // --- PIN change (Security tab) ---
  pinMismatch: string;
  pinTooShort: string;
  pinSameAsOld: string;
  pinChanged: string;
  pinHint: string;
  // --- Sessions (Security tab) ---
  sessionCurrentPinRequired: string;
  sessionsRefreshed: string;
  // --- Appearance tab ---
  fontBodyHint: string;
  fontDisplayHint: string;
  fontEnBodyHint: string;
  fontEnDisplayHint: string;
  fontsAppliedHint: string;
  // --- Social tab ---
  socialCardHint: string;
  socialVisibilityHint: string;
  // --- Appearance tab: reset to defaults ---
  resetDefaultsHint: string;
}

const STR: Record<"ar" | "en", SettingsStringsBase> = {
  ar: {
    unsavedSingular: "تغيير غير محفوظ",
    unsavedPlural: "تغييرات غير محفوظة",
    allSaved: "جميع التغييرات محفوظة",
    passwordMismatch: "كلمتا المرور غير متطابقتين",
    passwordChanged: "تم تغيير كلمة المرور بنجاح",
    passwordMin: "١٠ أحرف على الأقل",
    passwordPolicyHint:
      "١٠ أحرف + حرف كبير + حرف صغير + رقم + رمز خاص، بدون مسافات، وليست شائعة أو متوقعة",
    passwordPolicyFailed: "كلمة المرور الجديدة لا تستوفي سياسة الأمان",
    policyTitle: "سياسة الدخول",
    themeHint: "اختر سمة الواجهة — فاتح أو داكن",
    compactHint: "تباعد أضيق للاستخدام المكثف",
    cacheCleared: "تم مسح الذاكرة المؤقتة",
    cacheHint: "مسح ذاكرة المتصفح المؤقتة والتخزين",
    exportSuccess: "تم تصدير البيانات بنجاح",
    exportHint: (n: number) => `تنزيل نسخة احتياطية كاملة (${n} إعداد + جميع الجداول) بصيغة JSON`,
    logoUploaded: "تم رفع الشعار بنجاح",
    logoSavedImmediately: "تم حفظ الشعار وتطبيقه على الموقع",
    brandHint: "اللون الأساسي للعلامة — يُطبّق فوراً على الموقع واللوحة",
    accentHint: "اللون الثانوي للتمييز — يُطبّق فوراً على الموقع واللوحة",
    colorInvalid: "قيمة لون غير صالحة — استخدم صيغة #RRGGBB مثل #1E6B5C",
    colorPreviewHint: "معاينة فورية للوحة المولّدة من هذا اللون — تُطبّق على الموقع واللوحة أثناء التعديل، وتُحفَظ بعد التأكيد",
    noChanges: "لا توجد تغييرات للحفظ",
    policyHint: "مدة خمول الجلسة بالدقائق",
    loginAttemptsHint: "أقصى محاولات دخول فاشلة قبل القفل",
    twoFactorHint: "عرض فقط — قريباً",
    rtlHint: "RTL = تخطيط من اليمين لليسار (العربية)",
    ipWhitelistHint:
      "القائمة البيضاء لعناوين IP — ميزة قادمة. ستسمح بتقييد الدخول للوحة الإدارة على عناوين IP المحددة.",
    sessionCurrent: "الجلسة الحالية",
    sessionExpired: "منتهية",
    sessionRevokeConfirm: "هل تريد إنهاء هذه الجلسة؟",
    sessionRevokeAllConfirm:
      "هل تريد إنهاء جميع الجلسات الأخرى النشطة؟ سيتم تسجيل خروج الأجهزة الأخرى.",
    sessionRevoked: "تم إنهاء الجلسة",
    sessionRevokeFailed: "فشل إنهاء الجلسة",
    sessionsAllRevoked: "تم إنهاء جميع الجلسات الأخرى",
    sessionsAllRevokeFailed: "فشل إنهاء بعض الجلسات",
    noSessions: "لا توجد جلسات نشطة",
    dbSizeHint: "حجم قاعدة البيانات يشمل جميع الجداول والملفات المرفوعة.",
    lastBackupValue: "غير متوفر — استخدم زر التصدير لإنشاء نسخة احتياطية الآن",
    importHint:
      "استيراد نسخة احتياطية سابقة (JSON). سيتم استعادة الإعدادات والأقسام والوسائط وغيرها دون الكتابة فوق البيانات الموجودة. (للمدير فقط)",
    importSuccessHint:
      "استعادة الإعدادات والأقسام والوسائط وغيرها من ملف JSON دون الكتابة فوق أي بيانات موجودة",
    importFileLabel: "اختر ملف النسخة الاحتياطية (.json)",
    importFileHint:
      "للمدير فقط • لن تتم استعادة حسابات المسؤولين • لن تُكتب فوق البيانات الموجودة",
    importSuccess: "تمت الاستعادة بنجاح",
    importFailed: "فشل الاستيراد",
    importInvalid: "ملف النسخة الاحتياطية غير صالح",
    importRestoredSummary: (r) =>
      `تمت الاستعادة: ${r.settings} إعداد • ${r.sections} قسم • ${r.donations} تبرع • ${r.blog} تدوينة • ${r.media} وسيلة • ${r.subscribers} مشترك • ${r.messages} رسالة • ${r.contacts} تواصل`,
    emailInvalid: "بريد إلكتروني غير صالح",
    emailExists: "هذا البريد موجود بالفعل",
    emailAdded: "تمت إضافة البريد",
    emailRemoved: "تمت إزالة البريد",
    emailsSaved: "تم حفظ قائمة البريد بنجاح",
    emailHintNewsletter:
      "هذه البريد تتلقى إشعارات الاشتراكات الجديدة في النشرة البريدية",
    emailHintContact:
      "هذه البريد تتلقى إشعارات رسائل نموذج التواصل من الموقع",
    logoApplyHint: "سيتم تطبيق الشعار على جميع أنحاء الموقع",
    pinMismatch: "رمزا PIN غير متطابقين",
    pinTooShort: "رمز PIN يجب أن يكون 6 أرقام",
    pinSameAsOld: "رمز PIN الجديد يجب أن يختلف عن الحالي",
    pinChanged: "تم تغيير رمز PIN بنجاح",
    pinHint: "رمز PIN مكوّن من 6 أرقام يُستخدم لتأكيد العمليات الحساسة",
    sessionCurrentPinRequired: "أدخل رمز PIN لتأكيد تغيير كلمة المرور",
    sessionsRefreshed: "تم تحديث قائمة الجلسات",
    fontBodyHint: "الخط المستخدم للنصوص العربية في الموقع",
    fontDisplayHint: "الخط المستخدم للعناوين العربية في الموقع",
    fontEnBodyHint: "Font used for English body text on the site",
    fontEnDisplayHint: "Font used for English headings on the site",
    fontsAppliedHint: "تُطبَّق الخطوط على الموقع العام فور الحفظ",
    socialCardHint: "أدخل رابط صفحة المنصة وراقب ظهورها في الموقع",
    socialVisibilityHint:
      "فعِّل الإظهار لتظهر الأيقونة في الموقع العام، أو عطِّله لإخفائها",
    resetDefaultsHint:
      "إرجاع جميع إعدادات المظهر (الخطوط، السمة، الاتجاه، الوضع المضغوط) إلى قيمها الافتراضية",
  },
  en: {
    unsavedSingular: "unsaved change",
    unsavedPlural: "unsaved changes",
    allSaved: "All changes saved",
    passwordMismatch: "Passwords do not match",
    passwordChanged: "Password changed successfully",
    passwordMin: "Min 10 characters",
    passwordPolicyHint:
      "10+ chars with uppercase, lowercase, number & symbol — no spaces, nothing common/predictable",
    passwordPolicyFailed: "The new password does not meet the security policy",
    policyTitle: "Login Policy",
    themeHint: "Choose interface theme — light or dark",
    compactHint: "Tighter spacing for power users",
    cacheCleared: "Cache cleared",
    cacheHint: "Clear browser cache and session storage",
    exportSuccess: "Data exported successfully",
    exportHint: (n: number) => `Download a full backup (${n} settings + all tables) as JSON`,
    logoUploaded: "Logo uploaded successfully",
    logoSavedImmediately: "Logo saved and applied to the site",
    brandHint: "Primary brand color — applies to the site and dashboard instantly",
    accentHint: "Secondary accent color — applies to the site and dashboard instantly",
    colorInvalid: "Invalid color value — use the #RRGGBB format, e.g. #1E6B5C",
    colorPreviewHint: "Live preview of the palette generated from this color — applied while you edit, saved once confirmed",
    noChanges: "No changes to save",
    policyHint: "Session idle timeout in minutes",
    loginAttemptsHint: "Max failed login attempts before lockout",
    twoFactorHint: "Display only — coming soon",
    rtlHint: "RTL = right-to-left layout (Arabic)",
    ipWhitelistHint:
      "IP whitelist — coming soon. Will restrict admin dashboard access to specific IPs.",
    sessionCurrent: "Current session",
    sessionExpired: "Expired",
    sessionRevokeConfirm: "Revoke this session?",
    sessionRevokeAllConfirm:
      "Revoke all other active sessions? Other devices will be logged out.",
    sessionRevoked: "Session revoked",
    sessionRevokeFailed: "Failed to revoke session",
    sessionsAllRevoked: "All other sessions revoked",
    sessionsAllRevokeFailed: "Failed to revoke some sessions",
    noSessions: "No active sessions",
    dbSizeHint: "Database size includes all tables and uploaded files.",
    lastBackupValue: "Not available — use Export to create a backup now",
    importHint:
      "Import a previous JSON backup. Restores settings, sections, media, etc. without overwriting existing data. (Admin only)",
    importSuccessHint:
      "Restore settings, sections, media and more from a JSON file without overwriting any existing data",
    importFileLabel: "Choose backup file (.json)",
    importFileHint:
      "Admin only • Admin accounts are not restored • Existing data is not overwritten",
    importSuccess: "Restore completed successfully",
    importFailed: "Import failed",
    importInvalid: "Invalid backup file",
    importRestoredSummary: (r) =>
      `Restored: ${r.settings} settings • ${r.sections} sections • ${r.donations} donations • ${r.blog} posts • ${r.media} media • ${r.subscribers} subscribers • ${r.messages} messages • ${r.contacts} contacts`,
    emailInvalid: "Invalid email address",
    emailExists: "This email already exists",
    emailAdded: "Email added",
    emailRemoved: "Email removed",
    emailsSaved: "Email list saved successfully",
    emailHintNewsletter:
      "These emails receive new newsletter subscription notifications",
    emailHintContact:
      "These emails receive contact form submission notifications from the website",
    logoApplyHint: "Logo will be applied across the site",
    pinMismatch: "PINs do not match",
    pinTooShort: "PIN must be 6 digits",
    pinSameAsOld: "New PIN must be different from current",
    pinChanged: "PIN changed successfully",
    pinHint: "6-digit PIN used to confirm sensitive operations",
    sessionCurrentPinRequired: "Enter PIN to confirm password change",
    sessionsRefreshed: "Sessions list refreshed",
    fontBodyHint: "Font used for Arabic body text on the site",
    fontDisplayHint: "Font used for Arabic headings on the site",
    fontEnBodyHint: "Font used for English body text on the site",
    fontEnDisplayHint: "Font used for English headings on the site",
    fontsAppliedHint: "Fonts apply to the public website on save",
    socialCardHint: "Enter the platform page URL and watch it appear on the site",
    socialVisibilityHint:
      "Toggle on to show the icon on the public site, or off to hide it",
    resetDefaultsHint:
      "Restore all appearance settings (fonts, theme, direction, compact mode) to their default values",
  },
};

type SettingsStrings = SettingsStringsBase;

export default function SettingsPage() {
  const { t, dir, locale } = useAdminLanguage();
  const [tick, setTick] = useState(0);
  // ROUND 32: deep-linkable tabs — the PIN dialog's "change PIN now"
  // CTA lands on /settings?tab=security (the tab hosting the PIN
  // rotation card). Validated against the tab whitelist; anything
  // else falls back to "general".
  // HYDRATION FIX: the initializer used to read window.location.search
  // during the FIRST CLIENT RENDER — SSR rendered the "general" tab
  // while the client's first render showed e.g. "security", producing a
  // hydration mismatch on deep links (?tab=security). The tab is now
  // resolved in an effect (visually identical — the deep link is only
  // ever entered via a client-side redirect).
  const [activeTab, setActiveTab] = useState<TabKey>("general");
  useEffect(() => {
    // Resolved in a rAF callback (not synchronously in the effect body)
    // — post-hydration tab sync without a cascading render.
    const raf = requestAnimationFrame(() => {
      const params = new URLSearchParams(window.location.search);
      const requested = params.get("tab");
      const VALID_TABS: TabKey[] = [
        "general",
        "security",
        "appearance",
        "data",
        "identity",
        "social",
        "email",
      ];
      if (VALID_TABS.includes(requested as TabKey)) {
        setActiveTab(requested as TabKey);
      }
    });
    return () => cancelAnimationFrame(raf);
  }, []);
  const { data, loading, error, refetch } = useFetch<SettingsResponse>(
    `/api/admin/settings?_=${tick}`
  );

  // Cache the last good settings + a version counter so SettingsShell
  // stays mounted across refetches (preserving the active tab) AND
  // child tab content can remount with fresh data after a save.
  // Uses the sanctioned dispatch-in-effect pattern (no set-state-in-effect,
  // no ref-access-during-render).
  const [cache, dispatchCache] = useReducer(
    (
      s: { settings: Record<string, string> | null; version: number; last: string },
      action:
        | { type: "data"; settings: Record<string, string> }
        | { type: "clear" }
    ) => {
      if (action.type === "clear") {
        return { settings: null, version: s.version, last: s.last };
      }
      const key = JSON.stringify(action.settings);
      if (key === s.last) {
        return { settings: action.settings, version: s.version, last: key };
      }
      return { settings: action.settings, version: s.version + 1, last: key };
    },
    { settings: null, version: 0, last: "" }
  );
  useEffect(() => {
    if (data?.settings) {
      dispatchCache({ type: "data", settings: data.settings });
    }
  }, [data]);

  // Prefer fresh data, fall back to cached last-good data during refetch.
  const currentSettings = data?.settings ?? cache.settings;

  const handleRefresh = useCallback(() => {
    setTick((v) => v + 1);
    refetch();
  }, [refetch]);

  const handleSaved = useCallback(() => {
    setTick((v) => v + 1);
  }, []);

  const s = STR[locale];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink flex items-center gap-2">
            <span
              className="w-9 h-9 rounded-xl flex items-center justify-center"
              style={{
                background: "linear-gradient(135deg, #1E6B5C, #2D8B6E)",
                color: "white",
              }}
            >
              <SettingsIcon className="h-5 w-5" />
            </span>
            {t.settings.title}
          </h1>
          <p className="text-sm text-ink-soft mt-1.5" dir={dir}>
            {data?.count ?? 0} {locale === "ar" ? "إعداد" : "settings"}
          </p>
        </div>
        <button
          onClick={handleRefresh}
          className="w-10 h-10 flex items-center justify-center rounded-xl bg-white border border-brand-100 hover:bg-brand-50 transition"
          aria-label={t.common.refresh}
          title={t.common.refresh}
        >
          <RefreshCw className="h-4 w-4 text-brand-600" />
        </button>
      </div>

      {loading && !currentSettings ? (
        <div className="bg-white rounded-2xl border border-brand-50 shadow-sm">
          <LoadingState message={t.common.loading} />
        </div>
      ) : error && !currentSettings ? (
        <div className="bg-white rounded-2xl border border-brand-50 shadow-sm">
          <ErrorState message={error} onRetry={handleRefresh} />
        </div>
      ) : currentSettings ? (
        <SettingsShell
          // NO `key` prop — SettingsShell must stay mounted across saves
          // so the active tab is preserved. Tab content inside uses a
          // version-based key to remount with fresh data after a save.
          activeTab={activeTab}
          onTabChange={setActiveTab}
          initialSettings={currentSettings}
          settingsVersion={cache.version}
          onSaved={handleSaved}
          strings={s}
        />
      ) : null}
    </div>
  );
}

// ============================================================
// SettingsShell — owns the active tab + per-tab save flows
// ============================================================

function SettingsShell({
  activeTab,
  onTabChange,
  initialSettings,
  settingsVersion,
  onSaved,
  strings,
}: {
  activeTab: TabKey;
  onTabChange: (tab: TabKey) => void;
  initialSettings: Record<string, string>;
  settingsVersion: number;
  onSaved: () => void;
  strings: SettingsStrings;
}) {
  const { t } = useAdminLanguage();
  // `activeTab` is now controlled by the parent so it survives saves.
  // The version-keyed wrapper below remounts the active tab content
  // when fresh data arrives so its baseline (dirty-checking) updates.
  return (
    <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-6 items-start">
      {/* Vertical tabs on desktop, horizontal scroll on mobile */}
      <nav
        className="bg-white rounded-2xl border border-brand-50 shadow-sm p-2 lg:sticky lg:top-4"
        aria-label={t.settings.title}
      >
        <ul
          className="flex lg:flex-col gap-1 overflow-x-auto lg:overflow-visible"
          role="tablist"
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.val;
            const label = t.settings[tab.labelKey];
            return (
              <li key={tab.val} className="flex-shrink-0">
                <button
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => onTabChange(tab.val)}
                  className={cn(
                    "w-full flex items-center gap-2.5 py-2.5 px-3 rounded-xl text-sm font-semibold transition whitespace-nowrap",
                    isActive
                      ? "bg-gradient-to-l from-brand-500 to-brand-600 text-white shadow-md"
                      : "text-ink-soft hover:bg-brand-50"
                  )}
                >
                  <Icon className="h-4 w-4 flex-shrink-0" />
                  <span>{label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* Tab content — version-keyed so it remounts with fresh data
          after a save (refreshes the dirty-checking baseline) without
          resetting the active tab. */}
      <div
        key={`v-${settingsVersion}`}
        className="bg-white rounded-2xl border border-brand-50 shadow-sm p-6 min-h-[400px]"
      >
        {activeTab === "general" && (
          <GeneralTab
            initialSettings={initialSettings}
            onSaved={onSaved}
            strings={strings}
          />
        )}
        {activeTab === "security" && (
          <SecurityTab initialSettings={initialSettings} strings={strings} />
        )}
        {activeTab === "appearance" && (
          <AppearanceTab
            initialSettings={initialSettings}
            onSaved={onSaved}
            strings={strings}
          />
        )}
        {activeTab === "data" && (
          <DataTab
            initialSettings={initialSettings}
            onSaved={onSaved}
            strings={strings}
          />
        )}
        {activeTab === "identity" && (
          <IdentityTab
            initialSettings={initialSettings}
            onSaved={onSaved}
            strings={strings}
          />
        )}
        {activeTab === "social" && (
          <SocialTab
            initialSettings={initialSettings}
            onSaved={onSaved}
            strings={strings}
          />
        )}
        {activeTab === "email" && (
          <EmailTab
            initialSettings={initialSettings}
            onSaved={onSaved}
            strings={strings}
          />
        )}
      </div>
    </div>
  );
}

// ============================================================
// Shared field row
// ============================================================

interface FieldDef {
  key: string;
  label: string;
  type: "text" | "number" | "tel" | "email" | "url";
  placeholder?: string;
  dir?: "ltr" | "rtl";
  icon: React.ReactNode;
  hint?: string;
}

function FieldRow({
  field,
  value,
  dirty,
  onChange,
}: {
  field: FieldDef;
  value: string;
  dirty: boolean;
  onChange: (v: string) => void;
}) {
  return (
    <div
      className={cn(
        "flex items-start gap-3 p-4 rounded-xl border transition",
        dirty ? "border-gold-200 bg-gold-50/50" : "border-brand-50 bg-cream/40"
      )}
    >
      <div className="w-10 h-10 rounded-lg bg-white flex items-center justify-center flex-shrink-0 shadow-sm">
        {field.icon}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1 flex-wrap">
          <label className="text-sm font-bold text-ink">{field.label}</label>
          <span
            className="text-[10px] font-mono text-ink-soft/60 bg-cream px-1.5 py-0.5 rounded"
            dir="ltr"
          >
            {field.key}
          </span>
          {dirty && (
            <span className="text-[10px] font-bold text-gold-600 flex items-center gap-0.5">
              •
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-gold-500" />
            </span>
          )}
        </div>
        {field.hint && (
          <p className="text-[11px] text-ink-soft/80 mb-2">{field.hint}</p>
        )}
        <input
          type={field.type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={field.placeholder}
          dir={field.dir}
          className={cn(
            "form-input !py-2.5 !text-sm",
            dirty && "!border-gold-300 !bg-white"
          )}
        />
      </div>
    </div>
  );
}

// Shared save footer for tabs that PUT to /api/admin/settings
function SaveBar({
  dirtyCount,
  saving,
  onSave,
  onReset,
  strings,
}: {
  dirtyCount: number;
  saving: boolean;
  onSave: () => void;
  onReset: () => void;
  strings: SettingsStrings;
}) {
  const { t } = useAdminLanguage();
  return (
    <div className="mt-6 pt-4 border-t border-brand-50 flex items-center justify-between gap-3 flex-wrap">
      <p className="text-[11px] text-ink-soft/70">
        {dirtyCount > 0 ? (
          <span className="text-gold-600 font-semibold">
            {dirtyCount}{" "}
            {dirtyCount === 1 ? strings.unsavedSingular : strings.unsavedPlural}
          </span>
        ) : (
          <span className="text-green-600 font-semibold">
            {strings.allSaved}
          </span>
        )}
      </p>
      <div className="flex items-center gap-2">
        {dirtyCount > 0 && (
          <button
            onClick={onReset}
            className="btn-secondary !py-2.5 !px-4 !text-sm"
            type="button"
          >
            {t.common.reset}
          </button>
        )}
        <button
          onClick={onSave}
          disabled={saving || dirtyCount === 0}
          className="btn-primary !py-2.5 !px-5 !text-sm disabled:opacity-60"
          type="button"
        >
          {saving ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              {t.common.loading}
            </>
          ) : (
            <>
              <Save className="h-4 w-4" />
              {t.settings.saveSettings}
            </>
          )}
        </button>
      </div>
    </div>
  );
}

// ============================================================
// 1) General Tab
// ============================================================

function GeneralTab({
  initialSettings,
  onSaved,
  strings,
}: {
  initialSettings: Record<string, string>;
  onSaved: () => void;
  strings: SettingsStrings;
}) {
  const { t, locale } = useAdminLanguage();

  // Identity + pagination — the general site card.
  const identityFields: FieldDef[] = useMemo(
    () => [
      {
        key: "site_name_ar",
        label: t.settings.siteNameAr,
        type: "text",
        placeholder: "بلد الخير للسلام والتنمية",
        dir: "rtl",
        icon: <Globe className="h-4 w-4 text-brand-500" />,
      },
      {
        key: "site_name_en",
        label: t.settings.siteNameEn,
        type: "text",
        placeholder: "Balad Alkheir for Peace & Development",
        dir: "ltr",
        icon: <Globe className="h-4 w-4 text-brand-500" />,
      },
      {
        key: "items_per_page",
        label: t.settings.itemsPerPage,
        type: "number",
        placeholder: "12",
        dir: "ltr",
        icon: <Hash className="h-4 w-4 text-brand-500" />,
      },
    ],
    [t]
  );

  // Official contact info — feeds the site contact section's
  // WhatsApp + email cards (round 5: dedicated card so the admin
  // sees EXACTLY where these values surface).
  const contactFields: FieldDef[] = useMemo(
    () => [
      {
        key: "org_whatsapp",
        label: t.settings.orgWhatsapp,
        type: "tel",
        placeholder: "249123456789",
        dir: "ltr",
        icon: <MessageCircle className="h-4 w-4 text-brand-500" />,
        hint:
          locale === "ar"
            ? "بطاقة واتساب في قسم التواصل بالموقع — أرقام فقط بدون + (يظهر منسّقاً: +249 12 345 6789)"
            : "WhatsApp card in the site contact section — digits only, no + (displays as +249 12 345 6789)",
      },
      {
        key: "org_email",
        label: t.settings.orgEmail,
        type: "email",
        placeholder: "info@example.com",
        dir: "ltr",
        icon: <Mail className="h-4 w-4 text-brand-500" />,
        hint:
          locale === "ar"
            ? "بطاقة البريد الإلكتروني في قسم التواصل + صفحات السياسات"
            : "Email card in the contact section + policy pages",
      },
    ],
    [t, locale]
  );

  const contactCardTitle =
    locale === "ar" ? "بيانات التواصل الرسمية" : "Official Contact Info";

  return (
    <div className="space-y-6">
      <SettingsFieldsCard
        title={t.settings.general}
        fields={identityFields}
        initialSettings={initialSettings}
        onSaved={onSaved}
        strings={strings}
      />
      <SettingsFieldsCard
        title={contactCardTitle}
        fields={contactFields}
        initialSettings={initialSettings}
        onSaved={onSaved}
        strings={strings}
      />
    </div>
  );
}

// ============================================================
// 2) Security Tab — password + PIN + sessions + policy + 2FA + IP
// ============================================================

interface SessionRow {
  id: string;
  adminId: string;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
  expiresAt: string;
  isActive: boolean;
  isCurrent: boolean;
  // Parsed UA (returned by the API):
  browser: string;
  browserVersion: string;
  os: string;
  device: "mobile" | "tablet" | "desktop";
  admin: {
    nameAr: string;
    nameEn: string;
    email: string;
    role: string;
    photo: string | null;
    gender: string;
  } | null;
}

interface SessionsResponse {
  sessions: SessionRow[];
  count: number;
}

function SecurityTab({
  initialSettings,
  strings,
}: {
  initialSettings: Record<string, string>;
  strings: SettingsStrings;
}) {
  const { t, locale } = useAdminLanguage();
  const { requirePin } = usePinGuard();

  // ---------- Password state ----------
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNext, setShowNext] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [saving, setSaving] = useState(false);

  // ---------- PIN change state ----------
  const [pinCurrent, setPinCurrent] = useState("");
  const [pinNew, setPinNew] = useState("");
  const [pinConfirm, setPinConfirm] = useState("");
  const [pinSaving, setPinSaving] = useState(false);

  // ---------- Policy inputs ----------
  const [sessionTimeout, setSessionTimeout] = useState(
    initialSettings.session_timeout ?? ""
  );
  const [loginAttempts, setLoginAttempts] = useState(
    initialSettings.login_attempts ?? ""
  );
  // 2FA enable/disable is now managed via the dedicated SecurityTwoFactorCard
  // component (POST /api/admin/2fa/verify + /api/admin/2fa/disable), so we no
  // longer read or save the two_factor_enabled setting from the policy card.
  const [ipWhitelistEnabled, setIpWhitelistEnabled] = useState(
    initialSettings.ip_whitelist_enabled === "true"
  );
  const [policySaving, setPolicySaving] = useState(false);

  // ---------- Sessions list (separate fetch + manual refresh) ----------
  const [sessionsTick, setSessionsTick] = useState(0);
  const { data: sessionsData, loading: sessionsLoading } =
    useFetch<SessionsResponse>(`/api/admin/sessions?_=${sessionsTick}`);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [revokingAll, setRevokingAll] = useState(false);
  // Premium confirm-dialog state (replaces window.confirm)
  const [revokeTargetId, setRevokeTargetId] = useState<string | null>(null);
  const [revoking, setRevoking] = useState(false);
  const [revokeAllOpen, setRevokeAllOpen] = useState(false);
  const [revokingAllDialog, setRevokingAllDialog] = useState(false);

  const passwordsMatch = next === confirm && next.length > 0;
  // Strict shared policy (src/lib/password-policy.ts) — the same
  // rules /security enforces live and the change-password API
  // enforces server-side. `canSubmit` stays honest with the server.
  const passwordPolicyFailed = useMemo(
    () =>
      next.length === 0
        ? []
        : validatePasswordPolicy(next, { currentPassword: current }),
    [next, current]
  );
  const canSubmit =
    current.length > 0 &&
    passwordPolicyFailed.length === 0 &&
    passwordsMatch &&
    !saving;

  // ---------- PIN validation ----------
  const pinIs6 = (v: string) => /^\d{6}$/.test(v);
  const pinsMatch = pinNew === pinConfirm && pinIs6(pinNew);
  const canSubmitPin =
    pinIs6(pinCurrent) && pinIs6(pinNew) && pinsMatch && pinNew !== pinCurrent && !pinSaving;

  const performPasswordChange = async () => {
    setSaving(true);
    // Direct same-origin fetch — structured PASSWORD_POLICY errors
    // (with the failed rule codes) must reach this handler intact.
    let res: Response;
    try {
      res = await fetch("/api/admin/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: current, newPassword: next }),
      });
    } catch {
      setSaving(false);
      toast.error(locale === "ar" ? "تعذر الاتصال بالخادم" : "Could not reach the server");
      return;
    }
    setSaving(false);
    type ChangePasswordResponse = {
      success?: boolean;
      error?: string;
      code?: string;
      rules?: PasswordRuleCode[];
    };
    let json: ChangePasswordResponse | null = null;
    try {
      json = (await res.json()) as ChangePasswordResponse;
    } catch {
      json = null;
    }
    if (res.ok && json?.success) {
      toast.success(strings.passwordChanged);
      // The default password is no longer in use — hide the topbar warning.
      try {
        sessionStorage.removeItem("ba_default_pw");
      } catch {
        /* sessionStorage unavailable — banner simply won't clear */
      }
      setCurrent("");
      setNext("");
      setConfirm("");
    } else if (json?.code === "PASSWORD_POLICY" && Array.isArray(json.rules)) {
      // Surface the exact failed rules (bilingual labels from the
      // shared policy module) — precise, actionable feedback.
      const detail = (json.rules as PasswordRuleCode[])
        .map((code) => PASSWORD_RULE_LABELS[code]?.[locale] ?? code)
        .filter(Boolean)
        .join(locale === "ar" ? " • " : " • ");
      toast.error(
        detail
          ? `${strings.passwordPolicyFailed}: ${detail}`
          : strings.passwordPolicyFailed
      );
    } else {
      toast.error(
        json?.error || (locale === "ar" ? "فشل تغيير كلمة المرور" : "Password change failed")
      );
    }
  };

  const handleSubmit = () => {
    if (!passwordsMatch) {
      toast.error(strings.passwordMismatch);
      return;
    }
    if (passwordPolicyFailed.length > 0) {
      const detail = passwordPolicyFailed
        .map((code) => PASSWORD_RULE_LABELS[code][locale])
        .join(locale === "ar" ? " • " : " • ");
      toast.error(`${strings.passwordPolicyFailed}: ${detail}`);
      return;
    }
    // Sensitive — require PIN before changing the account password
    requirePin(() => performPasswordChange(), {
      description: strings.sessionCurrentPinRequired,
    });
  };

  // ---------- Change PIN ----------
  const performPinChange = async () => {
    setPinSaving(true);
    const res = await apiCall("/api/admin/auth/change-pin", "POST", {
      currentPin: pinCurrent,
      newPin: pinNew,
    });
    setPinSaving(false);
    if (res.success) {
      toast.success(strings.pinChanged);
      setPinCurrent("");
      setPinNew("");
      setPinConfirm("");
    } else {
      toast.error(res.error || t.common.errorOccurred);
    }
  };

  const handlePinSubmit = () => {
    if (!pinIs6(pinCurrent) || !pinIs6(pinNew)) {
      toast.error(strings.pinTooShort);
      return;
    }
    if (pinNew === pinCurrent) {
      toast.error(strings.pinSameAsOld);
      return;
    }
    if (!pinsMatch) {
      toast.error(strings.pinMismatch);
      return;
    }
    // ROUND 32: NO PinDialog wrapper here — the change-pin API
    // authenticates with the form's `currentPin` field itself
    // (bcrypt-verified, rate-limited, per-account lockout in
    // account-verif-lock.ts). Wrapping it in requirePin() forced the
    // admin to type the SAME PIN twice (dialog + form) and DEADLOCKED
    // the default-PIN rotation: the dialog would demand a changed PIN
    // before the card that changes it could run. The server-side
    // currentPin check IS the verification.
    void performPinChange();
  };

  // ---------- Policy save — PIN-guarded ----------
  const handlePolicySave = () => {
    requirePin(async () => {
      setPolicySaving(true);
      const settings = [
        { key: "session_timeout", value: sessionTimeout },
        { key: "login_attempts", value: loginAttempts },
      ];
      const res = await apiCall("/api/admin/settings", "PUT", { settings });
      setPolicySaving(false);
      if (res.success) {
        toast.success(t.common.saveSuccess);
      } else {
        toast.error(res.error || t.common.errorOccurred);
      }
    });
  };

  // ---------- Revoke single session ----------
  const handleRevoke = (id: string) => {
    setRevokeTargetId(id);
  };

  // Run the destructive flow (DELETE session) for the session id staged
  // in `revokeTargetId`. Called by ConfirmDialog.onConfirm.
  const runRevoke = async () => {
    const id = revokeTargetId;
    if (!id) return;
    setRevoking(true);
    setRevokingId(id);
    const res = await apiCall(`/api/admin/sessions/${id}`, "DELETE");
    setRevokingId(null);
    setRevoking(false);
    if (res.success) {
      premiumToast.success(strings.sessionRevoked);
      setRevokeTargetId(null);
      setSessionsTick((v) => v + 1);
    } else {
      premiumToast.error(res.error || strings.sessionRevokeFailed);
    }
  };

  // ---------- Revoke all OTHER sessions (skip the current one) ----------
  const handleRevokeAll = () => {
    if (!sessionsData) return;
    const others = sessionsData.sessions.filter(
      (s) => s.isActive && !s.isCurrent
    );
    if (others.length === 0) {
      premiumToast.info(strings.noSessions);
      return;
    }
    setRevokeAllOpen(true);
  };

  // Run the destructive flow (batch DELETE other sessions). Called by
  // ConfirmDialog.onConfirm.
  const runRevokeAll = async () => {
    if (!sessionsData) return;
    const others = sessionsData.sessions.filter(
      (s) => s.isActive && !s.isCurrent
    );
    if (others.length === 0) {
      setRevokeAllOpen(false);
      return;
    }
    setRevokingAllDialog(true);
    setRevokingAll(true);
    let ok = 0;
    let failed = 0;
    for (const s of others) {
      const res = await apiCall(`/api/admin/sessions/${s.id}`, "DELETE");
      if (res.success) ok++;
      else failed++;
    }
    setRevokingAll(false);
    setRevokingAllDialog(false);
    if (failed === 0) {
      premiumToast.success(strings.sessionsAllRevoked);
      setRevokeAllOpen(false);
    } else if (ok > 0) {
      premiumToast.warning(strings.sessionsAllRevokeFailed);
    } else {
      premiumToast.error(strings.sessionsAllRevokeFailed);
    }
    setSessionsTick((v) => v + 1);
  };

  const otherActiveCount =
    sessionsData?.sessions.filter((s) => s.isActive && !s.isCurrent).length ?? 0;

  return (
    <div className="space-y-6">
      {/* ---------- Password change card ---------- */}
      <section>
        <SectionHeader
          icon={<KeyRound className="h-5 w-5 text-brand-600" />}
          bg="bg-brand-50"
          title={t.settings.changePassword}
        />

        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <PasswordInput
              label={t.settings.currentPassword}
              value={current}
              onChange={setCurrent}
              show={showCurrent}
              onToggle={() => setShowCurrent((v) => !v)}
            />
            <PasswordInput
              label={t.settings.newPassword}
              value={next}
              onChange={setNext}
              show={showNext}
              onToggle={() => setShowNext((v) => !v)}
              hint={strings.passwordPolicyHint}
              error={
                next.length > 0 && passwordPolicyFailed.length > 0
                  ? PASSWORD_RULE_LABELS[passwordPolicyFailed[0]][locale]
                  : undefined
              }
            />
            <PasswordInput
              label={t.settings.confirmPassword}
              value={confirm}
              onChange={setConfirm}
              show={showConfirm}
              onToggle={() => setShowConfirm((v) => !v)}
              error={
                confirm.length > 0 && !passwordsMatch
                  ? strings.passwordMismatch
                  : undefined
              }
            />
          </div>

          <button
            type="button"
            onClick={handleSubmit}
            disabled={!canSubmit}
            className="btn-primary !py-2.5 !px-5 !text-sm disabled:opacity-60"
          >
            {saving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {t.common.loading}
              </>
            ) : (
              <>
                <Save className="h-4 w-4" />
                {t.settings.changePassword}
              </>
            )}
          </button>
        </div>
      </section>

      {/* ---------- Change PIN card ---------- */}
      <section className="pt-4 border-t border-brand-50">
        <SectionHeader
          icon={<Shield className="h-5 w-5 text-gold-600" />}
          bg="bg-gold-100"
          title={t.settings.changePin}
        />
        <p className="text-[11px] text-ink-soft/70 mb-4 -mt-2">{strings.pinHint}</p>

        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <PinInput
              label={t.settings.currentPin}
              value={pinCurrent}
              onChange={setPinCurrent}
            />
            <PinInput
              label={t.settings.newPin}
              value={pinNew}
              onChange={setPinNew}
            />
            <PinInput
              label={t.settings.confirmPin}
              value={pinConfirm}
              onChange={setPinConfirm}
              error={
                pinConfirm.length > 0 && pinConfirm !== pinNew
                  ? strings.pinMismatch
                  : undefined
              }
            />
          </div>

          <button
            type="button"
            onClick={handlePinSubmit}
            disabled={!canSubmitPin}
            className="btn-primary !py-2.5 !px-5 !text-sm disabled:opacity-60"
          >
            {pinSaving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {t.common.loading}
              </>
            ) : (
              <>
                <KeyRound className="h-4 w-4" />
                {t.settings.changePin}
              </>
            )}
          </button>
        </div>
      </section>

      {/* ---------- Active sessions (premium cards) ---------- */}
      <section className="pt-4 border-t border-brand-50">
        <div className="flex items-center justify-between gap-3 flex-wrap mb-4">
          <SectionHeader
            icon={<History className="h-5 w-5 text-gold-600" />}
            bg="bg-gold-100"
            title={t.settings.activeSessions}
          />
          <button
            type="button"
            onClick={handleRevokeAll}
            disabled={revokingAll || otherActiveCount === 0}
            className="bg-coral-500 hover:bg-coral-600 text-white !py-2.5 !px-4 !text-xs rounded-xl font-bold flex items-center gap-2 disabled:opacity-60 transition shadow-sm"
          >
            {revokingAll ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <AlertTriangle className="h-3.5 w-3.5" />
            )}
            {t.settings.revokeAllTitle}
            {otherActiveCount > 0 && (
              <span className="bg-white/20 px-1.5 py-0.5 rounded-full text-[10px]">
                {otherActiveCount}
              </span>
            )}
          </button>
        </div>

        {sessionsLoading ? (
          <LoadingState message={t.common.loading} />
        ) : !sessionsData?.sessions?.length ? (
          <div className="p-6 text-center text-sm text-ink-soft bg-cream/40 rounded-xl border border-brand-50">
            {strings.noSessions}
          </div>
        ) : (
          <div className="space-y-3">
            {sessionsData.sessions.map((s) => (
              <SessionCard
                key={s.id}
                session={s}
                locale={locale}
                strings={strings}
                revoking={revokingId === s.id}
                onRevoke={() => handleRevoke(s.id)}
              />
            ))}
          </div>
        )}
      </section>

      {/* ---------- Session / login policy ---------- */}
      <section className="pt-4 border-t border-brand-50">
        <SectionHeader
          icon={<Shield className="h-5 w-5 text-gold-600" />}
          bg="bg-gold-100"
          title={strings.policyTitle}
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl border border-brand-50 bg-cream/40">
            <label className="text-sm font-bold text-ink block mb-2">
              {t.settings.sessionTimeout}
            </label>
            <input
              type="number"
              value={sessionTimeout}
              onChange={(e) => setSessionTimeout(e.target.value)}
              placeholder="60"
              dir="ltr"
              className="form-input !py-2.5 !text-sm"
            />
            <p className="text-[11px] text-ink-soft/70 mt-1.5">
              {strings.policyHint}
            </p>
          </div>
          <div className="p-4 rounded-xl border border-brand-50 bg-cream/40">
            <label className="text-sm font-bold text-ink block mb-2">
              {t.settings.loginAttempts}
            </label>
            <input
              type="number"
              value={loginAttempts}
              onChange={(e) => setLoginAttempts(e.target.value)}
              placeholder="5"
              dir="ltr"
              className="form-input !py-2.5 !text-sm"
            />
            <p className="text-[11px] text-ink-soft/70 mt-1.5">
              {strings.loginAttemptsHint}
            </p>
          </div>
        </div>

        {/* 2FA is managed via the dedicated SecurityTwoFactorCard below.
            The policy card no longer holds a 2FA toggle (the 2FA flow
            now generates a TOTP secret + backup codes via /api/admin/2fa/*). */}

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            onClick={handlePolicySave}
            disabled={policySaving}
            className="btn-primary !py-2.5 !px-5 !text-sm disabled:opacity-60"
          >
            {policySaving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {t.common.loading}
              </>
            ) : (
              <>
                <Save className="h-4 w-4" />
                {t.settings.saveSettings}
              </>
            )}
          </button>
        </div>
      </section>

      {/* ---------- 2FA management (full TOTP flow) ---------- */}
      <SecurityTwoFactorCard />

      {/* ---------- IP whitelist (full management UI) ---------- */}
      <SecurityIpWhitelistCard
        enabled={ipWhitelistEnabled}
        onToggleEnabled={setIpWhitelistEnabled}
      />

      {/* Premium confirm — revoke single session (replaces window.confirm) */}
      <ConfirmDialog
        open={revokeTargetId !== null}
        onClose={() => {
          if (!revoking) setRevokeTargetId(null);
        }}
        onConfirm={runRevoke}
        variant="danger"
        icon="warning"
        loading={revoking}
        title={
          locale === "ar" ? "إنهاء الجلسة" : "Revoke Session"
        }
        description={
          <span>
            {locale === "ar"
              ? "هل تريد إنهاء هذه الجلسة؟ سيُطلب من المستخدم تسجيل الدخول مرة أخرى على هذا الجهاز."
              : "Revoke this session? The user will need to sign in again on this device."}
          </span>
        }
        confirmLabel={locale === "ar" ? "إنهاء الجلسة" : "Revoke session"}
        cancelLabel={t.common.cancel}
      />

      {/* Premium confirm — revoke all other sessions (replaces window.confirm) */}
      <ConfirmDialog
        open={revokeAllOpen}
        onClose={() => {
          if (!revokingAllDialog) setRevokeAllOpen(false);
        }}
        onConfirm={runRevokeAll}
        variant="danger"
        icon="warning"
        loading={revokingAllDialog}
        title={
          locale === "ar"
            ? "إنهاء جميع الجلسات الأخرى"
            : "Revoke All Other Sessions"
        }
        description={
          <span>
            {locale === "ar"
              ? `سيتم إنهاء ${otherActiveCount} جلسة نشطة أخرى. لا يمكن التراجع عن هذا الإجراء.`
              : `${otherActiveCount} other active session(s) will be revoked. This cannot be undone.`}
          </span>
        }
        confirmLabel={locale === "ar" ? "إنهاء الكل" : "Revoke all"}
        cancelLabel={t.common.cancel}
      />
    </div>
  );
}

// ============================================================
// SessionCard — premium card with device icon, parsed browser/OS,
// current-session green badge, and revoke button
// ============================================================

function SessionCard({
  session,
  locale,
  strings,
  revoking,
  onRevoke,
}: {
  session: SessionRow;
  locale: "ar" | "en";
  strings: SettingsStrings;
  revoking: boolean;
  onRevoke: () => void;
}) {
  const isExpired = new Date(session.expiresAt).getTime() < Date.now();
  const adminName = session.admin
    ? locale === "ar"
      ? session.admin.nameAr
      : session.admin.nameEn
    : "—";
  const created = new Date(session.createdAt).toLocaleString(
    locale === "ar" ? "ar-EG" : "en-US"
  );
  const expires = new Date(session.expiresAt).toLocaleString(
    locale === "ar" ? "ar-EG" : "en-US"
  );

  // Device icon: Smartphone for mobile, Tablet for tablet, Monitor otherwise
  const DeviceIcon =
    session.device === "mobile"
      ? Smartphone
      : session.device === "tablet"
        ? Smartphone
        : Monitor;

  const isCurrent = session.isCurrent;

  return (
    <div
      className={cn(
        "p-4 rounded-2xl border-2 bg-white transition relative overflow-hidden",
        isCurrent
          ? "border-green-400 bg-green-50/30 shadow-md"
          : isExpired || !session.isActive
            ? "border-gray-200 bg-gray-50/40"
            : "border-brand-50 hover:border-brand-200"
      )}
    >
      {isCurrent && (
        <div className="absolute top-0 ltr:right-0 rtl:left-0 bg-green-500 text-white text-[10px] font-bold px-3 py-1 rounded-bl-xl">
          {locale === "ar" ? "الجلسة الحالية" : "Current Session"}
        </div>
      )}

      <div className="flex items-start gap-4">
        {/* Device icon */}
        <div
          className={cn(
            "w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0",
            isCurrent
              ? "bg-green-100 text-green-700"
              : "bg-brand-50 text-brand-600"
          )}
        >
          <DeviceIcon className="h-6 w-6" />
        </div>

        {/* Details */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-2 flex-wrap">
            <p className="text-sm font-bold text-ink">{adminName}</p>
            {session.admin?.email && (
              <span
                className="text-[10px] font-mono text-ink-soft/70 bg-cream px-1.5 py-0.5 rounded"
                dir="ltr"
              >
                {session.admin.email}
              </span>
            )}
            {!isCurrent && isExpired && (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 font-bold">
                {strings.sessionExpired}
              </span>
            )}
            {!isCurrent && !isExpired && !session.isActive && (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 font-bold">
                {locale === "ar" ? "منتهية" : "Ended"}
              </span>
            )}
          </div>

          {/* Details grid */}
          <div className="grid grid-cols-2 md:grid-cols-3 gap-x-4 gap-y-1.5 text-[11px]">
            <DetailItem
              label={t_browserLabel(locale)}
              value={
                session.browser === "Unknown"
                  ? locale === "ar"
                    ? "غير معروف"
                    : "Unknown"
                  : `${session.browser}${session.browserVersion ? ` ${session.browserVersion.split(".")[0]}` : ""}`
              }
            />
            <DetailItem
              label={t_osLabel(locale)}
              value={
                session.os === "Unknown"
                  ? locale === "ar"
                    ? "غير معروف"
                    : "Unknown"
                  : session.os
              }
            />
            <DetailItem
              label={t_ipLabel(locale)}
              value={session.ipAddress || "—"}
              mono
            />
            <DetailItem
              label={t_createdLabel(locale)}
              value={created}
            />
            <DetailItem
              label={t_expiresLabel(locale)}
              value={expires}
            />
            <DetailItem
              label={t_deviceLabel(locale)}
              value={
                session.device === "mobile"
                  ? locale === "ar"
                    ? "هاتف"
                    : "Mobile"
                  : session.device === "tablet"
                    ? locale === "ar"
                      ? "لوحي"
                      : "Tablet"
                    : locale === "ar"
                      ? "حاسوب"
                      : "Desktop"
              }
            />
          </div>
        </div>

        {/* Revoke button — only for non-current sessions */}
        <div className="flex-shrink-0">
          {isCurrent ? (
            <span
              className="inline-flex items-center gap-1 text-[11px] font-bold text-green-700 bg-green-100 px-2.5 py-1.5 rounded-lg"
              title={locale === "ar" ? "هذه جلستك الحالية" : "This is your current session"}
            >
              <Check className="h-3.5 w-3.5" />
              {locale === "ar" ? "نشطة" : "Active"}
            </span>
          ) : (
            <button
              type="button"
              onClick={onRevoke}
              disabled={revoking}
              title={t_revokeLabel(locale)}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-white bg-coral-500 hover:bg-coral-600 px-2.5 py-1.5 rounded-lg disabled:opacity-60 transition"
            >
              {revoking ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <X className="h-3.5 w-3.5" />
              )}
              {t_revokeLabel(locale)}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function DetailItem({
  label,
  value,
  mono,
}: {
  label: string;
  value: string;
  /** Technical values (IP addresses, IDs) — monospace + tabular
   *  digits. NO `dir` override: the value inherits the card's
   *  direction so it stays pixel-aligned with its label in BOTH
   *  locales. IP addresses render correctly in RTL context via the
   *  bidi algorithm (digits/dots/colons form an LTR run) — the old
   *  dir="ltr" forced LEFT alignment inside an RTL card and made the
   *  IP visually "float" away from its label. */
  mono?: boolean;
}) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] font-bold text-ink-soft/60 uppercase tracking-wide">
        {label}
      </p>
      <p
        className={cn(
          "text-xs font-medium text-ink truncate",
          mono && "font-mono tabular-nums tracking-tight"
        )}
        title={value}
      >
        {value}
      </p>
    </div>
  );
}

function t_revokeLabel(locale: "ar" | "en"): string {
  return locale === "ar" ? "إنهاء" : "Revoke";
}
function t_browserLabel(locale: "ar" | "en"): string {
  return locale === "ar" ? "المتصفح" : "Browser";
}
function t_osLabel(locale: "ar" | "en"): string {
  return locale === "ar" ? "النظام" : "OS";
}
function t_ipLabel(locale: "ar" | "en"): string {
  return locale === "ar" ? "IP" : "IP";
}
function t_createdLabel(locale: "ar" | "en"): string {
  return locale === "ar" ? "أُنشئت" : "Created";
}
function t_expiresLabel(locale: "ar" | "en"): string {
  return locale === "ar" ? "تنتهي" : "Expires";
}
function t_deviceLabel(locale: "ar" | "en"): string {
  return locale === "ar" ? "الجهاز" : "Device";
}

function PasswordInput({
  label,
  value,
  onChange,
  show,
  onToggle,
  hint,
  error,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  show: boolean;
  onToggle: () => void;
  hint?: string;
  error?: string;
}) {
  return (
    <div>
      <label className="text-sm font-bold text-ink block mb-2">{label}</label>
      <div className="relative">
        <input
          type={show ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          dir="ltr"
          className={cn(
            "form-input !py-2.5 !text-sm !pr-10",
            error && "!border-coral-400"
          )}
          placeholder="••••••••"
        />
        <button
          type="button"
          onClick={onToggle}
          className="absolute top-1/2 -translate-y-1/2 ltr:right-3 rtl:left-3 text-ink-soft hover:text-brand-600 transition"
          aria-label={show ? "Hide" : "Show"}
        >
          {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
      {hint && !error && (
        <p className="text-[11px] text-ink-soft/70 mt-1">{hint}</p>
      )}
      {error && <p className="text-[11px] text-coral-500 mt-1">{error}</p>}
    </div>
  );
}

// ---------- PIN input (6 digits, numeric) ----------

function PinInput({
  label,
  value,
  onChange,
  error,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
}) {
  return (
    <div>
      <label className="text-sm font-bold text-ink block mb-2">{label}</label>
      <input
        type="password"
        inputMode="numeric"
        maxLength={6}
        value={value}
        onChange={(e) => {
          const cleaned = e.target.value.replace(/\D/g, "").slice(0, 6);
          onChange(cleaned);
        }}
        dir="ltr"
        className={cn(
          "form-input !py-2.5 !text-sm !text-center !tracking-[0.5em] !font-mono",
          error && "!border-coral-400"
        )}
        placeholder="••••••"
        autoComplete="off"
      />
      {error && <p className="text-[11px] text-coral-500 mt-1">{error}</p>}
    </div>
  );
}


// ============================================================
// 3) Appearance Tab — 4 font selectors + theme + RTL + compact
// ============================================================

// Available font choices (4 each). The Google Fonts URL builder expects
// the family names to match exactly (with spaces, no plus signs).
const ARABIC_BODY_FONTS = ["Tajawal", "Cairo", "IBM Plex Sans Arabic", "Noto Sans Arabic"];
const ARABIC_DISPLAY_FONTS = ["Reem Kufi", "Amiri", "El Messiri", "Lateef"];
const ENGLISH_BODY_FONTS = ["Inter", "Poppins", "Roboto", "Open Sans"];
const ENGLISH_DISPLAY_FONTS = ["Poppins", "Montserrat", "Playfair Display", "Lato"];

// Build a Google Fonts CSS2 URL that loads ALL selectable fonts so the
// admin can preview each one. Loaded only on the Appearance tab.
const ALL_FONTS_URL =
  "https://fonts.googleapis.com/css2?" +
  [
    ...ARABIC_BODY_FONTS,
    ...ARABIC_DISPLAY_FONTS,
    ...ENGLISH_BODY_FONTS,
    ...ENGLISH_DISPLAY_FONTS,
  ]
    .map((f) => `family=${encodeURIComponent(f)}:wght@400;500;700`)
    .join("&") +
  "&display=swap";

function AppearanceTab({
  initialSettings,
  onSaved,
  strings,
}: {
  initialSettings: Record<string, string>;
  onSaved: () => void;
  strings: SettingsStrings;
}) {
  const { t, locale, toggleLocale } = useAdminLanguage();
  const { requirePin } = usePinGuard();
  // RTL is derived from the live admin locale (single source of truth).
  // Toggling flips the locale, which immediately flips `dir` everywhere.
  const isRtl = locale === "ar";

  // Font state — initialized from saved settings (with sensible defaults).
  const [fontPrimary, setFontPrimary] = useState(
    initialSettings.font_primary || "Tajawal"
  );
  const [fontDisplay, setFontDisplay] = useState(
    initialSettings.font_display || "Reem Kufi"
  );
  const [fontPrimaryEn, setFontPrimaryEn] = useState(
    initialSettings.font_primary_en || "Inter"
  );
  const [fontDisplayEn, setFontDisplayEn] = useState(
    initialSettings.font_display_en || "Poppins"
  );

  const [theme, setTheme] = useState<"light" | "dark">(
    (initialSettings.theme as "light" | "dark") || "light"
  );
  const [compact, setCompact] = useState<boolean>(
    initialSettings.compact_mode === "true"
  );
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);

  // Apply `compact` class to <body> so global CSS can tighten spacing
  // when enabled. DOM-only effect — no setState call.
  useEffect(() => {
    if (typeof document === "undefined") return;
    if (compact) {
      document.body.classList.add("compact");
    } else {
      document.body.classList.remove("compact");
    }
  }, [compact]);

  // Apply dark/light theme immediately when the user toggles it
  // (even before saving). DOM-only effect — no setState call.
  useEffect(() => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
      root.style.colorScheme = "dark";
    } else {
      root.classList.remove("dark");
      root.style.colorScheme = "light";
    }
    // Also persist to localStorage so ThemeApplier picks it up
    try {
      window.localStorage.setItem("admin-theme", theme);
    } catch {
      // ignore
    }
  }, [theme]);

  // Initial values for dirty-checking (baseline = what's in the DB).
  const initial = useMemo(
    () => ({
      font_primary: initialSettings.font_primary || "Tajawal",
      font_display: initialSettings.font_display || "Reem Kufi",
      font_primary_en: initialSettings.font_primary_en || "Inter",
      font_display_en: initialSettings.font_display_en || "Poppins",
      theme: (initialSettings.theme as "light" | "dark") || "light",
      rtl: String(initialSettings.rtl === "true"),
      compact_mode: String(initialSettings.compact_mode === "true"),
    }),
    [initialSettings]
  );

  const dirtyCount = useMemo(() => {
    let n = 0;
    if (fontPrimary !== initial.font_primary) n++;
    if (fontDisplay !== initial.font_display) n++;
    if (fontPrimaryEn !== initial.font_primary_en) n++;
    if (fontDisplayEn !== initial.font_display_en) n++;
    if (theme !== initial.theme) n++;
    if (String(isRtl) !== initial.rtl) n++;
    if (String(compact) !== initial.compact_mode) n++;
    return n;
  }, [fontPrimary, fontDisplay, fontPrimaryEn, fontDisplayEn, theme, isRtl, compact, initial]);

  const buildSettingsArray = () => [
    { key: "font_primary", value: fontPrimary },
    { key: "font_display", value: fontDisplay },
    { key: "font_primary_en", value: fontPrimaryEn },
    { key: "font_display_en", value: fontDisplayEn },
    { key: "theme", value: theme },
    { key: "rtl", value: String(isRtl) },
    { key: "compact_mode", value: String(compact) },
  ];

  const performSave = async () => {
    setSaving(true);
    const res = await apiCall("/api/admin/settings", "PUT", {
      settings: buildSettingsArray(),
    });
    setSaving(false);
    if (res.success) {
      toast.success(t.common.saveSuccess);
      toast.info(strings.fontsAppliedHint);
      onSaved();
    } else {
      toast.error(res.error || t.common.errorOccurred);
    }
  };

  const handleSave = () => {
    // Sensitive — affects the public site's appearance
    requirePin(() => performSave());
  };

  const handleReset = () => {
    setFontPrimary(initial.font_primary);
    setFontDisplay(initial.font_display);
    setFontPrimaryEn(initial.font_primary_en);
    setFontDisplayEn(initial.font_display_en);
    setTheme(initial.theme as "light" | "dark");
    setCompact(initial.compact_mode === "true");
  };

  // Reset ALL appearance settings to hardcoded defaults, then save.
  const performResetDefaults = async () => {
    setResetting(true);
    const defaults = [
      { key: "font_primary", value: "Tajawal" },
      { key: "font_display", value: "Reem Kufi" },
      { key: "font_primary_en", value: "Inter" },
      { key: "font_display_en", value: "Poppins" },
      { key: "theme", value: "light" },
      { key: "rtl", value: "true" },
      { key: "compact_mode", value: "false" },
    ];
    const res = await apiCall("/api/admin/settings", "PUT", {
      settings: defaults,
    });
    setResetting(false);
    if (res.success) {
      // Reflect the defaults locally so the form updates immediately.
      setFontPrimary("Tajawal");
      setFontDisplay("Reem Kufi");
      setFontPrimaryEn("Inter");
      setFontDisplayEn("Poppins");
      setTheme("light");
      setCompact(false);
      // Also flip the admin locale to Arabic (default RTL).
      if (locale !== "ar") toggleLocale();
      toast.success(t.common.saveSuccess);
      toast.info(strings.fontsAppliedHint);
      onSaved();
    } else {
      toast.error(res.error || t.common.errorOccurred);
    }
  };

  const handleResetDefaults = () => {
    requirePin(() => performResetDefaults(), {
      description: strings.resetDefaultsHint,
    });
  };

  return (
    <div className="space-y-5">
      {/* Preload all selectable Google fonts so the previews render */}
      <link rel="stylesheet" href={ALL_FONTS_URL} />

      <SectionHeader
        icon={<Palette className="h-5 w-5 text-brand-600" />}
        bg="bg-brand-50"
        title={t.settings.appearance}
      />

      {/* ---------- Font selectors ---------- */}
      <div className="p-4 rounded-xl border border-brand-50 bg-cream/40">
        <div className="flex items-center gap-2 mb-1">
          <p className="text-sm font-bold text-ink">{t.settings.fontSettingsTitle}</p>
        </div>
        <p className="text-[11px] text-ink-soft/70 mb-4">
          {t.settings.fontSettingsHint}
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <FontSelector
            label={t.settings.fontPrimary}
            value={fontPrimary}
            options={ARABIC_BODY_FONTS}
            onChange={setFontPrimary}
            previewAr
            hint={strings.fontBodyHint}
          />
          <FontSelector
            label={t.settings.fontDisplay}
            value={fontDisplay}
            options={ARABIC_DISPLAY_FONTS}
            onChange={setFontDisplay}
            previewAr
            hint={strings.fontDisplayHint}
          />
          <FontSelector
            label={t.settings.fontPrimaryEn}
            value={fontPrimaryEn}
            options={ENGLISH_BODY_FONTS}
            onChange={setFontPrimaryEn}
            hint={strings.fontEnBodyHint}
          />
          <FontSelector
            label={t.settings.fontDisplayEn}
            value={fontDisplayEn}
            options={ENGLISH_DISPLAY_FONTS}
            onChange={setFontDisplayEn}
            hint={strings.fontEnDisplayHint}
          />
        </div>
      </div>

      {/* Theme picker — light/dark cards. Saved but theme application
          to the admin dashboard is a future enhancement. */}
      <div className="p-4 rounded-xl border border-brand-50 bg-cream/40">
        <p className="text-sm font-bold text-ink mb-3">{t.settings.theme}</p>
        <div className="grid grid-cols-2 gap-3 max-w-md">
          <ThemeCard
            active={theme === "light"}
            onClick={() => setTheme("light")}
            label={t.settings.light}
            icon={<Sun className="h-5 w-5" />}
            preview="bg-cream border-brand-100"
          />
          <ThemeCard
            active={theme === "dark"}
            onClick={() => setTheme("dark")}
            label={t.settings.dark}
            icon={<Moon className="h-5 w-5" />}
            preview="bg-ink border-ink-700"
            dark
          />
        </div>
        <p className="text-[11px] text-ink-soft/70 mt-2">{strings.themeHint}</p>
      </div>

      {/* RTL toggle — live-switches the admin locale (AR ↔ EN) */}
      <div className="p-4 rounded-xl border border-brand-50 bg-cream/40 flex items-center justify-between gap-3">
        <div className="flex-1 min-w-0">
          <p className="text-sm font-bold text-ink">{t.settings.rtl}</p>
          <p className="text-[11px] text-ink-soft/70 mt-0.5" dir="ltr">
            {strings.rtlHint}
          </p>
        </div>
        <ToggleSwitch checked={isRtl} onChange={toggleLocale} />
      </div>

      {/* Compact mode toggle */}
      <div className="p-4 rounded-xl border border-brand-50 bg-cream/40 flex items-center justify-between gap-3">
        <div className="flex-1 min-w-0">
          <p className="text-sm font-bold text-ink">{t.settings.compactMode}</p>
          <p className="text-[11px] text-ink-soft/70 mt-0.5">
            {strings.compactHint}
          </p>
        </div>
        <ToggleSwitch checked={compact} onChange={setCompact} />
      </div>

      <SaveBar
        dirtyCount={dirtyCount}
        saving={saving}
        onSave={handleSave}
        onReset={handleReset}
        strings={strings}
      />

      {/* Reset to defaults — PIN-guarded bulk reset */}
      <div className="p-4 rounded-xl border-2 border-dashed border-gold-200 bg-gold-50/30 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-white flex items-center justify-center shadow-sm">
            <RotateCcw className="h-5 w-5 text-gold-600" />
          </div>
          <div>
            <p className="text-sm font-bold text-ink">{t.settings.resetDefaults}</p>
            <p className="text-[11px] text-ink-soft/70 mt-0.5">
              {t.settings.resetDefaultsHint}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleResetDefaults}
          disabled={resetting}
          className="btn-secondary !py-2.5 !px-4 !text-sm disabled:opacity-60"
        >
          {resetting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <RotateCcw className="h-4 w-4" />
          )}
          {t.settings.resetDefaults}
        </button>
      </div>
    </div>
  );
}

// ---------- Font selector with preview ----------

function FontSelector({
  label,
  value,
  options,
  onChange,
  previewAr,
  hint,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (v: string) => void;
  previewAr?: boolean;
  hint?: string;
}) {
  const { t } = useAdminLanguage();
  return (
    <div className="p-4 rounded-xl border border-brand-50 bg-white">
      <label className="text-sm font-bold text-ink block mb-2">{label}</label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="form-input !py-2.5 !text-sm"
        dir="ltr"
      >
        {options.map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
      </select>

      {/* Preview */}
      <div className="mt-3 p-3 rounded-lg bg-cream border border-brand-50">
        <p className="text-[10px] font-bold text-ink-soft/60 uppercase tracking-wide mb-1">
          {t.settings.fontPreview}
        </p>
        <p
          className="text-base text-ink leading-relaxed"
          style={{ fontFamily: `"${value}", sans-serif` }}
          dir={previewAr ? "rtl" : "ltr"}
        >
          {previewAr
            ? "بلد الخير للسلام والتنمية — نص تجريبي للخط"
            : "Balad Alkheir For Peace & Development — sample text"}
        </p>
      </div>

      {hint && <p className="text-[11px] text-ink-soft/70 mt-2">{hint}</p>}
    </div>
  );
}

function ThemeCard({
  active,
  onClick,
  label,
  icon,
  preview,
  dark,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  icon: React.ReactNode;
  preview: string;
  dark?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "relative rounded-xl border-2 p-3 flex flex-col items-center gap-2 transition-all",
        active
          ? "border-brand-500 shadow-md"
          : "border-brand-50 hover:border-brand-300",
        preview
      )}
    >
      <span className={cn(dark ? "text-white" : "text-brand-600")}>{icon}</span>
      <span className={cn("text-xs font-bold", dark ? "text-white" : "text-ink")}>
        {label}
      </span>
      {active && (
        <span className="absolute top-1.5 ltr:right-1.5 rtl:left-1.5 w-5 h-5 rounded-full bg-brand-500 text-white flex items-center justify-center">
          <Check className="h-3 w-3" />
        </span>
      )}
    </button>
  );
}

// ============================================================
// 4) Data Tab — premium: stats + export + import + cache + backup
// ============================================================

interface ExportResponse {
  settings: Record<string, string>;
  counts: {
    admins: number;
    media: number;
    donations: number;
    blog: number;
    sections: number;
    subscribers: number;
    messages: number;
    contacts: number;
    sessions: number;
    activity: number;
    notifications: number;
    uploads: number;
  };
  totalUploadBytes: number;
  exportedAt: string;
  exportedBy?: {
    id: string;
    nameAr: string;
    nameEn: string;
    role: string;
  };
  version?: number;
}

interface ImportResponse {
  success: boolean;
  restored: {
    settings: number;
    sections: number;
    donations: number;
    blog: number;
    media: number;
    subscribers: number;
    messages: number;
    contacts: number;
  };
  skipped: {
    settings: number;
    sections: number;
    donations: number;
    blog: number;
    media: number;
    subscribers: number;
    messages: number;
    contacts: number;
  };
}

function DataTab({
  initialSettings,
  onSaved,
  strings,
}: {
  initialSettings: Record<string, string>;
  onSaved: () => void;
  strings: SettingsStrings;
}) {
  const { t, locale } = useAdminLanguage();
  const { requirePin } = usePinGuard();
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [importFileSize, setImportFileSize] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Use the export endpoint for both the stats panel and the download button.
  const { data: exportData, loading: exportLoading } =
    useFetch<ExportResponse>("/api/admin/data/export");

  const formatBytes = (bytes: number): string => {
    if (!bytes || bytes <= 0) return "0 B";
    const units = ["B", "KB", "MB", "GB", "TB"];
    const i = Math.min(
      units.length - 1,
      Math.floor(Math.log(bytes) / Math.log(1024))
    );
    const value = bytes / Math.pow(1024, i);
    const decimals = i === 0 ? 0 : value < 10 ? 1 : 0;
    return `${value.toFixed(decimals)} ${units[i]}`;
  };

  const performExport = async () => {
    setExporting(true);
    try {
      // Pull fresh data from the export endpoint so the file always
      // contains the latest settings + counts (not the cached snapshot).
      const res = await fetch("/api/admin/data/export", { cache: "no-store" });
      // EXPORT FIX: a 403/429/500 body was previously stringified and
      // downloaded as a "backup" — the admin believed they had a valid
      // backup when they had an error JSON. Verify res.ok first.
      if (!res.ok) {
        toast.error(t.common.errorOccurred);
        return;
      }
      const json = (await res.json()) as ExportResponse;
      const blob = new Blob([JSON.stringify(json, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `bilad-alkhair-backup-${Date.now()}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success(strings.exportSuccess);
    } catch {
      toast.error(t.common.errorOccurred);
    } finally {
      setExporting(false);
    }
  };

  const handleExport = () => {
    // Sensitive — exports all settings incl. security-sensitive ones
    requirePin(() => performExport());
  };

  const performImport = async (file: File) => {
    setImporting(true);
    try {
      const text = await file.text();
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        toast.error(strings.importInvalid);
        return;
      }
      const res = await fetch("/api/admin/data/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed),
      });
      const json = (await res.json()) as { success?: boolean; error?: string } & Partial<ImportResponse>;
      if (res.ok && json.success) {
        toast.success(strings.importSuccess);
        if (json.restored) {
          // Show a follow-up toast with the detailed restore summary.
          toast.info(strings.importRestoredSummary(json.restored));
        }
        onSaved();
      } else {
        toast.error(json.error || strings.importFailed);
      }
    } catch {
      toast.error(strings.importFailed);
    } finally {
      setImporting(false);
      setImportFileSize(null);
      // Reset the input so the same file can be re-selected later.
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleFilePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    // Quick sanity check — must look like JSON.
    if (!file.name.toLowerCase().endsWith(".json") && file.type !== "application/json") {
      toast.error(strings.importInvalid);
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    setImportFileSize(file.size);
    // Sensitive — restores data; gate behind PIN before reading file
    // contents and posting them to the API.
    requirePin(() => performImport(file));
  };

  const handleImportClick = () => {
    // Triggered by user — opens the OS file picker.
    fileInputRef.current?.click();
  };

  const performClearCache = async () => {
    setClearing(true);
    try {
      // Preserve the admin locale across the clear so the UI stays consistent
      const KEEP = "bilad-alkhair-admin-locale";
      const keepLocale = localStorage.getItem(KEEP);
      localStorage.clear();
      if (keepLocale) localStorage.setItem(KEEP, keepLocale);
      sessionStorage.clear();
      toast.success(strings.cacheCleared);
      onSaved();
    } catch {
      toast.error(t.common.errorOccurred);
    } finally {
      setClearing(false);
    }
  };

  const handleClearCache = () => {
    // Sensitive — wipes local storage
    requirePin(() => performClearCache());
  };

  const settingsCount = Object.keys(initialSettings).length;

  const stats = exportData
    ? [
        { label: locale === "ar" ? "المدراء" : "Admins", value: exportData.counts.admins, icon: Shield, color: "text-brand-600 bg-brand-50" },
        { label: locale === "ar" ? "الوسائط" : "Media", value: exportData.counts.media, icon: ImageIcon, color: "text-gold-600 bg-gold-100" },
        { label: locale === "ar" ? "حسابات التبرع" : "Donations", value: exportData.counts.donations, icon: HardDrive, color: "text-coral-500 bg-coral-400/10" },
        { label: locale === "ar" ? "المدونة" : "Blog", value: exportData.counts.blog, icon: Globe, color: "text-brand-600 bg-brand-50" },
        { label: locale === "ar" ? "الأقسام" : "Sections", value: exportData.counts.sections, icon: Sliders, color: "text-gold-600 bg-gold-100" },
        { label: locale === "ar" ? "المشتركون" : "Subscribers", value: exportData.counts.subscribers, icon: Mail, color: "text-brand-600 bg-brand-50" },
        { label: locale === "ar" ? "الرسائل" : "Messages", value: exportData.counts.messages, icon: MessageCircle, color: "text-coral-500 bg-coral-400/10" },
        { label: locale === "ar" ? "الجلسات" : "Sessions", value: exportData.counts.sessions, icon: History, color: "text-gold-600 bg-gold-100" },
      ]
    : [];

  return (
    <div className="space-y-5">
      <SectionHeader
        icon={<Database className="h-5 w-5 text-brand-600" />}
        bg="bg-brand-50"
        title={t.settings.data}
      />

      {/* DB Stats grid */}
      <div className="p-4 rounded-xl border border-brand-50 bg-cream/40">
        <div className="flex items-center gap-2 mb-3">
          <Server className="h-4 w-4 text-brand-600" />
          <p className="text-sm font-bold text-ink">{t.settings.dbStats}</p>
        </div>
        {exportLoading ? (
          <LoadingState message={t.common.loading} />
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {stats.map((s) => {
              const Icon = s.icon;
              return (
                <div
                  key={s.label}
                  className="p-3 rounded-xl bg-white border border-brand-50 flex flex-col gap-1"
                >
                  <div className={cn("w-8 h-8 rounded-lg flex items-center justify-center", s.color)}>
                    <Icon className="h-4 w-4" />
                  </div>
                  <p className="text-xl font-bold text-ink mt-1" dir="ltr">
                    {s.value.toLocaleString(locale === "ar" ? "ar-EG" : "en-US")}
                  </p>
                  <p className="text-[11px] text-ink-soft">{s.label}</p>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* DB Size + last backup */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="p-4 rounded-xl border border-brand-50 bg-cream/40 flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-white flex items-center justify-center flex-shrink-0 shadow-sm">
            <HardDrive className="h-5 w-5 text-brand-500" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold text-ink">{t.settings.dbSize}</p>
            <p className="text-2xl font-bold text-brand-600 mt-1" dir="ltr">
              {exportData ? formatBytes(exportData.totalUploadBytes) : "—"}
            </p>
            <p className="text-[11px] text-ink-soft/70 mt-0.5">
              {strings.dbSizeHint}
            </p>
          </div>
        </div>
        <div className="p-4 rounded-xl border border-brand-50 bg-cream/40 flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-white flex items-center justify-center flex-shrink-0 shadow-sm">
            <Clock className="h-5 w-5 text-gold-500" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold text-ink">{t.settings.lastBackup}</p>
            <p className="text-sm text-ink-soft mt-1">
              {exportData
                ? new Date(exportData.exportedAt).toLocaleString(
                    locale === "ar" ? "ar-EG" : "en-US"
                  )
                : strings.lastBackupValue}
            </p>
          </div>
        </div>
      </div>

      {/* Export data */}
      <div className="p-4 rounded-xl border border-brand-50 bg-cream/40 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-white flex items-center justify-center shadow-sm">
            <Download className="h-5 w-5 text-brand-600" />
          </div>
          <div>
            <p className="text-sm font-bold text-ink">{t.settings.exportData}</p>
            <p className="text-[11px] text-ink-soft/70 mt-0.5">
              {strings.exportHint(settingsCount)}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleExport}
          disabled={exporting}
          className="btn-secondary !py-2.5 !px-4 !text-sm disabled:opacity-60"
        >
          {exporting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Download className="h-4 w-4" />
          )}
          {t.settings.exportDataBtn}
        </button>
      </div>

      {/* Import data (functional — super admin only) */}
      <div className="p-4 rounded-xl border border-brand-50 bg-cream/40 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-white flex items-center justify-center shadow-sm">
            <Upload className="h-5 w-5 text-brand-500" />
          </div>
          <div>
            <p className="text-sm font-bold text-ink flex items-center gap-2 flex-wrap">
              {t.settings.importData}
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-brand-50 text-brand-700 font-bold">
                {locale === "ar" ? "مدير" : "Admin"}
              </span>
            </p>
            <p className="text-[11px] text-ink-soft/70 mt-0.5">
              {strings.importSuccessHint}
            </p>
            <p className="text-[10px] text-ink-soft/60 mt-1">
              {strings.importFileHint}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {importFileSize !== null && (
            <span
              className="text-[10px] font-mono text-ink-soft bg-cream px-2 py-1 rounded"
              dir="ltr"
            >
              {formatBytes(importFileSize)}
            </span>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleFilePicked}
            className="hidden"
          />
          <button
            type="button"
            onClick={handleImportClick}
            disabled={importing}
            className="btn-secondary !py-2.5 !px-4 !text-sm disabled:opacity-60"
          >
            {importing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Upload className="h-4 w-4" />
            )}
            {t.settings.importDataBtn}
          </button>
        </div>
      </div>

      {/* Clear cache */}
      <div className="p-4 rounded-xl border border-coral-400/20 bg-coral-400/5 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-white flex items-center justify-center shadow-sm">
            <Trash2 className="h-5 w-5 text-coral-500" />
          </div>
          <div>
            <p className="text-sm font-bold text-ink">{t.settings.clearCache}</p>
            <p className="text-[11px] text-ink-soft/70 mt-0.5">
              {strings.cacheHint}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleClearCache}
          disabled={clearing}
          className="bg-coral-500 hover:bg-coral-600 text-white !py-2.5 !px-4 !text-sm rounded-xl font-bold flex items-center gap-2 disabled:opacity-60 transition"
        >
          {clearing ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Trash2 className="h-4 w-4" />
          )}
          {t.settings.clearCache}
        </button>
      </div>

      {/* Backup strategy guide — best practices for online servers */}
      <div className="p-4 rounded-xl border border-brand-200 bg-brand-50/40">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-white flex items-center justify-center shadow-sm flex-shrink-0">
            <Lightbulb className="h-5 w-5 text-brand-600" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold text-ink">
              {locale === "ar"
                ? "استراتيجية النسخ الاحتياطي"
                : "Backup strategy"}
            </p>
            <p className="text-[11px] text-ink-soft/80 mt-0.5">
              {locale === "ar"
                ? "أفضل الممارسات للخوادم عبر الإنترنت"
                : "Best practices for online servers"}
            </p>
            <ul className="mt-3 space-y-2">
              {(locale === "ar"
                ? [
                    "جدولة نسخ احتياطية منتظمة (يُفضّل أسبوعياً على الأقل).",
                    "تخزين النسخة خارج الخادم (off-server) في خدمة تخزين سحابي أو خادم منفصل.",
                    "اختبر الاستعادة دورياً للتأكد من سلامة النسخة الاحتياطية.",
                    "احتفظ بأكثر من نسخة احتياطية (3-2-1: ثلاث نسخ، نوعان مختلفان، واحدة خارج الموقع).",
                  ]
                : [
                    "Schedule regular backups (at least weekly, recommended).",
                    "Store the backup off-server in cloud storage or a separate server.",
                    "Test restores periodically to verify backup integrity.",
                    "Keep multiple backups (3-2-1 rule: 3 copies, 2 different media, 1 off-site).",
                  ]
              ).map((line, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="flex-shrink-0 mt-1.5 w-1.5 h-1.5 rounded-full bg-brand-500" />
                  <span className="text-[12px] text-ink-soft leading-relaxed">
                    {line}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* Backup frequency recommendation */}
      <div className="p-3.5 rounded-xl border border-gold-200 bg-gold-50/50 flex items-center gap-3">
        <div className="w-9 h-9 rounded-lg bg-white flex items-center justify-center shadow-sm flex-shrink-0">
          <Clock className="h-4 w-4 text-gold-600" />
        </div>
        <p className="text-[12px] text-ink-soft leading-relaxed">
          {locale === "ar" ? (
            <>
              <span className="font-bold text-gold-700">توصية:</span> ننصح بأخذ
              نسخة احتياطية أسبوعياً على الأقل للمواقع الإنتاجية.
            </>
          ) : (
            <>
              <span className="font-bold text-gold-700">Recommendation:</span>{" "}
              We recommend backing up at least weekly for production sites.
            </>
          )}
        </p>
      </div>

      {/* Backup contents — what's included in the export */}
      <div className="p-4 rounded-xl border border-brand-50 bg-cream/40">
        <div className="flex items-start gap-3 mb-3">
          <div className="w-10 h-10 rounded-lg bg-white flex items-center justify-center shadow-sm flex-shrink-0">
            <FileText className="h-5 w-5 text-brand-600" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold text-ink">
              {locale === "ar"
                ? "محتويات النسخة الاحتياطية"
                : "Backup contents"}
            </p>
            <p className="text-[11px] text-ink-soft/80 mt-0.5">
              {locale === "ar"
                ? "ما يتم تضمينه في ملف التصدير JSON"
                : "What's included in the JSON export file"}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          {[
            {
              label: locale === "ar" ? "المدراء" : "Admins",
              count: exportData?.counts.admins,
              icon: Shield,
            },
            {
              label: locale === "ar" ? "الإعدادات" : "Settings",
              count: settingsCount,
              icon: Sliders,
            },
            {
              label: locale === "ar" ? "مقالات المدونة" : "Blog posts",
              count: exportData?.counts.blog,
              icon: Globe,
            },
            {
              label: locale === "ar" ? "الوسائط" : "Media",
              count: exportData?.counts.media,
              icon: ImageIcon,
            },
            {
              label: locale === "ar" ? "حسابات التبرع" : "Donations",
              count: exportData?.counts.donations,
              icon: HardDrive,
            },
            {
              label: locale === "ar" ? "الأقسام" : "Sections",
              count: exportData?.counts.sections,
              icon: Sliders,
            },
            {
              label: locale === "ar" ? "المشتركون" : "Subscribers",
              count: exportData?.counts.subscribers,
              icon: Mail,
            },
            {
              label: locale === "ar" ? "رسائل التواصل" : "Contact messages",
              count: exportData?.counts.messages,
              icon: MessageCircle,
            },
          ].map((item, i) => {
            const Icon = item.icon;
            return (
              <div
                key={i}
                className="p-2.5 rounded-lg bg-white border border-brand-50 flex items-center gap-2"
              >
                <div className="w-7 h-7 rounded-md bg-brand-50 flex items-center justify-center flex-shrink-0">
                  <Icon className="h-3.5 w-3.5 text-brand-600" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-ink leading-tight" dir="ltr">
                    {(item.count ?? 0).toLocaleString(
                      locale === "ar" ? "ar-EG" : "en-US"
                    )}
                  </p>
                  <p className="text-[10px] text-ink-soft truncate">
                    {item.label}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Restore warnings — imports append, admins not restored */}
      <div className="p-4 rounded-xl border border-coral-400/30 bg-coral-400/5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-white flex items-center justify-center shadow-sm flex-shrink-0">
            <AlertTriangle className="h-5 w-5 text-coral-500" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold text-ink">
              {locale === "ar"
                ? "تحذيرات الاستيراد / الاستعادة"
                : "Import / restore warnings"}
            </p>
            <ul className="mt-3 space-y-2">
              {(locale === "ar"
                ? [
                    "الاستيراد لا يكتب فوق البيانات الموجودة — يضيف فقط. العناصر المكررة تُخطّى تلقائياً.",
                    "حسابات المدراء لا تُستعاد عبر الاستيراد — تُدار منفصلاً من صفحة المسؤولين.",
                    "تأكد من أن ملف النسخة الاحتياطية يأتي من مصدر موثوق قبل الاستيراد.",
                    "يُفضّل أخذ نسخة احتياطية يدوية قبل الاستيراد لتتمكن من التراجع.",
                  ]
                : [
                    "Import does NOT overwrite existing data — it appends only. Duplicate items are skipped automatically.",
                    "Admin accounts are NOT restored via import — manage them separately from the Admins page.",
                    "Make sure the backup file comes from a trusted source before importing.",
                    "Take a manual backup before importing so you can roll back.",
                  ]
              ).map((line, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="flex-shrink-0 mt-1.5 w-1.5 h-1.5 rounded-full bg-coral-500" />
                  <span className="text-[12px] text-ink-soft leading-relaxed">
                    {line}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* Server deployment tips */}
      <div className="p-4 rounded-xl border border-brand-50 bg-cream/40">
        <div className="flex items-start gap-3 mb-3">
          <div className="w-10 h-10 rounded-lg bg-white flex items-center justify-center shadow-sm flex-shrink-0">
            <Server className="h-5 w-5 text-brand-600" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold text-ink">
              {locale === "ar"
                ? "نصائح نشر الخادم"
                : "Server deployment tips"}
            </p>
            <p className="text-[11px] text-ink-soft/80 mt-0.5">
              {locale === "ar"
                ? "إرشادات عملية للإنتاج"
                : "Practical guidance for production"}
            </p>
          </div>
        </div>
        <div className="space-y-2.5">
          {[
            {
              icon: KeyRound,
              ar: "اضبط متغير البيئة PIN_TOKEN_SECRET بسلسلة عشوائية قوية (32+ حرفاً) لتوقيع رموز PIN.",
              en: "Set the PIN_TOKEN_SECRET env var to a strong random string (32+ chars) for signing PIN tokens.",
              code: "PIN_TOKEN_SECRET=<random-32-char-string>",
            },
            {
              icon: Globe,
              ar: "اضبط NEXT_PUBLIC_SITE_URL على نطاق الإنتاج لضبط الروابط والبريد بشكل صحيح.",
              en: "Set NEXT_PUBLIC_SITE_URL to the production domain for correct links and email.",
              code: "NEXT_PUBLIC_SITE_URL=https://example.com",
            },
            {
              icon: Shield,
              ar: "تم تفعيل HSTS في الإنتاج عبر next.config.ts — يُفرض HTTPS على جميع الطلبات.",
              en: "HSTS is enabled in production via next.config.ts — enforces HTTPS on all requests.",
              code: null,
            },
            {
              icon: HardDrive,
              ar: "انسخ بانتظام ملف قاعدة بيانات SQLite + مجلد public/uploads/ إلى موقع خارج الخادم.",
              en: "Regularly back up the SQLite DB file + the public/uploads/ directory off-server.",
              code: "tar -czf backup-$(date +%F).tar.gz prisma/dev.db public/uploads/",
            },
            {
              icon: Database,
              ar: "للحركة العالية في الإنتاج، فكّر في الترحيل من SQLite إلى PostgreSQL لتحسين الأداء والتزامن.",
              en: "For high-traffic production, consider migrating from SQLite to PostgreSQL for better performance and concurrency.",
              code: null,
            },
            {
              icon: Clock,
              ar: "أنشئ cron job للنسخ الاحتياطي الآلي (يومياً أو أسبوعياً) — مثال كل يوم الساعة 3 صباحاً:",
              en: "Set up a cron job for automated backups (daily or weekly) — example at 3 AM daily:",
              code: "0 3 * * * /path/to/backup-script.sh",
            },
          ].map((tip, i) => {
            const Icon = tip.icon;
            return (
              <div
                key={i}
                className="flex items-start gap-3 p-3 rounded-lg bg-white border border-brand-50"
              >
                <div className="w-8 h-8 rounded-lg bg-brand-50 flex items-center justify-center flex-shrink-0">
                  <Icon className="h-4 w-4 text-brand-600" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[12px] text-ink-soft leading-relaxed">
                    {locale === "ar" ? tip.ar : tip.en}
                  </p>
                  {tip.code && (
                    <pre
                      className="mt-2 px-2.5 py-1.5 rounded-md bg-ink/5 border border-brand-100 text-[11px] font-mono text-ink overflow-x-auto"
                      dir="ltr"
                    >
                      <code>{tip.code}</code>
                    </pre>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Backup info (original minimal block kept for parity) */}
      <div className="p-4 rounded-xl border border-brand-50 bg-cream/40">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-white flex items-center justify-center shadow-sm">
            <Info className="h-5 w-5 text-brand-500" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold text-ink">{t.settings.backupData}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// 5) Identity & Logo Tab — FIXED: logo saves immediately on upload
// ============================================================

function IdentityTab({
  initialSettings,
  onSaved,
  strings,
}: {
  initialSettings: Record<string, string>;
  onSaved: () => void;
  strings: SettingsStrings;
}) {
  const { t, locale } = useAdminLanguage();
  const { requirePin } = usePinGuard();
  // ROUND 33 — runtime theming: refresh the PUBLIC settings provider
  // after a save so <BrandThemeApplier/> and the localStorage cache
  // pick up the new colors immediately (no 60s cache wait, no reload).
  const { refresh: refreshSiteSettings } = useSiteSettings();
  // CRITICAL FIX: use `logo_path` (the correct key the public site reads)
  const [logo, setLogo] = useState<string>(
    initialSettings.logo_path || "/logo.jpeg"
  );
  const [heroImage, setHeroImage] = useState<string>(
    initialSettings.hero_image || "/images/hero.jpg"
  );
  const [aboutImage, setAboutImage] = useState<string>(
    initialSettings.about_image || "/images/about.jpg"
  );
  // ROUND 33 — normalized color state: #RGB/#RRGGBB (any case) is
  // canonicalized to uppercase #RRGGBB so the dirty check, the save
  // payload and the live preview all speak the same format. All
  // initial values are extracted ONCE per render so the memo below
  // depends on stable scalars, not the settings object identity.
  const initialLogo = initialSettings.logo_path || "/logo.jpeg";
  const initialHero = initialSettings.hero_image || "/images/hero.jpg";
  const initialAbout = initialSettings.about_image || "/images/about.jpg";
  const initialBrand =
    normalizeHexColor(initialSettings.brand_color) || DEFAULT_BRAND_COLOR;
  const initialAccent =
    normalizeHexColor(initialSettings.accent_color) || DEFAULT_ACCENT_COLOR;
  const [brandColor, setBrandColor] = useState(initialBrand);
  const [accentColor, setAccentColor] = useState(initialAccent);
  const [saving, setSaving] = useState(false);
  const [savingLogo, setSavingLogo] = useState(false);
  const clearUploads = useUploadStore((s) => s.clearCompleted);

  const dirtyCount = useMemo(() => {
    let n = 0;
    if (logo !== initialLogo) n++;
    if (heroImage !== initialHero) n++;
    if (aboutImage !== initialAbout) n++;
    if (brandColor !== initialBrand) n++;
    if (accentColor !== initialAccent) n++;
    return n;
  }, [logo, heroImage, aboutImage, brandColor, accentColor, initialLogo, initialHero, initialAbout, initialBrand, initialAccent]);

  // ----------------------------------------------------------
  // ROUND 33 — LIVE PREVIEW + SAFE RESTORE (the "color settings
  // don't work" fix): every edit to the pickers is painted onto
  // the document root instantly — the ENTIRE dashboard recolors
  // while the admin drags (all bg-brand-*/text-gold-* utilities
  // resolve through the --brand-*/--gold-* variables). Saving the
  // colors persists them (SSR style on <html> + BrandThemeApplier
  // then serve them site-wide). Leaving the tab WITHOUT saving
  // restores the last PERSISTED colors, so an unsaved experiment
  // never leaks into the rest of the app.
  // ----------------------------------------------------------
  const previewBrand = normalizeHexColor(brandColor);
  const previewAccent = normalizeHexColor(accentColor);
  useEffect(() => {
    applyThemeVarsToDocument(previewBrand, previewAccent);
  }, [previewBrand, previewAccent]);

  // The last PERSISTED colors — initialSettings is refreshed after
  // every successful save (handleSaved → tick → refetch), so this
  // ref always tracks what's actually in the DB.
  const savedColorsRef = useRef({ brand: initialBrand, accent: initialAccent });
  useEffect(() => {
    savedColorsRef.current = { brand: initialBrand, accent: initialAccent };
  }, [initialBrand, initialAccent]);
  // On unmount (tab switch / navigation): discard the preview and
  // re-apply the persisted theme. Defaults → vars are removed →
  // the original globals.css palette takes over again.
  useEffect(() => {
    return () => {
      const { brand, accent } = savedColorsRef.current;
      applyThemeVarsToDocument(brand, accent);
    };
  }, []);

  const performSave = async () => {
    // Guard: refuse to persist anything that isn't a valid hex —
    // a half-typed value ("#12") would otherwise poison the public
    // theme for every visitor until the next fix.
    const brand = normalizeHexColor(brandColor);
    const accent = normalizeHexColor(accentColor);
    if (!brand || !accent) {
      toast.error(strings.colorInvalid);
      return;
    }
    setSaving(true);
    const settings = [
      { key: "logo_path", value: logo },
      { key: "hero_image", value: heroImage },
      { key: "about_image", value: aboutImage },
      { key: "brand_color", value: brand },
      { key: "accent_color", value: accent },
    ];
    const res = await apiCall("/api/admin/settings", "PUT", { settings });
    setSaving(false);
    if (res.success) {
      toast.success(t.common.saveSuccess);
      // Push the new palette into the public provider right away
      // (BrandThemeApplier re-applies it site- and dashboard-wide).
      refreshSiteSettings();
      onSaved();
    } else {
      toast.error(res.error || t.common.errorOccurred);
    }
  };

  // Sensitive — affects the public site's identity. PIN-guarded.
  const handleSave = () => {
    requirePin(() => performSave());
  };

  const performLogoUpload = async (path: string) => {
    setSavingLogo(true);
    const res = await apiCall("/api/admin/settings", "PUT", {
      settings: [{ key: "logo_path", value: path }],
    });
    setSavingLogo(false);
    if (res.success) {
      setLogo(path);
      toast.success(strings.logoSavedImmediately);
      onSaved();
    } else {
      toast.error(res.error || t.common.errorOccurred);
    }
  };

  // CRITICAL FIX: immediately save the logo to settings when upload completes
  // so the change is persisted even if the user navigates away without
  // clicking the main "Save" button. Sensitive — PIN-guarded.
  const handleLogoUpload = (path: string) => {
    requirePin(() => performLogoUpload(path));
  };

  const handleReset = () => {
    setLogo(initialLogo);
    setHeroImage(initialHero);
    setAboutImage(initialAbout);
    setBrandColor(initialBrand);
    setAccentColor(initialAccent);
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        icon={<ImageIcon className="h-5 w-5 text-brand-600" />}
        bg="bg-brand-50"
        title={t.settings.identity}
      />

      {/* Logo upload */}
      <div className="p-4 rounded-xl border border-brand-50 bg-cream/40">
        <div className="flex items-center justify-between gap-3 mb-3">
          <p className="text-sm font-bold text-ink">{t.settings.logo}</p>
          {savingLogo && (
            <span className="text-[11px] text-gold-600 font-bold flex items-center gap-1">
              <Loader2 className="h-3 w-3 animate-spin" />
              {t.common.loading}
            </span>
          )}
        </div>

        {logo && (
          <div className="mb-3 p-3 bg-white rounded-xl border border-brand-50 flex items-center gap-3">
            <div className="w-16 h-16 rounded-lg bg-cream flex items-center justify-center overflow-hidden flex-shrink-0 border border-brand-50">
              <img
                src={logo}
                alt="logo"
                className="w-full h-full object-contain"
              />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold text-brand-600">
                {strings.logoSavedImmediately}
              </p>
              <p
                className="text-[11px] text-ink-soft truncate"
                dir="ltr"
                title={logo}
              >
                {logo}
              </p>
              <p className="text-[11px] text-ink-soft/70 mt-0.5">
                {strings.logoApplyHint}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setLogo("/logo.jpeg");
                clearUploads();
              }}
              className="text-xs text-coral-500 hover:underline font-medium"
            >
              {t.common.delete}
            </button>
          </div>
        )}
        <UploadManager
          category="image"
          accept="image/*"
          maxSize={5 * 1024 * 1024}
          multiple={false}
          title={t.settings.uploadLogo}
          onCompleted={(item) => {
            if (item.result) {
              // Save immediately — this is the fix for the broken save flow.
              void handleLogoUpload(item.result);
              toast.success(strings.logoUploaded);
            }
          }}
        />
      </div>

      {/* Hero image upload */}
      <div className="p-4 rounded-xl border border-brand-50 bg-cream/40">
        <p className="text-sm font-bold text-ink mb-3">
          {locale === "ar" ? "صورة الهيدر (الصفحة الرئيسية)" : "Header Image (Homepage)"}
        </p>
        {heroImage && (
          <div className="mb-3 p-3 bg-white rounded-xl border border-brand-50 flex items-center gap-3">
            <div className="w-20 h-14 rounded-lg bg-cream flex items-center justify-center overflow-hidden flex-shrink-0 border border-brand-50">
              <img src={heroImage} alt="hero" className="w-full h-full object-cover" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[11px] text-ink-soft truncate" dir="ltr" title={heroImage}>{heroImage}</p>
            </div>
            <button type="button" onClick={() => setHeroImage("/images/hero.jpg")} className="text-xs text-coral-500 hover:underline font-medium">
              {t.common.delete}
            </button>
          </div>
        )}
        <UploadManager
          category="image"
          accept="image/*"
          maxSize={10 * 1024 * 1024}
          multiple={false}
          title={locale === "ar" ? "رفع صورة الهيدر" : "Upload Header Image"}
          onCompleted={(item) => { if (item.result) setHeroImage(item.result); }}
        />
      </div>

      {/* About image upload */}
      <div className="p-4 rounded-xl border border-brand-50 bg-cream/40">
        <p className="text-sm font-bold text-ink mb-3">
          {locale === "ar" ? "صورة قسم من نحن" : "About Section Image"}
        </p>
        {aboutImage && (
          <div className="mb-3 p-3 bg-white rounded-xl border border-brand-50 flex items-center gap-3">
            <div className="w-20 h-14 rounded-lg bg-cream flex items-center justify-center overflow-hidden flex-shrink-0 border border-brand-50">
              <img src={aboutImage} alt="about" className="w-full h-full object-cover" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[11px] text-ink-soft truncate" dir="ltr" title={aboutImage}>{aboutImage}</p>
            </div>
            <button type="button" onClick={() => setAboutImage("/images/about.jpg")} className="text-xs text-coral-500 hover:underline font-medium">
              {t.common.delete}
            </button>
          </div>
        )}
        <UploadManager
          category="image"
          accept="image/*"
          maxSize={10 * 1024 * 1024}
          multiple={false}
          title={locale === "ar" ? "رفع صورة من نحن" : "Upload About Image"}
          onCompleted={(item) => { if (item.result) setAboutImage(item.result); }}
        />
      </div>

      {/* Color pickers — ROUND 33: live-preview enabled + hardened */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <ColorPickerField
          label={t.settings.brandColor}
          value={brandColor}
          onChange={setBrandColor}
          hint={strings.brandHint}
          previewHint={strings.colorPreviewHint}
          invalidMessage={strings.colorInvalid}
          kind="brand"
        />
        <ColorPickerField
          label={t.settings.accentColor}
          value={accentColor}
          onChange={setAccentColor}
          hint={strings.accentHint}
          previewHint={strings.colorPreviewHint}
          invalidMessage={strings.colorInvalid}
          kind="accent"
        />
      </div>

      <SaveBar
        dirtyCount={dirtyCount}
        saving={saving}
        onSave={handleSave}
        onReset={handleReset}
        strings={strings}
      />
    </div>
  );
}

function ColorPickerField({
  label,
  value,
  onChange,
  hint,
  previewHint,
  invalidMessage,
  kind,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  hint?: string;
  previewHint?: string;
  invalidMessage?: string;
  kind: "brand" | "accent";
}) {
  // ROUND 33 — hardening: a half-typed hex ("#12") must never reach
  // <input type="color"> (browsers coerce invalid values to #000000
  // and React logs a controlled-input warning) nor the save payload.
  const valid = normalizeHexColor(value) !== null;
  const colorValue = valid ? normalizeHexColor(value)! : "#000000";
  // The full generated scale for this base — the strip below shows the
  // admin EXACTLY what the site will look like before saving.
  const scale =
    kind === "brand"
      ? generateBrandScale(colorValue)
      : generateAccentScale(colorValue);
  const shades = Object.values(scale);
  return (
    <div
      className={cn(
        "p-4 rounded-xl border bg-cream/40 transition-colors",
        valid ? "border-brand-50" : "border-coral-400"
      )}
    >
      <label className="text-sm font-bold text-ink block mb-2">{label}</label>
      <div className="flex items-center gap-3">
        <div className="relative">
          <input
            type="color"
            value={colorValue}
            onChange={(e) => onChange(e.target.value.toUpperCase())}
            className="w-12 h-12 rounded-lg border-2 border-brand-100 cursor-pointer bg-white overflow-hidden"
            aria-label={label}
          />
        </div>
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={() => {
            // Auto-canonicalize on blur: "1e6b5c" → "#1E6B5C"
            const n = normalizeHexColor(value);
            if (n) onChange(n);
          }}
          dir="ltr"
          className={cn(
            "form-input !py-2.5 !text-sm flex-1 font-mono uppercase",
            !valid && "!border-coral-500 !text-coral-600"
          )}
          placeholder={kind === "brand" ? "#1E6B5C" : "#E89947"}
          aria-invalid={!valid}
        />
      </div>
      {!valid && (
        <p className="text-[11px] text-coral-500 font-bold mt-2" role="alert">
          {invalidMessage}
        </p>
      )}
      {valid && (
        <div className="mt-3">
          <div
            className="flex h-7 rounded-lg overflow-hidden border border-brand-100"
            role="img"
            aria-label={previewHint || label}
          >
            {shades.map((hex, i) => (
              <div
                key={i}
                className="flex-1 transition-transforms"
                style={{ backgroundColor: hex }}
                title={`${i === shades.length - 1 && kind === "accent" ? "700" : Object.keys(scale)[i]}`}
              />
            ))}
          </div>
          <p className="text-[10px] text-ink-soft/70 mt-1.5 leading-relaxed">
            {previewHint}
          </p>
        </div>
      )}
      {hint && <p className="text-[11px] text-ink-soft/70 mt-2">{hint}</p>}
    </div>
  );
}

// ============================================================
// 6) Social Media Tab — branded cards with URL + visibility toggle
// ============================================================

interface SocialPlatform {
  urlKey: string;
  visibleKey: string;
  labelKey: keyof SettingsLabels;
  placeholder: string;
  // Brand color + icon for the preview badge
  brandColor: string;
  brandBg: string;
  Icon: React.ComponentType<{ className?: string }>;
}

const SOCIAL_PLATFORMS: SocialPlatform[] = [
  { urlKey: "facebook_url", visibleKey: "facebook_visible", labelKey: "facebook", placeholder: "https://facebook.com/...", brandColor: "text-white", brandBg: "#1877F2", Icon: Facebook },
  { urlKey: "twitter_url", visibleKey: "twitter_visible", labelKey: "twitter", placeholder: "https://x.com/...", brandColor: "text-white", brandBg: "#000000", Icon: Twitter },
  { urlKey: "instagram_url", visibleKey: "instagram_visible", labelKey: "instagram", placeholder: "https://instagram.com/...", brandColor: "text-white", brandBg: "#E1306C", Icon: Instagram },
  { urlKey: "tiktok_url", visibleKey: "tiktok_visible", labelKey: "tiktok", placeholder: "https://tiktok.com/@...", brandColor: "text-white", brandBg: "#000000", Icon: Music2 },
  { urlKey: "youtube_url", visibleKey: "youtube_visible", labelKey: "youtube", placeholder: "https://youtube.com/@...", brandColor: "text-white", brandBg: "#FF0000", Icon: Youtube },
  { urlKey: "telegram_url", visibleKey: "telegram_visible", labelKey: "telegram", placeholder: "https://t.me/...", brandColor: "text-white", brandBg: "#26A5E4", Icon: Send },
  { urlKey: "whatsapp_url", visibleKey: "whatsapp_visible", labelKey: "whatsapp", placeholder: "https://wa.me/249...", brandColor: "text-white", brandBg: "#25D366", Icon: WhatsAppIcon },
  { urlKey: "linkedin_url", visibleKey: "linkedin_visible", labelKey: "linkedin", placeholder: "https://linkedin.com/company/...", brandColor: "text-white", brandBg: "#0A66C2", Icon: LinkedInIcon },
  { urlKey: "snapchat_url", visibleKey: "snapchat_visible", labelKey: "snapchat", placeholder: "https://snapchat.com/add/...", brandColor: "text-black", brandBg: "#FFFC00", Icon: SnapchatIcon },
  { urlKey: "threads_url", visibleKey: "threads_visible", labelKey: "threads", placeholder: "https://threads.net/@...", brandColor: "text-white", brandBg: "#000000", Icon: ThreadsIcon },
  { urlKey: "pinterest_url", visibleKey: "pinterest_visible", labelKey: "pinterest", placeholder: "https://pinterest.com/...", brandColor: "text-white", brandBg: "#BD081C", Icon: PinterestIcon },
  { urlKey: "discord_url", visibleKey: "discord_visible", labelKey: "discord", placeholder: "https://discord.gg/...", brandColor: "text-white", brandBg: "#5865F2", Icon: DiscordIcon },
];

function SocialTab({
  initialSettings,
  onSaved,
  strings,
}: {
  initialSettings: Record<string, string>;
  onSaved: () => void;
  strings: SettingsStrings;
}) {
  const { t } = useAdminLanguage();
  // The settings PUT is a PIN-guarded destructive endpoint
  // (X-PIN-Token). Without this guard the save fired blind and the
  // server answered 403 «PIN confirmation required» with no dialog —
  // the exact bug the user reported on the social tab.
  const { requirePin } = usePinGuard();

  // URLs + visibility per platform — initialized from saved settings
  const [urls, setUrls] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const p of SOCIAL_PLATFORMS) {
      init[p.urlKey] = initialSettings[p.urlKey] ?? "";
    }
    return init;
  });
  const [visible, setVisible] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    for (const p of SOCIAL_PLATFORMS) {
      init[p.visibleKey] = initialSettings[p.visibleKey] !== "false"; // default visible
    }
    return init;
  });

  const [saving, setSaving] = useState(false);

  // Build the dirty list — both URL changes and visibility toggles count.
  const dirtyKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const p of SOCIAL_PLATFORMS) {
      if ((urls[p.urlKey] ?? "") !== (initialSettings[p.urlKey] ?? "")) {
        keys.add(p.urlKey);
      }
      const initVis = initialSettings[p.visibleKey] !== "false";
      if (!!visible[p.visibleKey] !== initVis) {
        keys.add(p.visibleKey);
      }
    }
    return keys;
  }, [urls, visible, initialSettings]);

  const dirtyCount = dirtyKeys.size;

  const performSave = async () => {
    setSaving(true);
    const settings = SOCIAL_PLATFORMS.flatMap((p) => [
      { key: p.urlKey, value: urls[p.urlKey] ?? "" },
      { key: p.visibleKey, value: String(visible[p.visibleKey]) },
    ]);
    const res = await apiCall("/api/admin/settings", "PUT", { settings });
    setSaving(false);
    if (res.success) {
      toast.success(t.common.saveSuccess);
      onSaved();
    } else {
      toast.error(res.error || t.common.errorOccurred);
    }
  };

  const handleSave = () => {
    if (dirtyCount === 0) {
      toast.info(strings.noChanges);
      return;
    }
    // Sensitive — the server requires a fresh PIN confirmation for
    // settings mutations; prompt for it (same pattern as General /
    // Logo / Email tabs). On success the PIN dialog stores the
    // short-lived X-PIN-Token that apiCall() attaches automatically.
    requirePin(() => performSave());
  };

  const handleReset = () => {
    const nextUrls: Record<string, string> = {};
    const nextVis: Record<string, boolean> = {};
    for (const p of SOCIAL_PLATFORMS) {
      nextUrls[p.urlKey] = initialSettings[p.urlKey] ?? "";
      nextVis[p.visibleKey] = initialSettings[p.visibleKey] !== "false";
    }
    setUrls(nextUrls);
    setVisible(nextVis);
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        icon={<Share2 className="h-5 w-5 text-brand-600" />}
        bg="bg-brand-50"
        title={t.settings.social}
      />

      <p className="text-[11px] text-ink-soft/70 -mt-2">{t.settings.socialHint}</p>

      {/* 2-column grid on desktop, 1 on mobile */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {SOCIAL_PLATFORMS.map((p) => {
          const { Icon } = p;
          const url = urls[p.urlKey] ?? "";
          const isVisible = !!visible[p.visibleKey];
          const isDirty = dirtyKeys.has(p.urlKey) || dirtyKeys.has(p.visibleKey);
          return (
            <div
              key={p.urlKey}
              className={cn(
                "p-4 rounded-xl border-2 transition flex flex-col gap-3",
                isDirty
                  ? "border-gold-200 bg-gold-50/30"
                  : "border-brand-50 bg-cream/40"
              )}
            >
              {/* Header: brand icon + name + visibility toggle */}
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0"
                    style={{ backgroundColor: p.brandBg }}
                  >
                    <Icon className={cn("h-4 w-4", p.brandColor)} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-ink truncate">
                      {t.settings[p.labelKey]}
                    </p>
                    <p className="text-[10px] font-mono text-ink-soft/60" dir="ltr">
                      {p.urlKey}
                    </p>
                  </div>
                </div>
                {/* Visibility toggle */}
                <div className="flex items-center gap-1.5 flex-shrink-0">
                  <span
                    className={cn(
                      "text-[10px] font-bold px-1.5 py-0.5 rounded-full",
                      isVisible
                        ? "bg-green-100 text-green-700"
                        : "bg-gray-100 text-gray-500"
                    )}
                  >
                    {isVisible ? t.settings.visible : t.settings.hidden}
                  </span>
                  <ToggleSwitch
                    checked={isVisible}
                    onChange={(v) =>
                      setVisible((prev) => ({ ...prev, [p.visibleKey]: v }))
                    }
                  />
                </div>
              </div>

              {/* URL input */}
              <input
                type="url"
                value={url}
                onChange={(e) =>
                  setUrls((prev) => ({ ...prev, [p.urlKey]: e.target.value }))
                }
                placeholder={p.placeholder}
                dir="ltr"
                className="form-input !py-2.5 !text-sm"
              />

              {/* Live preview */}
              <div className="flex items-center gap-2 text-[11px]">
                {url && isVisible ? (
                  <a
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-brand-600 hover:underline"
                    dir="ltr"
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span className="truncate max-w-[180px]">{url}</span>
                  </a>
                ) : !isVisible ? (
                  <span className="inline-flex items-center gap-1.5 text-gray-500">
                    <EyeOff className="h-3.5 w-3.5" />
                    {t.settings.hidden}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-ink-soft/60">
                    <Eye className="h-3.5 w-3.5" />
                    {strings.socialCardHint}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <SaveBar
        dirtyCount={dirtyCount}
        saving={saving}
        onSave={handleSave}
        onReset={handleReset}
        strings={strings}
      />
    </div>
  );
}

// ============================================================
// 7) Email Configuration Tab — NEW
// ============================================================

function EmailTab({
  initialSettings,
  onSaved,
  strings,
}: {
  initialSettings: Record<string, string>;
  onSaved: () => void;
  strings: SettingsStrings;
}) {
  const { t } = useAdminLanguage();
  return (
    <div className="space-y-6">
      <SectionHeader
        icon={<Mail className="h-5 w-5 text-brand-600" />}
        bg="bg-brand-50"
        title={t.settings.emailConfig}
      />

      <EmailListEditor
        settingKey="newsletter_emails"
        initialSettings={initialSettings}
        title={t.settings.newsletterEmails}
        hint={strings.emailHintNewsletter}
        onSaved={onSaved}
        strings={strings}
      />

      <EmailListEditor
        settingKey="contact_emails"
        initialSettings={initialSettings}
        title={t.settings.contactEmails}
        hint={strings.emailHintContact}
        onSaved={onSaved}
        strings={strings}
      />
    </div>
  );
}

function EmailListEditor({
  settingKey,
  initialSettings,
  title,
  hint,
  onSaved,
  strings,
}: {
  settingKey: "newsletter_emails" | "contact_emails";
  initialSettings: Record<string, string>;
  title: string;
  hint: string;
  onSaved: () => void;
  strings: SettingsStrings;
}) {
  const { t } = useAdminLanguage();
  const { requirePin } = usePinGuard();

  // Parse the initial JSON array from settings (defensive — falls back to []).
  const parseInitial = useCallback((): string[] => {
    const raw = initialSettings[settingKey];
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter((e): e is string => typeof e === "string")
        .map((e) => e.trim().toLowerCase())
        .filter((e) => e.length > 0);
    } catch {
      return [];
    }
  }, [initialSettings, settingKey]);

  const [emails, setEmails] = useState<string[]>(() => parseInitial());
  const [input, setInput] = useState("");
  const [saving, setSaving] = useState(false);

  const dirty = useMemo(() => {
    const original = JSON.stringify(parseInitial().sort());
    const current = JSON.stringify([...emails].sort());
    return original !== current;
  }, [emails, parseInitial]);

  const isValidEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

  const handleAdd = () => {
    const value = input.trim().toLowerCase();
    if (!value) return;
    if (!isValidEmail(value)) {
      toast.error(strings.emailInvalid);
      return;
    }
    if (emails.includes(value)) {
      toast.error(strings.emailExists);
      return;
    }
    setEmails((prev) => [...prev, value]);
    setInput("");
    toast.success(strings.emailAdded);
  };

  const handleRemove = (email: string) => {
    setEmails((prev) => prev.filter((e) => e !== email));
    toast.success(strings.emailRemoved);
  };

  const performSave = async () => {
    setSaving(true);
    const res = await apiCall("/api/admin/settings", "PUT", {
      settings: [
        {
          key: settingKey,
          value: JSON.stringify(emails),
        },
      ],
    });
    setSaving(false);
    if (res.success) {
      toast.success(strings.emailsSaved);
      onSaved();
    } else {
      toast.error(res.error || t.common.errorOccurred);
    }
  };

  // Sensitive — controls where automated emails go. PIN-guarded.
  const handleSave = () => {
    requirePin(() => performSave());
  };

  const handleReset = () => {
    setEmails(parseInitial());
    setInput("");
  };

  return (
    <div className="p-4 rounded-xl border border-brand-50 bg-cream/40">
      <p className="text-sm font-bold text-ink">{title}</p>
      <p className="text-[11px] text-ink-soft/70 mt-0.5 mb-3">{hint}</p>

      {/* Add email input */}
      <div className="flex items-stretch gap-2 mb-3">
        <input
          type="email"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              handleAdd();
            }
          }}
          dir="ltr"
          placeholder="email@example.com"
          className="form-input !py-2.5 !text-sm flex-1"
        />
        <button
          type="button"
          onClick={handleAdd}
          className="btn-primary !py-2.5 !px-4 !text-sm"
        >
          <Plus className="h-4 w-4" />
          {t.settings.addEmail}
        </button>
      </div>

      {/* Email chips list */}
      {emails.length === 0 ? (
        <div className="p-4 text-center text-sm text-ink-soft bg-cream/60 rounded-xl border border-dashed border-brand-100">
          {t.common.noData}
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {emails.map((email) => (
            <div
              key={email}
              dir="ltr"
              className="inline-flex items-center gap-2 ps-3 pe-2 py-1.5 rounded-full bg-white border border-brand-100 shadow-sm"
            >
              <Mail className="h-3.5 w-3.5 text-brand-500 flex-shrink-0" />
              <span className="text-xs font-medium text-ink truncate max-w-[240px]">
                {email}
              </span>
              <button
                type="button"
                onClick={() => handleRemove(email)}
                title={t.settings.removeEmail}
                aria-label={t.settings.removeEmail}
                className="w-5 h-5 rounded-full bg-coral-50 hover:bg-coral-100 text-coral-500 flex items-center justify-center transition flex-shrink-0"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      <SaveBar
        dirtyCount={dirty ? 1 : 0}
        saving={saving}
        onSave={handleSave}
        onReset={handleReset}
        strings={strings}
      />
    </div>
  );
}

// ============================================================
// Reusable settings-fields card (used by General + Social tabs)
// ============================================================

function SettingsFieldsCard({
  title,
  fields,
  initialSettings,
  onSaved,
  strings,
}: {
  title: string;
  fields: FieldDef[];
  initialSettings: Record<string, string>;
  onSaved: () => void;
  strings: SettingsStrings;
}) {
  const { t } = useAdminLanguage();
  const { requirePin } = usePinGuard();
  const [values, setValues] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const f of fields) init[f.key] = initialSettings[f.key] ?? "";
    return init;
  });
  const [dirty, setDirty] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  const handleChange = (key: string, value: string) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    setDirty((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  };

  const dirtyFields = useMemo(
    () => Array.from(dirty).map((k) => ({ key: k, value: values[k] ?? "" })),
    [dirty, values]
  );

  const performSave = async () => {
    if (dirtyFields.length === 0) {
      toast.info(strings.noChanges);
      return;
    }
    setSaving(true);
    const res = await apiCall("/api/admin/settings", "PUT", {
      settings: dirtyFields,
    });
    setSaving(false);
    if (res.success) {
      toast.success(t.common.saveSuccess);
      setDirty(new Set());
      onSaved();
    } else {
      toast.error(res.error || t.common.errorOccurred);
    }
  };

  // Sensitive — affects site configuration. PIN-guarded.
  const handleSave = () => {
    requirePin(() => performSave());
  };

  const handleReset = () => {
    const init: Record<string, string> = {};
    for (const f of fields) init[f.key] = initialSettings[f.key] ?? "";
    setValues(init);
    setDirty(new Set());
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2 mb-2">
        <h2 className="text-base font-bold text-ink">{title}</h2>
      </div>
      <div className="space-y-4">
        {fields.map((field) => (
          <FieldRow
            key={field.key}
            field={field}
            value={values[field.key] ?? ""}
            dirty={dirty.has(field.key)}
            onChange={(v) => handleChange(field.key, v)}
          />
        ))}
      </div>
      <SaveBar
        dirtyCount={dirty.size}
        saving={saving}
        onSave={handleSave}
        onReset={handleReset}
        strings={strings}
      />
    </div>
  );
}

// ============================================================
// ToggleSwitch — premium styled checkbox
// ============================================================

function ToggleSwitch({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  // Premium compact switch — visually identical to the shared
  // <Switch /> component (brand gradient, direction-aware thumb)
  // so every ON/OFF control across the dashboard feels unified.
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative h-5 w-9 rounded-full transition-all duration-200 flex-shrink-0",
        "shadow-[inset_0_1px_2px_rgba(6,26,22,0.18),0_1px_3px_rgba(6,26,22,0.10)] outline-none",
        "focus-visible:ring-[3px] focus-visible:ring-brand-500/30",
        checked
          ? "bg-gradient-to-l from-brand-500 to-brand-600"
          : "bg-ink-soft/25"
      )}
    >
      <span
        className={cn(
          "absolute top-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-white",
          "shadow-[0_1px_3px_rgba(6,26,22,0.35),0_0_0_1px_rgba(6,26,22,0.04)]",
          "transition-all duration-200 ease-[cubic-bezier(0.4,0,0.2,1)]",
          checked
            ? "ltr:left-[calc(100%-18px)] rtl:right-[calc(100%-18px)]"
            : "ltr:left-0.5 rtl:right-0.5"
        )}
      />
    </button>
  );
}

// ============================================================
// SectionHeader — small reusable header
// ============================================================

function SectionHeader({
  icon,
  bg,
  title,
}: {
  icon: React.ReactNode;
  bg: string;
  title: string;
}) {
  return (
    <div className="flex items-center gap-2 mb-4">
      <div className={cn("w-9 h-9 rounded-lg flex items-center justify-center", bg)}>
        {icon}
      </div>
      <h2 className="text-base font-bold text-ink">{title}</h2>
    </div>
  );
}

// AlertTriangle is reserved for a future inline warning state
// (kept imported to avoid churn in the import block).
void AlertTriangle;
