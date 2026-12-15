// ============================================================
// Activity summary + notification translation helpers
// ------------------------------------------------------------
// Problem: the API routes write Arabic-only `summary` strings into
// the ActivityLog table, and Arabic-only `title`/`message` strings
// into the Notification table (via `logActivity` and
// `createNotification`). When the admin UI is switched to English,
// we want those rows to render in English WITHOUT changing the DB
// schema or rewriting every call site.
//
// Solution: pattern-based client-side translation. We keep a list
// of Arabic summary templates (regex + English template) and try
// each one in order. If none match, we fall back to the original
// Arabic string (better than blank).
//
// When `locale === "ar"`, the helpers return the input unchanged.
// ============================================================

import type { AdminLocale } from "./i18n";

// ------------------------------------------------------------
// Action + Entity labels (used by the Activity Log filter UI)
// ------------------------------------------------------------
// These are the structured `action` and `entity` fields stored
// alongside the free-text `summary`. They are NOT user input and
// have a fixed set of values, so they can be safely dictionary-mapped.

export type ActivityAction =
  | "CREATE"
  | "UPDATE"
  | "DELETE"
  | "RESTORE"
  | "LOGIN"
  | "LOGOUT"
  | "PUBLISH"
  | "UNPUBLISH"
  | "SECURITY_EVENT";

export const ACTION_LABELS: Record<
  AdminLocale,
  Record<string, string>
> = {
  ar: {
    CREATE: "إضافة",
    UPDATE: "تعديل",
    DELETE: "حذف",
    RESTORE: "استرجاع",
    LOGIN: "تسجيل دخول",
    LOGOUT: "تسجيل خروج",
    PUBLISH: "نشر",
    UNPUBLISH: "إخفاء",
    SECURITY_EVENT: "حدث أمني",
  },
  en: {
    CREATE: "Create",
    UPDATE: "Update",
    DELETE: "Delete",
    RESTORE: "Restore",
    LOGIN: "Login",
    LOGOUT: "Logout",
    PUBLISH: "Publish",
    UNPUBLISH: "Unpublish",
    SECURITY_EVENT: "Security Event",
  },
};

export const ENTITY_LABELS: Record<
  AdminLocale,
  Record<string, string>
> = {
  ar: {
    MediaItem: "وسيلة إعلامية",
    DonationAccount: "حساب تبرع",
    Admin: "مشرف",
    BlogPost: "تدوينة",
    Section: "قسم",
    NewsletterSubscriber: "مشترك",
    NewsletterMessage: "نشرة بريدية",
    ContactMessage: "رسالة تواصل",
    Notification: "إشعار",
    FileUpload: "ملف مرفوع",
    Settings: "إعدادات",
    Setting: "إعدادات",
    Role: "دور",
    Permission: "صلاحية",
    AdminSession: "جلسة",
    Backup: "نسخة احتياطية",
    IpWhitelist: "IP مباح",
    MediaAlbum: "ألبوم",
    MediaCategoryModel: "فئة إعلامية",
    ProgramActivityImage: "صورة نشاط برنامج",
    AuditMaintenance: "صيانة السجل",
    DonationProof: "إثبات تبرع",
  },
  en: {
    MediaItem: "Media",
    DonationAccount: "Donation",
    Admin: "Admin",
    BlogPost: "Blog Post",
    Section: "Section",
    NewsletterSubscriber: "Subscriber",
    NewsletterMessage: "Newsletter",
    ContactMessage: "Message",
    Notification: "Notification",
    FileUpload: "File Upload",
    Settings: "Settings",
    Setting: "Settings",
    Role: "Role",
    Permission: "Permission",
    AdminSession: "Session",
    Backup: "Backup",
    IpWhitelist: "IP Whitelist",
    MediaAlbum: "Album",
    MediaCategoryModel: "Media Category",
    ProgramActivityImage: "Program Image",
    AuditMaintenance: "Audit Maintenance",
    DonationProof: "Donation Proof",
  },
};

// ------------------------------------------------------------
// Activity summary translation
// ------------------------------------------------------------
// Each pattern is `{ re, en }` where `re` matches the Arabic summary
// (anchored with ^...$) and `en` is a function that takes the
// regex match and returns the English translation.
//
// Patterns are tried in order; the first match wins. More specific
// patterns (e.g. "تسجيل الدخول مع 2FA") MUST come before less
// specific ones (e.g. "تسجيل الدخول").

interface SummaryPattern {
  re: RegExp;
  en: (m: RegExpMatchArray) => string;
}

// Common Arabic admin names → English (for seeded + default admins).
// Dynamically created admins won't be here — their names pass through
// unchanged, which is acceptable since proper names look OK in either
// script.
const ADMIN_NAME_MAP: Record<string, string> = {
  "مدير النظام": "System Admin",
  "أحمد محمد": "Ahmed Mohammed",
  "فاطمة علي": "Fatima Ali",
};

function translateAdminName(name: string): string {
  return ADMIN_NAME_MAP[name] ?? name;
}

/**
 * Translate an Arabic admin display name into English using the
 * built-in admin name map. Returns the input unchanged if no match
 * is found (so unknown admin names + donor names + role slugs pass
 * through verbatim). Exposed for use by the activity log page to
 * translate the `entityName` snapshot column when entity === "Admin".
 */
export function translateEntityName(
  name: string | null | undefined,
  locale: AdminLocale
): string {
  if (!name) return "";
  if (locale === "ar") return name;
  return translateAdminName(name);
}

const SUMMARY_PATTERNS: SummaryPattern[] = [
  // ---- LOGIN / LOGOUT / 2FA ----
  {
    re: /^(.+?) تسجيل الدخول مع 2FA$/,
    en: (m) => `${translateAdminName(m[1])} logged in with 2FA`,
  },
  {
    re: /^(.+?) تسجيل الدخول$/,
    en: (m) => `${translateAdminName(m[1])} logged in`,
  },
  {
    re: /^(.+?) تسجيل الخروج$/,
    en: (m) => `${translateAdminName(m[1])} logged out`,
  },
  {
    re: /^Failed login attempt for (.+)$/,
    en: (m) => `Failed login attempt for ${m[1]}`,
  },
  {
    re: /^فشل التحقق الثنائي لـ (.+)$/,
    en: (m) => `Failed 2FA verification for ${m[1]}`,
  },

  // ---- Admin ----
  {
    re: /^إضافة مشرف جديد: (.+)$/,
    en: (m) => `Created admin: ${m[1]}`,
  },
  {
    re: /^تعطيل مشرف: (.+)$/,
    en: (m) => `Disabled admin: ${m[1]}`,
  },
  {
    re: /^تفعيل مشرف: (.+)$/,
    en: (m) => `Activated admin: ${m[1]}`,
  },
  {
    re: /^حذف نهائي للمشرف: (.+)$/,
    en: (m) => `Permanently deleted admin: ${m[1]}`,
  },
  {
    re: /^حذف نهائي للألبوم: (.+)$/,
    en: (m) => `Permanently deleted album: ${m[1]}`,
  },
  {
    re: /^تعديل بيانات مشرف: (.+)$/,
    en: (m) => `Updated admin: ${m[1]}`,
  },
  {
    re: /^تحديث أدوار المشرف: (.+) \+(\d+) \/ -(\d+)$/,
    en: (m) => `Updated roles for ${m[1]} (+${m[2]} / -${m[3]})`,
  },
  {
    re: /^تغيير PIN لحساب: (.+)$/,
    en: (m) => `Changed PIN for: ${m[1]}`,
  },
  {
    re: /^تأكيد PIN ناجح لحساب: (.+)$/,
    en: (m) => `Successful PIN verification for: ${m[1]}`,
  },
  {
    re: /^فشل تأكيد PIN لحساب: (.+)$/,
    en: (m) => `Failed PIN verification for: ${m[1]}`,
  },
  {
    re: /^تفعيل المصادقة الثنائية لـ: (.+)$/,
    en: (m) => `Enabled 2FA for: ${m[1]}`,
  },
  {
    re: /^تعطيل المصادقة الثنائية لـ: (.+)$/,
    en: (m) => `Disabled 2FA for: ${m[1]}`,
  },
  {
    re: /^تغيير كلمة المرور للحساب: (.+)$/,
    en: (m) => `Changed password for: ${m[1]}`,
  },
  {
    re: /^فشل تغيير كلمة المرور — كلمة المرور الحالية غير صحيحة$/,
    en: () =>
      "Failed password change — current password is incorrect",
  },
  {
    re: /^Failed token refresh from (.+)$/,
    en: (m) => `Failed token refresh from ${m[1]}`,
  },
  {
    re: /^Manual retention cleanup by (.+?): (.+)$/,
    en: (m) =>
      `Manual retention cleanup by ${m[1]}: ${m[2]}`,
  },

  // ---- AdminSession ----
  {
    re: /^إلغاء جلسة \((.+)\)$/,
    en: (m) => `Revoked session (${m[1]})`,
  },

  // ---- Role ----
  {
    re: /^إنشاء دور جديد: (.+) \((.+)\)$/,
    en: (m) => `Created role: ${m[1]} (${m[2]})`,
  },
  {
    re: /^تعديل دور: (.+) \((.+)\)$/,
    en: (m) => `Updated role: ${m[1]} (${m[2]})`,
  },
  {
    re: /^حذف دور: (.+) \((.+)\)$/,
    en: (m) => `Deleted role: ${m[1]} (${m[2]})`,
  },
  // SECURITY FIX (round 18): the previous pattern used `\+(\d+) \/ -(\d+)`
  // WITHOUT parentheses, but the actual summary is `(+N / -M)` with the
  // parens. The pattern never matched → the EN locale rendered the raw
  // Arabic summary. Fixed to include the literal parens. Both the
  // parenthesized and unparenthesized forms are accepted (the
  // parenthesized one is the current code path).
  {
    re: /^تحديث صلاحيات دور: (.+) \(\+(\d+) \/ -(\d+)\)$/,
    en: (m) =>
      `Updated permissions for role: ${m[1]} (+${m[2]} / -${m[3]})`,
  },
  {
    re: /^تحديث صلاحيات دور: (.+) \+(\d+) \/ -(\d+)$/,
    en: (m) =>
      `Updated permissions for role: ${m[1]} (+${m[2]} / -${m[3]})`,
  },

  // ---- MediaAlbum ----
  {
    re: /^إضافة ألبوم إعلامي: (.+)$/,
    en: (m) => `Created album: ${m[1]}`,
  },
  {
    re: /^تعديل ألبوم إعلامي: (.+)$/,
    en: (m) => `Updated album: ${m[1]}`,
  },
  {
    re: /^حذف ألبوم إعلامي: (.+)$/,
    en: (m) => `Deleted album: ${m[1]}`,
  },
  {
    re: /^استرجاع ألبوم إعلامي: (.+)$/,
    en: (m) => `Restored album: ${m[1]}`,
  },

  // ---- MediaCategoryModel ----
  {
    re: /^إضافة فئة إعلامية: (.+)$/,
    en: (m) => `Created media category: ${m[1]}`,
  },
  {
    re: /^تعديل فئة إعلامية: (.+)$/,
    en: (m) => `Updated media category: ${m[1]}`,
  },
  {
    re: /^حذف فئة إعلامية: (.+)$/,
    en: (m) => `Deleted media category: ${m[1]}`,
  },

  // ---- ProgramActivityImage ----
  {
    re: /^صورة نشاط برنامج: (.+) \/ نشاط (\d+)$/,
    en: (m) => `Program activity image: ${m[1]} / activity ${m[2]}`,
  },
  {
    re: /^حذف صورة نشاط برنامج: (.+) \/ نشاط (\d+)$/,
    en: (m) =>
      `Deleted program activity image: ${m[1]} / activity ${m[2]}`,
  },

  // ---- IpWhitelist ----
  {
    re: /^إضافة IP للقائمة البيضاء: (.+)$/,
    en: (m) => `Added IP to whitelist: ${m[1]}`,
  },
  {
    re: /^حذف IP من القائمة البيضاء: (.+)$/,
    en: (m) => `Removed IP from whitelist: ${m[1]}`,
  },

  // ---- Office ----
  {
    re: /^إضافة مكتب: (.+)$/,
    en: (m) => `Created office: ${m[1]}`,
  },
  {
    re: /^تعديل مكتب: (.+)$/,
    en: (m) => `Updated office: ${m[1]}`,
  },
  {
    re: /^حذف مكتب: (.+)$/,
    en: (m) => `Deleted office: ${m[1]}`,
  },
  {
    re: /^استرجاع مكتب: (.+)$/,
    en: (m) => `Restored office: ${m[1]}`,
  },

  // ---- FileUpload (security audit summaries written by the
  // upload validator + media/batch upload route) ----
  {
    re: /^رفع ملف: (.+)$/,
    en: (m) => `Uploaded file: ${m[1]}`,
  },
  {
    re: /^رفع صورة: (.+)$/,
    en: (m) => `Uploaded image: ${m[1]}`,
  },

  // ---- Permission ----
  {
    re: /^إنشاء صلاحية جديدة: (.+) \((.+)\)$/,
    en: (m) => `Created permission: ${m[1]} (${m[2]})`,
  },
  {
    re: /^تعديل صلاحية: (.+) \((.+)\)$/,
    en: (m) => `Updated permission: ${m[1]} (${m[2]})`,
  },
  {
    re: /^حذف صلاحية: (.+) \((.+)\)$/,
    en: (m) => `Deleted permission: ${m[1]} (${m[2]})`,
  },

  // ---- BlogPost ----
  {
    re: /^إضافة تدوينة \(مسودة\): (.+)$/,
    en: (m) => `Created blog post (draft): ${m[1]}`,
  },
  {
    re: /^نشر تدوينة: (.+)$/,
    en: (m) => `Published blog post: ${m[1]}`,
  },
  {
    re: /^إخفاء تدوينة: (.+)$/,
    en: (m) => `Unpublished blog post: ${m[1]}`,
  },
  {
    re: /^حذف تدوينة: (.+)$/,
    en: (m) => `Deleted blog post: ${m[1]}`,
  },
  {
    re: /^استرجاع تدوينة: (.+)$/,
    en: (m) => `Restored blog post: ${m[1]}`,
  },
  {
    re: /^تعديل تدوينة: (.+)$/,
    en: (m) => `Updated blog post: ${m[1]}`,
  },

  // ---- MediaItem ----
  {
    re: /^إضافة وسيلة إعلامية: (.+)$/,
    en: (m) => `Created media item: ${m[1]}`,
  },
  {
    re: /^حذف وسيلة إعلامية: (.+)$/,
    en: (m) => `Deleted media item: ${m[1]}`,
  },
  {
    re: /^استرجاع وسيلة إعلامية: (.+)$/,
    en: (m) => `Restored media item: ${m[1]}`,
  },
  {
    re: /^تعديل وسيلة إعلامية: (.+)$/,
    en: (m) => `Updated media item: ${m[1]}`,
  },
  {
    re: /^نشر: (.+)$/,
    en: (m) => `Published: ${m[1]}`,
  },
  {
    re: /^إخفاء: (.+)$/,
    en: (m) => `Unpublished: ${m[1]}`,
  },

  // ---- DonationAccount ----
  {
    re: /^إضافة حساب تبرع: (.+)$/,
    en: (m) => `Created donation account: ${m[1]}`,
  },
  {
    re: /^حذف حساب تبرع: (.+)$/,
    en: (m) => `Deleted donation account: ${m[1]}`,
  },
  {
    re: /^استرجاع حساب تبرع: (.+)$/,
    en: (m) => `Restored donation account: ${m[1]}`,
  },
  {
    re: /^تعديل حساب تبرع: (.+)$/,
    en: (m) => `Updated donation account: ${m[1]}`,
  },

  // ---- Section ----
  {
    re: /^إضافة قسم: (.+)$/,
    en: (m) => `Created section: ${m[1]}`,
  },
  {
    re: /^حذف قسم: (.+)$/,
    en: (m) => `Deleted section: ${m[1]}`,
  },
  {
    re: /^استرجاع قسم: (.+)$/,
    en: (m) => `Restored section: ${m[1]}`,
  },
  {
    re: /^تعديل قسم: (.+)$/,
    en: (m) => `Updated section: ${m[1]}`,
  },

  // ---- ContactMessage ----
  {
    re: /^رسالة تواصل جديدة من (.+)$/,
    en: (m) => `New contact message from ${m[1]}`,
  },
  {
    re: /^قراءة رسالة من: (.+)$/,
    en: (m) => `Read message from: ${m[1]}`,
  },
  {
    re: /^تحديث حالة رسالة \((.+?)\): (.+)$/,
    en: (m) => `Updated message status (${m[1]}): ${m[2]}`,
  },
  {
    re: /^حذف رسالة من: (.+)$/,
    en: (m) => `Deleted message from: ${m[1]}`,
  },

  // ---- DonationProof (round 18 — these were missing, leaving the
  // EN locale showing raw Arabic summaries like "تأكيد إثبات تبرع —
  // من: محمد الخير". Added all 6 status transitions + the
  // "start review" + "delete proof" + "create proof" summaries.
  // The status summaries come from STATUS_SUMMARIES in
  // src/app/api/admin/proofs/[id]/route.ts.)
  {
    re: /^تأكيد إثبات تبرع — من: (.+)$/,
    en: (m) => `Confirmed donation proof — from: ${m[1]}`,
  },
  {
    re: /^رفض إثبات تبرع — من: (.+)$/,
    en: (m) => `Rejected donation proof — from: ${m[1]}`,
  },
  {
    re: /^إلغاء إثبات تبرع — من: (.+)$/,
    en: (m) => `Cancelled donation proof — from: ${m[1]}`,
  },
  {
    re: /^وضع إثبات التبرع قيد المراجعة — من: (.+)$/,
    en: (m) => `Marked donation proof as under review — from: ${m[1]}`,
  },
  {
    re: /^إرجاع إثبات التبرع إلى قيد الانتظار — من: (.+)$/,
    en: (m) => `Returned donation proof to pending — from: ${m[1]}`,
  },
  {
    re: /^بدء مراجعة إثبات تبرع من: (.+)$/,
    en: (m) => `Started reviewing donation proof from: ${m[1]}`,
  },
  {
    re: /^حذف إثبات تبرع من: (.+)$/,
    en: (m) => `Deleted donation proof from: ${m[1]}`,
  },
  {
    re: /^تحديث ملاحظة مراجعة إثبات تبرع \((.+)\)$/,
    en: (m) => `Updated donation proof review note (${m[1]})`,
  },
  {
    re: /^إثبات تبرع جديد من (.+?) عبر (.+)$/,
    en: (m) => `New donation proof from ${m[1]} via ${m[2]}`,
  },

  // ---- SECURITY_EVENT (round 18 — these were missing) ----
  // Written by change-pin / verify-pin / 2fa-verify-login on
  // per-account lockouts. The summary embeds the admin email.
  {
    re: /^قفل التحقق الثنائي بعد 5 محاولات فاشلة: (.+)$/,
    en: (m) => `2FA verification locked after 5 failed attempts: ${m[1]}`,
  },
  {
    re: /^قفل تغيير PIN بعد 5 محاولات فاشلة: (.+)$/,
    en: (m) => `PIN change locked after 5 failed attempts: ${m[1]}`,
  },

  // ---- NewsletterSubscriber ----
  {
    re: /^اشتراك جديد في النشرة البريدية: (.+)$/,
    en: (m) => `New newsletter subscription: ${m[1]}`,
  },
  {
    re: /^إعادة تفعيل مشترك: (.+)$/,
    en: (m) => `Reactivated subscriber: ${m[1]}`,
  },
  {
    re: /^إضافة مشترك يدوياً: (.+)$/,
    en: (m) => `Manually added subscriber: ${m[1]}`,
  },
  {
    re: /^تفعيل مشترك: (.+)$/,
    en: (m) => `Activated subscriber: ${m[1]}`,
  },
  {
    re: /^تعطيل مشترك: (.+)$/,
    en: (m) => `Disabled subscriber: ${m[1]}`,
  },
  {
    re: /^حذف مشترك: (.+)$/,
    en: (m) => `Deleted subscriber: ${m[1]}`,
  },

  // ---- NewsletterMessage ----
  {
    re: /^محاولة إرسال نشرة بريدية \(لا يوجد مشتركون\): (.+)$/,
    en: (m) =>
      `Attempted newsletter send (no subscribers): ${m[1]}`,
  },
  {
    re: /^إرسال نشرة بريدية إلى (\d+) مشترك \((.+?)\): (.+)$/,
    en: (m) =>
      `Sent newsletter to ${m[1]} subscriber(s) (${m[2]}): ${m[3]}`,
  },

  // ---- Notification ----
  {
    re: /^إنشاء إشعار: (.+)$/,
    en: (m) => `Created notification: ${m[1]}`,
  },
  {
    re: /^حذف إشعار: (.+)$/,
    en: (m) => `Deleted notification: ${m[1]}`,
  },

  // ---- Settings ----
  {
    re: /^تحديث الإعدادات \((\d+) مفتاح\)$/,
    en: (m) => `Updated settings (${m[1]} keys)`,
  },

  // ---- Backup ----
  {
    re: /^تصدير نسخة احتياطية كاملة بواسطة (.+)$/,
    en: (m) => `Full backup exported by ${translateAdminName(m[1])}`,
  },

  // ---- Hard delete (generic) — keep after entity-specific ones ----
  {
    re: /^حذف نهائي: (.+)$/,
    en: (m) => `Permanently deleted: ${m[1]}`,
  },

  // ---- Backup restore (long compound summary) ----
  // The full summary contains a breakdown of restored counts in
  // Arabic ("X إعداد، Y قسم، ..."). We translate the prefix and
  // also translate each count-unit word in the suffix.
  {
    re: /^استيراد نسخة احتياطية: (.+)$/,
    en: (m) => `Restored backup: ${translateBackupBreakdown(m[1])}`,
  },
];

// Sub-translator for the backup restore summary suffix. Replaces
// each Arabic unit word with its English equivalent. Order matters:
// longer phrases (e.g. "رسالة تواصل") must be replaced before
// shorter prefixes (e.g. "رسالة").
const BACKUP_UNIT_REPLACEMENTS: Array<[RegExp, string]> = [
  [/رسالة تواصل/g, "contact messages"],
  [/رسالة/g, "messages"],
  [/إعداد/g, "settings"],
  [/قسم/g, "sections"],
  [/حساب تبرع/g, "donation accounts"],
  [/تدوينة/g, "blog posts"],
  [/وسيلة/g, "media items"],
  [/مشترك/g, "subscribers"],
];

function translateBackupBreakdown(suffix: string): string {
  let out = suffix;
  for (const [re, en] of BACKUP_UNIT_REPLACEMENTS) {
    out = out.replace(re, en);
  }
  return out;
}

/**
 * Translate an Arabic activity-log summary into English using
 * pattern matching. When `locale === "ar"` the input is returned
 * unchanged. If no pattern matches, the original Arabic summary
 * is returned (better than showing a blank).
 *
 * The `action` and `entity` parameters are available for
 * disambiguation but are NOT strictly needed because each pattern
 * is unique enough on its own — kept on the signature for future
 * extensibility and to match the task spec.
 */
export function translateActivitySummary(
  summary: string,
  _action?: string,
  _entity?: string,
  locale?: AdminLocale
): string {
  if (!summary) return "";
  if (!locale || locale === "ar") return summary;

  for (const pat of SUMMARY_PATTERNS) {
    const m = summary.match(pat.re);
    if (m) return pat.en(m);
  }
  return summary;
}

// ------------------------------------------------------------
// Notification translation
// ------------------------------------------------------------
// Notifications store title + message as a pair. We match on the
// TITLE first (it's a short, stable phrase) and then translate the
// message body using a per-title pattern.

type NotificationType =
  | "INFO"
  | "SUCCESS"
  | "WARNING"
  | "ERROR"
  | "NEW_MESSAGE"
  | "NEW_SUBSCRIBER"
  | "NEW_DONATION"
  | "SYSTEM";

interface NotificationPattern {
  // Match the Arabic title (anchored). Use `null` to match any title.
  titleRe: RegExp | null;
  // Match the Arabic message (anchored) with capture groups for the
  // dynamic parts.
  messageRe: RegExp;
  // English templates.
  enTitle: string;
  enMessage: (m: RegExpMatchArray) => string;
}

const NOTIFICATION_PATTERNS: NotificationPattern[] = [
  // Login (INFO + title "تسجيل دخول جديد")
  {
    titleRe: /^تسجيل دخول جديد$/,
    messageRe: /^قام (.+?) بتسجيل الدخول باستخدام المصادقة الثنائية$/,
    enTitle: "New login",
    enMessage: (m) => `${translateAdminName(m[1])} logged in with 2FA`,
  },
  {
    titleRe: /^تسجيل دخول جديد$/,
    messageRe: /^قام (.+?) بتسجيل الدخول$/,
    enTitle: "New login",
    enMessage: (m) => `${translateAdminName(m[1])} logged in`,
  },

  // New contact message (NEW_MESSAGE)
  {
    titleRe: /^رسالة تواصل جديدة$/,
    messageRe: /^رسالة جديدة من (.+?) — (.+)$/,
    enTitle: "New contact message",
    enMessage: (m) => `New message from ${m[1]} — ${m[2]}`,
  },
  {
    titleRe: /^رسالة تواصل جديدة$/,
    messageRe: /^رسالة جديدة من (.+)$/,
    enTitle: "New contact message",
    enMessage: (m) => `New message from ${m[1]}`,
  },

  // New newsletter subscriber (NEW_SUBSCRIBER)
  {
    titleRe: /^مشترك جديد في النشرة$/,
    messageRe: /^اشترك بريد إلكتروني جديد في النشرة البريدية: (.+)$/,
    enTitle: "New newsletter subscriber",
    enMessage: (m) => `New email subscribed to the newsletter: ${m[1]}`,
  },

  // Newsletter sent (SUCCESS broadcast)
  {
    titleRe: /^تم إرسال النشرة البريدية$/,
    messageRe: /^(.+?) أرسل نشرة بريدية بعنوان "(.+?)" إلى (\d+) مشترك$/,
    enTitle: "Newsletter sent",
    enMessage: (m) =>
      `${translateAdminName(m[1])} sent the newsletter "${m[2]}" to ${m[3]} subscribers`,
  },

  // Welcome / setup notification (seeded SYSTEM notification)
  {
    titleRe: /^مرحباً بك$/,
    messageRe: /^تم إعداد لوحة التحكم بنجاح\.?$/,
    enTitle: "Welcome",
    enMessage: () => "The dashboard has been set up successfully.",
  },

  // System update notification (seeded INFO notification)
  {
    titleRe: /^تحديث النظام$/,
    messageRe: /^تم تحديث نظام الإشعارات للالتقاط اللحظي\.?$/,
    enTitle: "System Update",
    enMessage: () =>
      "The notification system has been updated for real-time capture.",
  },

  // New donation proof (NEW_DONATION) — broadcast by /api/donations/proof
  // The Arabic message is: "{name} أرسل إثبات تبرع عبر {method} — {amount}"
  // The trailing " — {amount}" segment is optional (proof may have no amount).
  {
    titleRe: /^إثبات تبرع جديد$/,
    messageRe: /^(.+?) أرسل إثبات تبرع عبر (.+?) — (.+)$/,
    enTitle: "New donation proof",
    enMessage: (m) =>
      `${m[1]} submitted a donation proof via ${m[2]} — ${m[3]}`,
  },
  {
    titleRe: /^إثبات تبرع جديد$/,
    messageRe: /^(.+?) أرسل إثبات تبرع عبر (.+)$/,
    enTitle: "New donation proof",
    enMessage: (m) =>
      `${m[1]} submitted a donation proof via ${m[2]}`,
  },
];

/**
 * Translate an Arabic notification (title + message pair) into
 * English using pattern matching. When `locale === "ar"` the input
 * is returned unchanged. If no pattern matches, the original Arabic
 * title/message are returned (better than showing a blank).
 *
 * `type` is the NotificationType enum value (INFO, NEW_MESSAGE, etc.)
 * — available for disambiguation but not currently used since the
 * title patterns are unique enough on their own.
 */
export function translateNotification(
  title: string,
  message: string,
  _type?: NotificationType | string,
  locale?: AdminLocale
): { title: string; message: string } {
  if (!locale || locale === "ar") {
    return { title, message };
  }

  for (const pat of NOTIFICATION_PATTERNS) {
    if (pat.titleRe && !pat.titleRe.test(title)) continue;
    const m = message.match(pat.messageRe);
    if (m) {
      return {
        title: pat.enTitle,
        message: pat.enMessage(m),
      };
    }
  }
  return { title, message };
}
