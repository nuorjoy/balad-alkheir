"use client";

import { useState, useRef, useId, Children, cloneElement, isValidElement } from "react";
import {
  Mail,
  MapPin,
  Building2,
  User,
  Phone,
  Link as LinkIcon,
  Tag,
  MessageSquare,
  Send,
  ShieldCheck,
  Clock,
  Loader2,
} from "lucide-react";
import { useLanguage } from "@/components/providers/language-provider";
import { useSiteSettings } from "@/components/providers/site-settings-provider";
import { useSiteSection, useIsSectionHidden } from "@/components/providers/site-sections-provider";
import {
  useOffices,
  officeAddress,
  officeLabel,
  type PublicOffice,
} from "@/components/providers/offices-provider";
import { DEFAULT_SITE_SETTINGS } from "@/lib/site-settings";
import { Reveal } from "./reveal";
import { toast } from "sonner";
import {
  WhatsAppIcon,
  FacebookIcon,
  InstagramIcon,
  XTwitterIcon,
  TikTokIcon,
  YouTubeIcon,
  TelegramIcon,
  LinkedInIcon,
  SnapchatIcon,
  ThreadsIcon,
  PinterestIcon,
  DiscordIcon,
} from "./icons";

// Sanitize input to prevent XSS — basic client-side, real validation is server-side.
function sanitize(str: string): string {
  return str.replace(/[<>]/g, "").slice(0, 500);
}

/**
 * Premium WhatsApp display formatting — groups the digits so the
 * number reads at a glance ("+249 12 345 6789"). The href keeps
 * the raw digits (wa.me format); only the VISIBLE text is grouped.
 */
function formatWhatsappDisplay(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return raw;
  // Sudan: 249 + 9 national digits → +249 12 345 6789
  if (digits.startsWith("249") && digits.length === 12) {
    return `+249 ${digits.slice(3, 5)} ${digits.slice(5, 8)} ${digits.slice(8)}`;
  }
  // Generic: groups of 3 from the left (+44 791 123 456…)
  const groups: string[] = [];
  for (let i = 0; i < digits.length; i += 3) {
    groups.push(digits.slice(i, i + 3));
  }
  return `+${groups.join(" ")}`;
}

export function ContactSection() {
  const { t, dir } = useLanguage();
  const { settings } = useSiteSettings();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const c = t.contact;
  const isAr = dir === "rtl";

  // Admin-editable content (Section slug "contact").
  const sec = useSiteSection("contact");

  // Admin Hide/Show: the section vanishes from the live site
  // when the admin hides it in the control panel (all hooks above
  // run unconditionally — Rules of Hooks respected).
  const hidden = useIsSectionHidden("contact");

  // Office locations — the SINGLE SOURCE OF TRUTH is the admin
  // /admin/offices manager (headquarters + branches across states
  // and localities). Falls back to the legacy section text fields
  // while loading / when no offices exist so the block never gaps.
  const { offices: officeList } = useOffices();
  const locale: "ar" | "en" = isAr ? "ar" : "en";
  const useLegacyOffices = officeList.length === 0;

  // Early-out AFTER all hooks (hidden section renders nothing).
  if (hidden) return null;
  const contactTag = sec?.fields.tag || c.tag;
  const contactTitle = (sec?.title || c.title).trim() || c.title;
  const contactSubtitle = sec?.fields.subtitle || c.subtitle;
  const contactHq = sec?.fields.headquarters || c.headquartersValue;
  const contactSubOffice = sec?.fields.subOffice || c.subOfficeValue;

  // Pull org contact info from settings (with seed-level defaults)
  const orgWhatsapp = settings.org_whatsapp || DEFAULT_SITE_SETTINGS.org_whatsapp;
  const orgEmail = settings.org_email || DEFAULT_SITE_SETTINGS.org_email;

  // The offices block: 4+ offices scroll inside a fixed-height
  // container (custom scrollbar) so a long branch list never
  // stretches the contact column out of balance with the form.
  const officesScroll = officeList.length > 4;

  const renderOfficeCard = (o: PublicOffice) => (
    <ContactCard
      key={o.id}
      icon={
        o.isHeadquarters ? (
          <MapPin className="h-5 w-5" />
        ) : (
          <Building2 className="h-5 w-5" />
        )
      }
      iconBg={
        o.isHeadquarters
          ? "bg-gold-100 text-gold-500"
          : "bg-brand-50 text-brand-500"
      }
      label={officeLabel(o, locale, {
        headquarters: c.headquarters,
        branch: c.officeBranch,
      })}
      value={officeAddress(o, locale)}
      badge={o.isHeadquarters}
    />
  );

  const validate = (formData: FormData): boolean => {
    const next: Record<string, string> = {};
    const name = (formData.get("name") as string)?.trim() ?? "";
    const phone = (formData.get("phone") as string)?.trim() ?? "";
    const message = (formData.get("message") as string)?.trim() ?? "";
    const email = (formData.get("email") as string)?.trim() ?? "";

    if (!name) next.name = c.validation.nameRequired;
    if (!phone) next.phone = c.validation.phoneRequired;
    else if (!/^[+\d\s()-]{6,20}$/.test(phone))
      next.phone = c.validation.phoneInvalid;
    if (!message) next.message = c.validation.messageRequired;
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      next.email = c.validation.emailInvalid;

    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const buildMessageBody = (formData: FormData) => {
    const name = sanitize((formData.get("name") as string).trim());
    const phone = sanitize((formData.get("phone") as string).trim());
    const email = formData.get("email")
      ? sanitize((formData.get("email") as string).trim())
      : isAr
        ? "غير متوفر"
        : "N/A";
    const social = formData.get("social")
      ? sanitize((formData.get("social") as string).trim())
      : "—";
    const subject = formData.get("subject")
      ? sanitize((formData.get("subject") as string).trim())
      : c.subjects[0];
    const message = sanitize((formData.get("message") as string).trim());

    return { name, phone, email, social, subject, message };
  };

  /**
   * Build the JSON payload for POST /api/contact.
   *
   * Unlike `buildMessageBody` (which substitutes human-readable
   * placeholders like "N/A" / "—" for empty optional fields, suitable
   * for the WhatsApp/mailto message text), this returns `""` for empty
   * optional fields so the request matches the server's zod schema —
   * `email` must be a valid email or `""`, `social` must be a valid
   * http(s) URL or `""`. The server persists empty strings as `null`.
   */
  const buildApiPayload = (formData: FormData) => {
    const get = (key: string) =>
      (formData.get(key) as string | null)?.trim() ?? "";
    return {
      name: sanitize(get("name")),
      phone: sanitize(get("phone")),
      email: get("email"),
      social: get("social"),
      subject: get("subject"),
      message: sanitize(get("message")),
    };
  };

  const sendViaWhatsApp = (formData: FormData) => {
    const { name, phone, email, social, subject, message } =
      buildMessageBody(formData);
    const text = `*${isAr ? "رسالة جديدة من موقع بلد الخير" : "New message from Balad Alkheir"}*\n\n*${c.fullName}:* ${name}\n*${c.phone}:* ${phone}\n*${c.emailOptional.replace(/ \(.*\)/, "")}:* ${email}\n*${c.social.replace(/ \(.*\)/, "")}:* ${social}\n*${c.subject}:* ${subject}\n\n*${c.message}:*\n${message}`;
    const whatsappUrl = `https://wa.me/${orgWhatsapp}?text=${encodeURIComponent(text)}`;
    window.open(whatsappUrl, "_blank", "noopener,noreferrer");
    toast.success(c.sendingWhatsapp);
  };

  const sendViaEmail = (formData: FormData) => {
    const { name, phone, email, social, subject, message } =
      buildMessageBody(formData);
    const body = `${isAr ? "رسالة جديدة من موقع بلد الخير" : "New message from Balad Alkheir"}\n\n${c.fullName}: ${name}\n${c.phone}: ${phone}\n${c.emailOptional.replace(/ \(.*\)/, "")}: ${email}\n${c.social.replace(/ \(.*\)/, "")}: ${social}\n${c.subject}: ${subject}\n\n${c.message}:\n${message}`;
    const mailtoUrl = `mailto:${orgEmail}?subject=${encodeURIComponent(c.emailSubject)}&body=${encodeURIComponent(body)}`;
    window.location.href = mailtoUrl;
    toast.success(c.sendingEmail);
  };

  const handleSubmit = async (method: "api" | "whatsapp" | "email") => {
    const form = formRef.current;
    if (!form) return;
    const formData = new FormData(form);

    if (!validate(formData)) return;

    // Secondary path: open WhatsApp / email client directly (legacy
    // behaviour, kept as an alternative to the server-side submission).
    if (method === "whatsapp") {
      sendViaWhatsApp(formData);
      return;
    }
    if (method === "email") {
      sendViaEmail(formData);
      return;
    }

    // Primary path: POST to /api/contact for server-side validation,
    // rate-limiting, DB persistence, and admin notifications.
    setSubmitting(true);
    try {
      const payload = buildApiPayload(formData);
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      // Try to parse the JSON body for all response shapes — the API
      // returns { error } for 400/429/500 and { success, whatsappUrl, ... }
      // for 200. We swallow parse errors so we can still surface a sane
      // message for non-JSON responses.
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        details?: { field: string; message: string }[];
        success?: boolean;
        whatsappUrl?: string;
      };

      if (res.ok) {
        // Success — show a success toast, then offer the WhatsApp/email
        // quick-send as a secondary "contact directly" option.
        toast.success(c.messageSent);
        if (data.whatsappUrl) {
          toast(c.orContactDirectly, {
            description: c.sendingWhatsapp,
            action: {
              label: c.methodWhatsapp,
              onClick: () =>
                window.open(data.whatsappUrl, "_blank", "noopener,noreferrer"),
            },
          });
        }
        form.reset();
        setErrors({});
      } else if (res.status === 429) {
        toast.error(data.error || (isAr ? "طلبات كثيرة جداً" : "Too many requests"));
      } else if (res.status === 400) {
        // Prefer the field-level message if available, else the top-level error.
        const fieldMsg = data.details?.[0]?.message;
        toast.error(fieldMsg || data.error || (isAr ? "بيانات غير صالحة" : "Invalid data"));
      } else {
        toast.error(data.error || (isAr ? "حدث خطأ ما" : "Something went wrong"));
      }
    } catch {
      // Network / fetch failure
      toast.error(
        isAr
          ? "تعذّر إرسال الرسالة، يرجى المحاولة لاحقاً"
          : "Failed to send your message, please try again later",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section id="contact" className="py-16 md:py-24 lg:py-28 relative overflow-hidden">
      {/* Decorative background */}
      <div className="absolute top-0 right-0 w-96 h-96 bg-brand-100 rounded-full shape-blob opacity-20 pointer-events-none" />
      <div className="absolute bottom-0 left-0 w-80 h-80 bg-gold-100 rounded-full shape-blob opacity-20 pointer-events-none" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative">
        <div className="grid lg:grid-cols-5 gap-8 lg:gap-12">
          {/* Text header — always first */}
          <Reveal className="lg:col-span-2 lg:row-span-1">
            <span className="section-tag">
              <Mail className="h-4 w-4" /> {contactTag}
            </span>
            <h2 className="font-display font-bold text-3xl md:text-4xl lg:text-5xl text-ink mb-4 leading-tight">
              {contactTitle}
            </h2>
            <p className="text-ink-soft text-base md:text-lg mb-8 leading-relaxed">
              {contactSubtitle}
            </p>
          </Reveal>

          {/* Form — mobile: second (middle), desktop: right column spanning 2 rows */}
          <Reveal className="lg:col-span-3 lg:col-start-3 lg:row-start-1 lg:row-span-2">
            <div className="relative bg-white rounded-3xl p-6 md:p-8 lg:p-10 shadow-premium border border-brand-50 overflow-hidden">
              {/* Premium decorative corner */}
              <div className="absolute top-0 inset-inline-end-0 w-32 h-32 bg-gradient-to-br from-brand-50 to-transparent rounded-bl-[3rem] pointer-events-none" />
              <div className="absolute -top-8 -end-8 w-24 h-24 bg-gold-100 rounded-full opacity-50 pointer-events-none" />

              <div className="relative">
                <h3 className="font-display font-bold text-2xl md:text-3xl text-ink mb-2">
                  {c.formTitle}
                </h3>
                <div className="w-16 h-1 bg-gradient-to-l from-brand-500 to-gold-400 rounded-full mb-6" />

                <form ref={formRef} className="space-y-5" noValidate>
                  {/* Name */}
                  <Field
                    label={c.fullName}
                    required
                    icon={<User className="h-4 w-4" />}
                    error={errors.name}
                  >
                    <input
                      type="text"
                      name="name"
                      required
                      maxLength={100}
                      className="form-input ps-11"
                      placeholder={
                        isAr ? "اكتب اسمك الكامل" : "Enter your full name"
                      }
                      aria-invalid={!!errors.name}
                    />
                  </Field>

                  {/* Phone + Email */}
                  <div className="grid sm:grid-cols-2 gap-4">
                    <Field
                      label={c.phone}
                      required
                      icon={<Phone className="h-4 w-4" />}
                      error={errors.phone}
                      help={!errors.phone ? c.phoneHelp : undefined}
                    >
                      <input
                        type="tel"
                        name="phone"
                        required
                        maxLength={20}
                        className="form-input ps-11"
                        placeholder="+249 ..."
                        dir="ltr"
                        aria-invalid={!!errors.phone}
                      />
                    </Field>
                    <Field
                      label={c.emailOptional}
                      icon={<Mail className="h-4 w-4" />}
                      error={errors.email}
                    >
                      <input
                        type="email"
                        name="email"
                        maxLength={100}
                        className="form-input ps-11"
                        placeholder="email@example.com"
                        dir="ltr"
                        aria-invalid={!!errors.email}
                      />
                    </Field>
                  </div>

                  {/* Social */}
                  <Field
                    label={c.social}
                    icon={<LinkIcon className="h-4 w-4" />}
                    help={c.socialHelp}
                  >
                    <input
                      type="url"
                      name="social"
                      maxLength={200}
                      className="form-input ps-11"
                      placeholder="https://facebook.com/username"
                      dir="ltr"
                    />
                  </Field>

                  {/* Subject */}
                  <Field label={c.subject} icon={<Tag className="h-4 w-4" />}>
                    <select
                      name="subject"
                      className="form-input ps-11"
                      defaultValue=""
                    >
                      <option value="" disabled>
                        {c.subjectPlaceholder}
                      </option>
                      {c.subjects.map((subject) => (
                        <option key={subject} value={subject}>
                          {subject}
                        </option>
                      ))}
                    </select>
                  </Field>

                  {/* Message */}
                  <Field
                    label={c.message}
                    required
                    icon={<MessageSquare className="h-4 w-4" />}
                    error={errors.message}
                  >
                    <textarea
                      name="message"
                      rows={4}
                      required
                      maxLength={1000}
                      className="form-input ps-11 resize-none"
                      placeholder={c.messagePlaceholder}
                      aria-invalid={!!errors.message}
                    />
                  </Field>

                  {/* Primary submit — POST to /api/contact for server-side
                      validation, rate-limiting, DB persistence, and admin
                      notifications. */}
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => handleSubmit("api")}
                      disabled={submitting}
                      className="btn-primary w-full justify-center !py-3.5 group disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      {submitting ? (
                        <Loader2 className="h-5 w-5 animate-spin" />
                      ) : (
                        <Send className="h-5 w-5 group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5 transition" />
                      )}
                      <span className="text-sm md:text-base">
                        {submitting ? c.submitting : c.submit}
                      </span>
                    </button>
                  </div>

                  {/* Secondary — direct WhatsApp / email quick-send
                      (kept as a "contact directly" alternative to the
                      server-side submission). */}
                  <div className="pt-4">
                    <p className="text-xs text-ink-soft mb-2 text-center">
                      {c.orContactDirectly}
                    </p>
                    <div className="grid grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => handleSubmit("whatsapp")}
                        disabled={submitting}
                        className="btn-gold justify-center !py-2.5 group disabled:opacity-60 disabled:cursor-not-allowed"
                      >
                        <WhatsAppIcon className="h-4 w-4" />
                        <span className="text-xs md:text-sm">
                          {c.methodWhatsapp}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSubmit("email")}
                        disabled={submitting}
                        className="btn-secondary bg-white text-ink border-brand-200 hover:bg-brand-50 justify-center !py-2.5 group disabled:opacity-60 disabled:cursor-not-allowed"
                      >
                        <Mail className="h-4 w-4" />
                        <span className="text-xs md:text-sm">
                          {c.methodEmail}
                        </span>
                      </button>
                    </div>
                  </div>
                </form>
              </div>
            </div>
          </Reveal>

          {/* Contact info cards — mobile: third (bottom), desktop: left column row 2 */}
          <Reveal className="lg:col-span-2 lg:row-start-2">
            {/* Offices + WhatsApp + email */}
            <div className="mb-6">
              {/* Mini header — "مكاتبنا · N" (only with managed offices) */}
              {!useLegacyOffices && (
                <div className="flex items-center gap-2 mb-3">
                  <span className="text-xs font-bold text-brand-700">
                    {c.officesTitle}
                  </span>
                  <span className="text-[10px] font-bold text-ink-soft bg-cream border border-brand-100 rounded-full px-2 py-0.5 tabular-nums">
                    {officeList.length}
                  </span>
                  <span className="flex-1 h-px bg-brand-100/70" />
                </div>
              )}
              <div
                className={
                  officesScroll
                    ? "space-y-3 max-h-96 overflow-y-auto pe-1 nice-scrollbar"
                    : "space-y-3"
                }
              >
                {useLegacyOffices ? (
                  <>
                    <ContactCard
                      icon={<MapPin className="h-5 w-5" />}
                      iconBg="bg-brand-50 text-brand-500"
                      label={c.headquarters}
                      value={contactHq}
                    />
                    <ContactCard
                      icon={<Building2 className="h-5 w-5" />}
                      iconBg="bg-gold-100 text-gold-500"
                      label={c.subOffice}
                      value={contactSubOffice}
                    />
                  </>
                ) : (
                  officeList.map(renderOfficeCard)
                )}

                {/* WhatsApp + email — values live in Settings → General
                    (org_whatsapp / org_email) and reach the site through
                    the settings provider (cache invalidated on save).
                    The href keeps the raw digits; the visible number is
                    premium-grouped. */}
                <a
                  href={`https://wa.me/${orgWhatsapp}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-4 p-4 bg-white rounded-xl border border-brand-50 card-premium group"
                >
                  <div className="w-12 h-12 bg-coral-400/20 rounded-xl flex items-center justify-center text-coral-500 flex-shrink-0 group-hover:bg-coral-400 group-hover:text-white transition">
                    <WhatsAppIcon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-ink">{c.whatsapp}</div>
                    <div
                      className="text-ink-soft text-sm tabular-nums"
                      dir="ltr"
                    >
                      {formatWhatsappDisplay(orgWhatsapp)}
                    </div>
                  </div>
                </a>
                <a
                  href={`mailto:${orgEmail}`}
                  className="flex items-center gap-4 p-4 bg-white rounded-xl border border-brand-50 card-premium group"
                >
                  <div className="w-12 h-12 bg-brand-50 rounded-xl flex items-center justify-center text-brand-500 flex-shrink-0 group-hover:bg-brand-500 group-hover:text-white transition">
                    <Mail className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-ink">{c.email}</div>
                    <div className="text-ink-soft text-sm truncate" dir="ltr">
                      {orgEmail}
                    </div>
                  </div>
                </a>
              </div>
            </div>

            {/* Trust badges */}
            <div className="flex flex-wrap gap-4 mb-6">
              <div className="flex items-center gap-2 text-xs text-ink-soft">
                <ShieldCheck className="h-4 w-4 text-brand-500" />
                {isAr ? "بياناتك آمنة ومحمية" : "Your data is secure"}
              </div>
              <div className="flex items-center gap-2 text-xs text-ink-soft">
                <Clock className="h-4 w-4 text-gold-500" />
                {isAr ? "رد خلال 24-48 ساعة" : "Reply within 24-48 hours"}
              </div>
            </div>

            {/* Social links */}
            <div className="flex items-center gap-3 flex-wrap">
              <span className="text-ink-soft text-sm font-medium">
                {t.common.followUs}
              </span>
              {[
                { Icon: FacebookIcon, label: "Facebook", href: settings.facebook_url, visible: settings.facebook_visible !== "false" },
                { Icon: XTwitterIcon, label: "X (Twitter)", href: settings.twitter_url, visible: settings.twitter_visible !== "false" },
                { Icon: InstagramIcon, label: "Instagram", href: settings.instagram_url, visible: settings.instagram_visible !== "false" },
                { Icon: TikTokIcon, label: "TikTok", href: settings.tiktok_url, visible: settings.tiktok_visible !== "false" },
                { Icon: YouTubeIcon, label: "YouTube", href: settings.youtube_url, visible: settings.youtube_visible !== "false" },
                { Icon: TelegramIcon, label: "Telegram", href: settings.telegram_url, visible: settings.telegram_visible !== "false" },
                {
                  Icon: WhatsAppIcon,
                  label: "WhatsApp",
                  href: settings.whatsapp_url || (settings.org_whatsapp ? `https://wa.me/${settings.org_whatsapp}` : ""),
                  visible: settings.whatsapp_visible !== "false",
                },
                { Icon: LinkedInIcon, label: "LinkedIn", href: settings.linkedin_url, visible: settings.linkedin_visible !== "false" },
                { Icon: SnapchatIcon, label: "Snapchat", href: settings.snapchat_url, visible: settings.snapchat_visible !== "false" },
                { Icon: ThreadsIcon, label: "Threads", href: settings.threads_url, visible: settings.threads_visible !== "false" },
                { Icon: PinterestIcon, label: "Pinterest", href: settings.pinterest_url, visible: settings.pinterest_visible !== "false" },
                { Icon: DiscordIcon, label: "Discord", href: settings.discord_url, visible: settings.discord_visible !== "false" },
              ]
                .filter(({ href, visible }) => !!href && visible)
                .map(({ Icon, label, href }) => {
                  const inner = (
                    <span className="w-10 h-10 bg-brand-50 hover:bg-brand-500 hover:text-white text-brand-500 rounded-lg flex items-center justify-center transition">
                      <Icon className="h-4 w-4" />
                    </span>
                  );
                  return (
                    <a
                      key={label}
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={label}
                    >
                      {inner}
                    </a>
                  );
                })}
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/** Premium field wrapper with icon and label */
function Field({
  label,
  required,
  icon,
  error,
  help,
  children,
}: {
  label: string;
  required?: boolean;
  icon: React.ReactNode;
  error?: string;
  help?: string;
  children: React.ReactNode;
}) {
  // A11Y FIX: the label was never programmatically associated with its
  // input (no htmlFor/id) and errors were plain <p>. Generate a stable
  // id, clone the single child control with it, and wire
  // aria-describedby to the error/help line. No visual change.
  const autoId = useId();
  const controlId = `field-${autoId}`;
  const describedBy = error
    ? `${controlId}-error`
    : help
      ? `${controlId}-help`
      : undefined;

  let control: React.ReactNode = children;
  try {
    const only = Children.only(children) as React.ReactElement<{
      id?: string;
      "aria-describedby"?: string;
    }>;
    if (isValidElement(only)) {
      control = cloneElement(only, {
        id: only.props.id ?? controlId,
        "aria-describedby": describedBy,
      });
    }
  } catch {
    // Multiple children — render as-is (no control to label).
  }

  return (
    <div>
      <label htmlFor={controlId} className="block text-sm font-medium text-ink mb-2">
        {label} {required && <span className="text-coral-500">*</span>}
      </label>
      <div className="relative">
        <span className="absolute top-1/2 -translate-y-1/2 start-3.5 text-ink-soft pointer-events-none z-10">
          {icon}
        </span>
        {control}
      </div>
      {error ? (
        <p id={`${controlId}-error`} className="text-xs text-coral-500 mt-1.5">{error}</p>
      ) : help ? (
        <p id={`${controlId}-help`} className="text-xs text-ink-soft mt-1.5">{help}</p>
      ) : null}
    </div>
  );
}

/** Contact info card */
function ContactCard({
  icon,
  iconBg,
  label,
  value,
  badge,
}: {
  icon: React.ReactNode;
  iconBg: string;
  label: string;
  value: string;
  /** Headquarters card — gold accent (border glow + HQ chip). */
  badge?: boolean;
}) {
  return (
    <div
      className={
        badge
          ? "flex items-center gap-4 p-4 bg-white rounded-xl border border-gold-200/80 shadow-[0_2px_12px_-4px_rgba(201,150,46,0.4)] card-premium"
          : "flex items-center gap-4 p-4 bg-white rounded-xl border border-brand-50 card-premium"
      }
    >
      <div
        className={`relative w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0 ${iconBg}`}
      >
        {icon}
        {badge && (
          <span
            className="absolute -top-1.5 -end-1.5 w-4 h-4 rounded-full bg-gradient-to-br from-gold-400 to-gold-500 border-2 border-white flex items-center justify-center"
            aria-hidden
          >
            <MapPin className="h-2 w-2 text-white" />
          </span>
        )}
      </div>
      <div className="min-w-0">
        <div className="font-bold text-ink">{label}</div>
        <div className="text-ink-soft text-sm">{value}</div>
      </div>
    </div>
  );
}
