# منظمة بلد الخير للسلام والتنمية
### Balad Alkheir For Peace & Development — Official Website & Admin Dashboard

منصة ويب متكاملة (موقع عام + لوحة تحكم إدارية آمنة) للمنظمة الوطنية غير الربحية «بلد الخير للسلام والتنمية» — السودان.

A full-stack, bilingual (Arabic/English, RTL/LTR) NGO platform: public website + hardened admin dashboard, built with Next.js 16 (App Router), TypeScript, Tailwind CSS 4, shadcn/ui, and Prisma/SQLite.

---

## المزايا الرئيسية | Key Features

### الموقع العام | Public Site
- صفحة رئيسية فاخرة متعددة الأقسام (عن المنظمة، الأهداف، البرامج، المعرض، الفريق، الأسئلة الشائعة، التبرع، التواصل، النشرة البريدية)
- 5 صفحات برامج كاملة (الاستجابة الإنسانية، التعايش السلمي، بناء القدرات، ريادة الأعمال، تمكين المرأة)
- مدونة ديناميكية مع وسوم M2M وعدّاد مشاهدات وJSON-LD
- معرض إعلامي (صور/فيديو) مع ألبومات وتصنيفات تُدار من اللوحة
- صفحة تبرع مع حسابات (بنك/محفظة/إلكتروني) + إرسال إثبات تبرع مع رمز تتبع (`/track`)
- PWA كاملة: Service Worker آمن (لا يخزّن أبداً مسارات الإدارة أو الخاصة)، manifest، صفحة عمل بلا اتصال
- SEO كامل: canonical لكل صفحة، hreflang، OpenGraph/Twitter، JSON-LD، sitemap، robots

### لوحة التحكم | Admin Dashboard
- مسار سري غير قابل للتخمين (`ADMIN_SECRET_PATH`) — المسار المتوقع `/admin` يظهر 404
- RBAC كامل: 6 أدوار نظام + 48 صلاحية دقيقة، تُفرض على الخادم دائماً
- مصادقة قوية: جلسات موقّعة HMAC في كوكيز httpOnly/SameSite=Strict، تدوير refresh tokens مع كشف السرقة وإبطال العائلة، قفل الحساب بعد محاولات فاشلة، حماية توقيت ضد تعداد الحسابات
- 2FA (TOTP) مع رموز احتياطية مفردة الاستخدام مشفّرة AES-256-GCM
- رمز PIN للعمليات الحساسة + بوابة إجبارية لتغيير بيانات الاعتماد الافتراضية
- سجل تدقيق شامل مع تنقية الأسرار + سلة محذوفات + صيانة بيانات تلقائية
- مركز إعلامي (رفع آمن: فحص magic bytes، أسماء عشوائية، حدود حجم)، تصدير/استيراد بيانات محمي بـ PIN وdry-run

---

## التشغيل المحلي | Local Setup

```bash
# 1) التبعيات
bun install            # أو npm install

# 2) متغيرات البيئة
cp .env.example .env   # ثم ولّد أسراراً حقيقية (انظر .env.example)

# 3) قاعدة البيانات
bun run db:generate
bun run db:deploy      # تطبيق الترحيلات
bun run db:seed        # بيانات البذر (محتوى الموقع + مدير افتراضي)

# 4) التشغيل
bun run dev            # التطوير على :3000
bun run build && bun run start   # الإنتاج (standalone)
```

### بيانات الدخول الأولى | First Login
> `admin` / `admin123` — **النظام يُجبرك على تغييرها فوراً** قبل أي وصول للبيانات (بوابة `PASSWORD_MUST_CHANGE` على الخادم)، وكذلك رمز PIN الافتراضي `123456`.

---

## الأمان | Security Posture

| الطبقة | التنفيذ |
|---|---|
| الجلسات | رموز 256-بت عشوائية، HMAC في القاعدة، تدوير + كشف إعادة استخدام refresh token (إبطال العائلة) |
| CSRF | فحص Origin/Referer/Sec-Fetch-Site على كل طلب تغيير + SameSite=Strict |
| RBAC | `requirePermission` على الخادم في كل مسارات الإدارة + بوابة معدل طلبات عامة (300/د IP، 240/د مستخدم) |
|uploads| فحص محتوى الملف (magic bytes) لا يثق بـ MIME المعلن، أسماء عشوائية، حظر SVG/HTML/تنفيذي، رؤوس `Content-Disposition` وCSP sandbox |
| الرؤوس | CSP بدون unsafe-eval في الإنتاج، HSTS، X-Frame-Options DENY، COOP/CORP، nosniff |
| سلة/احتفاظ | حذف ناعم + تطهير PII تلقائي حسب فترات احتفاظ قابلة للضبط |
| السجلات | أحداث أمنية منظمة JSON بلا أسرار (كلمات مرور/رموز/أكواد احتياطية تُنقّى دائماً) |

---

## النشر | Deployment

### Vercel (مُفعّل في هذا المستودع)
- `next.config.ts` يضم قاعدة البيانات داخل حزمة serverless عبر `outputFileTracingIncludes`
- `src/lib/db.ts` ينسخ SQLite إلى `/tmp` عند الإقلاع (نظام ملفات Vercel للقراءة فقط)
- `src/lib/integrity-verifier.ts` يُعطّل فحص سلامة شجرة المصدر في serverless (بنيوياً غير قابل للتطبيق) ويبقى مفعّلاً بالكامل في الاستضافة الذاتية

> **ملاحظة مهمة:** على Vercel يعمل SQLite لكل نسخة lambda على حدة (تخزين /tmp مؤقت) — التعديلات الإدارية لا تدوم عبر النسخ. للاستخدام الإنتاجي الدائم انقل مصدر البيانات إلى **Turso (libSQL)** أو **Postgres**؛ المخطط قابل للنقل مباشرة. للاستضافة الذاتية الكاملة (كتابات دائمة) استخدم خيار Docker/VPS أدناه.

### استضافة ذاتية | Self-hosted
`bun run build` ثم `bun run start` (standalone) خلف Caddy/nginx — احفظ `db/custom.db` على قرص دائم، واضبط `TRUST_XFF_DEPTH` حسب طبقات البروكسي.

### متغيرات البيئة | Environment Variables
انظر `.env.example` — كل الأسرار إلزامية في كل البيئات (`assertSecrets()` يفشل الإقلاع على قيم مفقودة/placeholder).

---

## سكربتات المشروع | Scripts

| الأمر | الوظيفة |
|---|---|
| `bun run dev` | خادم التطوير (يولّد manifest السلامة أولاً) |
| `bun run build` | بناء إنتاجي + نسخ الأصول للـ standalone |
| `bun run lint` / `typecheck` | فحص الجودة والأنواع |
| `bun run db:deploy` | تطبيق الترحيلات (استخدمه في الإنتاج — لا `db:push`) |
| `bun run db:seed` | بذر المحتوى الافتراضي |
| `bun run integrity:generate` | توليد manifest سلامة الملفات المحمية |

---

## الترخيص | License

جميع الحقوق محفوظة © منظمة بلد الخير للسلام والتنمية.
All rights reserved — Balad Alkheir For Peace & Development.
