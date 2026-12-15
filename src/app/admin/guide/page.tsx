"use client";

import { useState, useEffect } from "react";
import { useAdminLanguage } from "@/lib/admin/admin-language-provider";
import { Reveal } from "@/components/site/reveal";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  BookOpen,
  Compass,
  LayoutDashboard,
  FileText,
  Images,
  Image as ImageIcon,
  Wallet,
  FileCheck2,
  Building2,
  BadgeCheck,
  XCircle,
  MessageCircle,
  Download,
  StickyNote,
  Users,
  Shield,
  Mail,
  MessageSquare,
  Bell,
  Activity,
  Settings,
  Trash2,
  Lock,
  Globe,
  Lightbulb,
  Info,
  AlertTriangle,
  Database,
  Palette,
  Server,
  KeyRound,
  Smartphone,
  ChevronLeft,
  ShieldCheck,
  Sparkles,
  CheckCircle2,
  AlertOctagon,
  Clock,
} from "lucide-react";

// ============================================================
// Admin User Guide — premium bilingual (Arabic primary + English)
// ------------------------------------------------------------
// Sticky desktop TOC + scroll-spy; mobile accordion.
// Every section is a Card with icon + bilingual title and content.
// Callouts for pro tips (brand), info (blue), warnings (coral).
// Keyboard shortcuts in <kbd> elements.
// ============================================================

type SectionId =
  | "getting-started"
  | "dashboard"
  | "content"
  | "program-images"
  | "donations"
  | "proofs"
  | "admins"
  | "roles"
  | "newsletter"
  | "contact"
  | "offices"
  | "notifications"
  | "activity"
  | "settings"
  | "trash"
  | "security"
  | "premium-ui";

interface SectionMeta {
  id: SectionId;
  icon: React.ComponentType<{ className?: string }>;
  ar: string;
  en: string;
  descAr: string;
  descEn: string;
}

const SECTIONS: SectionMeta[] = [
  {
    id: "getting-started",
    icon: Compass,
    ar: "البداية",
    en: "Getting Started",
    descAr: "تسجيل الدخول، تبديل اللغة، التعريف بالتنقل.",
    descEn: "Login, language toggle, navigation overview.",
  },
  {
    id: "dashboard",
    icon: LayoutDashboard,
    ar: "لوحة القيادة",
    en: "Dashboard",
    descAr: "الإحصائيات، النشاط الأخير، الوسائط حسب الفئة.",
    descEn: "Stats, recent activity, media by category.",
  },
  {
    id: "content",
    icon: FileText,
    ar: "إدارة المحتوى",
    en: "Content Management",
    descAr: "المدونة، المركز الإعلامي، الأقسام.",
    descEn: "Blog, media center, sections.",
  },
  {
    id: "offices",
    icon: Building2,
    ar: "المكاتب والفروع",
    en: "Offices & Branches",
    descAr: "المقر الرئيسي والمكاتب الفرعية عبر الولايات والدوائر.",
    descEn: "Headquarters and branch offices across states and localities.",
  },
  {
    id: "program-images",
    icon: ImageIcon,
    ar: "صور البرامج",
    en: "Program Images",
    descAr: "رفع صور مخصصة لأنشطة البرامج الخمسة.",
    descEn: "Upload custom images for the 5 programs' activities.",
  },
  {
    id: "donations",
    icon: Wallet,
    ar: "حسابات التبرع",
    en: "Donations",
    descAr: "إدارة البنوك والمحافظ والحسابات الإلكترونية.",
    descEn: "Manage bank/wallet/online accounts.",
  },
  {
    id: "proofs",
    icon: FileCheck2,
    ar: "إثباتات التبرع",
    en: "Donation Proofs",
    descAr:
      "صندوق إثباتات المتبرعين: المراجعة، التأكيد، الملاحظات، التصدير.",
    descEn:
      "Donor proofs inbox: review, confirm, notes, export.",
  },
  {
    id: "admins",
    icon: Users,
    ar: "المسؤولون",
    en: "Officials",
    descAr: "إنشاء وتعديل المسؤولين، الأدوار، الصور.",
    descEn: "Create/edit admins, assign roles, profile photos.",
  },
  {
    id: "roles",
    icon: Shield,
    ar: "الأدوار والصلاحيات",
    en: "Roles & Permissions",
    descAr: "نظام RBAC، إنشاء الأدوار، تخصيص الصلاحيات.",
    descEn: "RBAC overview, creating roles, assigning permissions.",
  },
  {
    id: "newsletter",
    icon: Mail,
    ar: "النشرة البريدية",
    en: "Newsletter",
    descAr: "المشتركون وإرسال النشرات.",
    descEn: "Subscribers and sending newsletters.",
  },
  {
    id: "contact",
    icon: MessageSquare,
    ar: "رسائل التواصل",
    en: "Contact Messages",
    descAr: "قراءة، رد، أرشفة الرسائل.",
    descEn: "Reading, replying, archiving messages.",
  },
  {
    id: "notifications",
    icon: Bell,
    ar: "الإشعارات",
    en: "Notifications",
    descAr: "العرض، الفلاتر، إنشاء إشعارات النظام.",
    descEn: "Viewing, filters, creating system notifications.",
  },
  {
    id: "activity",
    icon: Activity,
    ar: "سجل النشاط",
    en: "Activity Log",
    descAr: "سجل المراجعة، الفلاتر، البيانات قبل/بعد.",
    descEn: "Audit trail, filters, before/after data.",
  },
  {
    id: "settings",
    icon: Settings,
    ar: "الإعدادات",
    en: "Settings",
    descAr: "عام، الأمان، المظهر، البيانات، الهوية والشعار، وسائل التواصل، البريد.",
    descEn: "General, Security, Appearance, Data, Identity, Social, Email.",
  },
  {
    id: "trash",
    icon: Trash2,
    ar: "سلة المحذوفات",
    en: "Trash",
    descAr: "استرجاع العناصر المحذوفة أو الحذف الدائم.",
    descEn: "Soft-delete recovery, permanent deletion.",
  },
  {
    id: "security",
    icon: Lock,
    ar: "أفضل ممارسات الأمان",
    en: "Security Best Practices",
    descAr: "استخدام PIN، 2FA، إدارة الجلسات، كلمات السر القوية.",
    descEn: "PIN usage, 2FA, session management, strong passwords.",
  },
  {
    id: "premium-ui",
    icon: Sparkles,
    ar: "أنماط الواجهة المميزة",
    en: "Premium UI Patterns",
    descAr:
      "حوارات التأكيد، إشعارات Toast الموحّدة، حارس PIN، إسناد المطوّر.",
    descEn:
      "Confirm dialogs, unified toasts, PIN guard, developer credit.",
  },
];

export default function AdminGuidePage() {
  const { locale, dir } = useAdminLanguage();
  const isRtl = dir === "rtl";
  const [activeId, setActiveId] = useState<SectionId>("getting-started");
  const [mobileOpen, setMobileOpen] = useState<string | undefined>(
    "getting-started"
  );

  // Scroll-spy: highlight the section currently in view.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        // Pick the entry closest to the top that's intersecting.
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) {
          const id = visible[0].target.id as SectionId;
          if (SECTIONS.some((s) => s.id === id)) {
            setActiveId(id);
          }
        }
      },
      { rootMargin: "-20% 0px -70% 0px", threshold: 0 }
    );
    SECTIONS.forEach((s) => {
      const el = document.getElementById(s.id);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, []);

  const scrollTo = (id: SectionId) => {
    const el = document.getElementById(id);
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - 96;
    window.scrollTo({ top, behavior: "smooth" });
    setActiveId(id);
    setMobileOpen(id);
  };

  const brandName = locale === "ar" ? "بلد الخير" : "Balad Alkheir";
  const isAr = locale === "ar";

  return (
    <div className="space-y-6" dir={dir}>
      {/* Hero header */}
      <Reveal>
        <div className="relative overflow-hidden rounded-3xl border border-brand-100 bg-gradient-to-br from-brand-600 via-brand-700 to-brand-900 p-6 md:p-8 text-white shadow-premium">
          <div className="absolute inset-0 opacity-20 pointer-events-none">
            <div className="absolute -top-12 -right-12 w-56 h-56 rounded-full bg-gold-400/30 blur-3xl" />
            <div className="absolute -bottom-16 -left-12 w-64 h-64 rounded-full bg-coral-400/30 blur-3xl" />
          </div>
          <div className="relative z-10 flex items-start gap-4">
            <div className="w-14 h-14 rounded-2xl bg-white/15 backdrop-blur flex items-center justify-center flex-shrink-0">
              <BookOpen className="h-7 w-7" />
            </div>
            <div className="flex-1 min-w-0">
              <Badge className="bg-white/15 text-white border-white/20 mb-2">
                {isAr ? "دليل شامل" : "Comprehensive Guide"}
              </Badge>
              <h1 className="text-2xl md:text-3xl font-bold leading-tight">
                {isAr ? "دليل الاستخدام الكامل" : "Complete User Guide"}
              </h1>
              <p className="text-sm md:text-base text-white/80 mt-2 max-w-2xl leading-relaxed">
                {isAr
                  ? `مرحباً بك في دليل استخدام لوحة تحكم ${brandName}. يشرح هذا الدليل كل ميزة في لوحة التحكم والموقع العام خطوة بخطوة.`
                  : `Welcome to the ${brandName} dashboard user guide. This guide explains every feature of the dashboard and the public website step by step.`}
              </p>
            </div>
          </div>
        </div>
      </Reveal>

      <div className="grid lg:grid-cols-[260px_1fr] gap-6">
        {/* Desktop sticky TOC */}
        <aside className="hidden lg:block">
          <div className="sticky top-24 space-y-1 max-h-[calc(100vh-7rem)] overflow-y-auto admin-scrollbar pe-2">
            <p className="px-3 mb-2 text-[10px] font-bold uppercase tracking-wider text-ink-soft/70">
              {isAr ? "الأقسام" : "Sections"}
            </p>
            {SECTIONS.map((s) => {
              const Icon = s.icon;
              const isActive = activeId === s.id;
              return (
                <button
                  key={s.id}
                  onClick={() => scrollTo(s.id)}
                  className={cn(
                    "w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-start text-sm font-medium transition-all",
                    isActive
                      ? "bg-gradient-to-l from-brand-500 to-brand-600 text-white shadow-md"
                      : "text-ink-soft hover:bg-brand-50 hover:text-brand-700"
                  )}
                >
                  <Icon className="h-4 w-4 flex-shrink-0" />
                  <span className="flex-1 truncate">
                    {isAr ? s.ar : s.en}
                  </span>
                  {isActive && (
                    <ChevronLeft
                      className={cn(
                        "h-3 w-3 flex-shrink-0",
                        isRtl && "rotate-180"
                      )}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </aside>

        {/* Mobile accordion TOC */}
        <div className="lg:hidden">
          <Accordion
            type="single"
            collapsible
            value={mobileOpen}
            onValueChange={(v) => setMobileOpen(v || undefined)}
            className="bg-white rounded-2xl border border-brand-50 shadow-sm px-4"
          >
            <AccordionItem value="sections" className="border-b-0">
              <AccordionTrigger className="text-sm font-bold text-ink">
                <span className="flex items-center gap-2">
                  <Compass className="h-4 w-4 text-brand-600" />
                  {isAr ? "انتقل إلى قسم" : "Jump to section"}
                </span>
              </AccordionTrigger>
              <AccordionContent>
                <div className="grid grid-cols-2 gap-1.5 pb-2">
                  {SECTIONS.map((s) => {
                    const Icon = s.icon;
                    const isActive = activeId === s.id;
                    return (
                      <button
                        key={s.id}
                        onClick={() => scrollTo(s.id)}
                        className={cn(
                          "flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-start transition",
                          isActive
                            ? "bg-brand-50 text-brand-700"
                            : "text-ink-soft hover:bg-cream"
                        )}
                      >
                        <Icon className="h-3.5 w-3.5 flex-shrink-0" />
                        <span className="flex-1 truncate">
                          {isAr ? s.ar : s.en}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </div>

        {/* Main content — every section */}
        <div className="space-y-6 min-w-0">
          <GettingStartedSection id="getting-started" />
          <DashboardSection id="dashboard" />
          <ContentSection id="content" />
          <OfficesSection id="offices" />
          <ProgramImagesSection id="program-images" />
          <DonationsSection id="donations" />
          <ProofsSection id="proofs" />
          <AdminsSection id="admins" />
          <RolesSection id="roles" />
          <NewsletterSection id="newsletter" />
          <ContactSection id="contact" />
          <NotificationsSection id="notifications" />
          <ActivitySection id="activity" />
          <SettingsSection id="settings" />
          <TrashSection id="trash" />
          <SecuritySection id="security" />
          <PremiumUiSection id="premium-ui" />
        </div>
      </div>
    </div>
  );
}

// ============================================================
// Shared layout primitives
// ============================================================

function SectionCard({
  id,
  icon: Icon,
  ar,
  en,
  descAr,
  descEn,
  children,
}: {
  id: string;
  icon: React.ComponentType<{ className?: string }>;
  ar: string;
  en: string;
  descAr: string;
  descEn: string;
  children: React.ReactNode;
}) {
  const { locale } = useAdminLanguage();
  const isAr = locale === "ar";
  return (
    <Reveal>
      <Card
        id={id}
        className="border-brand-100 shadow-sm scroll-mt-24 overflow-hidden"
      >
        <CardHeader className="bg-gradient-to-l from-brand-50/60 to-transparent border-b border-brand-50">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 flex items-center justify-center text-white shadow-md flex-shrink-0">
              <Icon className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <CardTitle className="text-lg text-ink">
                {isAr ? ar : en}
              </CardTitle>
              <CardDescription className="text-xs mt-0.5">
                {isAr ? descAr : descEn}
              </CardDescription>
              <p
                className="text-[11px] text-ink-soft/70 mt-0.5"
                dir={isAr ? "ltr" : "rtl"}
              >
                {isAr ? en : ar}
              </p>
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-5 space-y-5">{children}</CardContent>
      </Card>
    </Reveal>
  );
}

function SubHeading({ ar, en }: { ar: string; en: string }) {
  const { locale } = useAdminLanguage();
  const isAr = locale === "ar";
  return (
    <div className="flex items-baseline gap-2 flex-wrap">
      <h4 className="text-sm font-bold text-ink">{isAr ? ar : en}</h4>
      <span
        className="text-[11px] text-ink-soft/70"
        dir={isAr ? "ltr" : "rtl"}
      >
        {isAr ? en : ar}
      </span>
    </div>
  );
}

function StepList({
  items,
}: {
  items: { ar: string; en: string }[];
}) {
  const { locale } = useAdminLanguage();
  const isAr = locale === "ar";
  return (
    <ol className="space-y-2.5">
      {items.map((item, idx) => (
        <li key={idx} className="flex items-start gap-3">
          <span className="flex-shrink-0 w-6 h-6 rounded-full bg-brand-100 text-brand-700 text-xs font-bold flex items-center justify-center mt-0.5">
            {idx + 1}
          </span>
          <p className="text-sm text-ink-soft leading-relaxed flex-1">
            {isAr ? item.ar : item.en}
          </p>
        </li>
      ))}
    </ol>
  );
}

function BulletList({
  items,
}: {
  items: { ar: string; en: string }[];
}) {
  const { locale } = useAdminLanguage();
  const isAr = locale === "ar";
  return (
    <ul className="space-y-2">
      {items.map((item, idx) => (
        <li key={idx} className="flex items-start gap-2.5">
          <span className="flex-shrink-0 mt-1.5 w-1.5 h-1.5 rounded-full bg-brand-500" />
          <p className="text-sm text-ink-soft leading-relaxed flex-1">
            {isAr ? item.ar : item.en}
          </p>
        </li>
      ))}
    </ul>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd
      className="inline-flex items-center justify-center min-w-[28px] h-6 px-2 rounded-md border border-brand-200 bg-cream/80 text-brand-800 text-xs font-bold font-mono shadow-sm"
      dir="ltr"
    >
      {children}
    </kbd>
  );
}

function Callout({
  variant = "tip",
  titleAr,
  titleEn,
  children,
}: {
  variant?: "tip" | "info" | "warning";
  titleAr: string;
  titleEn: string;
  children: React.ReactNode;
}) {
  const { locale } = useAdminLanguage();
  const isAr = locale === "ar";
  const config = {
    tip: {
      Icon: Lightbulb,
      wrap: "border-brand-200 bg-brand-50/60",
      icon: "bg-brand-500 text-white",
      title: "text-brand-800",
    },
    info: {
      Icon: Info,
      wrap: "border-sky-200 bg-sky-50/60",
      icon: "bg-sky-500 text-white",
      title: "text-sky-800",
    },
    warning: {
      Icon: AlertTriangle,
      wrap: "border-coral-400/30 bg-coral-400/10",
      icon: "bg-coral-500 text-white",
      title: "text-coral-700",
    },
  }[variant];
  const Icon = config.Icon;
  return (
    <div className={cn("rounded-xl border p-4 flex gap-3", config.wrap)}>
      <div
        className={cn(
          "w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0",
          config.icon
        )}
      >
        <Icon className="h-4 w-4" />
      </div>
      <div className="flex-1 min-w-0">
        <p className={cn("text-sm font-bold mb-1", config.title)}>
          {isAr ? titleAr : titleEn}
        </p>
        <div className="text-sm text-ink-soft leading-relaxed space-y-2">
          {children}
        </div>
      </div>
    </div>
  );
}

function FeatureGrid({
  items,
}: {
  items: {
    icon: React.ComponentType<{ className?: string }>;
    ar: string;
    en: string;
    descAr: string;
    descEn: string;
  }[];
}) {
  const { locale } = useAdminLanguage();
  const isAr = locale === "ar";
  return (
    <div className="grid sm:grid-cols-2 gap-3">
      {items.map((item, idx) => {
        const Icon = item.icon;
        return (
          <div
            key={idx}
            className="rounded-xl border border-brand-50 bg-cream/40 p-3 flex gap-3"
          >
            <div className="w-9 h-9 rounded-lg bg-white flex items-center justify-center flex-shrink-0 shadow-sm">
              <Icon className="h-4 w-4 text-brand-600" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-ink">
                {isAr ? item.ar : item.en}
              </p>
              <p className="text-xs text-ink-soft mt-0.5 leading-relaxed">
                {isAr ? item.descAr : item.descEn}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ============================================================
// 1. Getting Started
// ============================================================

function GettingStartedSection({ id }: { id: string }) {
  const { locale } = useAdminLanguage();
  const isAr = locale === "ar";
  const s = SECTIONS[0];
  return (
    <SectionCard
      id={id}
      icon={s.icon}
      ar={s.ar}
      en={s.en}
      descAr={s.descAr}
      descEn={s.descEn}
    >
      <SubHeading ar="تسجيل الدخول" en="Login" />
      <StepList
        items={[
          {
            ar: "افتح رابط لوحة التحكم السري الخاص بك (عنوان URL غير قابل للتخمين يُزوّدك به مدير النظام — مثال: /panel-••••••، مُعرّف في ملف البيئة باسم ADMIN_SECRET_PATH).",
            en: "Open your private dashboard URL (an unguessable address provided by your system administrator — e.g. /panel-••••••, defined in the environment file as ADMIN_SECRET_PATH).",
          },
          {
            ar: "أدخل البريد الإلكتروني أو اسم المستخدم وكلمة المرور.",
            en: "Enter your email or username and password.",
          },
          {
            ar: "إن فعّلت ميزة 2FA، أدخل رمز التحقق من تطبيق المصادقة.",
            en: "If 2FA is enabled, enter the verification code from your authenticator app.",
          },
          {
            ar: "اضغط «تذكرني» للبقاء مسجلاً 30 يوماً، أو اتركه للبقاء يوماً واحداً.",
            en: "Check 'Remember me' to stay logged in for 30 days, or leave it for 1 day.",
          },
          {
            ar: "بعد الدخول: إن ظهر شريط تحذير كلمة المرور الافتراضية أعلى اللوحة، غيّر كلمة المرور فوراً ليختفي — الشريط يتضمن رابطاً مباشراً إلى الإعدادات ← الأمان ← تغيير كلمة المرور.",
            en: "After signing in: if the default-password warning banner appears at the top of the dashboard, change the password immediately to dismiss it — the banner links directly to Settings → Security → Change password.",
          },
        ]}
      />

      <Callout
        variant="warning"
        titleAr="رابط سري — لا يُشارك ولا يُنشر"
        titleEn="Secret URL — never share or publish it"
      >
        <p>
          {isAr
            ? "لوحة التحكم محمية بمسار خاص غير قابل للتخمين: من يفتح الرابط العام المتوقع /admin يرى صفحة «غير موجودة» (404) — فلا يمكن لأي زائر عادي اكتشاف مكان اللوحة أو تخمينه. عنوانك السري موجود في ملف .env (ADMIN_SECRET_PATH) ويمكن تغييره في أي وقت بإعادة تشغيل الخادم، كما أن محركات البحث مستبعدة نهائياً (robots + noindex). احتفظ بالرابط السري لنفسك، واطلب من مدير النظام تغييره فوراً إن شككت بتسريبه. هذه طبقة إخفاء إضافية — الحماية الفعلية تبقى كلمة المرور القوية + 2FA + PIN."
            : "The control panel is guarded by an unguessable private path: anyone opening the expected public /admin address sees a clean 'not found' page (404) — an ordinary visitor can neither discover nor guess the panel's location. Your secret address lives in the .env file (ADMIN_SECRET_PATH) and can be changed anytime with a server restart; search engines are also fully excluded (robots + noindex). Keep the secret URL to yourself, and ask your system administrator to rotate it immediately if you suspect a leak. This is an extra cloaking layer — the real protection remains a strong password + 2FA + PIN."}
        </p>
      </Callout>

      <Callout
        variant="info"
        titleAr="بيانات الدخول"
        titleEn="Login credentials"
      >
        <p>
          {isAr
            ? "استخدم بيانات الدخول التي زوّدك بها مدير النظام. يُنصح بتغيير كلمة المرور فوراً بعد أول تسجيل دخول."
            : "Use the login credentials provided by your system administrator. Change the password immediately after the first sign-in."}
        </p>
      </Callout>

      <SubHeading ar="تبديل اللغة" en="Language Toggle" />
      <BulletList
        items={[
          {
            ar: "استخدم زر اللغة (AR / EN) في الشريط العلوي لتبديل بين العربية والإنجليزية.",
            en: "Use the language toggle (AR / EN) in the top bar to switch between Arabic and English.",
          },
          {
            ar: "تتغيّر جميع نصوص الواجهة فوراً، مع ضبط اتجاه الصفحة RTL أو LTR.",
            en: "All UI text updates instantly, with page direction switching to RTL or LTR.",
          },
          {
            ar: "عنوان الصفحة في تبويب المتصفح (Title) يترجم في نفس اللحظة — «لوحة التحكم | بلد الخير» ⇄ «Control Panel | Balad Alkheir» دون انتظار أو إعادة تحميل، وفي الموقع العام كذلك تتغير عناوين كل الصفحات فوراً (الرئيسية، التبرع، المدونة، البرامج...).",
            en: "The browser tab title translates in the SAME instant — \"Control Panel | Balad Alkheir\" ⇄ \"لوحة التحكم | بلد الخير\" with no wait or reload; on the public site, every page title (home, donate, blog, programs…) switches instantly too.",
          },
          {
            ar: "يُحفظ اختيارك في المتصفح (localStorage + ملف تعريف ارتباط) ويعود تلقائياً عند الزيارة التالية — والموقع يفتح مباشرة بلغتك المختارة دون وميض أو تحويل من العربية.",
            en: "Your choice is saved in the browser (localStorage + a cookie) and restored on the next visit — the site opens directly in your chosen language with no flicker or Arabic-to-English flash.",
          },
        ]}
      />

      <SubHeading ar="التنقل في الواجهة" en="Navigation Overview" />
      <FeatureGrid
        items={[
          {
            icon: LayoutDashboard,
            ar: "الشريط الجانبي",
            en: "Sidebar",
            descAr: "ينقّلك بين الأقسام الرئيسية.",
            descEn: "Navigates between the main sections.",
          },
          {
            icon: Clock,
            ar: "الساعة الحية",
            en: "Live Clock",
            descAr:
              "ساعة احترافية في الشريط العلوي تتحدّث كل ثانية بأرقام عربية أو إنجليزية مع أيقونة مرحلة اليوم (شروق/نهار/غروب/ليل) والتاريخ الكامل في التلميح.",
            descEn:
              "A premium clock in the top bar ticks every second with Arabic or English digits, a day-phase icon (sunrise/day/sunset/night) and the full date in its tooltip.",
          },
          {
            icon: Bell,
            ar: "الإشعارات",
            en: "Notifications",
            descAr: "أحدث الإشعارات مع عداد غير المقروء.",
            descEn: "Latest notifications with unread counter.",
          },
          {
            icon: Globe,
            ar: "تبديل اللغة",
            en: "Language",
            descAr: "زر AR/EN في الشريط العلوي.",
            descEn: "AR/EN button in the top bar.",
          },
          {
            icon: Smartphone,
            ar: "متجاوب",
            en: "Responsive",
            descAr: "تعمل القائمة الجانبية على الجوال عبر زر القائمة.",
            descEn: "Sidebar collapses to a mobile menu.",
          },
        ]}
      />

      <Callout variant="tip" titleAr="اختصارات لوحة المفاتيح" titleEn="Keyboard shortcuts">
        <div className="flex flex-wrap gap-3">
          <span className="flex items-center gap-1.5 text-xs">
            <Kbd>Tab</Kbd>
            <span>
              {isAr ? "للتنقل بين العناصر" : "move between elements"}
            </span>
          </span>
          <span className="flex items-center gap-1.5 text-xs">
            <Kbd>Esc</Kbd>
            <span>{isAr ? "لإغلاق النوافذ المنبثقة" : "close popups"}</span>
          </span>
          <span className="flex items-center gap-1.5 text-xs">
            <Kbd>Enter</Kbd>
            <span>{isAr ? "لتأكيد الإجراءات" : "confirm actions"}</span>
          </span>
        </div>
      </Callout>
    </SectionCard>
  );
}

// ============================================================
// 2. Dashboard
// ============================================================

function DashboardSection({ id }: { id: string }) {
  const { locale } = useAdminLanguage();
  const isAr = locale === "ar";
  const s = SECTIONS[1];
  return (
    <SectionCard
      id={id}
      icon={s.icon}
      ar={s.ar}
      en={s.en}
      descAr={s.descAr}
      descEn={s.descEn}
    >
      <p className="text-sm text-ink-soft leading-relaxed">
        {isAr
          ? "تعرض لوحة القيادة نظرة شاملة على حالة الموقع مع إحصائيات لحظية ورسوم بيانية وآخر الأنشطة."
          : "The dashboard shows a complete overview of the site with real-time stats, charts, and recent activity."}
      </p>

      <SubHeading ar="بطاقات الإحصائيات (4×2)" en="Stat Cards (4×2)" />
      <BulletList
        items={[
          {
            ar: "شبكة 4×2 أنيقة: 8 بطاقات في 4 أعمدة × صفين على الشاشات الكبيرة (عمودان على الجوال) — الوسائط، حسابات التبرع، إثباتات التبرع، المسؤولون، المشتركون، مقالات المدونة، الأقسام، رسائل التواصل. بطاقة الإشعارات الداخلية أُحيلت للتقاعد لأن شريط أعلى اللوحة يعرض غير المقروء أصلاً.",
            en: "An elegant 4×2 grid: 8 cards in 4 columns × 2 rows on desktop (2 columns on mobile) — media, donation accounts, donation proofs, admins, subscribers, blog posts, sections, contact messages. The internal notifications card was retired since the topbar badge already surfaces unread ones.",
          },
          {
            ar: "كل بطاقة تعرض العدد الكلي مع العدد الفرعي (منشور / نشط / غير مقروء / جديد).",
            en: "Each card shows the total count with a sub-count (published / active / unread / new).",
          },
          {
            ar: "البطاقات بالتصميم الموحّد: عدّ رقمي متحرك، وسام أيقونة متدرج، ودخول متتابع — نفس تصميم بطاقات كل صفحات اللوحة، ونفس المكوّن الفعلي المستخدم في المركز الإعلامي بالموقع العام.",
            en: "Cards use the unified design: animated count-up, gradient icon medallion, staggered entrance — identical to every panel page, and the exact same component the public site's media center uses.",
          },
        ]}
      />

      <SubHeading ar="رسوم النشاط" en="Activity Charts" />
      <FeatureGrid
        items={[
          {
            icon: Activity,
            ar: "نشاط آخر 7 أيام",
            en: "Activity — last 7 days",
            descAr: "رسم بياني عمودي لعدد الأنشطة اليومية.",
            descEn: "Bar chart of daily activity counts.",
          },
          {
            icon: Images,
            ar: "الوسائط حسب الفئة",
            en: "Media by category",
            descAr: "توزيع المحتوى الإعلامي على فئات البرامج.",
            descEn: "Distribution of media across program categories.",
          },
        ]}
      />

      <SubHeading ar="النشاط والرسائل الأخيرة" en="Recent Activity & Messages" />
      <BulletList
        items={[
          {
            ar: "قسم آخر الأنشطة يعرض أحدث 5 إجراءات مع اسم المسؤول والوقت.",
            en: "Recent activity shows the latest 5 actions with admin name and time.",
          },
          {
            ar: "قسم آخر الرسائل يعرض أحدث رسائل التواصل مع تمييز غير المقروء.",
            en: "Recent messages shows the latest contact messages with unread badges.",
          },
          {
            ar: "شريط كامل العرض «آخر إثباتات التبرع» أسفل اللوحة: أحدث 5 إثباتات مع وسيلة التبرع والمبلغ وحالة المراجعة — نقرة واحدة تنقلك إلى صفحة إثباتات التبرع.",
            en: "A full-width 'Recent donation proofs' strip at the bottom: latest 5 proofs with method, amount, and review status — one click takes you to the Donation Proofs page.",
          },
        ]}
      />

      <SubHeading ar="زر التحديث الفاخر" en="The Premium refresh button" />
      <BulletList
        items={[
          {
            ar: "في رأس اللوحة، بجانب مؤشّر «مباشر»، يقع زر «تحديث الآن» بتدرّج الهوية الأخضر: بضغطة واحدة يُعيد جلب كل بيانات اللوحة من الخادم (no-store — بلا أي تخزين مؤقت) فتصل إليك أحدث الأرقام والرسائل والإثباتات بدقة عالية.",
            en: "In the dashboard header, beside the live indicator, sits the brand-gradient 'Refresh now' button: one click re-pulls ALL dashboard data from the server (no-store — zero caching) so the latest numbers, messages, and proofs reach you with high accuracy.",
          },
          {
            ar: "التحديث صامت واحترافي: تبقى البطاقات والرسوم مرئية أثناء الجلب (بلا صفحات هياكل عظمية ولا وميض)، أيقونة الزر تدور، وتتحول نقطة المؤشّر إلى الذهبية ثم تعود خضراء مع وقت المزامنة الجديد.",
            en: "The refresh is silent and professional: cards and charts stay visible during the fetch (no skeletons, no flicker), the button icon spins, and the indicator dot turns gold then back to green with the new sync time.",
          },
          {
            ar: "عند اكتمال الجلب يظهر إشعار Toast يوكّد وصول أحدث البيانات — وإن تعذّر الاتصال يظهر إشعار خطأ واضح مع إمكانية إعادة المحاولة فوراً.",
            en: "When the fetch completes, a toast confirms the latest data arrived — and if the connection fails, a clear error toast lets you retry instantly.",
          },
        ]}
      />

      <Callout variant="tip" titleAr="مباشر" titleEn="Live indicator">
        <p>
          {isAr
            ? "نقطة خضراء نابضة تعرض وقت آخر مزامنة للبيانات — مرّر المؤشّر فوقها لرؤية التاريخ والوقت الكامل لآخر جلب ناجح."
            : "A pulsing green dot shows when the data was last refreshed — hover it for the full date/time of the last successful fetch."}
        </p>
      </Callout>
    </SectionCard>
  );
}

// ============================================================
// 3. Content Management
// ============================================================

function ContentSection({ id }: { id: string }) {
  const { locale } = useAdminLanguage();
  const isAr = locale === "ar";
  const s = SECTIONS[2];
  return (
    <SectionCard
      id={id}
      icon={s.icon}
      ar={s.ar}
      en={s.en}
      descAr={s.descAr}
      descEn={s.descEn}
    >
      <SubHeading ar="المدونة (Blog)" en="Blog" />
      <StepList
        items={[
          {
            ar: "اضغط «إضافة مقال» لإنشاء منشور جديد بعنوانين عربي وإنجليزي.",
            en: "Click 'Add Post' to create a new post with Arabic + English titles.",
          },
          {
            ar: "املأ المحتوى ثنائي اللغة، الصورة البارزة، الفئة، الحالة (مسودة/منشور).",
            en: "Fill in bilingual content, featured image, category, status (draft/published).",
          },
          {
            ar: "يمكنك التعديل، النشر، الحذف الناعم (يذهب إلى السلة)، أو الاسترجاع.",
            en: "You can edit, publish, soft-delete (goes to trash), or restore.",
          },
        ]}
      />

      <SubHeading ar="المركز الإعلامي" en="Media Center" />
      <BulletList
        items={[
          {
            ar: "شريط الإحصائيات أعلى الصفحة (بالتصميم الموحّد نفسه): الصور، الفيديوهات، الألبومات، الفئات النشطة، وإجمالي المشاهدات — بأرقام لحظية من قاعدة البيانات (تشمل المسودات لأنها نطاق اللوحة).",
            en: "The stats band at the top of the page (same unified design): photos, videos, albums, active categories, and total views — live database numbers (drafts included since this is the panel scope).",
          },
          {
            ar: "ارفع صوراً (حتى 10MB) أو فيديوهات (حتى 250MB) عبر السحب والإفلات.",
            en: "Upload photos (up to 10MB) or videos (up to 250MB) via drag and drop.",
          },
          {
            ar: "الرفع الدفعي يدعم حتى 7 ملفات دفعة واحدة مع إنشاء عنصر لكل ملف.",
            en: "Batch upload supports up to 7 files at once with one item per file.",
          },
          {
            ar: "صنّف الوسائط ضمن فئات البرامج الأربع (إغاثة/تمكين/تدريب/سلام) أو فئات مخصصة.",
            en: "Categorize media under the four program categories (relief/empower/training/peace) or custom categories.",
          },
          {
            ar: "للفيديو: أدخل رابط المصدر أو ارفع ملفاً، وارفع صورة مصغّرة منفصلة.",
            en: "For video: enter source URL or upload a file, and upload a separate thumbnail.",
          },
        ]}
      />

      <SubHeading ar="عناوين احترافية للمعرض العام" en="Premium gallery captions" />
      <BulletList
        items={[
          {
            ar: "الرفع الدفعي ينشئ العناصر بدون عنوان — أسماء الملفات لا تظهر أبداً في الموقع العام (تُحجب تلقائياً).",
            en: "Batch upload creates items without a title — filenames never appear on the public site (blocked automatically).",
          },
          {
            ar: "أضف عنواناً وصفياً احترافياً ثنائي اللغة لكل عنصر من زر التعديل.",
            en: "Add a professional bilingual descriptive caption to each item from its edit button.",
          },
          {
            ar: "العناصر بلا عنوان تظهر في الموقع العام ببطاقة نظيفة بشارة الفئة فقط.",
            en: "Untitled items appear on the public site as clean cards showing only the category badge.",
          },
        ]}
      />

      <SubHeading ar="طرق إضافة الوسائط" en="Ways to add media" />
      <BulletList
        items={[
          {
            ar: "مصدر الوسيلة: بطاقتا اختيار واضحتان — «رابط (URL)» أو «رفع ملف» — مع تحقق فوري من صحة الرابط أثناء الكتابة ومعاينة فورية للملف المرفوع.",
            en: "Media source: two clear option cards — \"External link (URL)\" or \"Upload file\" — with live URL validation as you type and an instant preview of the uploaded file.",
          },
          {
            ar: "رفع من الجهاز: مع إنشاء مصغرات تلقائية للصور فور رفعها.",
            en: "Upload from device: automatic thumbnails are generated for images right after upload.",
          },
          {
            ar: "رابط URL خارجي: ألصق رابط صورة أو فيديو مستضاف خارجياً.",
            en: "External URL: paste a link to an externally hosted image or video.",
          },
          {
            ar: "صورة الغلاف للألبوم: نفس البطاقتين (رابط / رفع) مع معاينة حية للغلاف كما سيظهر في المعرض، ومعاينة دائرية مصغّرة، وشرح واضح عند عدم اختيار غلاف (تُستخدم أول صورة في الألبوم تلقائياً).",
            en: "Album cover: the same two option cards (URL / upload) plus a LIVE cover preview showing how it will look in the gallery, a circular mini preview, and a clear hint when no cover is set (the album's first photo is used automatically).",
          },
        ]}
      />

      <Callout variant="tip" titleAr="الحقول المطلوبة بالعربية والإنجليزية" titleEn="Required Arabic + English fields">
        <p>
          {isAr
            ? "نموذج إضافة/تعديل الوسيلة يفرض اكتمال الحقول بالعربية والإنجليزية (العنوان، الوصف، الموقع، المصدر، التاريخ) — الحقول المعلّمة بنجمة حمراء إلزامية، والوسائط المرفوعة دفعياً دون عنوان تُستكمل لاحقاً من زر التعديل قبل الحفظ. المصغّرة للفيديو اختيارية (تُولّد تلقائياً عند الرفع من الجهاز)."
            : "The add/edit media form enforces complete Arabic AND English content (title, description, location, source, date) — fields marked with a red asterisk are mandatory; batch-uploaded untitled items are completed later via the edit button before saving. The video thumbnail is optional (auto-generated for device uploads)."}
        </p>
      </Callout>

      <SubHeading ar="الألبومات" en="Albums" />
      <p className="text-sm text-ink-soft leading-relaxed">
        {isAr
          ? "الألبومات مجلدات تنظيمية للوسائط — تجمع الصور والفيديوهات حسب الموضوع أو الحدث (مثل: «عمليات الإغاثة 2024»). لا تؤثر على الفئة، بل تضيف طبقة تنظيم ثانية."
          : "Albums are organizational folders for media — they group photos and videos by theme or event (e.g. \"Relief Operations 2024\"). They don't replace categories; they add a second organization layer."}
      </p>
      <StepList
        items={[
          {
            ar: "لإنشاء ألبوم: انتقل إلى تبويب «الألبومات» في أعلى المركز الإعلامي واضغط «إنشاء ألبوم».",
            en: "To create an album: switch to the \"Albums\" tab at the top of the Media Center and click \"Create Album\".",
          },
          {
            ar: "املأ الاسم (عربي + إنجليزي) والوصف (مطلوب) وصورة الغلاف، ثم احفظ — نافذة الإنشاء بتصميم احترافي متدرّج مع اشتقاق المفتاح تلقائياً من الاسم ومعاينة حية للغلاف.",
            en: "Fill the name (Arabic + English), description (required), and cover image, then save — the creation dialog has a premium gradient design with the key auto-derived from the name and a live cover preview.",
          },
          {
            ar: "للتعديل أو الحذف: استخدم زر القلم أو السلة على بطاقة الألبوم. الحذف ناعم ويمكن استعادته من السلة.",
            en: "To edit or delete: use the pencil or trash button on the album card. Deletion is soft and can be restored from the Trash.",
          },
          {
            ar: "لإسناد وسائط إلى ألبوم: افتح نموذج تعديل الوسيط واختر الألبوم من القائمة المنسدلة، أو اختر الألبوم أثناء الرفع الدفعي.",
            en: "To assign media to an album: open the media edit modal and pick an album from the dropdown, or choose an album during batch upload.",
          },
          {
            ar: "لعرض محتويات ألبوم: اضغط بطاقة الألبوم لعرض جميع وسائطه مع إمكانية العودة بضغطة واحدة.",
            en: "To view an album's contents: click the album card to see all its media with a one-click back button.",
          },
        ]}
      />
      <Callout variant="tip" titleAr="نصيحة تنظيمية" titleEn="Organizational tip">
        <p>
          {isAr
            ? "استخدم الألبومات لتجميع الوسائط حسب الحدث أو الموضوع (معسكر إغاثة، ورشة تدريب، حملة موسمية) لتسهيل الوصول إليها لاحقاً على فريقك وعلى الزوار."
            : "Use albums to group media by event or theme (relief camp, training workshop, seasonal campaign) to make them easy to find later for your team and visitors."}
        </p>
      </Callout>

      <SubHeading ar="الأوصاف وعرضها الاحترافي في الموقع" en="Descriptions & premium display" />
      <p className="text-sm text-ink-soft leading-relaxed">
        {isAr
          ? "إذا أدخلت وصفاً للصورة أو الفيديو من نموذج التعديل، يظهر الوصف في الموقع العام بطريقتين احترافيتين: مقتطف من سطرين على بطاقة الوسيط في المعرض، والنص الكامل داخل لوحة معلومات أنيقة أسفل العارض عند فتح الوسيط."
          : "If you add a description to a photo or video from its edit form, it appears on the public site in two premium ways: a two-line snippet on the gallery card, and the full text inside an elegant info panel below the viewer when the item is opened."}
      </p>
      <BulletList
        items={[
          {
            ar: "الوصف يقبل لغتين (عربي + إنجليزي) — يُعرض تلقائياً حسب لغة الزائر مع الرجوع إلى اللغة الأخرى عند غياب الترجمة.",
            en: "Descriptions are bilingual (Arabic + English) — shown automatically per the visitor's language, falling back to the other language when a translation is missing.",
          },
          {
            ar: "لوحة المعلومات داخل العارض تعرض أيضاً شارة النوع (صورة/فيديو) والعنوان والموقع والتاريخ بتصميم زجاجي فاخر.",
            en: "The viewer's info panel also shows the type badge (photo/video), title, location, and date in a luxurious frosted-glass design.",
          },
          {
            ar: "الوصف الطويل قابل للتمرير داخل اللوحة — اكتب وصفاً غنياً بلا قلق من الطول.",
            en: "Long descriptions scroll inside the panel — write rich captions without worrying about length.",
          },
        ]}
      />

      <SubHeading ar="حماية حقوق النشر للوسائط" en="Media copyright protection" />
      <p className="text-sm text-ink-soft leading-relaxed">
        {isAr
          ? "جميع صور وفيديوهات الموقع العام محمية تلقائياً: لا يوجد زر تنزيل في العارض، والضغط بالزر الأيمن معطّل، وزر التنزيل الأصلي في مشغّل الفيديو محذوف، كما تُطبع علامة مائية باسم المنظمة وشعارها فوق كل وسيط — فأي محاولة لنسخ الوسيط تحمل العلامة معها."
          : "All public site photos and videos are automatically protected: the viewer has no download button, right-click is disabled, the video player's native download control is removed, and an organization watermark (name + logo) is printed over every item — any copy attempt carries the mark with it."}
      </p>
      <BulletList
        items={[
          {
            ar: "العلامة المائية: نص متكرر مائل باسم المنظمة + شارة شعار في زاوية الوسيط — تصميم أنيق لا يشوه الصورة لكنه يمنع الاستخدام غير المصرّح به.",
            en: "Watermark: repeating diagonal organization name + a logo badge on the item's corner — an elegant design that doesn't ruin the photo but prevents unauthorized use.",
          },
          {
            ar: "إطار احترافي مزدوج بتدرّج ذهبي/أخضر يحيط بالوسيط داخل العارض مع شارة «وسائط محمية بحقوق المنظمة» أعلى الشاشة.",
            en: "A premium double frame with a gold/green gradient surrounds the item inside the viewer, plus a \"Protected Media ©\" badge at the top of the screen.",
          },
          {
            ar: "اختصارات الحفظ والطباعة (Ctrl+S / Ctrl+P) معطّلة أثناء فتح العارض، والسحب والإفلات للصور ممنوع.",
            en: "Save/print shortcuts (Ctrl+S / Ctrl+P) are disabled while the viewer is open, and image dragging is blocked.",
          },
        ]}
      />

      <SubHeading ar="الأقسام" en="Sections" />
      <BulletList
        items={[
          {
            ar: "أقسام المحتوى تتحكم في البلوكات الظاهرة على الصفحة الرئيسية وصفحات الموقع.",
            en: "Content sections control the blocks shown on the homepage and site pages.",
          },
          {
            ar: "كل قسم يحتوي عنوانين ومحتوى ثنائي اللغة وحالة نشر، ويقبل المحتوى حتى 20,000 حرف لكل لغة.",
            en: "Each section has bilingual titles, content, a published state, and accepts up to 20,000 characters per language.",
          },
          {
            ar: "محتوى الأقسام مزامَن مع نصوص الموقع الحية: أي تعديل تحفظه هنا يظهر على الموقع خلال دقيقة واحدة (تحديث تلقائي).",
            en: "Section content is synced with the live site: any edit you save here appears on the website within one minute (automatic refresh).",
          },
          {
            ar: "صيغة المحتوى: سطر «مفتاح: قيمة» يظهر في موضع الحقل (مثل tag أو subtitle)، وسطر «عنوان | وصف» يظهر كبطاقة في قوائم الأهداف والمنهجية، وأي سطر حر يظهر كفقرة.",
            en: "Content format: a \"key: value\" line fills that field's place (e.g. tag or subtitle), a \"Title | Description\" line becomes a card in the objectives/methods lists, and any free line renders as a paragraph.",
          },
          {
            ar: "أزرار (إظهار / إخفاء): تتحكم في ظهور القسم على الموقع المباشر — «إخفاء» يُزيل القسم نهائياً من الصفحة الرئيسية (وليس مجرد العودة للنص الافتراضي)، و«إظهار» يعيده. ينعكس التغيير خلال دقيقة واحدة تقريباً بدون أي تعديل على الكود.",
            en: "Show / Hide buttons: control the section's presence on the live site — Hide REMOVES the section from the homepage entirely (not just a revert to default text) and Show brings it back. The change reflects within about a minute, with zero code edits.",
          },
          {
            ar: "أقسام قابلة للإظهار/الإخفاء: القيم، فريق العمل، الأسئلة الشائعة، التطوع، الشركاء — إضافة إلى جميع بلوكات الصفحة الرئيسية (الواجهة، عن المنظمة، الرؤية/الرسالة، الأهداف، المنهجية، المعرض، المدونة، دعوة التطوع، التواصل).",
            en: "Toggleable sections include: Values, Team, FAQ, Volunteer, Partners — plus every homepage block (Hero, About, Vision/Mission, Objectives, Methods, Gallery, Blog, CTA banner, Contact).",
          },
          {
            ar: "صيغ الأقسام الجديدة: أسطر «• قيمة: وصف» تُعرض كبطاقات في قسم القيم؛ أسطر «س: …» و«ج: …» تُعرض كسؤال وجواب في قسم الأسئلة الشائعة؛ سطر «مجالات التطوع المتاحة: …» يُعرض كرقائق مجالات في قسم التطوع.",
            en: "New section formats: \"• Value: description\" lines render as value cards; \"Q: …\" / \"A: …\" lines render as FAQ accordion items; the \"Available volunteer areas: …\" line renders as area chips in the Volunteer section.",
          },
          {
            ar: "تشمل أيضاً صور رأس البرامج (Program Header Images) المعروضة على صفحات البرامج، وفقرة «نظرة عامة» القابلة للتعديل في كل برنامج.",
            en: "Also includes program header images shown on program pages, plus the editable overview paragraphs for each program.",
          },
          {
            ar: "قسما «سياسة الخصوصية» و«الشروط والأحكام» يحتويان على النص الكامل المعروض في صفحات الموقع (متطابقان ١٠٠٪): عدّل المحتوى هنا لتتغير الصفحة العامة — بما فيها بطاقة «تواصل معنا» أسفل الصفحة.",
            en: "The \"Privacy Policy\" and \"Terms & Conditions\" sections hold the FULL text shown on the site's policy pages (a 100% mirror): edit the content here and the public page changes — including the \"Contact Us\" card at the bottom.",
          },
          {
            ar: "صيغة صفحات السياسات: حقول أعلى المحتوى (lastUpdated وemail وwhatsapp وaddress وintro) ثم فقرة «## عنوان» لكل قسم مرقّم وأسطر المتن بعدها. عدّل حقول البريد/واتساب/العنوان متى شئت لتتغير بطاقة التواصل دون لمس الكود.",
            en: "Policy pages format: top fields (lastUpdated, email, whatsapp, address, intro), then a \"## Heading\" line per numbered section with body lines after it. Edit the email/WhatsApp/address fields any time — the contact card updates without touching code.",
          },
        ]}
      />

      <Callout variant="tip" titleAr="نصيحة" titleEn="Pro tip">
        <p>
          {isAr
            ? "استخدم أسماء ملفات ونصوصاً بديلة (alt) باللغة العربية للمحتوى العربي لتحسين SEO."
            : "Use Arabic filenames and alt text for Arabic content to improve SEO."}
        </p>
      </Callout>
    </SectionCard>
  );
}

// ============================================================
// 4. Program Images
// ============================================================

function ProgramImagesSection({ id }: { id: string }) {
  const { locale } = useAdminLanguage();
  const isAr = locale === "ar";
  const s = SECTIONS[4];
  return (
    <SectionCard
      id={id}
      icon={s.icon}
      ar={s.ar}
      en={s.en}
      descAr={s.descAr}
      descEn={s.descEn}
    >
      <p className="text-sm text-ink-soft leading-relaxed">
        {isAr
          ? "ترفع صوراً مخصصة لكل نشاط من أنشطة البرامج الخمسة (الاستجابة الإنسانية، تمكين المرأة، بناء القدرات، التعايش السلمي، ريادة الأعمال). تظهر هذه الصور تلقائياً على صفحات البرامج العامة بجانب وصف النشاط."
          : "Upload custom images for each activity of the 5 programs (Humanitarian Response, Women's Empowerment, Capacity Building, Peaceful Coexistence, Entrepreneurship). These images appear automatically on the public program pages next to each activity description."}
      </p>

      <StepList
        items={[
          {
            ar: "اختر البرنامج من القائمة المنسدلة في الأعلى (يحمل رقم 1 إلى 5).",
            en: "Select a program from the dropdown at the top (numbered 1 to 5).",
          },
          {
            ar: "لكل نشاط بطاقة تعرض صورة افتراضية أو صورتك المرفوعة، مع عنوان ووصف النشاط.",
            en: "Each activity has a card showing a default image or your uploaded image, along with the activity title and description.",
          },
          {
            ar: "اضغط زر الرفع لاختيار صورة من جهازك (حتى 10MB لكل صورة).",
            en: "Click the upload button to pick an image from your device (up to 10MB each).",
          },
          {
            ar: "يُطلب رمز PIN لإتمام الرفع لأغراض أمنية، وتُحفظ الصورة على الخادم فور التأكيد.",
            en: "Your PIN is required to complete the upload for security. The image is saved to the server immediately upon confirmation.",
          },
          {
            ar: "للاستبدال: ارفع صورة جديدة على نفس النشاط فتُستبدل القديمة. للحذف: اضغط أيقونة سلة المهملات على البطاقة ثم أكّد.",
            en: "To replace: upload a new image to the same activity and the old one is replaced. To remove: click the trash icon on the card and confirm.",
          },
        ]}
      />

      <SubHeading ar="كيف تظهر على الموقع العام" en="How they appear on the public site" />
      <BulletList
        items={[
          {
            ar: "تظهر الصورة المرفوعة على صفحة البرنامج العامة بجانب عنوان النشاط ووصفه.",
            en: "The uploaded image appears on the public program page next to the activity title and description.",
          },
          {
            ar: "إذا لم ترفع صورة، يُستخدم رسم أو صورة افتراضية يحملها القالب.",
            en: "If no image is uploaded, a default illustration or image from the template is used.",
          },
          {
            ar: "الصور مشتركة بين النسختين العربية والإنجليزية (لا ترتبط بلغة معينة).",
            en: "Images are shared between the Arabic and English views (they're not language-specific).",
          },
        ]}
      />

      <Callout variant="info" titleAr="إحصائيات التغطية" titleEn="Coverage stats">
        <p>
          {isAr
            ? "تعرض البطاقات العلوية: إجمالي الصور، صور البرنامج الحالي، ونسبة التغطية كنسبة مئوية."
            : "The top stat cards show: total images, current program images, and coverage as a percentage."}
        </p>
      </Callout>

      <Callout variant="tip" titleAr="جودة الصور" titleEn="Image quality">
        <p>
          {isAr
            ? "استخدم صوراً عالية الجودة بعرض 400 بكسل على الأقل لنتائج أفضل. الصور الأفقية (Landscape) تناسب بطاقات الأنشطة أكثر من العمودية. تجنّب الصور ذات الحجم الكبير جداً (>2MB) لإبقاء تحميل الصفحة سريعاً."
            : "Use high-quality images at least 400px wide for best results. Landscape (horizontal) images fit activity cards better than portrait. Avoid very large files (>2MB) to keep page load fast."}
        </p>
      </Callout>
    </SectionCard>
  );
}

// ============================================================
// 4b. Offices & Branches (round 5)
// ============================================================

function OfficesSection({ id }: { id: string }) {
  const { locale } = useAdminLanguage();
  const isAr = locale === "ar";
  const s = SECTIONS[3];
  return (
    <SectionCard
      id={id}
      icon={s.icon}
      ar={s.ar}
      en={s.en}
      descAr={s.descAr}
      descEn={s.descEn}
    >
      <p className="text-sm text-ink-soft leading-relaxed">
        {isAr
          ? "هذه هي المصدر الوحيد لمعلومات المقر الرئيسي والمكاتب الفرعية التي تظهر بجانب نموذج التواصل في الموقع وفي بطاقات قسم «عن المنظمة». أضف مكاتب في ولايات متعددة ودوائر مختلفة — وتظهر التغييرات على الموقع فور الحفظ."
          : "This is the single source of truth for the headquarters and branch offices shown next to the contact form on the site and in the about-section cards. Add offices across multiple states and localities — changes go live on the site the moment you save."}
      </p>

      <StepList
        items={[
          {
            ar: "اضغط «إضافة مكتب» — يُفتح نموذج إنشاء بعمودين (عربي / إنجليزي).",
            en: "Press 'Add Office' — a bilingual (Arabic / English) creation form opens.",
          },
          {
            ar: "اختر «ولاية جاهزة (السودان)» لتعبئة حقلي الولاية تلقائياً (18 ولاية) أو اختر «ولاية مخصصة» واكتبها بنفسك.",
            en: "Pick 'Ready-made state (Sudan)' to auto-fill both state fields (18 states) or choose 'Custom state' and type it yourself.",
          },
          {
            ar: "اكتب الدائرة / المحلية (اختياري) بلغتيها، وتسمية بطاقة مخصصة إن أردت تسمية غير «مكتب فرعي».",
            en: "Type the locality / department (optional) in both languages, plus an optional custom card label if you want something other than 'Branch office'.",
          },
          {
            ar: "فعّل مفتاح «مقر رئيسي» لتعيين هذا المكتب كمقر — يُلغي تعيين المقر الحالي تلقائياً (مقر رئيسي واحد فقط في النظام).",
            en: "Flip the 'Headquarters' switch to promote this office — the current HQ is automatically demoted (exactly one HQ in the system).",
          },
          {
            ar: "اضغط حفظ — يظهر المكتب على الموقع فوراً (بطاقة ذهبية للمقر الرئيسي أولاً ثم المكاتب بترتيب العرض).",
            en: "Press save — the office appears on the site instantly (a gold headquarters card first, then branches in display order).",
          },
        ]}
      />

      <SubHeading
        ar="كيف تظهر على الموقع"
        en="How they appear on the public site"
      />
      <BulletList
        items={[
          {
            ar: "قسم التواصل: عنوان مصغّر «مكاتبنا» مع شريط عدد المكاتب، بطاقة المقر الرئيسي بإطار ذهبي وشارة، ثم بطاقات الفروع، ثم بطاقتا واتساب والبريد (بياناتهما من الإعدادات ← عام).",
            en: "Contact section: an 'Our Offices' mini-header with a count chip, the gold-bordered headquarters card, branch cards, then the WhatsApp + email cards (values from Settings → General).",
          },
          {
            ar: "إذا تجاوز عدد المكاتب 4 تظهر القائمة داخل حاوية تمرير أنيقة كي لا تتمدد الصفحة.",
            en: "With more than 4 offices the list scrolls inside a sleek fixed-height container so the page never stretches.",
          },
          {
            ar: "قسم «عن المنظمة»: بطاقة المقر تعرض المقر الرئيسي، وبطاقة الفرع تلخص الفروع (أول فرعين + عدد البقية).",
            en: "About section: the HQ card shows the headquarters and the branch card summarizes branches (first two + the rest as a count).",
          },
          {
            ar: "العنوان يُعرض بلغة الزائر الحالية (عربي / إنجليزي) — حقل واحد لكل لغة.",
            en: "Addresses render in the visitor's current language (Arabic / English) — one field per language.",
          },
        ]}
      />

      <Callout
        variant="info"
        titleAr="الحذف والاسترجاع — بعداد حقيقي"
        titleEn="Delete & restore — with a live counter"
      >
        <p>
          {isAr
            ? "زر سلة المهملات ينقل المكتب إلى تبويب «المحذوفة» (مع طلب PIN للحماية) ويمكن استرجاعه أو حذفه نهائياً من هناك. حذف المقر الرئيسي يزيل صفته كمقر تلقائياً. الرقم على شارة تبويب «المحذوفة» عدّاد حي حقيقي من قاعدة البيانات: يرتفع مع كل حذف ناعم وينخفض مع كل استرجاع أو حذف نهائي — مرّر المؤشّر فوقه لرؤية تلميح توضيحي."
            : "The trash button moves the office to the 'Deleted' tab (PIN-guarded) where you can restore or permanently delete it. Deleting the headquarters automatically clears its HQ flag. The number on the 'Deleted' tab badge is a REAL live count from the database: it rises with every soft-delete and falls with every restore or purge — hover it for an explanatory tooltip."}
        </p>
      </Callout>

      <Callout
        variant="tip"
        titleAr="مفتاح «النشط»"
        titleEn="The 'Active' switch"
      >
        <p>
          {isAr
            ? "إيقاف مفتاح «نشط» يخفي المكتب من الموقع دون حذفه — مفيد للمكاتب الموسمية أو قيد التأسيس. البطاقات العلوية تُظهر: إجمالي المكاتب، النشطة، والولايات المغطاة."
            : "Turning off 'Active' hides the office from the site without deleting it — handy for seasonal or upcoming offices. The top cards show: total, active, and states covered."}
        </p>
      </Callout>
    </SectionCard>
  );
}

// ============================================================
// 5. Donations
// ============================================================

function DonationsSection({ id }: { id: string }) {
  const { locale } = useAdminLanguage();
  const isAr = locale === "ar";
  const s = SECTIONS[5];
  return (
    <SectionCard
      id={id}
      icon={s.icon}
      ar={s.ar}
      en={s.en}
      descAr={s.descAr}
      descEn={s.descEn}
    >
      <p className="text-sm text-ink-soft leading-relaxed">
        {isAr
          ? "إدارة حسابات التبرع (بنوك، محافظ إلكترونية، بوابات دفع إلكترونية) التي تظهر على الموقع العام."
          : "Manage donation accounts (banks, e-wallets, online payment gateways) shown on the public site."}
      </p>

      <Callout variant="info" titleAr="مزامنة فورية مع الموقع" titleEn="Instant sync with the site">
        <p>
          {isAr
            ? "أي إضافة أو تعديل لحساب بنك أو محفظة (الاسم أو الرقم أو الحذف) يظهر فوراً في صفحة التبرع بالموقع وفي قائمة وسائل التبرع داخل نموذج «إرسال إثبات التبرع» — عند أول زيارة تالية مباشرة دون أي انتظار: تعديلاتك تُبطل ذاكرة الخادم المؤقتة لحظياً."
            : "Any bank or wallet you add or edit (name, number, or deletion) appears on the public donate page and inside the 'Send donation proof' method list on the very next visit — zero waiting: your edits evict the server cache instantly."}
        </p>
      </Callout>

      <SubHeading ar="أنواع الحسابات" en="Account Types" />
      <FeatureGrid
        items={[
          {
            icon: Wallet,
            ar: "بنك",
            en: "Bank",
            descAr: "اسم البنك، رقم الحساب، IBAN.",
            descEn: "Bank name, account number, IBAN.",
          },
          {
            icon: Smartphone,
            ar: "محفظة إلكترونية",
            en: "E-Wallet",
            descAr: "اسم المحفظة ورقم الهاتف.",
            descEn: "Wallet name and phone number.",
          },
          {
            icon: Globe,
            ar: "بوابة إلكترونية",
            en: "Online Gateway",
            descAr: "PayPal / Stripe مع روابط.",
            descEn: "PayPal / Stripe with links.",
          },
        ]}
      />

      <SubHeading ar="الأسماء ثنائية اللغة" en="Bilingual Names" />
      <p className="text-sm text-ink-soft leading-relaxed">
        {isAr
          ? "كل حقل اسم قابل للعرض على الموقع العام له نسختان: عربية وإنجليزية، حتى يرى الزائر الاسم باللغة التي اختارها."
          : "Every displayable name field has both Arabic and English versions so visitors see the name in the language they chose."}
      </p>
      <BulletList
        items={[
          {
            ar: "اسم البنك: حقلان منفصلان — bankName (عربي) و bankNameEn (إنجليزي).",
            en: "Bank name: two separate fields — bankName (Arabic) and bankNameEn (English).",
          },
          {
            ar: "اسم المحفظة الإلكترونية: walletName (عربي) و walletNameEn (إنجليزي).",
            en: "E-wallet name: walletName (Arabic) and walletNameEn (English).",
          },
          {
            ar: "اسم صاحب الحساب: accountName (عربي) و accountNameEn (إنجليزي).",
            en: "Account holder name: accountName (Arabic) and accountNameEn (English).",
          },
          {
            ar: "الحقول الإنجليزية اختيارية لكن يُنصح بتعبئتها لتحسين تجربة زوار النسخة الإنجليزية.",
            en: "English fields are optional but recommended for a better experience for English-site visitors.",
          },
          {
            ar: "إذا تُرك الحقل الإنجليزي فارغاً، يُعرض الاسم العربي في النسختين كحل احتياطي.",
            en: "If the English field is left empty, the Arabic name is shown in both views as a fallback.",
          },
          {
            ar: "يمكن تفعيل/إخفاء أي حساب فوراً دون حذفه — الحسابات المخفية تظهر للإدارة باهتة.",
            en: "Any account can be toggled active/inactive instantly without deleting — hidden accounts appear dimmed to admins.",
          },
        ]}
      />

      <Callout variant="tip" titleAr="نصيحة" titleEn="Pro tip">
        <p>
          {isAr
            ? "املأ الاسمين معاً عند إنشاء الحساب — تأجيل الملء إلى وقت لاحق يجعل النسخة الإنجليزية تعرض الاسم بالعربية فقط للزوار الأجانب."
            : "Fill both names when creating the account — leaving the English field for later results in English visitors seeing Arabic-only text."}
        </p>
      </Callout>

      <Callout variant="warning" titleAr="تنبيه" titleEn="Warning">
        <p>
          {isAr
            ? "لا تعرض أبداً أرقام حسابات سرية أو بيانات اعتماد البوابات الإلكترونية (API keys) في الواجهة العامة."
            : "Never expose secret account numbers or gateway API credentials in the public UI."}
        </p>
      </Callout>
    </SectionCard>
  );
}

// ============================================================
// 6. Donation Proofs (إثباتات التبرع)
// ============================================================

function ProofsSection({ id }: { id: string }) {
  const { locale } = useAdminLanguage();
  const isAr = locale === "ar";
  const s = SECTIONS[6];
  return (
    <SectionCard
      id={id}
      icon={s.icon}
      ar={s.ar}
      en={s.en}
      descAr={s.descAr}
      descEn={s.descEn}
    >
      <p className="text-sm text-ink-soft leading-relaxed">
        {isAr
          ? "هذه الصفحة هي صندوق إثباتات المتبرعين — تستقبل مباشرة كل نموذج «إرسال إثبات التبرع» الذي يرسله المتبرعون من صفحة التبرع في الموقع العام (/donate) بعد تحويلهم عبر البنك أو المحفظة أو الدفع الإلكتروني. صفحة كاملة متصلة بالموقع مع دورة مراجعة احترافية."
          : "This page is the donor-proofs inbox — it receives every 'Send donation proof' form submitted by donors from the public donate page (/donate) after they transfer via bank, wallet, or online payment. A full page connected to the site with a professional review workflow."}
      </p>

      <SubHeading ar="ماذا يستقبل الصندوق؟" en="What lands in the inbox?" />
      <FeatureGrid
        items={[
          {
            icon: FileCheck2,
            ar: "بيانات المتبرع",
            en: "Donor details",
            descAr: "الاسم ورقم الهاتف — بضغطة واحدة يمكنك نسخ الرقم أو الرد عبر واتساب.",
            descEn: "Name and phone — one click copies the number or replies via WhatsApp.",
          },
          {
            icon: Wallet,
            ar: "تفاصيل التحويل",
            en: "Transfer details",
            descAr: "وسيلة التبرع، المبلغ مع رمز العملة الدولي (مثال: 9000 SDG)، ورقم العملية كما كتبها المتبرع.",
            descEn: "Method, amount with its international currency code (e.g. 9000 SDG), and reference exactly as the donor wrote them.",
          },
          {
            icon: ImageIcon,
            ar: "صورة الإثبات",
            en: "Receipt screenshot",
            descAr: "لقطة شاشة التحويل (اختيارية) — تُفتح في عارض مكبّر وتُنزّل بضغطة.",
            descEn: "Optional transfer screenshot — opens in a large viewer, one-click download.",
          },
          {
            icon: StickyNote,
            ar: "ملاحظة المتبرع",
            en: "Donor note",
            descAr: "أي رسالة أرفقها المتبرع مع إثباته.",
            descEn: "Any message the donor attached to the proof.",
          },
        ]}
      />

      <SubHeading ar="رموز العملات (ISO) في نموذج الموقع" en="ISO currency codes on the site form" />
      <p className="text-sm text-ink-soft leading-relaxed">
        {isAr
          ? "حقل المبلغ في نموذج «إرسال إثبات التبرع» بصفحة التبرع جزء من مجموعة إدخال موحّدة: حقل المبلغ العريض + مقطع عملة مدمج (علم + رمز). القائمة تعرض 70 عملة بـ ISO 4217 — الرموز فقط — مقسّمة إلى مجموعات قارية (السودان، أفريقيا، الخليج، الشرق الأوسط، أوروبا، آسيا، الأمريكتين، عملات دولية) ومرتّبة أبجدياً داخل كل مجموعة بحسب لغة الزائر، مع مربع بحث فوري يفهم العربية والإنجليزية (اكتب «دولار» أو dollar). تغطي القائمة: السودان وجيرانه وكل عملات أفريقيا الرئيسية، الخليج بأكمله، الشرق الأوسط، أوروبا، آسيا، الأمريكتين، وأهم عملات الاحتياط والشتات (USD، EUR، GBP، CHF، CNY، JPY…)."
          : "The amount field in the 'Send donation proof' form is a joined control group: the wide amount input + an attached compact currency segment (flag + code). The list shows 70 ISO 4217 currencies — codes only — organized into continent groups (Sudan, Africa, Gulf, Middle East, Europe, Asia, Americas, International) alphabetized within each group by the visitor's language, with an instant search box that understands Arabic and English (type 'دولار' or 'dollar'). Coverage: Sudan + neighbours + all major African currencies, the whole Gulf, the Middle East, Europe, Asia, the Americas, and the major reserve/diaspora currencies (USD, EUR, GBP, CHF, CNY, JPY…)."}
      </p>
      <BulletList
        items={[
          {
            ar: "المبلغ المُحوّل إجباري الآن: لا يمكن إرسال الإثبات دون المبلغ — تحقق فوري في المتصفح + تحقق صارم في الخادم (مع العملة).",
            en: "The transferred amount is now MANDATORY: the proof can't be submitted without it — instant browser validation + strict server-side validation (together with the currency).",
          },
          {
            ar: "مقطع العملة المدمج يُظهر الرمز المختار (مثل SDG) بجوار المبلغ مباشرة مع تلميح حيّ باسم العملة بلغة الزائر — المنتقي مدمج بحقل المبلغ بحيث يبدو كجزء من حقل واحد فخم.",
            en: "The attached currency segment shows the selected code (e.g. SDG) right beside the amount with a live localized name hint — the picker is fused into the amount field so it reads as part of one Premium control.",
          },
          {
            ar: "حقل الهاتف مجموعة موحّدة كذلك: مقطع مفتاح الدولة المدمج (علم + مفتاح، 79 دولة) + حقل الرقم العريض. منتقي الدول مقسّم إلى مجموعات قارية حقيقية (السودان، أفريقيا، الخليج، الشرق الأوسط، أوروبا، آسيا، أوقيانوسيا، الأمريكتين) ومرتّب أبجدياً داخل كل مجموعة بحسب لغة الزائر — أستراليا ضمن أوقيانوسيا لا الأمريكتين — والرقم يُرسل بصيغة دولية كاملة جاهزة للاتصال والواتساب.",
            en: "The phone field is a joined group too: an attached country-code segment (flag + dial, 79 countries) + the wide number input. The country picker is grouped into REAL continents (Sudan, Africa, Gulf, Middle East, Europe, Asia, Oceania, Americas) alphabetized within each group by the visitor's language — Australia sits in Oceania, not the Americas — and the number is submitted as a full international format, ready to call or WhatsApp.",
          },
          {
            ar: "بعد الإرسال يستقبل المتبرع إيصال تأكيد فاخر داخل النافذة: ختم نجاح متحرك، ملخّص كامل بالإثبات، وخط زمني «ماذا يحدث الآن؟» بثلاث مراحل توضّح رحلة إثباته حتى التأكيد عبر الهاتف.",
            en: "After submission the donor receives a premium in-dialog confirmation receipt: an animated success seal, a full proof summary, and a 'what happens next?' 3-step timeline that explains the proof's journey until phone confirmation.",
          },
          {
            ar: "المنتقيات تعمل بالكامل بلوحة المفاتيح (الأسهم / Enter / Esc) ومتوافقة مع قارئات الشاشة.",
            en: "The pickers are fully keyboard-operable (arrows / Enter / Esc) and screen-reader friendly.",
          },
          {
            ar: "هنا في لوحة التحكم يُعرض المبلغ مع رمزه في البطاقات، نافذة التفاصيل، شريط لوحة القيادة، الإشعارات، وتصدير CSV.",
            en: "Here in the panel, amounts show with their code on the cards, the detail dialog, the dashboard strip, notifications, and the CSV export.",
          },
          {
            ar: "القائمة مقيّدة بخدمة تحقق مشتركة بين الموقع والخادم — لا يمكن إرسال عملة خارج القائمة.",
            en: "The list is enforced by a shared client+server whitelist — no currency outside the list can be submitted.",
          },
        ]}
      />

      <SubHeading ar="دورة المراجعة" en="Review workflow" />
      <StepList
        items={[
          {
            ar: "جديد (PENDING): يصل الإثبات فور إرساله من الموقع — يظهر بشارة ذهبية ويُبثّ إشعار «إثبات تبرع جديد» لكل المسؤولين النشطين.",
            en: "New (PENDING): the proof arrives the moment it is submitted — gold badge, and a 'New donation proof' notification is broadcast to every active admin.",
          },
          {
            ar: "قيد المراجعة (REVIEWED): تنتقل الحالة تلقائياً بمجرد فتحك للإثبات — أو اضغط «وضع قيد المراجعة» يدوياً.",
            en: "In review (REVIEWED): moves automatically the moment you open the proof — or press 'Mark in review' manually.",
          },
          {
            ar: "مؤكد (CONFIRMED): بعد التحقق من وصول المبلغ، اضغط «تأكيد الإثبات» (✓ أخضر) — يُسجّل قرارك واسمك وتاريخ المراجعة في سجل النشاط.",
            en: "Confirmed (CONFIRMED): after verifying the funds arrived, press 'Confirm proof' (green ✓) — your decision, name, and review time are recorded in the activity log.",
          },
          {
            ar: "مرفوض (REJECTED): إذا لم يصح الإثبات، اضغط «رفض الإثبات» — ويمكنك التراجع وإرجاعه للانتظار لاحقاً.",
            en: "Rejected (REJECTED): if the proof is invalid, press 'Reject proof' — you can undo and return it to pending later.",
          },
          {
            ar: "ملغي (CANCELLED): للإثباتات الملغاة (مكررة أو تجريبية أو وهمية) اضغط «إلغاء الإثبات» — حالة نهائية: يختفي كل شيء عدا زر الحذف، ولا يمكن إرجاعها للانتظار.",
            en: "Cancelled (CANCELLED): for voided proofs (duplicate / test / spoofed) press 'Cancel proof' — a terminal state: everything except Delete disappears, and it can NOT be returned to pending.",
          },
        ]}
      />

      <SubHeading ar="أزرار ذكية حسب الحالة" en="Status-scoped action buttons" />
      <BulletList
        items={[
          {
            ar: "قبل القرار (جديد / قيد المراجعة): تظهر كل الأزرار — تأكيد ✓، رفض ✕، إلغاء ⊘، واتساب، عرض، وحذف.",
            en: "Before a decision (new / in review): all buttons show — confirm ✓, reject ✕, cancel ⊘, WhatsApp, view, and delete.",
          },
          {
            ar: "بعد التأكيد أو الرفض: تختفي باقي الأزرار ويبقى «إرجاع للانتظار» + «الحذف» فقط.",
            en: "After confirm or reject: the other buttons hide — only 'Back to pending' + 'Delete' remain.",
          },
          {
            ar: "بعد الإلغاء: يبقى «الحذف» فقط — لا رجعة بعده.",
            en: "After cancel: only 'Delete' remains — no way back afterwards.",
          },
        ]}
      />

      <SubHeading ar="أدوات الصفحة" en="Page tools" />
      <BulletList
        items={[
          {
            ar: "بطاقات إحصائية موحّدة أعلى الصفحة (5): الإجمالي، الجديد، المؤكد، المرفوض، الملغي — بتصميم Premium واحد في كل صفحات اللوحة والموقع، مع عدّ رقمي متحرك عند التحديث.",
            en: "Unified Premium stat cards on top (5): total, new, confirmed, rejected, cancelled — one design across every panel page AND the public site, with an animated number count on refresh.",
          },
          {
            ar: "بطاقات الإثباتات مضغوطة وأنيقة: ثلاث بطاقات في الصف على الشاشات الكبيرة مع صورة مصغّرة أنحف — رؤية إثباتات أكثر في الشاشة دون فقدان الفخامة.",
            en: "Compact elegant proof cards: three per row on wide screens with a slimmer thumbnail — more proofs on screen without losing the premium feel.",
          },
          {
            ar: "تبويبات الحالة مع عدّادات مباشرة: الكل / جديد / قيد المراجعة / مؤكد / مرفوض / ملغي.",
            en: "Status tabs with live counters: All / New / In review / Confirmed / Rejected / Cancelled.",
          },
          {
            ar: "بحث فوري بالاسم أو الهاتف أو الوسيلة أو رقم العملية.",
            en: "Instant search by name, phone, method, or reference number.",
          },
          {
            ar: "ملاحظة إدارة داخلية لكل إثبات (لا تظهر للمتبرع) — مثال: «تم التحقق مع البنك بتاريخ ...».",
            en: "Internal admin note per proof (never shown to the donor) — e.g. 'verified with the bank on …'.",
          },
          {
            ar: "تصدير CSV يتبع الفلاتر المطبقة (بترميز آمن ضد حقن المعادلات في Excel).",
            en: "CSV export that respects the active filters (with Excel formula-injection safe encoding).",
          },
          {
            ar: "الرد عبر واتساب برسالة جاهزة تشكر المتبرع وتخبره أن إثباته تحت المراجعة.",
            en: "WhatsApp reply with a ready message thanking the donor and telling them the proof is under review.",
          },
          {
            ar: "لوحة القيادة تعرض شريط «آخر إثباتات التبرع» وبطاقة إحصائية متصلة بهذه الصفحة.",
            en: "The dashboard shows a 'Recent donation proofs' strip plus a stat card linked to this page.",
          },
        ]}
      />

      <SubHeading ar="حذف الإثبات" en="Deleting a proof" />
      <p className="text-sm text-ink-soft leading-relaxed">
        {isAr
          ? "الحذف نهائي ويشمل صورة الإثبات نهائياً — لأن الإثباتات تحمل بيانات شخصية للمتبرعين. لهذا محمي برمز PIN: سيُطلب منك إدخال الرمز ثم تأكيد الحذف من نافذة تحذير حمراء."
          : "Deletion is permanent and includes the receipt image — proofs carry donors' personal data. That's why it is PIN-guarded: you'll be asked for your PIN, then confirm from a red warning dialog."}
      </p>

      <Callout variant="tip" titleAr="نصيحة عملية" titleEn="Pro tip">
        <p>
          {isAr
            ? "افتح الإثبات لمراجعة الصورة ثم اكتب ملاحظة قصيرة (مثل: «المبلغ ظهر في كشف الحساب بتاريخ 2026-09-02») قبل التأكيد — الملاحظة تبقى مرجعاً للمراجعة المالية اللاحقة."
            : "Open the proof to review the screenshot, then write a short note (e.g. 'amount appeared in the statement on 2026-09-02') before confirming — the note stays as a reference for later financial review."}
        </p>
      </Callout>

      <Callout variant="info" titleAr="موثوقية الإجراءات" titleEn="Action reliability">
        <p>
          {isAr
            ? "كل أزرار هذه الصفحة (تأكيد / رفض / إرجاع للانتظار / ملاحظة / حذف) محمية بطبقة «لا تجمّد أبداً»: كل طلب له مهلة زمنية محددة، وأي فشل أو انقطاع اتصال يظهر كرسالة خطأ واضحة مع عودة الأزرار لحالتها فوراً — لن تتعطل الصفحة مهما حدث."
            : "Every button on this page (confirm / reject / return to waiting / note / delete) is protected by a 'never-freeze' layer: each request has a hard timeout, and any failure or dropped connection surfaces as a clear error message with the buttons instantly restored — the page can never get stuck."}
        </p>
      </Callout>

      <Callout variant="info" titleAr="معلومة" titleEn="Good to know">
        <p>
          {isAr
            ? "إثباتات التبرع القديمة التي كانت تصل سابقاً ضمن «رسائل التواصل» نُقلت تلقائياً إلى هذه الصفحة، والأصل مؤرشف في صندوق التواصل للمراجعة."
            : "Legacy proofs that previously arrived inside 'Contact Messages' were migrated automatically to this page; the originals stay archived in the contact inbox for audit."}
        </p>
      </Callout>
    </SectionCard>
  );
}

// ============================================================
// 7. Admins
// ============================================================

function AdminsSection({ id }: { id: string }) {
  const { locale } = useAdminLanguage();
  const isAr = locale === "ar";
  const s = SECTIONS[7];
  return (
    <SectionCard
      id={id}
      icon={s.icon}
      ar={s.ar}
      en={s.en}
      descAr={s.descAr}
      descEn={s.descEn}
    >
      <p className="text-sm text-ink-soft leading-relaxed">
        {isAr
          ? "إدارة حسابات المسؤولين، أدوارهم، صورهم الشخصية، وبياناتهم الشخصية. الوصول يتطلب صلاحيات إدارة المسؤولين."
          : "Manage admin accounts, their roles, profile photos, and personal info. Access requires admin-management permissions."}
      </p>

      <SubHeading ar="إنشاء مسؤول جديد" en="Creating a New Admin" />
      <StepList
        items={[
          {
            ar: "اضغط «إضافة مسؤول» واملأ: الاسم (عربي + إنجليزي)، البريد، اسم المستخدم، كلمة المرور.",
            en: "Click 'Add Admin' and fill: name (Arabic + English), email, username, password.",
          },
          {
            ar: "المسمى الوظيفي: اختر مسمًى جاهزاً من القائمة المنسدلة (يُعبّأ بالعربية والإنجليزية تلقائياً — مثل: المدير التنفيذي / Executive Director) أو اختر «مسمى مخصص» واكتب المسؤول بنفسه في تبويبي العربية والإنجليزية. العنوان الإنجليزي مطلوب دائماً.",
            en: "Job title: pick a ready-made title from the dropdown (it fills Arabic AND English automatically — e.g. Executive Director) or choose 'Custom title' and write it yourself in the Arabic and English tabs. The English title is always required.",
          },
          {
            ar: "عنوان السكن: اختر ولاية سودانية جاهزة من القائمة المنسدلة «عنوان سكن جاهز (ولايات السودان)» (يُعبّأ العنوان بالعربية والإنجليزية تلقائياً — مثل: ولاية الخرطوم / Khartoum State) أو اختر «عنوان مخصص» واكتبه بنفسك في تبويبي العربية والإنجليزية. الحقل اختياري، ويمكن إضافة الحي أو المدينة بعد الولاية.",
            en: "Residence address: pick a ready-made Sudan state from the 'Ready-made residence address' dropdown (it fills Arabic AND English automatically — e.g. Khartoum State) or choose 'Custom address' and write it yourself in the Arabic and English tabs. The field is optional, and you can append the district or city after the state.",
          },
          {
            ar: "أضف الجنس، الهاتف، والصورة الشخصية.",
            en: "Add gender, phone, and profile photo.",
          },
          {
            ar: "خصص الأدوار (Roles) لمنح الصلاحيات — راجع قسم الأدوار.",
            en: "Assign roles to grant permissions — see Roles section.",
          },
          {
            ar: "احفظ، ثم سلّم بيانات الدخول للمسؤول ليتسنى له تسجيل الدخول.",
            en: "Save, then hand the login credentials to the admin so they can sign in.",
          },
        ]}
      />

      <Callout variant="tip" titleAr="المسمى الوظيفي حسب لغة الزائر" titleEn="Job title follows the visitor's language">
        <p>
          {isAr
            ? "يُعرض مسمى المسؤول الوظيفي في قائمة المسؤولين وبطاقات مؤلفي المدونة حسب لغة الواجهة الحالية (العربية أو الإنجليزية)، مع الرجوع إلى اللغة الأخرى تلقائياً إن كان الحقل فارغاً في السجلات القديمة."
            : "An official's job title is shown in the officials list and the blog author cards according to the current UI language (Arabic or English), automatically falling back to the other language for legacy records."}
        </p>
      </Callout>

      <Callout variant="tip" titleAr="عنوان السكن حسب لغة الزائر" titleEn="Residence address follows the visitor's language">
        <p>
          {isAr
            ? "يُعرض عنوان السكن في بطاقة «المعلومات الشخصية» داخل ملف المسؤول حسب لغة الواجهة الحالية — العربية للواجهة العربية والإنجليزية للواجهة الإنجليزية، مع الرجوع تلقائياً إلى اللغة الأخرى للسجلات القديمة. الحقل اختياري تماماً، وتركه فارغاً يخفيه."
            : "The residence address in the 'Personal Information' card of an official's profile follows the current UI language — Arabic in the Arabic UI and English in the English UI, automatically falling back to the other language for legacy records. The field is fully optional; leaving it empty hides it."}
        </p>
      </Callout>

      <SubHeading ar="التعديل والصلاحيات" en="Editing & Permissions" />
      <BulletList
        items={[
          {
            ar: "اضغط بطاقة مسؤول لفتح تفاصيله الكاملة، التعديل، أو إدارة أدواره.",
            en: "Click an admin card to view full details, edit, or manage their roles.",
          },
          {
            ar: "الملف الشخصي (البروفايل) الاحترافي: بيانات التواصل (اسم المستخدم، الهاتف، البريد) ثنائية اللغة مع محاذاة تامة — التسمية تظهر بالعربية والإنجليزية معاً، والهاتف يظهر بأرقام عربية (٠-٩) في الواجهة العربية وإنجليزية (0-9) في الإنجليزية، مع زر نسخ فوري لكل قيمة.",
            en: "The premium profile shows contact data (username, phone, email) bilingually with perfect alignment — labels appear in both Arabic and English, phone numbers use Arabic-Indic digits (٠-٩) in the Arabic UI and Latin (0-9) in English, with an instant copy button on each row.",
          },
          {
            ar: "قسم «الأدوار والصلاحيات» في البروفايل يعرض الأدوار المسندة فعلياً والصلاحيات الفعّالة مجمّعة حسب الوحدة بأسماء مترجمة مع عدّاد دقيق (مثل: ٤٠ صلاحية).",
            en: "The 'Roles & Permissions' block in the profile shows the actually assigned roles plus effective permissions grouped by module with translated names and a precise counter (e.g. 40 permissions).",
          },
          {
            ar: "تغيير اسم المستخدم يتطلب PIN. يجب أن يكون فريداً (3 أحرف على الأقل) ويمكن للمسؤول تسجيل الدخول بالاسم الجديد فوراً.",
            en: "Username change requires PIN. Must be unique (3+ chars) and the admin can log in with the new username immediately.",
          },
          {
            ar: "الصورة الشخصية تُرفع مباشرة. عند التحديث، تُحذف الصورة القديمة تلقائياً من الخادم لتوفير المساحة.",
            en: "Profile photo is uploaded directly. When updating, the old photo is automatically deleted from the server to save storage.",
          },
          {
            ar: "تُعرض أدوار المسؤول (system_admin, editor, ...) بلغة الواجهة الحالية للزائر من حقل الاسم ثنائي اللغة.",
            en: "Admin roles (system_admin, editor, ...) are displayed in the current UI language via the role's bilingual name field.",
          },
          {
            ar: "يمكن تعطيل مسؤول مؤقتاً (إلغاء تفعيل) دون حذفه.",
            en: "An admin can be temporarily disabled (deactivated) without deletion.",
          },
          {
            ar: "الحذف يُرسل المسؤول إلى سلة المحذوفات (حذف ناعم).",
            en: "Deletion sends the admin to the trash (soft-delete).",
          },
        ]}
      />

      <Callout variant="tip" titleAr="تغيير اسم المستخدم بأمان" titleEn="Safe username change">
        <p>
          {isAr
            ? "عند تغيير اسم المستخدم لمسؤول، اطلب منه تسجيل الخروج وتسجيل الدخول بالاسم الجديد فوراً. الجلسات القديمة تبقى صالحة حتى تنتهي صلاحيتها، لكن الدخول الجديد سيستخدم الاسم الجديد فقط."
            : "When changing an admin's username, ask them to log out and sign in with the new username immediately. Old sessions remain valid until expiry, but new logins will use only the new username."}
        </p>
      </Callout>

      <Callout variant="warning" titleAr="حماية المدير العام" titleEn="Protect the system admin">
        <p>
          {isAr
            ? "لا يمكن حذف آخر مدير نظام نشط. تأكد دائماً من وجود مدير نظام واحد على الأقل."
            : "The last active system admin cannot be deleted. Always keep at least one system admin."}
        </p>
      </Callout>
    </SectionCard>
  );
}

// ============================================================
// 7. Roles & Permissions
// ============================================================

function RolesSection({ id }: { id: string }) {
  const { locale } = useAdminLanguage();
  const isAr = locale === "ar";
  const s = SECTIONS[8];
  return (
    <SectionCard
      id={id}
      icon={s.icon}
      ar={s.ar}
      en={s.en}
      descAr={s.descAr}
      descEn={s.descEn}
    >
      <p className="text-sm text-ink-soft leading-relaxed">
        {isAr
          ? "نظام RBAC (التحكم بالوصول قائم على الدور) يحدد ما يمكن لمسؤول القيام به. الصلاحيات تأخذ شكل module.action مثل media.create."
          : "The RBAC (Role-Based Access Control) system defines what an admin can do. Permissions follow the module.action pattern like media.create."}
      </p>

      <SubHeading ar="كيف يعمل RBAC" en="How RBAC works" />
      <StepList
        items={[
          {
            ar: "كل مسؤول يُعيَّن له دور أو أكثر (مثل: مدير نظام، مدير تنفيذي، محرر).",
            en: "Each admin is assigned one or more roles (e.g. system admin, executive director, editor).",
          },
          {
            ar: "كل دور يحتوي مجموعة من الصلاحيات (مثل: media.read, blog.create, settings.update).",
            en: "Each role contains a set of permissions (e.g. media.read, blog.create, settings.update).",
          },
          {
            ar: "الصلاحيات الفعّالة للمسؤول = اتحاد صلاحيات كل أدواره النشطة.",
            en: "Effective permissions = union of all active role permissions.",
          },
          {
            ar: "تُطبّق الفحوصات على API server-side، والشريط الجانبي يخفي العناصر غير المسموح بها.",
            en: "Checks are enforced server-side on the API, and the sidebar hides disallowed items.",
          },
        ]}
      />

      <SubHeading ar="إنشاء دور مخصص" en="Creating a Custom Role" />
      <StepList
        items={[
          {
            ar: "اذهب إلى «الأدوار والصلاحيات» واضغط «إضافة دور».",
            en: "Go to 'Roles & Permissions' and click 'Add Role'.",
          },
          {
            ar: "أدخل الاسم (عربي + إنجليزي) والوصف.",
            en: "Enter name (Arabic + English) and description.",
          },
          {
            ar: "فعّل الصلاحيات المطلوبة لكل وحدة (وسائط، مدونة، تبرعات، إلخ).",
            en: "Enable the desired permissions per module (media, blog, donations, etc.).",
          },
          {
            ar: "احفظ. الدور يصبح متاحاً للتخصيص لأي مسؤول.",
            en: "Save. The role becomes available to assign to any admin.",
          },
        ]}
      />

      <Callout variant="info" titleAr="الأدوار الافتراضية" titleEn="Default roles">
        <BulletList
          items={[
            {
              ar: "system_admin — مدير النظام، وصول كامل.",
              en: "system_admin — full access.",
            },
            {
              ar: "executive_director — المدير التنفيذي.",
              en: "executive_director — executive.",
            },
            {
              ar: "admin / media_director / communications_officer / accountant — أدوار تخصصية.",
              en: "admin / media_director / communications_officer / accountant — specialist roles.",
            },
          ]}
        />
      </Callout>

      <Callout variant="warning" titleAr="منع تصعيد الامتيازات" titleEn="Privilege escalation prevention">
        <p>
          {isAr
            ? "فقط مدير نظام حالي يمكنه منح دور system_admin لمسؤول آخر. الأدوار النظامية لا يمكن حذفها."
            : "Only a current system admin can grant the system_admin role to another admin. System roles cannot be deleted."}
        </p>
      </Callout>
    </SectionCard>
  );
}

// ============================================================
// 8. Newsletter
// ============================================================

function NewsletterSection({ id }: { id: string }) {
  const { locale } = useAdminLanguage();
  const isAr = locale === "ar";
  const s = SECTIONS[9];
  return (
    <SectionCard
      id={id}
      icon={s.icon}
      ar={s.ar}
      en={s.en}
      descAr={s.descAr}
      descEn={s.descEn}
    >
      <SubHeading ar="المشتركون" en="Subscribers" />
      <BulletList
        items={[
          {
            ar: "كل زائر يشترك في النشرة عبر نموذج الاشتراك على الموقع.",
            en: "Visitors subscribe via the subscription form on the public site.",
          },
          {
            ar: "يمكنك عرض، بحث، حذف أي مشترك.",
            en: "You can view, search, or delete any subscriber.",
          },
          {
            ar: "الحذف دائم (لا يذهب للسلة).",
            en: "Deletion is permanent (no trash).",
          },
        ]}
      />

      <SubHeading ar="إرسال نشرة" en="Sending a Newsletter" />
      <StepList
        items={[
          {
            ar: "اضغط «إرسال رسالة» واملأ العنوان والمحتوى (يدعم HTML).",
            en: "Click 'Send Message' and fill the subject + content (HTML supported).",
          },
          {
            ar: "اختر المستلمين: جميع المشتركين أو النشطين فقط.",
            en: "Choose recipients: all subscribers or active subscribers only.",
          },
          {
            ar: "اضغط إرسال. تُسجّل النشرة في «الرسائل المرسلة» مع عدد المستلمين.",
            en: "Click send. The newsletter is recorded in 'Sent Messages' with the recipient count.",
          },
          {
            ar: "تظهر الإشعارات بالعدد المُرسل في لوحة القيادة.",
            en: "A notification with the sent count appears on the dashboard.",
          },
        ]}
      />

      <Callout variant="tip" titleAr="نصيحة" titleEn="Pro tip">
        <p>
          {isAr
            ? "راجع عنوان النشرة ومحتواها جيداً قبل الإرسال — لا يمكن التراجع بعد الإرسال، وعدد مرات الإرسال محدود (5 مرات في الساعة)."
            : "Review the newsletter subject and content carefully before sending — sends cannot be undone and are rate-limited (5 per hour)."}
        </p>
      </Callout>
    </SectionCard>
  );
}

// ============================================================
// 9. Contact Messages
// ============================================================

function ContactSection({ id }: { id: string }) {
  const { locale } = useAdminLanguage();
  const isAr = locale === "ar";
  const s = SECTIONS[10];
  return (
    <SectionCard
      id={id}
      icon={s.icon}
      ar={s.ar}
      en={s.en}
      descAr={s.descAr}
      descEn={s.descEn}
    >
      <p className="text-sm text-ink-soft leading-relaxed">
        {isAr
          ? "تصل رسائل الزوار من نموذج «تواصل معنا» على الموقع. يمكنك قراءتها، الرد، أو أرشفتها."
          : "Visitor messages arrive from the 'Contact Us' form on the public site. You can read, reply, or archive them."}
      </p>

      <SubHeading ar="الإجراءات المتاحة" en="Available actions" />
      <BulletList
        items={[
          {
            ar: "اضغط رسالة لقراءتها كاملة (تُعلّم كمقروءة تلقائياً).",
            en: "Click a message to read it in full (auto-marked as read).",
          },
          {
            ar: "اضغط «رد» للرد عبر البريد الإلكتروني (يفتح عميل البريد جاهزاً) أو عبر واتساب.",
            en: "Click 'Reply' to respond by email (opens your mail client prefilled) or via WhatsApp.",
          },
          {
            ar: "تصدير الرسائل إلى CSV متاح من زر التصدير.",
            en: "Export messages to CSV via the export button.",
          },
          {
            ar: "الحذف دائم (لا يذهب للسلة).",
            en: "Deletion is permanent (no trash).",
          },
        ]}
      />

      <Callout variant="tip" titleAr="تصفية سريعة" titleEn="Quick filtering">
        <p>
          {isAr
            ? "استخدم فلتر «غير مقروء» لرؤية الرسائل الجديدة فقط، أو ابحث بالاسم/الموضوع/البريد."
            : "Use the 'unread' filter to see only new messages, or search by name/subject/email."}
        </p>
      </Callout>
    </SectionCard>
  );
}

// ============================================================
// 10. Notifications
// ============================================================

function NotificationsSection({ id }: { id: string }) {
  const s = SECTIONS[11];
  return (
    <SectionCard
      id={id}
      icon={s.icon}
      ar={s.ar}
      en={s.en}
      descAr={s.descAr}
      descEn={s.descEn}
    >
      <SubHeading ar="عرض الإشعارات" en="Viewing Notifications" />
      <BulletList
        items={[
          {
            ar: "تعرض الإشعارات في الشريط العلوي (الجرس) وصفحة الإشعارات الكاملة.",
            en: "Notifications appear in the top bar (bell) and on the full notifications page.",
          },
          {
            ar: "اضغط «تعليم الكل كمقروء» لمسح العداد.",
            en: "Click 'Mark all as read' to clear the counter.",
          },
          {
            ar: "تُولّد الإشعارات تلقائياً من الأحداث: تسجيل دخول، رسالة جديدة، مشترك جديد، نشرة مرسلة.",
            en: "Notifications are auto-generated from events: login, new message, new subscriber, newsletter sent.",
          },
        ]}
      />

      <SubHeading ar="إنشاء إشعار نظام" en="Creating a System Notification" />
      <StepList
        items={[
          {
            ar: "اضغط «إنشاء إشعار» في أعلى الصفحة.",
            en: "Click 'Create notification' at the top of the page.",
          },
          {
            ar: "اختر النوع (info / success / warning / error).",
            en: "Choose the type (info / success / warning / error).",
          },
          {
            ar: "أدخل العنوان والرسالة (ورابط اختياري).",
            en: "Enter the title and message (and an optional link).",
          },
          {
            ar: "اختر المستلم: مسؤول محدد أو بث عام لجميع المسؤولين.",
            en: "Choose recipient: a specific admin or broadcast to all admins.",
          },
        ]}
      />

      <Callout variant="info" titleAr="أنواع الإشعارات" titleEn="Notification types">
        <BulletList
          items={[
            { ar: "info — معلومات عامة.", en: "info — general information." },
            { ar: "success — نجاح إجراء.", en: "success — action succeeded." },
            { ar: "warning — تنبيه مهم.", en: "warning — important alert." },
            { ar: "error — خطأ يحتاج انتباه.", en: "error — error needing attention." },
          ]}
        />
      </Callout>
    </SectionCard>
  );
}

// ============================================================
// 11. Activity Log
// ============================================================

function ActivitySection({ id }: { id: string }) {
  const { locale } = useAdminLanguage();
  const isAr = locale === "ar";
  const s = SECTIONS[12];
  return (
    <SectionCard
      id={id}
      icon={s.icon}
      ar={s.ar}
      en={s.en}
      descAr={s.descAr}
      descEn={s.descEn}
    >
      <p className="text-sm text-ink-soft leading-relaxed">
        {isAr
          ? "سجل تدقيق كامل لكل إجراء يتم في النظام: من سجّل الدخول، ما الذي عدّله، متى، ومن أي جهاز."
          : "A complete audit trail of every action in the system: who logged in, what they changed, when, and from which device."}
      </p>

      <SubHeading ar="ما يُسجَّل" en="What's logged" />
      <BulletList
        items={[
          {
            ar: "تسجيل الدخول/الخروج، محاولات الدخول الفاشلة.",
            en: "Login/logout, failed login attempts.",
          },
          {
            ar: "إنشاء/تعديل/حذف/استرجاع لكل كيان (مسؤول، دور، صلاحية، مدونة، وسائط...).",
            en: "Create/update/delete/restore for every entity (admin, role, permission, blog, media...).",
          },
          {
            ar: "نشر/إلغاء نشر المحتوى.",
            en: "Publish/unpublish content.",
          },
          {
            ar: "تحديثات الإعدادات واستعادة النسخ الاحتياطية.",
            en: "Settings updates and backup restorations.",
          },
        ]}
      />

      <SubHeading ar="الفلاتر والبحث" en="Filters & Search" />
      <BulletList
        items={[
          {
            ar: "فلتر بالإجراء (CREATE / UPDATE / DELETE / RESTORE / LOGIN / LOGOUT).",
            en: "Filter by action (CREATE / UPDATE / DELETE / RESTORE / LOGIN / LOGOUT).",
          },
          {
            ar: "فلتر بنوع الكيان (Admin, BlogPost, MediaItem, DonationAccount, Section).",
            en: "Filter by entity type (Admin, BlogPost, MediaItem, DonationAccount, Section).",
          },
          {
            ar: "بحث نصّي حر في ملخص النشاط.",
            en: "Free-text search in activity summaries.",
          },
          {
            ar: "تصفّح بترقيم الصفحات (25 لكل صفحة).",
            en: "Browse with pagination (25 per page).",
          },
        ]}
      />

      <Callout variant="info" titleAr="البيانات قبل/بعد" titleEn="Before/after data">
        <p>
          {isAr
            ? "لكل إجراء تعديل، يُحفظ لقطة JSON للقيم قبل وبعد التغيير لتتبع دقيق."
            : "For each update action, a JSON snapshot of before/after values is saved for precise tracking."}
        </p>
      </Callout>
    </SectionCard>
  );
}

// ============================================================
// 12. Settings (with sub-sections)
// ============================================================

function SettingsSection({ id }: { id: string }) {
  const { locale } = useAdminLanguage();
  const isAr = locale === "ar";
  const s = SECTIONS[13];
  return (
    <SectionCard
      id={id}
      icon={s.icon}
      ar={s.ar}
      en={s.en}
      descAr={s.descAr}
      descEn={s.descEn}
    >
      <p className="text-sm text-ink-soft leading-relaxed">
        {isAr
          ? "تضم صفحة الإعدادات 7 تبويبات تغطي كل جانب من جوانب الموقع واللوحة."
          : "The settings page has 7 tabs covering every aspect of the site and dashboard."}
      </p>

      <div className="space-y-5">
        <SettingsSubBlock
          icon={Settings}
          ar="عام (General)"
          en="General"
          items={[
            {
              ar: "اسم الموقع بالعربية والإنجليزية.",
              en: "Site name in Arabic and English.",
            },
            {
              ar: "بطاقة «بيانات التواصل الرسمية»: رقم واتساب المنظمة (أرقام فقط بدون + — يظهر بالموقع منسّقاً مثل +249 12 345 6789) والبريد الإلكتروني — يغذّيان بطاقتي واتساب والبريد في قسم التواصل بالموقع وصفحات السياسات، وتظهر التغييرات فور الحفظ.",
              en: "'Official Contact Info' card: the org WhatsApp number (digits only, no + — the site displays it grouped like +249 12 345 6789) and email — these feed the WhatsApp + email cards in the site contact section and the policy pages, and go live the moment you save.",
            },
            {
              ar: "عدد العناصر في كل صفحة.",
              en: "Items per page.",
            },
          ]}
        />

        <SettingsSubBlock
          icon={ShieldCheck}
          ar="الأمان (Security)"
          en="Security"
          items={[
            {
              ar: "تغيير كلمة المرور (الحالية + الجديدة + التأكيد).",
              en: "Change password (current + new + confirm).",
            },
            {
              ar: "تغيير PIN (6 أرقام) — مطلوب لكل إجراء حساس.",
              en: "Change PIN (6 digits) — required for every sensitive action.",
            },
            {
              ar: "تفعيل/تعطيل 2FA مع رموز استعادة احتياطية.",
              en: "Enable/disable 2FA with backup recovery codes.",
            },
            {
              ar: "القائمة البيضاء لعناوين IP (IP Whitelist).",
              en: "IP whitelist.",
            },
            {
              ar: "إدارة الجلسات النشطة (عرض/إنهاء أي جهاز).",
              en: "Active session management (view/revoke any device).",
            },
          ]}
        />

        <SettingsSubBlock
          icon={Palette}
          ar="المظهر (Appearance)"
          en="Appearance"
          items={[
            {
              ar: "السمة (فاتح/داكن) واتجاه RTL.",
              en: "Theme (light/dark) and RTL direction.",
            },
            {
              ar: "اختيار الخطوط العربية والإنجليزية للواجهة.",
              en: "Pick Arabic and English fonts for the UI.",
            },
            {
              ar: "الوضع المضغوط (Compact mode).",
              en: "Compact mode.",
            },
          ]}
        />

        <SettingsSubBlock
          icon={Database}
          ar="البيانات (Data)"
          en="Data"
          items={[
            {
              ar: "إحصائيات قاعدة البيانات + حجم الملفات المرفوعة + آخر نسخ احتياطي.",
              en: "Database stats + uploaded file size + last backup timestamp.",
            },
            {
              ar: "تصدير نسخة احتياطية JSON كاملة (PIN مطلوب) — تشمل الإعدادات وجميع الجداول.",
              en: "Export a full JSON backup (PIN required) — includes settings and all tables.",
            },
            {
              ar: "استيراد نسخة احتياطية: يضيف البيانات دون الكتابة فوق الموجود (PIN مطلوب).",
              en: "Import a backup: appends data without overwriting existing records (PIN required).",
            },
            {
              ar: "دليل استراتيجية النسخ الاحتياطي: قاعدة 3-2-1، التخزين خارج الخادم، اختبار الاستعادة.",
              en: "Backup strategy guide: 3-2-1 rule, off-server storage, restore testing.",
            },
            {
              ar: "توصية بالنسخ الأسبوعي + شبكة محتويات النسخة (مدراء، إعدادات، مدونة، وسائط، تبرعات...).",
              en: "Weekly backup recommendation + backup contents grid (admins, settings, blog, media, donations...).",
            },
            {
              ar: "تحذيرات الاستيراد: لا يكتب فوق البيانات، لا يستعيد المدراء، مصدر موثوق فقط.",
              en: "Import warnings: no overwrite, admins not restored, trusted source only.",
            },
            {
              ar: "نصائح نشر الخادم: PIN_TOKEN_SECRET، NEXT_PUBLIC_SITE_URL، HSTS، نسخ قاعدة البيانات + مجلد الرفعات.",
              en: "Server deployment tips: PIN_TOKEN_SECRET, NEXT_PUBLIC_SITE_URL, HSTS, back up DB file + uploads dir.",
            },
            {
              ar: "مسح الذاكرة المؤقتة للمتصفح (يحافظ على لغة الواجهة).",
              en: "Clear browser cache (preserves the UI language).",
            },
          ]}
        />

        <SettingsSubBlock
          icon={ImageIcon}
          ar="الهوية والشعار (Identity & Logo)"
          en="Identity & Logo"
          items={[
            {
              ar: "شعار المنظمة — يُحفظ فور الرفع.",
              en: "Organization logo — saved instantly on upload.",
            },
            {
              ar: "صورة الواجهة الرئيسية (Hero).",
              en: "Homepage hero image.",
            },
            {
              ar: "صورة قسم «من نحن».",
              en: "About section image.",
            },
            {
              ar: "ألوان العلامة التجارية والتمييز.",
              en: "Brand and accent colors.",
            },
            {
              ar: "أيقونة تبويب المتصفح (Favicon): يتحوّل الشعار الجديد تلقائياً إلى أيقونة دائرية فاخرة — قرص أبيض يحتضن الشعار بإطار أخضر مميز (وخط ذهبي رفيع للأحجام الكبيرة) وتظهر في تبويب المتصفح والإشارات المرجعية بمجرد الحفظ.",
              en: "Browser tab icon (favicon): the new logo automatically becomes a premium circular icon — a white disc embracing the logo with a signature teal ring (plus a fine gold hairline at large sizes) — and appears in the browser tab and bookmarks right after saving.",
            },
            {
              ar: "أيقونة iOS (Apple touch) تُولّد بنفس الطريقة: مربع بتدرج أخضر وحلقة ذهبية وقرص أبيض حتى تظهر بوضوح على الشاشة الرئيسية للآيفون.",
              en: "The iOS (Apple touch) icon is generated the same way: a teal-gradient square with a gold ring and white disc so it looks crisp on an iPhone home screen.",
            },
          ]}
        />

        <SettingsSubBlock
          icon={Globe}
          ar="وسائل التواصل (Social Media)"
          en="Social Media"
          items={[
            {
              ar: "روابط: فيسبوك، تويتر/إكس، إنستغرام، تيك توك، يوتيوب، تيليجرام.",
              en: "Links: Facebook, Twitter/X, Instagram, TikTok, YouTube, Telegram.",
            },
            {
              ar: "إضافية: واتساب، لينكدإن، سناب شات، ثريدز، بنترست، ديسكورد.",
              en: "Extras: WhatsApp, LinkedIn, Snapchat, Threads, Pinterest, Discord.",
            },
            {
              ar: "أيقونات تظهر/تختفي تلقائياً حسب وجود الرابط.",
              en: "Icons appear/hide automatically based on link presence.",
            },
          ]}
        />

        <SettingsSubBlock
          icon={Mail}
          ar="البريد (Email)"
          en="Email"
          items={[
            {
              ar: "عناوين البريد المستلمة لإشعارات النشرة البريدية.",
              en: "Emails receiving newsletter notifications.",
            },
            {
              ar: "عناوين البريد المستلمة لرسائل نموذج التواصل.",
              en: "Emails receiving contact form messages.",
            },
            {
              ar: "إضافة/إزالة عناوين متعددة.",
              en: "Add/remove multiple addresses.",
            },
          ]}
        />
      </div>

      <Callout variant="tip" titleAr="حفظ التغييرات" titleEn="Saving changes">
        <p>
          {isAr
            ? "تظهر النقطة الذهبية بجانب أي حقل تم تعديله ولم يُحفظ. اضغط «حفظ الإعدادات» في أسفل كل تبويب."
            : "A gold dot appears next to any field that's been edited but not saved. Click 'Save settings' at the bottom of each tab."}
        </p>
      </Callout>
    </SectionCard>
  );
}

function SettingsSubBlock({
  icon: Icon,
  ar,
  en,
  items,
}: {
  icon: React.ComponentType<{ className?: string }>;
  ar: string;
  en: string;
  items: { ar: string; en: string }[];
}) {
  return (
    <div className="rounded-xl border border-brand-50 bg-cream/40 p-4">
      <div className="flex items-center gap-2 mb-3">
        <div className="w-8 h-8 rounded-lg bg-white flex items-center justify-center shadow-sm">
          <Icon className="h-4 w-4 text-brand-600" />
        </div>
        <SubHeading ar={ar} en={en} />
      </div>
      <BulletList items={items} />
    </div>
  );
}

// ============================================================
// 13. Trash
// ============================================================

function TrashSection({ id }: { id: string }) {
  const { locale } = useAdminLanguage();
  const isAr = locale === "ar";
  const s = SECTIONS[14];
  return (
    <SectionCard
      id={id}
      icon={s.icon}
      ar={s.ar}
      en={s.en}
      descAr={s.descAr}
      descEn={s.descEn}
    >
      <p className="text-sm text-ink-soft leading-relaxed">
        {isAr
          ? "عند حذف عنصر من معظم الأقسام (مدونة، وسائط، أقسام، تبرعات، مسؤولين)، ينتقل إلى سلة المحذوفات بدلاً من الحذف الدائم."
          : "When you delete an item from most sections (blog, media, sections, donations, admins), it moves to the trash instead of being permanently deleted."}
      </p>

      <SubHeading ar="الإجراءات" en="Actions" />
      <BulletList
        items={[
          {
            ar: "استرجاع: يعيد العنصر إلى قسمه الأصلي بنفس بياناته.",
            en: "Restore: returns the item to its original section with all its data.",
          },
          {
            ar: "حذف دائم: يحذف العنصر نهائياً (PIN مطلوب).",
            en: "Permanent delete: deletes the item forever (PIN required).",
          },
          {
            ar: "إفراغ السلة: يحذف كل العناصر دفعة واحدة (PIN مطلوب).",
            en: "Empty trash: deletes all items at once (PIN required).",
          },
          {
            ar: "فلترة حسب نوع الكيان.",
            en: "Filter by entity type.",
          },
        ]}
      />

      <Callout variant="warning" titleAr="لا يمكن التراجع" titleEn="Cannot be undone">
        <p>
          {isAr
            ? "الحذف الدائم وإفراغ السلة لا يمكن التراجع عنهما. تأكد قبل التأكيد."
            : "Permanent delete and empty trash cannot be undone. Confirm carefully."}
        </p>
      </Callout>
    </SectionCard>
  );
}

// ============================================================
// 14. Security Best Practices
// ============================================================

function SecuritySection({ id }: { id: string }) {
  const { locale } = useAdminLanguage();
  const isAr = locale === "ar";
  const s = SECTIONS[15];
  return (
    <SectionCard
      id={id}
      icon={s.icon}
      ar={s.ar}
      en={s.en}
      descAr={s.descAr}
      descEn={s.descEn}
    >
      <SubHeading ar="حماية لوحة التحكم من الاكتشاف" en="Dashboard discovery protection" />
      <BulletList
        items={[
          {
            ar: "لوحة التحكم تعمل على مسار خاص غير قابل للتخمين (ADMIN_SECRET_PATH في ملف .env) — من يفتح /admin المتوقع يرى صفحة 404 نظيفة، فلا يستطيع أي زائر عادي اكتشاف مكان اللوحة أو تخمينه.",
            en: "The control panel runs on an unguessable private path (ADMIN_SECRET_PATH in the .env file) — anyone opening the expected /admin sees a clean 404 page, so no ordinary visitor can discover or guess the panel's location.",
          },
          {
            ar: "طبقات الاستبعاد من محركات البحث مزدوجة: robots.txt يمنع الفهرسة، وكل استجابة من منطقة الإدارة تحمل ترويسة X-Robots-Tag: noindex — فلا تظهر اللوحة في أي نتيجة بحث مهما حدث.",
            en: "Search-engine exclusion is layered: robots.txt blocks indexing AND every admin-area response carries the X-Robots-Tag: noindex header — the panel can never surface in search results.",
          },
          {
            ar: "صفحات الإدارة تُرسل دائماً بترويسة Cache-Control: no-store — لا يُخزّن محتوى اللوحة أبداً في المتصفح أو عامل الخدمة أو أي وسيط شبكي.",
            en: "Admin pages are always served with Cache-Control: no-store — panel content is never cached by the browser, the service worker, or any network intermediary.",
          },
          {
            ar: "لتغيير العنوان السري: عدّل قيمة ADMIN_SECRET_PATH في ملف .env ثم أعد تشغيل الخادم — تصبح الأداة على العنوان الجديد ويظل /admin قناعاً وهمياً يعرض 404.",
            en: "To rotate the secret address: edit ADMIN_SECRET_PATH in the .env file and restart the server — the panel moves to the new address while /admin remains a decoy that shows 404.",
          },
        ]}
      />

      <Callout variant="warning" titleAr="تذكير أمني" titleEn="Security reminder">
        <p>
          {isAr
            ? "إخفاء العنوان طبقة إضافية ذكية وليست بديلاً عن الحماية الأصلية: كلمة مرور قوية + 2FA + PIN + قفل الحساب التلقائي تبقى جدارك الحقيقي — لأن عنوان اللوحة قد يتسرب يوماً ما (لقطة شاشة، سجل متصفح مشترك)."
            : "Address cloaking is a smart extra layer, not a replacement for the real protection: a strong password + 2FA + PIN + automatic account lockout remain your true wall — because the panel URL could someday leak (a screenshot, a shared browser history)."}
        </p>
      </Callout>

      <Callout variant="warning" titleAr="كلمة المرور الافتراضية" titleEn="Default password">
        <p>
          {isAr
            ? "ما دامت كلمة المرور الافتراضية المسلّمة مع النظام مستخدمة، يعرض النظام شريطاً تحذيرياً كهرمانياً أعلى اللوحة يذكّرك بتغييرها فوراً. يختفي الشريط تلقائياً بعد تغيير كلمة المرور من الإعدادات ← الأمان ← تغيير كلمة المرور."
            : "As long as the default password delivered with the system is still in use, the system shows an amber warning banner at the top of the dashboard reminding you to change it. The default password banner disappears automatically once the password is changed via Settings → Security → Change password."}
        </p>
      </Callout>

      <Callout variant="warning" titleAr="غيّر رمز PIN الافتراضي فوراً" titleEn="Change the default PIN immediately">
        <p>
          {isAr
            ? "يُسلّم النظام برمز PIN افتراضي تجده ضمن بيانات التسليم. غيّره فور أول تسجيل دخول من الإعدادات ← الأمان ← تغيير رمز PIN. استخدم 6 أرقام غير متسلسلة ولا تشاركه مع أحد."
            : "The system ships with a default PIN included in your handover credentials. Change it on first login via Settings → Security → Change PIN. Use 6 non-sequential digits and never share it."}
        </p>
      </Callout>

      <Callout variant="tip" titleAr="PIN هو خط الدفاع الأول" titleEn="PIN is the first line of defense">
        <p>
          {isAr
            ? "كل عملية حساسة (حذف، استرجاع، تصدير، تغيير إعدادات أمنية) تتطلب إدخال PIN، وكذلك تغيير كلمات مرور المشرفين. يُتحقق الخادم من الرمز عبر توكن موقّع بـ PIN_TOKEN_SECRET وصالح لخمس دقائق فقط."
            : "Every sensitive operation (delete, restore, export, security settings changes) requires your PIN — and so does changing other admins' passwords. The server verifies it via a token signed with PIN_TOKEN_SECRET, valid for five minutes only."}
        </p>
      </Callout>

      <SubHeading ar="حماية العمليات الحساسة" en="Hardened destructive ops" />
      <BulletList
        items={[
          {
            ar: "تغيير كلمة مرور أي مشرف وتعطيل حساب مدير النظام (system_admin) أصبحا يتطلبان إدخال PIN وصلاحيات خاصة.",
            en: "Changing any admin's password and deactivating the system_admin account now require PIN entry and special permissions.",
          },
          {
            ar: "حساب مدير النظام (system_admin) لا يمكن لأحد غيره تغيير كلمة مروره أو تعطيله.",
            en: "No one other than the system_admin itself can change its password or deactivate it.",
          },
        ]}
      />

      <SubHeading ar="كلمات مرور قوية" en="Strong passwords" />
      <BulletList
        items={[
          {
            ar: "8 أحرف على الأقل كحد أدنى إجباري، ويُنصح بـ 12 حرفاً مع مزيج من الأحرف الكبيرة والصغيرة والأرقام والرموز.",
            en: "At least 8 characters minimum (enforced), 12+ recommended with a mix of upper/lower case, numbers, and symbols.",
          },
          {
            ar: "لا تُعِد استخدام كلمات مرور من خدمات أخرى.",
            en: "Don't reuse passwords from other services.",
          },
          {
            ar: "استخدم مدير كلمات مرور (1Password, Bitwarden, KeePass).",
            en: "Use a password manager (1Password, Bitwarden, KeePass).",
          },
          {
            ar: "غيّر كلمة المرور كل 90 يوماً أو فوراً إذا اشتبهت بتسريبها.",
            en: "Change your password every 90 days, or immediately if you suspect it's leaked.",
          },
        ]}
      />

      <SubHeading ar="قفل الحساب" en="Account lockout" />
      <BulletList
        items={[
          {
            ar: "بعد 5 محاولات دخول فاشلة للحساب نفسه يُقفل تلقائياً لمدة 15 دقيقة، وتصل رسالة 429 مع عداد الوقت المتبقي للانتظار.",
            en: "After 5 failed login attempts on the same account, it is automatically locked for 15 minutes with a 429 response and a wait countdown.",
          },
          {
            ar: "إضافةً إلى ذلك، يُطبّق حد 10 محاولات دخول في الدقيقة لكل عنوان IP.",
            en: "Additionally, a limit of 10 login attempts per minute per IP address is enforced.",
          },
          {
            ar: "الحماية تلقائية بالكامل — لا تحتاج أي إعداد أو تدخل من جانبك.",
            en: "The protection is fully automatic — no setup or intervention needed on your side.",
          },
        ]}
      />

      <SubHeading ar="تفعيل 2FA" en="Enable 2FA" />
      <StepList
        items={[
          {
            ar: "اذهب إلى الإعدادات ← الأمان ← المصادقة الثنائية واضغط «إعداد».",
            en: "Go to Settings → Security → Two-factor authentication and click 'Setup'.",
          },
          {
            ar: "امسح رمز QR بتطبيق المصادقة (Google Authenticator, Authy, Microsoft Authenticator).",
            en: "Scan the QR code with an authenticator app (Google Authenticator, Authy, Microsoft Authenticator).",
          },
          {
            ar: "أدخل رمز التحقق المكوّن من 6 أرقام الذي يولّده التطبيق لتفعيل 2FA.",
            en: "Enter the 6-digit verification code generated by the app to enable 2FA.",
          },
          {
            ar: "احفظ رموز الاستعادة الاحتياطية في مكان آمن (مدير كلمات مرور أو مطبوعة) — تتيح لك الدخول إذا فقدت جهازك.",
            en: "Save the backup recovery codes in a safe place (password manager or printed) — they let you sign in if you lose your device.",
          },
          {
            ar: "سيلزمك رمز 2FA في كل تسجيل دخول قادم، بالإضافة إلى كلمة المرور.",
            en: "You'll need the 2FA code on every future login, in addition to your password.",
          },
        ]}
      />

      <SubHeading ar="إدارة الجلسات" en="Session management" />
      <BulletList
        items={[
          {
            ar: "راجع جلساتك النشطة دورياً في الإعدادات ← الأمان ← الجلسات.",
            en: "Review your active sessions periodically in Settings → Security → Sessions.",
          },
          {
            ar: "ألغِ أي جلسة لا تتعرّف عليها فوراً.",
            en: "Revoke any session you don't recognize immediately.",
          },
          {
            ar: "استخدم «إنهاء جميع الجلسات الأخرى» بعد تغيير كلمة المرور.",
            en: "Use 'Revoke all other sessions' after changing your password.",
          },
          {
            ar: "اضغط «تذكرني» فقط على أجهزتك الشخصية الموثوقة.",
            en: "Only check 'Remember me' on your own trusted personal devices.",
          },
        ]}
      />

      <SubHeading ar="القائمة البيضاء لعناوين IP" en="IP whitelist" />
      <StepList
        items={[
          {
            ar: "اذهب إلى الإعدادات ← الأمان ← القائمة البيضاء لعناوين IP.",
            en: "Go to Settings → Security → IP whitelist.",
          },
          {
            ar: "أضف عنوان IP الخاص بك أولاً وتأكد أنه يعمل قبل تفعيل القائمة.",
            en: "Add your own IP address first and verify it works before enabling the list.",
          },
          {
            ar: "فعّل القائمة — سيُرفض الوصول للوحة من أي IP غير موجود فيها بـ 403.",
            en: "Enable the list — dashboard access from any IP not in the list is rejected with 403.",
          },
          {
            ar: "أضف IPs فريقك أو مكتبك. راجع القائمة دورياً وأزل ما لم تعد تحتاجه.",
            en: "Add IPs of your team or office. Review the list periodically and remove unused entries.",
          },
        ]}
      />

      <Callout variant="warning" titleAr="تجنّب القفل" titleEn="Avoid lockout">
        <p>
          {isAr
            ? "لا تُفعّل قائمة IP إلا بعد التأكد من إضافة IP الخاص بك — وإلا ستمنع نفسك من الدخول. استخدم أداة مثل whatismyip.com لمعرفة عنوانك العام."
            : "Don't enable the IP list until you've confirmed your own IP is added — otherwise you'll lock yourself out. Use a tool like whatismyip.com to find your public address."}
        </p>
      </Callout>

      <SubHeading ar="أمان الرفع" en="Upload security" />
      <BulletList
        items={[
          {
            ar: "فحص بصمة الملف (magic bytes) يمنع الملفات المتنكرة بامتدادات مزيفة.",
            en: "Magic-byte file fingerprinting blocks disguised files with fake extensions.",
          },
          {
            ar: "الأنواع المسموحة فقط: JPG / PNG / WebP / GIF للصور (حتى 10MB) و MP4 / WebM للفيديو (حتى 250MB).",
            en: "Only allowed types: JPG / PNG / WebP / GIF images (up to 10MB) and MP4 / WebM videos (up to 250MB).",
          },
          {
            ar: "تُحفظ الملفات على الخادم بأسماء عشوائية — اسم الملف الأصلي لا يُستخدم أبداً.",
            en: "Files are stored on the server under random names — the original filename is never used.",
          },
          {
            ar: "حد أقصى 30 عملية رفع في الدقيقة لكل مسؤول لمنع إغراق الخادم.",
            en: "A cap of 30 uploads per minute per admin prevents server flooding.",
          },
        ]}
      />

      <SubHeading ar="على الخادم" en="On the server" />
      <FeatureGrid
        items={[
          {
            icon: KeyRound,
            ar: "PIN_TOKEN_SECRET",
            en: "PIN_TOKEN_SECRET",
            descAr: "اضبط متغير البيئة بسلسلة عشوائية قوية.",
            descEn: "Set the env var to a strong random string.",
          },
          {
            icon: Globe,
            ar: "NEXT_PUBLIC_SITE_URL",
            en: "NEXT_PUBLIC_SITE_URL",
            descAr: "اضبطه على نطاق الإنتاج.",
            descEn: "Set to the production domain.",
          },
          {
            icon: Server,
            ar: "HSTS",
            en: "HSTS",
            descAr: "مُفعّل في next.config.ts للإنتاج.",
            descEn: "Enabled in next.config.ts for production.",
          },
          {
            icon: Database,
            ar: "نسخ احتياطية",
            en: "Backups",
            descAr: "انسخ ملف SQLite + مجلد uploads.",
            descEn: "Back up the SQLite file + uploads dir.",
          },
        ]}
      />

      <Callout variant="info" titleAr="موصى به للإنتاج العالي الحمل" titleEn="Recommended for high-traffic production">
        <p>
          {isAr
            ? "للحركة العالية، فكّر في الترحيل من SQLite إلى PostgreSQL، وإعداد cron job للنسخ الاحتياطي الآلي."
            : "For high traffic, consider migrating from SQLite to PostgreSQL, and set up a cron job for automated backups."}
        </p>
      </Callout>
    </SectionCard>
  );
}

// ============================================================
// 15. Premium UI Patterns
// ============================================================

function PremiumUiSection({ id }: { id: string }) {
  const { locale } = useAdminLanguage();
  const isAr = locale === "ar";
  const s = SECTIONS[16];
  return (
    <SectionCard
      id={id}
      icon={s.icon}
      ar={s.ar}
      en={s.en}
      descAr={s.descAr}
      descEn={s.descEn}
    >
      <p className="text-sm text-ink-soft leading-relaxed">
        {isAr
          ? "تستخدم لوحة التحكم مجموعة موحّدة من المكوّنات المميزة عبر جميع الصفحات لضمان تجربة متّسقة وآمنة وعالية الجودة."
          : "The dashboard uses a unified set of premium components across all pages to ensure a consistent, secure, high-quality experience."}
      </p>

      <SubHeading
        ar="حوارات التأكيد المميزة"
        en="Premium confirmation dialogs"
      />
      <BulletList
        items={[
          {
            ar: "جميع إجراءات الحذف والتأكيد تستخدم مكوّن AlertDialog من shadcn/ui بدلاً من native confirm().",
            en: "All delete/confirm actions use the shadcn/ui AlertDialog component instead of native confirm().",
          },
          {
            ar: "الحوار يحتوي رأساً متدرّجاً (gradient) مع أيقونة كبيرة، عنواناً واضحاً، وصفاً، وزرّي تأكيد وإلغاء.",
            en: "The dialog has a gradient header with a large icon, clear title, description, and confirm/cancel buttons.",
          },
          {
            ar: "نوعان: «خطر» (danger — أحمر/مرجاني) للحذف، و«افتراضي» (default — أخضر) للتأكيد العام.",
            en: "Two variants: \"danger\" (red/coral) for deletes, \"default\" (green) for general confirms.",
          },
          {
            ar: "يدعم حالة التحميل (spinner) ويعطّل الزرّين أثناء الإجراء لمنع النقر المزدوج.",
            en: "Supports a loading state (spinner) and disables both buttons during the action to prevent double-clicks.",
          },
          {
            ar: "سهل الوصول: focus trap، إغلاق بـ ESC، أدوار ARIA صحيحة، ودعم كامل للوحة المفاتيح.",
            en: "Accessible: focus trap, ESC to close, correct ARIA roles, full keyboard support.",
          },
        ]}
      />

      <SubHeading ar="إشعارات Toast الموحّدة" en="Unified toast notifications" />
      <FeatureGrid
        items={[
          {
            icon: CheckCircle2,
            ar: "success / created / updated",
            en: "success / created / updated",
            descAr: "أخضر، 3 ثوانٍ — للنجاح والإنشاء والتحديث.",
            descEn: "Green, 3s — for success, create, and update actions.",
          },
          {
            icon: Info,
            ar: "info",
            en: "info",
            descAr: "أزرق، 4 ثوانٍ — للمعلومات العامة.",
            descEn: "Blue, 4s — for general information.",
          },
          {
            icon: AlertTriangle,
            ar: "warning",
            en: "warning",
            descAr: "أصفر، 5 ثوانٍ — للتنبيهات المهمة.",
            descEn: "Yellow, 5s — for important warnings.",
          },
          {
            icon: AlertOctagon,
            ar: "error / deleted",
            en: "error / deleted",
            descAr: "أحمر، 6 ثوانٍ — للأخطاء والحذف (مع زر تراجع اختياري).",
            descEn: "Red, 6s — for errors and deletes (with optional Undo button).",
          },
        ]}
      />
      <BulletList
        items={[
          {
            ar: "جميع الإشعارات تمر عبر premiumToast لضمان مدد متّسقة وأيقونات وألوان موحّدة.",
            en: "All toasts go through premiumToast for consistent durations, icons, and colors.",
          },
          {
            ar: "يدعم زر إجراء اختياري (مثل «تراجع» بعد الحذف) وإشعارات Promise للحالات غير المتزامنة.",
            en: "Supports an optional action button (e.g. \"Undo\" after delete) and Promise toasts for async operations.",
          },
          {
            ar: "اللغة يحدّدها المُستدعي — premiumToast.success(isAr ? \"تم\" : \"Done\").",
            en: "Language is decided by the caller — premiumToast.success(isAr ? \"تم\" : \"Done\").",
          },
        ]}
      />

      <SubHeading ar="حارس PIN" en="PIN guard" />
      <StepList
        items={[
          {
            ar: "أي إجراء حساس (حذف، تصدير، تغيير إعدادات أمنية) يستدعي usePinGuard().requirePin(callback).",
            en: "Any sensitive action (delete, export, security settings change) calls usePinGuard().requirePin(callback).",
          },
          {
            ar: "يفتح حوار PIN أنيق يطلب 6 أرقام من المستخدم.",
            en: "Opens an elegant PIN dialog prompting the user for 6 digits.",
          },
          {
            ar: "يُرسل الـ PIN إلى /api/admin/auth/verify-pin الذي يوقّع رمزاً مميزاً بـ PIN_TOKEN_SECRET.",
            en: "Sends the PIN to /api/admin/auth/verify-pin which signs a token with PIN_TOKEN_SECRET.",
          },
          {
            ar: "الرمز الموقّع يُرسل مع الطلب الفعلي، ويُتحقق منه الخادم قبل تنفيذ الإجراء.",
            en: "The signed token is sent with the actual request and verified by the server before executing the action.",
          },
        ]}
      />

      <SubHeading ar="معرض نظيف بلا أسماء ملفات" en="Clean gallery" />
      <BulletList
        items={[
          {
            ar: "الموقع العام لا يعرض أسماء الملفات المرفوعة إطلاقاً — تُحجب تلقائياً حتى لو تسربت إلى حقل العنوان.",
            en: "The public site never displays uploaded filenames — they're filtered out automatically even if they slip into the title field.",
          },
          {
            ar: "كل عنصر يظهر إما بعنوان منسّق أنت أضفته، أو ببطاقة نظيفة أنيقة بلا نص.",
            en: "Each item appears either with a curated title you added, or as a clean elegant card with no text.",
          },
        ]}
      />

      <SubHeading ar="شاشة إقلاع العلامة" en="Brand boot splash" />
      <p className="text-sm text-ink-soft leading-relaxed">
        {isAr
          ? "عند تحديث لوحة التحكم (F5) لم تعد ترى نص «جارٍ التحميل...» — بل شاشة إقلاع فاخرة بالعلامة التجارية: خلفية خضراء داكنة متدرجة بتوهجات ذهبية وخضراء ناعمة، الشعار يتنفس على قرص أبيض مع هالة ذهبية نابضة وقوس ذهبي يدور حوله، اسم المنظمة يظهر بحركة صعود ناعمة، وشريط تقدم لامع يجتاح العرض — ثم تستبدل الشاشة باللوحة فور جاهزية الجلسة."
          : "Refreshing the dashboard (F5) no longer shows a plain \"Loading...\" — instead a premium brand boot splash: a deep-teal gradient backdrop with soft gold/green glows, the logo breathing on a white disc with a pulsing gold halo and an orbiting gold arc, the organization name rising in softly, and a shimmering progress bar — then the splash swaps to the dashboard the moment your session is verified."}
      </p>
      <BulletList
        items={[
          {
            ar: "تظهر بلغة المسؤول المحفوظة (العربية أو الإنجليزية) لأن اللغة تُحلّ من الخادم قبل الرسم.",
            en: "Renders in the admin's saved language (Arabic or English) since the locale resolves server-side before paint.",
          },
          {
            ar: "تُعطّل كل الحركات تلقائياً لمن يفضّل تقليل الحركة في نظام تشغيله (prefers-reduced-motion).",
            en: "All motion is automatically disabled for users who prefer reduced motion in their OS (prefers-reduced-motion).",
          },
        ]}
      />

      <SubHeading ar="محمّلات الهيكل الفاخرة" en="Premium skeleton loaders" />
      <p className="text-sm text-ink-soft leading-relaxed">
        {isAr
          ? "حالات التحميل في كل الصفحات (بطاقات الإحصائيات، الجداول، المعرضات، القوائم، إثباتات التبرع) تستخدم محمّلات هيكل من الجيل الثاني: لمعان قطري سريع (1.2 ثانية بدلاً من 1.5) بمسحة ضوء بيضاء، حافة داخلية خفيفة تحفظ شكل البطاقة، ودخول متتابع للعناصر (كل 40 ملّي ثانية) فلا تقفز القوائم دفعة واحدة — والنتيجة انتقال هادئ بلا اهتزاز عند اكتمال البيانات."
          : "Loading states across all pages (stat cards, tables, galleries, lists, donation proofs) use second-generation skeletons: a faster diagonal shine (1.2s instead of 1.5s) with a white light sweep, a faint inset edge that keeps the card's shape, and a staggered entrance (every 40ms) so lists never pop in as one block — the result is a calm, zero-jitter transition when data arrives."}
      </p>

      <SubHeading ar="بطاقات الإحصائيات الموحّدة" en="Unified stat cards" />
      <p className="text-sm text-ink-soft leading-relaxed">
        {isAr
          ? "كل بطاقات الإحصائيات في اللوحة — لوحة القيادة، إثباتات التبرع، حسابات التبرع، الرسائل، المشرفين، المدونة، النشرة، صور البرامج، الأقسام — صارت بتصميم Premium واحد: وسام أيقونة متدرج اللون بهالة ناعمة، عدّ رقمي متحرك (يعدّ الأرقام عند كل تحديث)، لمعة ضوء تجتاح البطاقة عند التمرير، ودخول متتابع للبطاقات كل 45 ملّي ثانية. الأرقام تستخدم خطوطاً جدولية (tabular) فلا يهتز العرض أثناء العدّ."
          : "Every stat card in the panel — dashboard, donation proofs, donation accounts, messages, admins, blog, newsletter, program images, sections — now shares ONE premium design: a gradient icon medallion with a soft color aura, an animated number count-up on every refresh, a light sheen sweeping the card on hover, and a staggered card entrance every 45ms. Values use tabular figures so the layout never jitters while counting."}
      </p>
      <BulletList
        items={[
          {
            ar: "ستة ألوان رسمية موحّدة (أخضر العلامة، الذهبي، المرجاني، الأزرق، البنفسجي، الأخضر) بنفس التدرجات في كل الصفحات.",
            en: "Six official unified colors (brand teal, gold, coral, blue, purple, green) with identical gradients on every page.",
          },
          {
            ar: "تعمل بكلا الاتجاهين RTL/LTR تلقائياً — الوسام في جهة البداية دائماً.",
            en: "Automatically RTL/LTR aware — the medallion always sits at the start side.",
          },
          {
            ar: "تُعطّل كل الحركات (العدّ، اللمعة، الدخول) تلقائياً لمن يفضّل تقليل الحركة.",
            en: "All motion (count-up, sheen, entrance) auto-disables for reduced-motion users.",
          },
        ]}
      />

      <Callout variant="info" titleAr="إسناد المطوّر" titleEn="Developer credit">
        <p>
          {isAr
            ? "يظهر اسم المطوّر (نورالدين عثمان) في تذييل لوحة التحكم مع رابط واتساب مباشر للدعم الفني. هذا الإسناد جزء لا يتجزّأ من المنظومة ولا يُحذف."
            : "The developer credit (Nouredin Osman) appears in the dashboard footer with a direct WhatsApp link for technical support. This credit is an integral part of the system and is not to be removed."}
        </p>
      </Callout>

      <Callout variant="tip" titleAr="نصيحة تجربة المستخدم" titleEn="UX tip">
        <p>
          {isAr
            ? "لا تتجاهل الإشعارات الحمراء (error) — تشير عادةً إلى فشل يحتاج إجراءً. الإشعارات الصفراء (warning) تحتاج انتباهاً لكنها غير حرجة. اقرأها دائماً قبل إغلاقها."
            : "Don't ignore red (error) toasts — they usually indicate a failure needing action. Yellow (warning) toasts need attention but aren't critical. Always read them before dismissing."}
        </p>
      </Callout>
    </SectionCard>
  );
}
