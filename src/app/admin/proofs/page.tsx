"use client";

import { useState, useMemo, useEffect, useRef, useCallback } from "react";
import { useFetch, apiCall } from "@/lib/admin/use-fetch";
import { adminPath } from "@/lib/admin/admin-path";
import { Modal } from "@/components/admin/modal";
import { ErrorState, EmptyState } from "@/components/admin/states";
import { SkeletonProofCards, SkeletonStatRow } from "@/components/admin/skeleton";
import { StatCard } from "@/components/shared/stat-card";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { usePinGuard } from "@/components/admin/pin-dialog";
import { useAdminLanguage } from "@/lib/admin/admin-language-provider";
import { premiumToast } from "@/lib/admin/toast";
import { registerOverlay } from "@/lib/admin/overlay-manager";
import { formatAmountWithCurrency } from "@/lib/currencies";
import { translateProofMethod } from "@/lib/admin/method-translate";
import { toast } from "sonner";
import {
  FileCheck2,
  Clock,
  BadgeCheck,
  XCircle,
  Ban,
  Search,
  Download,
  RefreshCw,
  Trash2,
  Phone,
  Copy,
  Check,
  Loader2,
  MessageCircle,
  ImageIcon,
  Eye,
  ChevronLeft,
  ExternalLink,
  StickyNote,
  Undo2,
  Hash,
} from "lucide-react";
import { cn } from "@/lib/utils";

// ============================================================
// Donation Proofs — Premium compact admin inbox (v2)
// ------------------------------------------------------------
// Receives every "إرسال إثبات التبرع" submission from the public
// /donate page (structured rows: donor, method, amount,
// reference, note, receipt screenshot) with a full review
// workflow:
//   PENDING → REVIEWED (auto on open)
//           → CONFIRMED | REJECTED  (reversible: back to pending)
//           → CANCELLED             (terminal: delete only)
//
// ACTION BUTTONS — strictly status-scoped (user spec):
//   • PENDING / REVIEWED (no decision yet):
//       confirm ✓  reject ✕  cancel ⊘  whatsapp  view  delete
//   • CONFIRMED / REJECTED (decision made):
//       back-to-pending ↩  delete  — everything else hidden
//   • CANCELLED (voided — terminal):
//       delete  — the ONLY remaining action
//
// + internal admin note, WhatsApp reply, CSV export, PIN-guarded
//   delete (erases donor personal data + the receipt image).
// The card list is COMPACT: 3-per-row on xl, 56px thumbnails,
// tight chips — more proofs per screen without losing the
// premium look.
// ============================================================

type ProofStatus =
  | "PENDING"
  | "REVIEWED"
  | "CONFIRMED"
  | "REJECTED"
  | "CANCELLED";

type DecisionStatus = "CONFIRMED" | "REJECTED" | "CANCELLED";

interface DonationProof {
  id: string;
  trackingCode: string;
  donorName: string;
  phone: string;
  method: string;
  amount: string | null;
  currency: string | null;
  reference: string | null;
  note: string | null;
  imageUrl: string | null;
  status: ProofStatus;
  adminNote: string | null;
  reviewedBy: string | null;
  reviewerNameAr: string | null;
  reviewerNameEn: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

// ============================================================
// buildProofWhatsAppMessage — Premium, status-aware donor reply
// ------------------------------------------------------------
// Builds a professional Arabic/English WhatsApp message tailored to
// the proof's current status. The admin clicks "رد عبر واتساب" and
// wa.me opens with the full message pre-filled — the donor sees a
// polished, on-brand reply that includes:
//   • A respectful greeting with the donor's name
//   • The decision (confirmed / rejected / received / cancelled)
//   • The amount + currency + method + reference (when available)
//   • The review date (when decided)
//   • A clear "what happens next" or "what to do" section
//   • A professional signature from the organization
//
// Templates are deliberately long and Premium — matching the user's
// spec ("رسالة احترافية وPremium"). WhatsApp's URL limit is ~10KB so
// the message always fits.
// ============================================================
function buildProofWhatsAppMessage(
  proof: DonationProof,
  locale: "ar" | "en",
  methodLabel?: string,
): string {
  const amountLabel = proof.amount
    ? formatAmountWithCurrency(proof.amount, proof.currency)
    : "";
  const refLabel = proof.reference ? proof.reference : "";
  // Use the locale-translated method label (the donor may have
  // submitted either the Arabic or English bank name; we render
  // in the active admin locale). Falls back to the raw stored
  // value when no translation is provided (the caller can pass
  // the already-translated string, or omit it for the legacy path).
  const methodLabelResolved = methodLabel || proof.method;
  const dateLabel = proof.reviewedAt
    ? new Date(proof.reviewedAt).toLocaleDateString(
        locale === "ar" ? "ar-SD" : "en-GB",
        { year: "numeric", month: "long", day: "numeric" }
      )
    : new Date(proof.createdAt).toLocaleDateString(
        locale === "ar" ? "ar-SD" : "en-GB",
        { year: "numeric", month: "long", day: "numeric" }
      );

  if (locale === "ar") {
    const org = "منظمة بلد الخير للسلام والتنمية";
    const signature = `مع خالص الشكر والتقدير،\nفريق ${org}`;

    switch (proof.status) {
      case "CONFIRMED":
        return [
          `السلام عليكم ${proof.donorName} 🌙`,
          ``,
          `نتشرف بإعلامكم بأنه تم التحقق من إثبات تبرعكم الكريم لـ${org}، وتم تأكيد استلام المبلغ${amountLabel ? ` ${amountLabel}` : ""} عبر ${methodLabelResolved}.`,
          ``,
          `✅ حالة التبرع: مؤكد`,
          `📅 تاريخ التحقق: ${dateLabel}`,
          refLabel ? `🧾 رقم العملية: ${refLabel}` : ``,
          ``,
          `تبرعكم سيصل مباشرةً لأسرنا المستفيدة من برامج الأمن الغذائي والاستجابة الطارئة والتمكين الاقتصادي. جزاكم الله خيراً على كرمكم وسخائكم — أنتم شركاؤنا في صناعة الأمل.`,
          ``,
          `للاستفسار يرجى التواصل معنا عبر هذا الرقم.`,
          ``,
          signature,
        ]
          .filter((line) => line !== `` || true) // keep blank lines for spacing
          .join("\n");

      case "REJECTED":
        return [
          `السلام عليكم ${proof.donorName} 🌙`,
          ``,
          `شكراً لكم على إرسال إثبات تبرعكم إلى ${org}.`,
          ``,
          `بعد مراجعة الإثبات الخاص${amountLabel ? ` بالمبلغ ${amountLabel}` : ""} عبر ${methodLabelResolved}${refLabel ? ` (رقم العملية: ${refLabel})` : ""}، نأسف لإبلاغكم بأنه لم نتمكن من التحقق منه. قد يكون السبب أحد ما يلي:`,
          `• عدم وضوح صورة الإيصال أو عدم اكتمال بياناته`,
          `• اختلاف المبلغ المُحوّل عن المبلغ المذكور في الإثبات`,
          `• انتهاء صلاحية الإيصال أو تكرار العملية`,
          ``,
          `ندعوكم لإعادة إرسال إثبات تبرع واضح ومكتمل من خلال صفحة التبرع على موقعنا، أو التواصل معنا مباشرةً لتوضيح التفاصيل. سيسعدنا استقبال تبرعكم وتأكيد إثباته في أقرب وقت.`,
          ``,
          `نقدّر صبركم وتعاونكم معنا في خدمة المستفيدين.`,
          ``,
          `مع خالص الاحترام،\nفريق ${org}`,
        ].join("\n");

      case "CANCELLED":
        return [
          `السلام عليكم ${proof.donorName} 🌙`,
          ``,
          `نعلمكم بأنه تم إلغاء إثبات التبرع${amountLabel ? ` الخاص بالمبلغ ${amountLabel}` : ""} عبر ${methodLabelResolved}${refLabel ? ` (رقم العملية: ${refLabel})` : ""} المُرسل إلى ${org}.`,
          ``,
          `إذا كان لديك أي استفسار حول سبب الإلغاء، أو إذا كنت ترغب في إرسال إثبات جديد، يرجى التواصل معنا أو زيارة صفحة التبرع على موقعنا.`,
          ``,
          `شكراً لتفهمكم وتعاونكم معنا.`,
          ``,
          `مع الاحترام،\nفريق ${org}`,
        ].join("\n");

      default:
        // PENDING or REVIEWED — the "we received your proof, we're checking" message
        return [
          `السلام عليكم ${proof.donorName} 🌙`,
          ``,
          `شكراً لإرسال إثبات تبرعك إلى ${org}. تم استلام إثبات تبرعك${amountLabel ? ` بمبلغ ${amountLabel}` : ""} عبر ${methodLabelResolved}${refLabel ? ` (رقم العملية: ${refLabel})` : ""}، وسيقوم فريقنا بالتحقق منه في أقرب وقت ممكن.`,
          ``,
          `⏳ حالة التبرع: قيد المراجعة`,
          `📅 تاريخ الإرسال: ${dateLabel}`,
          ``,
          `سنعود إليك عبر هذا الرقم فور اكتمال التحقق. شكراً لصبركم وكرمكم في دعم برامجنا الإنسانية.`,
          ``,
          `مع خالص التقدير،\nفريق ${org}`,
        ].join("\n");
    }
  }

  // English
  const org = "Balad Alkheir Organization for Peace & Development";
  const signature = `With sincere gratitude,\nThe ${org} team`;

  switch (proof.status) {
    case "CONFIRMED":
      return [
        `Dear ${proof.donorName} 🌙`,
        ``,
        `We are pleased to inform you that your donation proof to ${org} has been verified, and we confirm receipt of${amountLabel ? ` ${amountLabel}` : ""} via ${methodLabelResolved}.`,
        ``,
        `✅ Donation status: Confirmed`,
        `✓ Verification date: ${dateLabel}`,
        refLabel ? `🧾 Transaction ref: ${refLabel}` : ``,
        ``,
        `Your contribution will reach the families we serve through our food security, emergency response, and economic empowerment programs. Thank you for your generosity — you are our partner in creating hope.`,
        ``,
        `For any inquiries, please reach us via this number.`,
        ``,
        signature,
      ].join("\n");

    case "REJECTED":
      return [
        `Dear ${proof.donorName} 🌙`,
        ``,
        `Thank you for submitting your donation proof to ${org}.`,
        ``,
        `After reviewing the proof${amountLabel ? ` for ${amountLabel}` : ""} via ${methodLabelResolved}${refLabel ? ` (ref: ${refLabel})` : ""}, we regret to inform you that we were unable to verify it. The possible reasons are:`,
        `• The receipt image was unclear or incomplete`,
        `• The transferred amount did not match the amount stated in the proof`,
        `• The receipt has expired or is a duplicate transaction`,
        ``,
        `We invite you to resubmit a clear, complete donation proof through the donation page on our website, or contact us directly to clarify the details. We would be happy to receive your donation and confirm its proof as soon as possible.`,
        ``,
        `We appreciate your patience and cooperation in serving our beneficiaries.`,
        ``,
        `With sincere respect,\nThe ${org} team`,
      ].join("\n");

    case "CANCELLED":
      return [
        `Dear ${proof.donorName} 🌙`,
        ``,
        `We are writing to inform you that the donation proof${amountLabel ? ` for ${amountLabel}` : ""} via ${methodLabelResolved}${refLabel ? ` (ref: ${refLabel})` : ""} submitted to ${org} has been cancelled.`,
        ``,
        `If you have any questions about the cancellation, or if you would like to submit a new proof, please contact us or visit the donation page on our website.`,
        ``,
        `Thank you for your understanding and cooperation.`,
        ``,
        `With respect,\nThe ${org} team`,
      ].join("\n");

    default:
      // PENDING or REVIEWED
      return [
        `Dear ${proof.donorName} 🌙`,
        ``,
        `Thank you for submitting your donation proof to ${org}. We have received your proof${amountLabel ? ` for ${amountLabel}` : ""} via ${methodLabelResolved}${refLabel ? ` (ref: ${refLabel})` : ""}, and our team will verify it as soon as possible.`,
        ``,
        `⏳ Donation status: Under review`,
        `✓ Submitted on: ${dateLabel}`,
        ``,
        `We will reach out via this number as soon as verification is complete. Thank you for your patience and generosity in supporting our humanitarian programs.`,
        ``,
        `With sincere appreciation,\nThe ${org} team`,
      ].join("\n");
  }
}

interface ProofsResponse {
  items: DonationProof[];
  stats: {
    total: number;
    pending: number;
    reviewed: number;
    confirmed: number;
    rejected: number;
    cancelled: number;
  };
  total: number;
  page: number;
  totalPages: number;
}

// ---------- Status presentation (shared by cards + modal) ----------

const STATUS_STYLE: Record<
  ProofStatus,
  { chip: string; dot: string; labelAr: string; labelEn: string }
> = {
  PENDING: {
    chip: "bg-gold-50 text-gold-700 border-gold-200",
    dot: "bg-gold-500",
    labelAr: "جديد",
    labelEn: "New",
  },
  REVIEWED: {
    chip: "bg-blue-50 text-blue-700 border-blue-200",
    dot: "bg-blue-500",
    labelAr: "قيد المراجعة",
    labelEn: "In review",
  },
  CONFIRMED: {
    chip: "bg-green-50 text-green-700 border-green-200",
    dot: "bg-green-500",
    labelAr: "مؤكد",
    labelEn: "Confirmed",
  },
  REJECTED: {
    chip: "bg-coral-400/10 text-coral-600 border-coral-400/20",
    dot: "bg-coral-500",
    labelAr: "مرفوض",
    labelEn: "Rejected",
  },
  CANCELLED: {
    chip: "bg-slate-100 text-slate-600 border-slate-300",
    dot: "bg-slate-500",
    labelAr: "ملغي",
    labelEn: "Cancelled",
  },
};

function StatusChip({
  status,
  locale,
  size = "sm",
}: {
  status: ProofStatus;
  locale: "ar" | "en";
  size?: "sm" | "md";
}) {
  const s = STATUS_STYLE[status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border font-bold flex-shrink-0",
        s.chip,
        size === "md" ? "px-3 py-1.5 text-xs" : "px-2 py-0.5 text-[10px]"
      )}
    >
      <span className={cn("w-1.5 h-1.5 rounded-full", s.dot)} />
      {locale === "ar" ? s.labelAr : s.labelEn}
    </span>
  );
}

function timeAgo(dateStr: string, locale: "ar" | "en"): string {
  const date = new Date(dateStr);
  const diff = Math.floor((Date.now() - date.getTime()) / 1000);
  if (locale === "ar") {
    if (diff < 60) return "الآن";
    if (diff < 3600) return `قبل ${Math.floor(diff / 60)} دقيقة`;
    if (diff < 86400) return `قبل ${Math.floor(diff / 3600)} ساعة`;
    if (diff < 2592000) return `قبل ${Math.floor(diff / 86400)} يوم`;
    return date.toLocaleDateString("ar-EG");
  }
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 2592000) return `${Math.floor(diff / 86400)}d ago`;
  return date.toLocaleDateString("en-US");
}

function formatFullDate(dateStr: string, locale: "ar" | "en"): string {
  return new Date(dateStr).toLocaleString(
    locale === "ar" ? "ar-EG" : "en-US",
    {
      dateStyle: "medium",
      timeStyle: "short",
    }
  );
}

// Donor avatar — colored disc with the donor's initial (no photos
// for donors; premium + privacy-safe).
function DonorAvatar({ name }: { name: string }) {
  const initial = name.trim().charAt(0).toUpperCase() || "؟";
  return (
    <div
      className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 text-white font-bold text-[11px] shadow-md"
      style={{
        background: "linear-gradient(135deg, #1E6B5C, #2D8B6E)",
      }}
      aria-hidden="true"
    >
      {initial}
    </div>
  );
}

/** Proof is awaiting a decision → full action set is available. */
function isUndecided(status: ProofStatus): boolean {
  return status === "PENDING" || status === "REVIEWED";
}

export default function ProofsPage() {
  const { t, locale, dir } = useAdminLanguage();
  const isRtl = dir === "rtl";
  const { requirePin } = usePinGuard();

  const [statusTab, setStatusTab] = useState<"all" | ProofStatus>("all");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [tick, setTick] = useState(0);

  // Detail modal state
  const [viewing, setViewing] = useState<DonationProof | null>(null);
  const [noteDraft, setNoteDraft] = useState("");
  const [noteSaving, setNoteSaving] = useState(false);
  const [actionId, setActionId] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<DecisionStatus | null>(
    null
  );
  // Card-level decision target (the quick CANCEL button is terminal —
  // it opens the same confirm dialog the modal uses, scoped to the
  // card's proof instead of `viewing`).
  const [confirmTarget, setConfirmTarget] = useState<DonationProof | null>(
    null
  );
  const [confirming, setConfirming] = useState(false);

  // Delete flow
  const [deleteTarget, setDeleteTarget] = useState<DonationProof | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Image lightbox
  const [lightbox, setLightbox] = useState<string | null>(null);

  // LIGHTBOX — shared overlay-stack participation (freeze fix):
  // the lightbox now registers with the overlay manager, so (a) it
  // closes on Escape when it is the topmost layer (it previously had
  // NO keyboard handler at all), and (b) an Esc pressed while it is
  // open can never cascade into closing the proof modal beneath it
  // (the modal used to close first and leave this lightbox orphaned
  // on a scroll-unlocked body). The counted scroll lock is released
  // exactly when the last overlay closes.
  useEffect(() => {
    if (!lightbox) return;
    return registerOverlay(() => setLightbox(null));
  }, [lightbox]);

  // Export
  const [exporting, setExporting] = useState(false);

  // Debounce the search input (300ms) so typing stays responsive
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => setDebouncedSearch(search), 300);
    return () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    };
  }, [search]);

  const query = useMemo(() => {
    const params = new URLSearchParams({
      page: "1",
      limit: "100",
      _: String(tick),
    });
    if (statusTab !== "all") params.set("status", statusTab);
    if (debouncedSearch.trim())
      params.set("search", debouncedSearch.trim());
    return `/api/admin/proofs?${params.toString()}`;
  }, [statusTab, debouncedSearch, tick]);

  const { data, loading, error } = useFetch<ProofsResponse>(query);
  // Memoize the proofs array so the useEffect dependency doesn't
  // change on every render (the data?.items || [] expression would
  // otherwise create a new array reference each render).
  const proofs = useMemo(() => data?.items || [], [data]);
  const stats = data?.stats;

  // ============================================================
  // Method translation — render each proof's `method` label in the
  // active admin locale (the donor may have submitted it in either
  // Arabic or English; the admin always sees their active language).
  // Async lookup with the in-memory accounts cache; updates the
  // local map state once translations resolve.
  // ============================================================
  const [methodLabels, setMethodLabels] = useState<Record<string, string>>({});
  useEffect(() => {
    if (proofs.length === 0) return;
    let active = true;
    (async () => {
      const entries = await Promise.all(
        proofs.map(async (p) => [p.id, await translateProofMethod(p.method, locale)] as const)
      );
      if (active) {
        setMethodLabels((prev) => {
          const next = { ...prev };
          for (const [id, label] of entries) next[id] = label;
          return next;
        });
      }
    })();
    return () => {
      active = false;
    };
  }, [proofs, locale]);

  // Helper: get the localized method label for a proof (falls back
  // to the raw stored value when the async lookup hasn't resolved).
  const getMethodLabel = useCallback(
    (p: DonationProof) => methodLabels[p.id] ?? p.method,
    [methodLabels]
  );

  // Also translate the viewing (modal) proof's method — re-runs
  // whenever `viewing` or `locale` changes so the modal updates on
  // language switch even when the proof isn't in the visible list.
  const [viewingMethodLabel, setViewingMethodLabel] = useState<string>("");
  useEffect(() => {
    if (!viewing) {
      setViewingMethodLabel("");
      return;
    }
    let active = true;
    (async () => {
      const label = await translateProofMethod(viewing.method, locale);
      if (active) setViewingMethodLabel(label);
    })();
    return () => {
      active = false;
    };
  }, [viewing, locale]);

  const refresh = useCallback(() => setTick((c) => c + 1), []);

  // ---------- Open a proof (auto PENDING → REVIEWED server-side) ----------
  const openProof = async (proof: DonationProof) => {
    setViewing(proof);
    setNoteDraft(proof.adminNote ?? "");
    if (proof.status === "PENDING") {
      try {
        const res = await apiCall<{ item: DonationProof }>(
          `/api/admin/proofs/${proof.id}`,
          "PATCH",
          { status: "REVIEWED" }
        );
        if (res.success) {
          setViewing(res.data?.item ?? { ...proof, status: "REVIEWED" });
          refresh();
        } else {
          refresh();
        }
      } catch {
        refresh();
      }
    }
  };

  // ---------- Status change ----------
  // Defense-in-depth: apiCall already settles (bounded AbortController
  // timeouts) and never throws, but ANY unexpected throw here would
  // strand `confirming` forever and re-freeze the page — so every
  // busy-flag is reset in a finally block, no matter what.
  const runStatusChange = async (
    target: DonationProof,
    status: ProofStatus
  ) => {
    setConfirming(true);
    try {
      const res = await apiCall<{ item: DonationProof }>(
        `/api/admin/proofs/${target.id}`,
        "PATCH",
        { status }
      );
      if (res.success) {
        const updated = res.data?.item ?? { ...target, status };
        if (viewing?.id === target.id) setViewing(updated);
        setConfirmAction(null);
        setConfirmTarget(null);
        // Premium toast with a "Notify donor via WhatsApp" action for
        // terminal decisions — the donor gets a polished message
        // instantly, the admin doesn't need to hunt for the WhatsApp
        // button after the decision. (Toast API: a 4th-arg action with
        // an onClick label renders a tappable button.)
        if (status === "CONFIRMED" || status === "REJECTED" || status === "CANCELLED") {
          premiumToast.success(t.proofs.statusChanged, {
            action: {
              label: t.proofs.notifyDonor,
              onClick: () => replyWhatsApp(updated),
            },
          });
        } else {
          premiumToast.success(t.proofs.statusChanged);
        }
        refresh();
      } else {
        premiumToast.error(res.error || t.common.errorOccurred);
        setConfirmAction(null);
        setConfirmTarget(null);
      }
    } catch {
      premiumToast.error(t.common.errorOccurred);
      setConfirmAction(null);
      setConfirmTarget(null);
    } finally {
      setConfirming(false);
    }
  };

  // Decisions go through a confirm dialog first (explicit intent).
  // From the MODAL → applies to `viewing`; from a CARD quick-button
  // (terminal cancel) → applies to `confirmTarget`.
  const handleStatusChange = (status: DecisionStatus, target?: DonationProof) => {
    setConfirmTarget(target ?? null);
    setConfirmAction(status);
  };

  // Quick status change from the card (no modal) — same never-stuck
  // guarantee: `actionId` (the card's spinner) always clears.
  const quickStatus = async (proof: DonationProof, status: ProofStatus) => {
    setActionId(proof.id);
    try {
      const res = await apiCall<{ item: DonationProof }>(
        `/api/admin/proofs/${proof.id}`,
        "PATCH",
        { status }
      );
      if (res.success) {
        const updated = res.data?.item ?? { ...proof, status };
        if (viewing?.id === proof.id) setViewing(updated);
        premiumToast.success(t.proofs.statusChanged);
        refresh();
      } else {
        premiumToast.error(res.error || t.common.errorOccurred);
      }
    } catch {
      premiumToast.error(t.common.errorOccurred);
    } finally {
      setActionId(null);
    }
  };

  // ---------- Admin note ----------
  const saveNote = async () => {
    if (!viewing) return;
    setNoteSaving(true);
    try {
      const res = await apiCall<{ item: DonationProof }>(
        `/api/admin/proofs/${viewing.id}`,
        "PATCH",
        { adminNote: noteDraft }
      );
      if (res.success) {
        setViewing(res.data?.item ?? { ...viewing, adminNote: noteDraft });
        premiumToast.success(t.proofs.noteSaved);
        refresh();
      } else {
        premiumToast.error(res.error || t.common.errorOccurred);
      }
    } catch {
      premiumToast.error(t.common.errorOccurred);
    } finally {
      setNoteSaving(false);
    }
  };

  // ---------- Delete (PIN-guarded) ----------
  const runDelete = () => {
    const target = deleteTarget;
    if (!target) return;
    requirePin(async () => {
      setDeleting(true);
      setActionId(target.id);
      try {
        const res = await apiCall(`/api/admin/proofs/${target.id}`, "DELETE");
        if (res.success) {
          premiumToast.deleted(t.common.deleteSuccess);
          setDeleteTarget(null);
          if (viewing?.id === target.id) setViewing(null);
          refresh();
        } else {
          premiumToast.error(res.error || t.common.errorOccurred);
        }
      } catch {
        premiumToast.error(t.common.errorOccurred);
      } finally {
        setActionId(null);
        setDeleting(false);
      }
    });
  };

  // ---------- WhatsApp reply (Premium, status-aware) ----------
  // Generates a professional Arabic/English WhatsApp message tailored to
  // the proof's CURRENT status, then opens wa.me with the message pre-
  // filled. The admin never has to type the donor's name, amount, or
  // reference manually — the template weaves them in. Includes the
  // organization name, a tasteful status emoji, the decision context,
  // and a professional signature.
  const replyWhatsApp = (proof: DonationProof) => {
    const phone = proof.phone.replace(/[^\d+]/g, "");
    // Pass the locale-translated method label so the WhatsApp message
    // uses the active admin language's bank/wallet name (matches what
    // the admin sees on the screen).
    const methodLabel =
      proof.id === viewing?.id ? viewingMethodLabel : getMethodLabel(proof);
    const text = buildProofWhatsAppMessage(proof, locale, methodLabel);
    window.open(
      `https://wa.me/${phone.replace(/^\+/, "")}?text=${encodeURIComponent(text)}`,
      "_blank",
      "noopener,noreferrer"
    );
    premiumToast.info(t.proofs.notifySent);
  };

  const copyPhone = async (proof: DonationProof) => {
    try {
      await navigator.clipboard.writeText(proof.phone);
      toast.success(t.common.copied);
    } catch {
      premiumToast.error(locale === "ar" ? t.common.copy : "Copy failed");
    }
  };

  // ---------- CSV export ----------
  const handleExport = async () => {
    setExporting(true);
    try {
      const params = new URLSearchParams();
      if (statusTab !== "all") params.set("status", statusTab);
      if (debouncedSearch.trim())
        params.set("search", debouncedSearch.trim());
      const qs = params.toString();
      const res = await fetch(
        `/api/admin/proofs/export${qs ? `?${qs}` : ""}`,
        { cache: "no-store" }
      );
      if (res.status === 401) {
        window.location.href = adminPath("/login");
        return;
      }
      if (!res.ok) {
        toast.error(t.common.errorOccurred);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const disposition = res.headers.get("Content-Disposition") || "";
      const match = disposition.match(/filename="?([^"]+)"?/);
      a.download = match ? match[1] : "donation-proofs.csv";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success(locale === "ar" ? "تم تنزيل الملف" : "File downloaded");
    } catch {
      toast.error(t.common.errorOccurred);
    } finally {
      setExporting(false);
    }
  };

  const tabs = useMemo(
    () => [
      {
        key: "all" as const,
        label: t.proofs.tabAll,
        count: stats?.total ?? 0,
      },
      {
        key: "PENDING" as const,
        label: t.proofs.tabPending,
        count: stats?.pending ?? 0,
      },
      {
        key: "REVIEWED" as const,
        label: t.proofs.tabReviewed,
        count: stats?.reviewed ?? 0,
      },
      {
        key: "CONFIRMED" as const,
        label: t.proofs.tabConfirmed,
        count: stats?.confirmed ?? 0,
      },
      {
        key: "REJECTED" as const,
        label: t.proofs.tabRejected,
        count: stats?.rejected ?? 0,
      },
      {
        key: "CANCELLED" as const,
        label: t.proofs.tabCancelled,
        count: stats?.cancelled ?? 0,
      },
    ],
    [t, stats]
  );

  const showSkeleton = loading && !data;
  const filteredEmpty = !loading && proofs.length === 0;
  const isFiltered = statusTab !== "all" || debouncedSearch.trim() !== "";

  return (
    <div className="space-y-4">
      {/* ============ Header ============ */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink flex items-center gap-2.5">
            <span
              className="w-9 h-9 rounded-xl flex items-center justify-center shadow-md"
              style={{
                background: "linear-gradient(135deg, #1E6B5C, #2D8B6E)",
                color: "white",
              }}
            >
              <FileCheck2 className="h-5 w-5" />
            </span>
            {t.proofs.title}
          </h1>
          <p className="text-sm text-ink-soft mt-1.5">{t.proofs.subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleExport}
            disabled={exporting || (stats?.total ?? 0) === 0}
            className="h-10 px-3 flex items-center justify-center rounded-xl bg-white border border-brand-100 hover:bg-brand-50 transition text-xs font-bold text-brand-700 disabled:opacity-50 disabled:cursor-not-allowed gap-1.5"
            title={t.proofs.export}
          >
            {exporting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            <span className="hidden sm:inline">{t.proofs.export}</span>
          </button>
          <button
            onClick={refresh}
            className="w-10 h-10 flex items-center justify-center rounded-xl bg-white border border-brand-100 hover:bg-brand-50 transition"
            aria-label={t.common.refresh}
            title={t.common.refresh}
          >
            <RefreshCw
              className={cn("h-4 w-4 text-brand-600", loading && "animate-spin")}
            />
          </button>
        </div>
      </div>

      {/* ============ Connected-to-site ribbon (compact) ============ */}
      <div className="flex items-center gap-3 p-3 rounded-xl bg-gradient-to-l from-brand-50/80 to-gold-50/40 border border-brand-100">
        <div className="w-8 h-8 rounded-lg bg-white flex items-center justify-center flex-shrink-0 shadow-sm">
          <ExternalLink className="h-4 w-4 text-brand-600" />
        </div>
        <p className="text-xs font-bold text-ink flex items-center gap-2 min-w-0 flex-wrap">
          {t.proofs.connectedFrom}
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-green-50 text-green-700 text-[10px] font-bold border border-green-200">
            <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
            /donate
          </span>
          <span className="hidden lg:inline text-[11px] text-ink-soft font-medium">
            — {t.proofs.connectedHint}
          </span>
        </p>
      </div>

      {/* ============ Stats (5 — compact row) ============ */}
      {showSkeleton ? (
        <SkeletonStatRow count={5} />
      ) : (
        stats && (
          <div className="stat-stagger grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
            <StatCard
              label={t.proofs.statTotal}
              value={stats.total}
              icon={FileCheck2}
              color="brand"
              subtitle={t.proofs.filterDateHint}
            />
            <StatCard
              label={t.proofs.statPending}
              value={stats.pending}
              icon={Clock}
              color="gold"
              subtitle={t.proofs.tabPending}
            />
            <StatCard
              label={t.proofs.statConfirmed}
              value={stats.confirmed}
              icon={BadgeCheck}
              color="green"
              subtitle={t.proofs.tabConfirmed}
            />
            <StatCard
              label={t.proofs.statRejected}
              value={stats.rejected}
              icon={XCircle}
              color="coral"
              subtitle={t.proofs.tabRejected}
            />
            <StatCard
              label={t.proofs.statCancelled}
              value={stats.cancelled}
              icon={Ban}
              color="blue"
              subtitle={t.proofs.tabCancelled}
            />
          </div>
        )
      )}

      {/* ============ Tabs + Search ============ */}
      <div className="flex flex-col md:flex-row md:items-center gap-3">
        <div
          className="flex items-center gap-1.5 overflow-x-auto admin-scrollbar pb-1 md:pb-0"
          role="tablist"
          aria-label={t.common.status}
        >
          {tabs.map((tab) => (
            <button
              key={tab.key}
              role="tab"
              aria-selected={statusTab === tab.key}
              onClick={() => setStatusTab(tab.key)}
              className={cn(
                "flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all border",
                statusTab === tab.key
                  ? "bg-brand-600 text-white border-brand-600 shadow-md"
                  : "bg-white text-ink-soft border-brand-100 hover:bg-brand-50 hover:text-brand-700"
              )}
            >
              {tab.label}
              <span
                className={cn(
                  "px-1.5 py-0.5 rounded-md text-[10px] font-bold min-w-6",
                  statusTab === tab.key
                    ? "bg-white/20 text-white"
                    : "bg-brand-50 text-brand-700"
                )}
              >
                {tab.count}
              </span>
            </button>
          ))}
        </div>

        <div className="relative md:ms-auto flex-1 md:max-w-xs">
          <Search
            className={cn(
              "absolute top-1/2 -translate-y-1/2 h-4 w-4 text-ink-soft/60",
              isRtl ? "right-3" : "left-3"
            )}
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.proofs.search}
            className="w-full h-10 rounded-xl bg-white border border-brand-100 text-sm text-ink placeholder:text-ink-soft/60 focus:outline-none focus:ring-2 focus:ring-brand-200 focus:border-brand-300 transition ps-9 pe-9"
            aria-label={t.proofs.search}
          />
          {search && (
            <button
              onClick={() => setSearch("")}
              className={cn(
                "absolute top-1/2 -translate-y-1/2 w-5 h-5 flex items-center justify-center text-ink-soft/60 hover:text-ink",
                isRtl ? "left-3" : "right-3"
              )}
              aria-label={t.common.cancel}
            >
              <XCircle className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* ============ Content — compact premium cards ============ */}
      {error ? (
        <ErrorState message={error} onRetry={refresh} />
      ) : showSkeleton ? (
        <SkeletonProofCards count={6} />
      ) : filteredEmpty ? (
        <EmptyState
          icon={FileCheck2}
          title={isFiltered ? t.proofs.emptyFiltered : t.proofs.empty}
          message={isFiltered ? undefined : t.proofs.emptyHint}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {proofs.map((proof) => {
            const busy = actionId === proof.id;
            const undecided = isUndecided(proof.status);
            const decided =
              proof.status === "CONFIRMED" || proof.status === "REJECTED";
            return (
              <article
                key={proof.id}
                className={cn(
                  "group bg-white rounded-xl border border-brand-50 overflow-hidden shadow-sm",
                  "hover:shadow-md hover:border-brand-200 transition-all flex",
                  proof.status === "CANCELLED" && "opacity-[0.82]"
                )}
              >
                {/* Receipt thumbnail — click opens lightbox / proof */}
                <button
                  onClick={() =>
                    proof.imageUrl ? setLightbox(proof.imageUrl) : openProof(proof)
                  }
                  className="relative w-[76px] flex-shrink-0 bg-gradient-to-br from-brand-50 to-cream-dark flex items-center justify-center overflow-hidden"
                  style={{ minHeight: 116 }}
                  aria-label={t.proofs.viewProof}
                >
                  {proof.imageUrl ? (
                    <img
                      src={proof.imageUrl}
                      alt={`${t.proofs.receiptImage} — ${proof.donorName}`}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      loading="lazy"
                    />
                  ) : (
                    <div className="text-center p-1.5">
                      <ImageIcon className="h-6 w-6 text-brand-200 mx-auto" />
                      <p className="text-[9px] text-ink-soft/70 mt-0.5 font-medium">
                        {t.proofs.noImage}
                      </p>
                    </div>
                  )}
                  <span className="absolute bottom-1 inset-x-1 py-0.5 rounded-lg bg-black/60 text-white text-[9px] font-bold opacity-0 group-hover:opacity-100 transition flex items-center justify-center gap-1">
                    <Eye className="h-2.5 w-2.5" />
                    {t.proofs.viewProof}
                  </span>
                </button>

                {/* Body — click opens the proof (buttons stop propagation) */}
                <div
                  className="flex-1 p-3 min-w-0 flex flex-col cursor-pointer"
                  onClick={() => openProof(proof)}
                  title={t.proofs.viewProof}
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <DonorAvatar name={proof.donorName} />
                      <div className="min-w-0">
                        <h3
                          className="font-bold text-[13px] text-ink truncate group-hover:text-brand-700 transition"
                          title={proof.donorName}
                        >
                          {proof.donorName}
                        </h3>
                        <p
                          className="text-[10px] text-ink-soft truncate mt-0.5 flex items-center gap-1"
                          dir="ltr"
                        >
                          <Phone className="h-2.5 w-2.5 flex-shrink-0" />
                          {proof.phone}
                        </p>
                      </div>
                    </div>
                    <StatusChip status={proof.status} locale={locale} />
                  </div>

                  <div className="flex items-center gap-1 flex-wrap mt-2">
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-brand-50 text-brand-700 text-[9px] font-bold max-w-full truncate">
                      {getMethodLabel(proof)}
                    </span>
                    {proof.amount && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-gold-50 text-gold-700 text-[9px] font-bold tabular-nums" dir="ltr">
                        {formatAmountWithCurrency(proof.amount, proof.currency)}
                      </span>
                    )}
                    {proof.reference && (
                      <span
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-cream-dark text-ink-soft text-[9px] font-bold max-w-[90px] truncate"
                        title={proof.reference}
                        dir="ltr"
                      >
                        #{proof.reference}
                      </span>
                    )}
                  </div>

                  {/* Status-scoped action bar (see header comment) */}
                  <div
                    className="flex items-center justify-between mt-auto pt-2.5 gap-1.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <span className="text-[9px] text-ink-soft/80 font-medium">
                      {timeAgo(proof.createdAt, locale)}
                    </span>
                    <div className="flex items-center gap-1">
                      {undecided && (
                        <>
                          {/* Quick confirm */}
                          <button
                            onClick={() => quickStatus(proof, "CONFIRMED")}
                            disabled={busy}
                            title={t.proofs.confirmProof}
                            aria-label={t.proofs.confirmProof}
                            className="w-7 h-7 flex items-center justify-center rounded-lg bg-green-50 text-green-600 hover:bg-green-100 transition disabled:opacity-50"
                          >
                            {busy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <BadgeCheck className="h-3.5 w-3.5" />
                            )}
                          </button>
                          {/* Quick reject */}
                          <button
                            onClick={() => quickStatus(proof, "REJECTED")}
                            disabled={busy}
                            title={t.proofs.rejectProof}
                            aria-label={t.proofs.rejectProof}
                            className="w-7 h-7 flex items-center justify-center rounded-lg bg-coral-400/10 text-coral-500 hover:bg-coral-400/20 transition disabled:opacity-50"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                          </button>
                          {/* Quick cancel (void — terminal): opens a
                              confirm dialog, NOT an instant apply */}
                          <button
                            onClick={() =>
                              handleStatusChange("CANCELLED", proof)
                            }
                            disabled={busy}
                            title={t.proofs.cancelProof}
                            aria-label={t.proofs.cancelProof}
                            className="w-7 h-7 flex items-center justify-center rounded-lg bg-slate-100 text-slate-500 hover:bg-slate-200 transition disabled:opacity-50"
                          >
                            <Ban className="h-3.5 w-3.5" />
                          </button>
                          {/* WhatsApp */}
                          <button
                            onClick={() => replyWhatsApp(proof)}
                            title={t.proofs.whatsappReply}
                            aria-label={t.proofs.whatsappReply}
                            className="w-7 h-7 flex items-center justify-center rounded-lg bg-brand-50 text-brand-600 hover:bg-brand-100 transition"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                          </button>
                          {/* View */}
                          <button
                            onClick={() => openProof(proof)}
                            title={t.proofs.viewProof}
                            aria-label={t.proofs.viewProof}
                            className="h-7 px-2 flex items-center justify-center gap-1 rounded-lg bg-brand-600 text-white text-[9px] font-bold hover:bg-brand-700 transition"
                          >
                            <Eye className="h-3 w-3" />
                          </button>
                        </>
                      )}
                      {decided && (
                        /* Back to pending — the only undo for a decision */
                        <button
                          onClick={() => quickStatus(proof, "PENDING")}
                          disabled={busy}
                          title={t.proofs.revertPending}
                          aria-label={t.proofs.revertPending}
                          className="h-7 px-2.5 flex items-center justify-center gap-1 rounded-lg bg-white border border-gold-200 text-gold-700 hover:bg-gold-50 transition text-[9px] font-bold disabled:opacity-50"
                        >
                          {busy ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Undo2 className="h-3 w-3" />
                          )}
                          <span className="hidden sm:inline">
                            {t.proofs.revertPending}
                          </span>
                        </button>
                      )}
                      {/* Delete — available in EVERY status */}
                      <button
                        onClick={() => setDeleteTarget(proof)}
                        title={t.common.delete}
                        aria-label={t.common.delete}
                        className="w-7 h-7 flex items-center justify-center rounded-lg bg-coral-400/10 text-coral-500 hover:bg-coral-400/20 transition"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* ============ Detail modal ============ */}
      <Modal
        open={!!viewing}
        onClose={() => setViewing(null)}
        title={`${t.proofs.viewProof} — ${viewing?.donorName ?? ""}`}
        size="lg"
      >
        {viewing && (
          <div className="space-y-5">
            {/* Status header + tracking code (round 19) */}
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                <StatusChip status={viewing.status} locale={locale} size="md" />
                {/* Tracking code badge — always visible in the modal so
                    the admin can read/share it with the donor */}
                {viewing.trackingCode && (
                  <a
                    href={`/track?code=${viewing.trackingCode}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gold-50 border border-gold-200 text-gold-800 text-[11px] font-bold hover:bg-gold-100 transition font-mono tracking-wider"
                    title={locale === "ar" ? "فتح صفحة المتابعة" : "Open tracking page"}
                  >
                    <Hash className="h-3 w-3" />
                    {viewing.trackingCode}
                  </a>
                )}
              </div>
              <span className="text-[11px] text-ink-soft">
                {t.proofs.submittedAt}: {formatFullDate(viewing.createdAt, locale)}
              </span>
            </div>

            {/* Donor + method info grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3.5 rounded-xl bg-white border border-brand-50">
                <p className="text-[10px] font-bold text-ink-soft uppercase tracking-wide mb-1">
                  {t.proofs.donorName}
                </p>
                <p className="text-sm font-bold text-ink">{viewing.donorName}</p>
              </div>
              <div className="p-3.5 rounded-xl bg-white border border-brand-50">
                <p className="text-[10px] font-bold text-ink-soft uppercase tracking-wide mb-1">
                  {t.proofs.phone}
                </p>
                <div className="flex items-center gap-2">
                  <p className="text-sm font-bold text-ink" dir="ltr">
                    {viewing.phone}
                  </p>
                  <button
                    onClick={() => copyPhone(viewing)}
                    className="w-6 h-6 flex items-center justify-center rounded-md bg-brand-50 text-brand-600 hover:bg-brand-100 transition"
                    aria-label={t.proofs.copyPhone}
                    title={t.proofs.copyPhone}
                  >
                    <Copy className="h-3 w-3" />
                  </button>
                  <button
                    onClick={() => replyWhatsApp(viewing)}
                    className="w-6 h-6 flex items-center justify-center rounded-md bg-brand-50 text-brand-600 hover:bg-brand-100 transition"
                    aria-label={t.proofs.whatsappReply}
                    title={t.proofs.whatsappReply}
                  >
                    <MessageCircle className="h-3 w-3" />
                  </button>
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-white border border-brand-50">
                <p className="text-[10px] font-bold text-ink-soft uppercase tracking-wide mb-1">
                  {t.proofs.method}
                </p>
                <p className="text-sm font-bold text-ink">{viewingMethodLabel || viewing.method}</p>
              </div>
              <div className="p-3.5 rounded-xl bg-white border border-brand-50">
                <p className="text-[10px] font-bold text-ink-soft uppercase tracking-wide mb-1">
                  {t.proofs.amount}
                </p>
                <p
                  className="text-sm font-bold text-gold-700 tabular-nums"
                  dir="ltr"
                >
                  {viewing.amount
                    ? formatAmountWithCurrency(viewing.amount, viewing.currency)
                    : "—"}
                </p>
              </div>
              {viewing.reference && (
                <div className="p-3.5 rounded-xl bg-white border border-brand-50">
                  <p className="text-[10px] font-bold text-ink-soft uppercase tracking-wide mb-1">
                    {t.proofs.reference}
                  </p>
                  <p className="text-sm font-bold text-ink" dir="ltr">
                    {viewing.reference}
                  </p>
                </div>
              )}
              <div className="p-3.5 rounded-xl bg-white border border-brand-50">
                <p className="text-[10px] font-bold text-ink-soft uppercase tracking-wide mb-1">
                  {t.proofs.reviewedAt}
                </p>
                <p className="text-sm text-ink">
                  {viewing.reviewedAt
                    ? formatFullDate(viewing.reviewedAt, locale)
                    : "—"}
                  {(viewing.reviewerNameAr || viewing.reviewerNameEn) && (
                    <span className="text-ink-soft text-[11px] block mt-0.5">
                      {t.proofs.reviewedBy}:{" "}
                      {locale === "ar"
                        ? viewing.reviewerNameAr
                        : viewing.reviewerNameEn}
                    </span>
                  )}
                </p>
              </div>
            </div>

            {/* Donor note */}
            {viewing.note && (
              <div className="p-3.5 rounded-xl bg-gold-50/60 border border-gold-200">
                <p className="text-[10px] font-bold text-gold-700 uppercase tracking-wide mb-1">
                  {t.proofs.donorNote}
                </p>
                <p className="text-sm text-ink leading-relaxed whitespace-pre-wrap">
                  {viewing.note}
                </p>
              </div>
            )}

            {/* Receipt image */}
            {viewing.imageUrl && (
              <div>
                <p className="text-[10px] font-bold text-ink-soft uppercase tracking-wide mb-2 flex items-center gap-1.5">
                  <ImageIcon className="h-3.5 w-3.5" />
                  {t.proofs.receiptImage}
                </p>
                <button
                  onClick={() => setLightbox(viewing.imageUrl)}
                  className="block w-full rounded-xl overflow-hidden border border-brand-100 group"
                >
                  <img
                    src={viewing.imageUrl}
                    alt={`${t.proofs.receiptImage} — ${viewing.donorName}`}
                    className="w-full max-h-72 object-contain bg-cream group-hover:scale-[1.02] transition-transform duration-300"
                  />
                </button>
                <a
                  href={viewing.imageUrl}
                  download
                  className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold text-brand-600 hover:text-brand-700 hover:underline"
                  onClick={(e) => e.stopPropagation()}
                >
                  <Download className="h-3.5 w-3.5" />
                  {t.proofs.downloadImage}
                </a>
              </div>
            )}

            {/* Admin note */}
            <div>
              <p className="text-[10px] font-bold text-ink-soft uppercase tracking-wide mb-2 flex items-center gap-1.5">
                <StickyNote className="h-3.5 w-3.5" />
                {t.proofs.adminNote}
              </p>
              <textarea
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder={t.proofs.adminNoteHint}
                rows={3}
                maxLength={1000}
                className="w-full rounded-xl border border-brand-100 bg-white text-sm text-ink placeholder:text-ink-soft/60 focus:outline-none focus:ring-2 focus:ring-brand-200 focus:border-brand-300 transition p-3 resize-y"
                dir={isRtl ? "rtl" : "ltr"}
              />
              <div className="flex items-center justify-between mt-2">
                <span className="text-[10px] text-ink-soft/70">
                  {noteDraft.length}/1000
                </span>
                <button
                  onClick={saveNote}
                  disabled={noteSaving || noteDraft === (viewing.adminNote ?? "")}
                  className="h-9 px-4 flex items-center gap-1.5 rounded-xl bg-white border border-brand-200 text-xs font-bold text-brand-700 hover:bg-brand-50 transition disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {noteSaving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Check className="h-3.5 w-3.5" />
                  )}
                  {t.proofs.adminNoteSave}
                </button>
              </div>
            </div>

            {/* ============ Review actions — strictly status-scoped ============
                • PENDING / REVIEWED → confirm | reject | cancel (+ mark reviewed)
                • CONFIRMED / REJECTED → back-to-pending only
                • CANCELLED → nothing (delete stays, pinned to the end) */}
            <div className="flex items-center gap-2 flex-wrap pt-1 border-t border-brand-100">
              {isUndecided(viewing.status) && (
                <>
                  <button
                    onClick={() => handleStatusChange("CONFIRMED")}
                    disabled={confirming}
                    className="h-10 px-4 flex items-center gap-1.5 rounded-xl text-xs font-bold text-white shadow-md transition hover:shadow-lg hover:-translate-y-0.5 disabled:opacity-50"
                    style={{ background: "linear-gradient(135deg, #2D8B6E, #1E6B5C)" }}
                  >
                    <BadgeCheck className="h-4 w-4" />
                    {t.proofs.confirmProof}
                  </button>
                  <button
                    onClick={() => handleStatusChange("REJECTED")}
                    disabled={confirming}
                    className="h-10 px-4 flex items-center gap-1.5 rounded-xl text-xs font-bold text-white shadow-md transition hover:shadow-lg hover:-translate-y-0.5 disabled:opacity-50"
                    style={{ background: "linear-gradient(135deg, #D45D3E, #B04A30)" }}
                  >
                    <XCircle className="h-4 w-4" />
                    {t.proofs.rejectProof}
                  </button>
                  <button
                    onClick={() => handleStatusChange("CANCELLED")}
                    disabled={confirming}
                    className="h-10 px-4 flex items-center gap-1.5 rounded-xl bg-white border border-slate-300 text-slate-600 text-xs font-bold hover:bg-slate-50 transition disabled:opacity-50"
                    title={t.proofs.cancelDesc}
                  >
                    <Ban className="h-4 w-4" />
                    {t.proofs.cancelProof}
                  </button>
                  {viewing.status === "PENDING" && (
                    <button
                      onClick={() => quickStatus(viewing, "REVIEWED")}
                      disabled={confirming}
                      className="h-10 px-4 flex items-center gap-1.5 rounded-xl bg-white border border-blue-200 text-xs font-bold text-blue-700 hover:bg-blue-50 transition disabled:opacity-50"
                    >
                      <Clock className="h-4 w-4" />
                      {t.proofs.markReviewed}
                    </button>
                  )}
                </>
              )}
              {(viewing.status === "REVIEWED" ||
                viewing.status === "CONFIRMED" ||
                viewing.status === "REJECTED") && (
                <button
                  onClick={() => quickStatus(viewing, "PENDING")}
                  disabled={confirming}
                  className="h-10 px-4 flex items-center gap-1.5 rounded-xl bg-white border border-gold-200 text-xs font-bold text-gold-700 hover:bg-gold-50 transition disabled:opacity-50"
                >
                  <Clock className="h-4 w-4" />
                  {t.proofs.revertPending}
                </button>
              )}
              {/* Delete — the ONE action that survives every status */}
              <button
                onClick={() => setDeleteTarget(viewing)}
                className={cn(
                  "h-10 px-4 flex items-center gap-1.5 rounded-xl bg-white border border-coral-400/30 text-xs font-bold text-coral-600 hover:bg-coral-400/10 transition",
                  isUndecided(viewing.status) ? "ms-auto" : undefined
                )}
              >
                <Trash2 className="h-4 w-4" />
                {t.common.delete}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* ============ Image lightbox ============ */}
      {lightbox && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={t.proofs.receiptImage}
          onClick={() => setLightbox(null)}
        >
          <div
            className="relative max-w-3xl w-full"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={lightbox}
              alt={t.proofs.receiptImage}
              className="w-full max-h-[80vh] object-contain rounded-2xl shadow-2xl"
            />
            <div className="mt-3 flex items-center justify-center gap-2">
              <a
                href={lightbox}
                download
                className="h-10 px-4 flex items-center gap-1.5 rounded-xl bg-white text-xs font-bold text-ink hover:bg-cream transition"
              >
                <Download className="h-4 w-4 text-brand-600" />
                {t.proofs.downloadImage}
              </a>
              <button
                onClick={() => setLightbox(null)}
                className="h-10 px-4 flex items-center gap-1.5 rounded-xl bg-white/10 text-white text-xs font-bold hover:bg-white/20 transition border border-white/20"
              >
                <ChevronLeft className="h-4 w-4" />
                {t.common.close}
              </button>
            </div>
            <button
              onClick={() => setLightbox(null)}
              className="absolute -top-3 -end-3 w-9 h-9 flex items-center justify-center rounded-full bg-white text-ink shadow-lg hover:bg-cream transition"
              aria-label={t.common.close}
            >
              <XCircle className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}

      {/* ============ Confirm status dialog (3 decisions) ============ */}
      <ConfirmDialog
        open={confirmAction !== null}
        onClose={() => {
          setConfirmAction(null);
          setConfirmTarget(null);
        }}
        onConfirm={() => {
          const target = confirmTarget ?? viewing;
          if (confirmAction && target) runStatusChange(target, confirmAction);
        }}
        title={
          confirmAction === "CONFIRMED"
            ? t.proofs.confirmTitle
            : confirmAction === "REJECTED"
              ? t.proofs.rejectTitle
              : t.proofs.cancelTitle
        }
        description={
          confirmAction === "CONFIRMED"
            ? t.proofs.confirmDesc
            : confirmAction === "REJECTED"
              ? t.proofs.rejectDesc
              : t.proofs.cancelDesc
        }
        confirmLabel={t.common.confirm}
        cancelLabel={t.common.cancel}
        variant={confirmAction === "REJECTED" ? "danger" : "default"}
        loading={confirming}
      />

      {/* ============ Delete dialog ============ */}
      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={runDelete}
        title={t.proofs.deleteTitle}
        description={t.proofs.deleteDesc}
        confirmLabel={t.common.delete}
        cancelLabel={t.common.cancel}
        variant="danger"
        loading={deleting}
      />
    </div>
  );
}
