"use client";

import { useState, useMemo, useRef } from "react";
import { useFetch, apiCall } from "@/lib/admin/use-fetch";
import { Modal } from "@/components/admin/modal";
import { ErrorState, EmptyState } from "@/components/admin/states";
import { SkeletonList } from "@/components/admin/skeleton";
import { StatCard } from "@/components/shared/stat-card";
import { UploadManager } from "@/components/admin/upload-manager";
import { useUploadStore } from "@/lib/admin/upload-store";
import {
  useAdminLanguage,
  getAdminName,
  getAdminTitle,
  getAdminAddress,
} from "@/lib/admin/admin-language-provider";
import { usePinGuard } from "@/components/admin/pin-dialog";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { premiumToast } from "@/lib/admin/toast";
import type { AdminDictionary, AdminLocale } from "@/lib/admin/i18n";
import { toast } from "sonner";
import {
  Plus,
  Users,
  UserCheck,
  Crown,
  Pencil,
  Trash2,
  Eye,
  Phone,
  Mail,
  Calendar,
  Loader2,
  RefreshCw,
  Power,
  Shield,
  ShieldCheck,
  ShieldAlert,
  Venus,
  Mars,
  Clock,
  CheckCircle2,
  XCircle,
  KeyRound,
  Search,
  MapPin,
  Cake,
  AtSign,
  Copy,
  Check,
  Briefcase,
} from "lucide-react";
import { cn } from "@/lib/utils";

// ============================================================
// Admins Management — Premium UI, bilingual (useAdminLanguage)
// RBAC: multi-role assignment via /api/admin/admins/[id]/roles
// ============================================================

type AdminRole = "SUPER_ADMIN" | "ADMIN" | "EDITOR";
type Gender = "MALE" | "FEMALE";

interface RbacRole {
  id: string;
  name: string;
  nameAr: string;
  nameEn: string;
  description?: string | null;
  isSystem?: boolean;
  isActive?: boolean;
}

interface AdminUser {
  id: string;
  username?: string;
  nameAr: string;
  nameEn: string;
  title: string;
  // Bilingual job title — nullable for legacy rows; required for new/edited
  titleEn?: string | null;
  // Extended profile fields
  address?: string | null;
  // Bilingual residence address — English mirror (nullable for legacy
  // rows created before addressEn existed).
  addressEn?: string | null;
  dateOfBirth?: string | null;
  // BUG FIX (round: admins badges): the Admin model no longer has a
  // legacy `role` enum — the API returns only the RBAC `roles` array.
  // The field is optional now; display code resolves the effective
  // badge via resolveAdminRole() (roles → system_admin = SUPER_ADMIN,
  // admin/executive_director = ADMIN, otherwise EDITOR).
  role?: AdminRole;
  gender: Gender;
  phone: string;
  email: string;
  photo: string | null;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
  // RBAC — populated when the admins list endpoint includes role
  // assignments (defensive: the field may be absent on older APIs).
  roles?: RbacRole[];
}

interface RolesListResponse {
  items: RbacRole[];
  total?: number;
}

interface AdminRolesResponse {
  adminId?: string;
  // Roles actually assigned to this admin — returned by
  // GET /api/admin/admins/[id]/roles since the profile-modal fix.
  roles?: RbacRole[];
  // Effective permissions (union across the assigned ACTIVE roles),
  // each with bilingual names + module so the modal renders translated
  // labels grouped by module instead of raw `module.action` codes.
  permissions?: EffectivePermission[];
  // Legacy shape (all roles + assigned flag) — retained for callers
  // that use the manage-roles picker.
  items?: RbacRole[];
  assignedCount?: number;
  permissionsCount?: number;
}

interface EffectivePermission {
  name: string;
  nameAr: string;
  nameEn: string;
  module: string;
}

interface AdminListResponse {
  items: AdminUser[];
  total: number;
  page: number;
  totalPages: number;
}

function getRoleLabel(
  role: AdminRole,
  t: AdminDictionary
): string {
  return t.admins.roles[role];
}

// BUG FIX (round: admins badges): map an admin's RBAC roles onto the
// legacy display enum. Previously every card/profile read the dead
// `admin.role` field (always undefined from the API), so the
// "Super Admins"/"Editors" stat cards showed 0 and every badge fell
// back to the EDITOR style. Resolution order:
//   system_admin role            → SUPER_ADMIN (gold/crown)
//   admin | executive_director   → ADMIN (green/shield-check)
//   any other role / no roles    → EDITOR (coral/shield)
function resolveAdminRole(admin: {
  role?: AdminRole;
  roles?: RbacRole[];
}): AdminRole {
  const roles = admin.roles ?? [];
  if (roles.some((r) => r.name === "system_admin")) return "SUPER_ADMIN";
  if (
    roles.some(
      (r) => r.name === "admin" || r.name === "executive_director"
    )
  )
    return "ADMIN";
  if (admin.role) return admin.role;
  return "EDITOR";
}

// Locale-aware role display name for an admin.
//
// The RBAC `roles` array is the source of truth for the admin's actual
// role assignment. Each RbacRole carries its own `nameAr` / `nameEn`
// strings, so the primary role name (the first entry in the array) is
// shown locale-aware via `getAdminName`.
//
// If `admin.roles` is missing or empty (e.g. legacy admin that hasn't
// been assigned any RBAC role yet), we fall back to the legacy enum
// label, which is itself translated via the `t` dictionary.
//
// Only ONE role name is shown here (the primary one) — the full list
// is rendered as small chips below the badge, already locale-aware.
function getAdminRoleLabel(
  admin: { role?: AdminRole; roles?: RbacRole[] },
  locale: AdminLocale,
  t: AdminDictionary
): string {
  if (admin.roles && admin.roles.length > 0) {
    const named = getAdminName(admin.roles[0], locale);
    if (named) return named;
  }
  // Fallback resolves the legacy display enum via RBAC (the raw
  // `role` field is dead — always undefined from the API).
  return getRoleLabel(resolveAdminRole(admin), t);
}

function RoleIcon({
  role,
  className,
}: {
  role: AdminRole;
  className?: string;
}) {
  if (role === "SUPER_ADMIN") return <Crown className={className} />;
  if (role === "ADMIN") return <ShieldCheck className={className} />;
  return <Shield className={className} />;
}

function getRoleBadgeClass(role: AdminRole): string {
  if (role === "SUPER_ADMIN")
    return "bg-gradient-to-l from-gold-400 to-gold-500 text-white";
  if (role === "ADMIN")
    return "bg-gradient-to-l from-brand-500 to-brand-600 text-white";
  return "bg-gradient-to-l from-coral-400 to-coral-500 text-white";
}

function getRoleAccentClass(role: AdminRole): string {
  if (role === "SUPER_ADMIN")
    return "from-gold-400 to-gold-500";
  if (role === "ADMIN") return "from-brand-500 to-brand-600";
  return "from-coral-400 to-coral-500";
}

function getGenderLabel(gender: Gender, t: AdminDictionary): string {
  return gender === "FEMALE" ? t.admins.fields.female : t.admins.fields.male;
}

// Premium pluralization for the officials count in the header
function officialsCountLabel(count: number, locale: AdminLocale): string {
  if (locale === "en") {
    return `${count.toLocaleString("en-US")} ${
      count === 1 ? "official" : "officials"
    }`;
  }
  if (count === 0) return "لا يوجد مسؤولون";
  if (count === 1) return "مسؤول واحد";
  if (count === 2) return "مسؤولان";
  if (count <= 10) return `${count.toLocaleString("ar-EG")} مسؤولين`;
  return `${count.toLocaleString("ar-EG")} مسؤولاً`;
}

// Premium pluralization for selected roles count
function rolesCountLabel(count: number, locale: AdminLocale): string {
  if (locale === "en") {
    return `${count} ${count === 1 ? "role selected" : "roles selected"}`;
  }
  if (count === 1) return "دور واحد محدد";
  if (count === 2) return "دوران محددان";
  return `${count.toLocaleString("ar-EG")} أدوار محددة`;
}

// ---- Bilingual contact helpers (premium profile) ----

const ARABIC_INDIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

/**
 * Converts Latin digits (0-9) to Arabic-Indic digits (٠-٩) when the
 * admin UI locale is Arabic. Phone numbers keep their logical order —
 * the value itself stays LTR-embedded so the leading "+" never flips.
 */
function toLocaleDigits(value: string, locale: AdminLocale): string {
  if (locale !== "ar") return value;
  return value.replace(/[0-9]/g, (d) => ARABIC_INDIC_DIGITS[Number(d)]);
}

/** Locale-aware module display name (falls back to the raw key). */
function moduleLabelOf(module: string, t: AdminDictionary): string {
  const known = t.roles.modules[module as keyof typeof t.roles.modules];
  return known || module;
}

// Premium pluralization for the effective-permissions count badge
function permsCountLabel(count: number, locale: AdminLocale): string {
  if (locale === "en") {
    return `${count.toLocaleString("en-US")} ${
      count === 1 ? "permission" : "permissions"
    }`;
  }
  if (count === 0) return "لا توجد صلاحيات";
  if (count === 1) return "صلاحية واحدة";
  if (count === 2) return "صلاحيتان";
  if (count <= 10) return `${count.toLocaleString("ar-EG")} صلاحيات`;
  return `${count.toLocaleString("ar-EG")} صلاحية`;
}

// Premium pluralization for the assigned-roles count badge
function assignedRolesLabel(count: number, locale: AdminLocale): string {
  if (locale === "en") {
    return `${count.toLocaleString("en-US")} ${
      count === 1 ? "role" : "roles"
    }`;
  }
  if (count === 0) return "لا توجد أدوار";
  if (count === 1) return "دور واحد";
  if (count === 2) return "دوران";
  if (count <= 10) return `${count.toLocaleString("ar-EG")} أدوار`;
  return `${count.toLocaleString("ar-EG")} دوراً`;
}

function timeAgo(dateStr: string, locale: AdminLocale): string {
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(locale === "ar" ? "ar-EG" : "en-US", {
    dateStyle: "short",
    timeStyle: "short",
  });
}

function formatDate(dateStr: string, locale: AdminLocale): string {
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString(locale === "ar" ? "ar-EG" : "en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

// Format a date-of-birth (long form) — "15 مارس 1990"
function formatBirthDate(dateStr: string, locale: AdminLocale): string {
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString(locale === "ar" ? "ar-EG" : "en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

// Precise age in years from a date-of-birth (birthday-aware, not just
// year subtraction). Returns null for invalid/future dates.
function calcAge(dateStr: string): number | null {
  const dob = new Date(dateStr);
  if (Number.isNaN(dob.getTime())) return null;
  const now = new Date();
  if (dob > now) return null;
  let age = now.getFullYear() - dob.getFullYear();
  const m = now.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < dob.getDate())) age--;
  return age >= 0 && age < 130 ? age : null;
}

// ISO yyyy-mm-dd for <input type="date"> initial values
function toDateInputValue(dateStr: string | null | undefined): string {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return "";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export default function AdminsPage() {
  const { t, locale, dir } = useAdminLanguage();
  const isRtl = dir === "rtl";
  const clearUploads = useUploadStore((s) => s.clearCompleted);
  const { requirePin } = usePinGuard();

  const [tick, setTick] = useState(0);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [searchTick, setSearchTick] = useState(0);
  const [modalOpen, setModalOpen] = useState(false);
  const [viewOpen, setViewOpen] = useState(false);
  const [viewing, setViewing] = useState<AdminUser | null>(null);
  const [editing, setEditing] = useState<AdminUser | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [actionId, setActionId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminUser | null>(null);
  const [deleting, setDeleting] = useState(false);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Fetch all available RBAC roles once (for the multi-role selector).
  const { data: rolesData } = useFetch<RolesListResponse>(
    "/api/admin/roles"
  );
  const availableRoles = rolesData?.items || [];

  const queryParams = useMemo(() => {
    const params = new URLSearchParams();
    params.set("includeDeleted", "true");
    if (debouncedSearch) params.set("search", debouncedSearch);
    params.set("limit", "100");
    params.set("_", String(tick));
    return params.toString();
  }, [debouncedSearch, tick, searchTick]);

  const { data, loading, error, refetch } = useFetch<AdminListResponse>(
    `/api/admin/admins?${queryParams}`
  );

  const admins = data?.items || [];

  const stats = useMemo(() => {
    const total = admins.length;
    const active = admins.filter((a) => a.isActive).length;
    // Resolved through the RBAC roles (the legacy `role` field is dead).
    const superAdmins =
      admins.filter((a) => resolveAdminRole(a) === "SUPER_ADMIN").length;
    const editors =
      admins.filter((a) => resolveAdminRole(a) === "EDITOR").length;
    return { total, active, superAdmins, editors };
  }, [admins]);

  const onSearchChange = (val: string) => {
    setSearch(val);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      setDebouncedSearch(val);
      setTick((tk) => tk + 1);
      setSearchTick((tk) => tk + 1);
    }, 350);
  };

  const handleToggleActive = (admin: AdminUser) => {
    requirePin(async () => {
      setActionId(admin.id);
      const res = await apiCall(`/api/admin/admins/${admin.id}`, "PUT", {
        action: admin.isActive ? "deactivate" : "activate",
      });
      setActionId(null);
      if (res.success) {
        toast.success(
          admin.isActive
            ? locale === "ar"
              ? "تم تعطيل الحساب"
              : "Account deactivated"
            : locale === "ar"
              ? "تم تفعيل الحساب"
              : "Account activated"
        );
        refetch();
      } else {
        toast.error(res.error || t.common.errorOccurred);
      }
    });
  };

  // Delete admin — opens the premium ConfirmDialog. The actual PIN-guarded
  // API call only fires when the user confirms inside the dialog.
  const handleDelete = (admin: AdminUser) => {
    setDeleteTarget(admin);
  };

  // Run the destructive flow (PIN + DELETE API) for the admin currently
  // staged in `deleteTarget`. Called by ConfirmDialog.onConfirm.
  const runDelete = async () => {
    const admin = deleteTarget;
    if (!admin) return;
    requirePin(async () => {
      setDeleting(true);
      setActionId(admin.id);
      const res = await apiCall(`/api/admin/admins/${admin.id}`, "DELETE");
      setActionId(null);
      setDeleting(false);
      if (res.success) {
        premiumToast.deleted(t.common.deleteSuccess);
        setDeleteTarget(null);
        refetch();
      } else {
        premiumToast.error(res.error || t.common.errorOccurred);
      }
    });
  };

  const openCreate = () => {
    clearUploads();
    setEditing(null);
    setModalOpen(true);
  };

  const openEdit = (admin: AdminUser) => {
    clearUploads();
    setEditing(admin);
    setModalOpen(true);
  };

  const openView = (admin: AdminUser) => {
    setViewing(admin);
    setViewOpen(true);
  };

  // Save (create + edit) — PIN-guarded. Validates inputs synchronously
  // before opening the PIN dialog so the user isn't prompted for a PIN
  // for an obviously invalid payload.
  // After saving the admin record, also persists the multi-role
  // assignment via PUT /api/admin/admins/[id]/roles (RBAC).
  const handleSubmit = (payload: AdminFormPayload) => {
    if (
      !payload.username.trim() ||
      !payload.nameAr.trim() ||
      !payload.nameEn.trim() ||
      !payload.title.trim() ||
      !payload.titleEn.trim() ||
      !payload.phone.trim() ||
      !payload.email.trim() ||
      (!editing && !payload.password.trim())
    ) {
      toast.error(t.common.required);
      return;
    }
    if (payload.titleEn.trim().length < 2) {
      toast.error(t.admins.requiredTitleEn);
      return;
    }
    if (payload.username.length < 3) {
      toast.error(locale === "ar" ? "اسم المستخدم يجب أن يكون 3 أحرف على الأقل" : "Username must be at least 3 characters");
      return;
    }
    if (!editing && payload.password.length < 8) {
      toast.error(
        locale === "ar"
          ? "كلمة المرور يجب أن تكون 8 أحرف على الأقل"
          : "Password must be at least 8 characters"
      );
      return;
    }
    if (editing && payload.password && payload.password.length < 8) {
      toast.error(
        locale === "ar"
          ? "كلمة المرور يجب أن تكون 8 أحرف على الأقل"
          : "Password must be at least 8 characters"
      );
      return;
    }
    requirePin(async () => {
      setSubmitting(true);
      if (editing) {
        const { password, roleIds, ...updateData } = payload;
        const body: Record<string, unknown> = {
          action: "update",
          ...updateData,
        };
        if (password) body.password = password;
        const res = await apiCall(
          `/api/admin/admins/${editing.id}`,
          "PUT",
          body
        );
        if (res.success) {
          // Persist RBAC role assignments (best-effort — if the
          // endpoint isn't built yet, we surface the error but the
          // admin record is already saved).
          if (roleIds.length > 0 || editing.roles) {
            const rolesRes = await apiCall(
              `/api/admin/admins/${editing.id}/roles`,
              "PUT",
              { roleIds }
            );
            if (!rolesRes.success) {
              setSubmitting(false);
              toast.error(rolesRes.error || t.common.errorOccurred);
              return;
            }
          }
          setSubmitting(false);
          toast.success(t.common.saveSuccess);
          setModalOpen(false);
          clearUploads();
          refetch();
        } else {
          setSubmitting(false);
          toast.error(res.error || t.common.errorOccurred);
        }
      } else {
        const { roleIds, ...createData } = payload;
        const res = await apiCall("/api/admin/admins", "POST", createData);
        if (res.success) {
          const newId = (res.data as { item?: { id: string } })?.item?.id;
          if (newId && roleIds.length > 0) {
            const rolesRes = await apiCall(
              `/api/admin/admins/${newId}/roles`,
              "PUT",
              { roleIds }
            );
            if (!rolesRes.success) {
              setSubmitting(false);
              toast.error(rolesRes.error || t.common.errorOccurred);
              return;
            }
          }
          setSubmitting(false);
          toast.success(t.common.saveSuccess);
          setModalOpen(false);
          clearUploads();
          refetch();
        } else {
          setSubmitting(false);
          toast.error(res.error || t.common.errorOccurred);
        }
      }
    });
  };

  return (
    <div className="space-y-5" dir={dir}>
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
              <Users className="h-5 w-5" />
            </span>
            {t.admins.title}
          </h1>
          <p className="text-sm text-ink-soft mt-1.5">
            {t.admins.subtitle} · {officialsCountLabel(data?.total ?? 0, locale)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={refetch}
            className="w-10 h-10 flex items-center justify-center rounded-xl bg-white border border-brand-100 hover:bg-brand-50 transition"
            aria-label={t.common.refresh}
            title={t.common.refresh}
          >
            <RefreshCw className="h-4 w-4 text-brand-600" />
          </button>
          <button
            onClick={openCreate}
            className="btn-gold !py-2.5 !px-4 !text-sm"
          >
            <Plus className="h-4 w-4" />
            {t.admins.add}
          </button>
        </div>
      </div>

      {/* Stats — unified Premium StatCards (was a local StatPill) */}
      <div className="stat-stagger grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard
          label={t.admins.total}
          value={stats.total}
          icon={<Users className="h-4 w-4" />}
          color="brand"
        />
        <StatCard
          label={t.admins.active}
          value={stats.active}
          icon={<UserCheck className="h-4 w-4" />}
          color="green"
        />
        <StatCard
          label={t.admins.superAdmins}
          value={stats.superAdmins}
          icon={<Crown className="h-4 w-4" />}
          color="gold"
        />
        <StatCard
          label={t.admins.editors}
          value={stats.editors}
          icon={<Shield className="h-4 w-4" />}
          color="coral"
        />
      </div>

      {/* Search */}
      <div className="bg-white rounded-2xl border border-brand-50 shadow-sm p-4">
        <div className="relative">
          <Search
            className={cn(
              "absolute top-1/2 -translate-y-1/2 h-4 w-4 text-ink-soft",
              isRtl ? "right-3" : "left-3"
            )}
          />
          <input
            type="text"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={
              locale === "ar"
                ? "ابحث بالاسم، البريد، الهاتف، المسمى الوظيفي..."
                : "Search by name, email, phone, title..."
            }
            className={cn(
              "form-input !py-2.5 !text-sm",
              isRtl ? "!pr-10" : "!pl-10"
            )}
            dir="auto"
          />
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <SkeletonList count={6} />
      ) : error ? (
        <div className="bg-white rounded-2xl border border-brand-50 shadow-sm">
          <ErrorState message={error} onRetry={refetch} />
        </div>
      ) : admins.length === 0 ? (
        <div className="bg-white rounded-2xl border border-brand-50 shadow-sm">
          <EmptyState
            icon={Users}
            title={
              locale === "ar"
                ? "لا يوجد مسؤولون"
                : "No admins found"
            }
            message={
              locale === "ar"
                ? "ابدأ بإضافة مسؤول جديد للوحة التحكم"
                : "Start by adding a new admin to the dashboard"
            }
            action={
              <button
                onClick={openCreate}
                className="btn-gold !py-2.5 !px-5 !text-sm"
              >
                <Plus className="h-4 w-4" />
                {t.admins.add}
              </button>
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {admins.map((admin) => (
            <AdminCard
              key={admin.id}
              admin={admin}
              busy={actionId === admin.id}
              locale={locale}
              t={t}
              onView={() => openView(admin)}
              onEdit={() => openEdit(admin)}
              onToggleActive={() => handleToggleActive(admin)}
              onDelete={() => handleDelete(admin)}
            />
          ))}
        </div>
      )}

      {/* View Details Modal */}
      {viewOpen && viewing && (
        <ViewAdminModal
          open={viewOpen}
          admin={viewing}
          onClose={() => setViewOpen(false)}
          t={t}
          locale={locale}
        />
      )}

      {/* Add/Edit Modal */}
      {modalOpen && (
        <AdminModal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          editing={editing}
          submitting={submitting}
          onSubmit={handleSubmit}
          t={t}
          locale={locale}
          availableRoles={availableRoles}
        />
      )}

      {/* Premium delete confirmation — replaces native confirm() */}
      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        onConfirm={runDelete}
        variant="danger"
        icon="trash"
        loading={deleting}
        title={
          locale === "ar"
            ? "حذف حساب المسؤول"
            : "Delete Official Account"
        }
        description={
          deleteTarget ? (
            <span>
              {locale === "ar" ? (
                <>
                  هل أنت متأكد من حذف حساب{" "}
                  <strong className="text-ink">
                    &quot;{getAdminName(deleteTarget, locale)}&quot;
                  </strong>
                  ؟ لا يمكن التراجع عن هذا الإجراء، وسيتم نقل الحساب إلى سلة
                  المحذوفات.
                </>
              ) : (
                <>
                  Are you sure you want to delete the account of{" "}
                  <strong className="text-ink">
                    &quot;{getAdminName(deleteTarget, locale)}&quot;
                  </strong>
                  ? This action cannot be undone — the account will be moved
                  to the trash bin.
                </>
              )}
            </span>
          ) : null
        }
        confirmLabel={locale === "ar" ? "نعم، حذف" : "Yes, delete"}
        cancelLabel={t.common.cancel}
      />
    </div>
  );
}

// ============================================================
// Gender Avatar (photo or fallback with first letter of locale name)
// ============================================================

function AdminAvatar({
  admin,
  locale,
  size = "md",
}: {
  admin: { photo: string | null; nameAr: string; nameEn: string; gender: Gender };
  locale: AdminLocale;
  size?: "sm" | "md" | "lg" | "xl";
}) {
  const sizes = {
    sm: "w-10 h-10 text-base",
    md: "w-12 h-12 text-lg",
    lg: "w-16 h-16 text-2xl",
    xl: "w-24 h-24 text-4xl",
  };
  const displayName = getAdminName(admin, locale);
  const initial = displayName?.charAt(0) || "?";
  const altName = displayName || admin.nameAr || admin.nameEn;

  if (admin.photo) {
    return (
      <img
        src={admin.photo}
        alt={altName}
        className={cn(
          "rounded-2xl object-cover border-2 border-white shadow-md flex-shrink-0",
          sizes[size]
        )}
      />
    );
  }
  return (
    <div
      className={cn(
        "rounded-2xl flex items-center justify-center text-white font-bold border-2 border-white shadow-md flex-shrink-0",
        sizes[size],
        admin.gender === "FEMALE"
          ? "bg-gradient-to-br from-gold-400 to-gold-500"
          : "bg-gradient-to-br from-brand-500 to-brand-600"
      )}
    >
      {initial}
    </div>
  );
}

// ============================================================
// Admin Card (Premium, bilingual name display)
// ============================================================

function AdminCard({
  admin,
  busy,
  locale,
  t,
  onView,
  onEdit,
  onToggleActive,
  onDelete,
}: {
  admin: AdminUser;
  busy: boolean;
  locale: AdminLocale;
  t: AdminDictionary;
  onView: () => void;
  onEdit: () => void;
  onToggleActive: () => void;
  onDelete: () => void;
}) {
  const roleLabel = getAdminRoleLabel(admin, locale, t);
  const genderLabel = getGenderLabel(admin.gender, t);

  // Locale-aware display name + job title — only the current locale's
  // strings are shown; the other language stays hidden from cards.
  const primaryName = getAdminName(admin, locale);
  const primaryTitle = getAdminTitle(admin, locale);

  const lastLogin = admin.lastLoginAt
    ? new Date(admin.lastLoginAt)
    : null;

  return (
    <div
      className={cn(
        "bg-white rounded-2xl border shadow-sm overflow-hidden transition-all hover:shadow-lg hover:-translate-y-0.5",
        admin.isActive ? "border-brand-50" : "border-ink-soft/15 opacity-95"
      )}
    >
      {/* Header gradient banner */}
      <div
        className={cn(
          "h-2 bg-gradient-to-l",
          getRoleAccentClass(resolveAdminRole(admin))
        )}
      />

      <div className="p-5">
        {/* Top: avatar + name + role */}
        <div className="flex items-start gap-3 mb-4">
          <AdminAvatar admin={admin} locale={locale} size="md" />
          <div className="flex-1 min-w-0">
            <h3 className="font-bold text-base text-ink truncate">
              {primaryName}
            </h3>
            <p className="text-[11px] text-ink-soft/80 truncate mt-0.5">
              {primaryTitle}
            </p>
            {/* RBAC role chips (only if the admins API returned roles) */}
            {admin.roles && admin.roles.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-1.5">
                {admin.roles.slice(0, 3).map((r) => (
                  <span
                    key={r.id}
                    className={cn(
                      "px-1.5 py-0.5 rounded-md text-[9px] font-bold flex items-center gap-0.5",
                      r.isSystem
                        ? "bg-gold-100 text-gold-700"
                        : "bg-brand-100 text-brand-700"
                    )}
                  >
                    {r.isSystem ? (
                      <Crown className="h-2.5 w-2.5" />
                    ) : (
                      <Shield className="h-2.5 w-2.5" />
                    )}
                    {getAdminName(r, locale)}
                  </span>
                ))}
                {admin.roles.length > 3 && (
                  <span className="px-1.5 py-0.5 rounded-md text-[9px] font-bold bg-cream-dark text-ink-soft">
                    +{admin.roles.length - 3}
                  </span>
                )}
              </div>
            )}
          </div>
          <span
            className={cn(
              "px-2 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 flex-shrink-0",
              getRoleBadgeClass(resolveAdminRole(admin))
            )}
          >
            <RoleIcon role={resolveAdminRole(admin)} className="h-3 w-3" />
            {roleLabel}
          </span>
        </div>

        {/* Status row */}
        <div className="flex items-center justify-between mb-3">
          <span
            className={cn(
              "px-2 py-1 rounded-md text-[10px] font-bold flex items-center gap-1",
              admin.isActive
                ? "bg-green-100 text-green-700"
                : "bg-cream-dark text-ink-soft"
            )}
          >
            {admin.isActive ? (
              <CheckCircle2 className="h-3 w-3" />
            ) : (
              <XCircle className="h-3 w-3" />
            )}
            {admin.isActive ? t.common.active : t.common.inactive}
          </span>
          <span className="text-[10px] text-ink-soft flex items-center gap-1">
            {admin.gender === "FEMALE" ? (
              <Venus className="h-3 w-3 text-gold-500" />
            ) : (
              <Mars className="h-3 w-3 text-brand-500" />
            )}
            {genderLabel}
          </span>
        </div>

        {/* Contact — values are LTR-embedded with locale-aware digit
            formatting (Arabic-Indic in ar) and flush alignment to the
            UI's start edge, mirroring the premium profile rows. */}
        <div className="space-y-1.5">
          {admin.username && (
            <div className="flex items-center gap-2 p-2 bg-brand-50/50 rounded-lg">
              <span className="text-brand-500 font-bold text-sm flex-shrink-0" dir="ltr">
                @
              </span>
              <span
                className={cn(
                  "text-xs font-semibold text-brand-700 truncate flex-1",
                  locale === "ar" ? "text-right" : "text-left"
                )}
                dir="ltr"
                style={{ unicodeBidi: "isolate" }}
              >
                {admin.username}
              </span>
            </div>
          )}
          <a
            href={`tel:${admin.phone}`}
            className="flex items-center gap-2 p-2 bg-cream rounded-lg hover:bg-brand-50 transition group"
          >
            <Phone className="h-3.5 w-3.5 text-brand-500 flex-shrink-0" />
            <span
              className={cn(
                "text-xs font-semibold text-ink truncate flex-1",
                locale === "ar" ? "text-right" : "text-left"
              )}
              dir="ltr"
              style={{ unicodeBidi: "isolate" }}
            >
              {toLocaleDigits(admin.phone, locale)}
            </span>
          </a>
          <a
            href={`mailto:${admin.email}`}
            className="flex items-center gap-2 p-2 bg-cream rounded-lg hover:bg-brand-50 transition group"
          >
            <Mail className="h-3.5 w-3.5 text-brand-500 flex-shrink-0" />
            <span
              className={cn(
                "text-xs font-semibold text-ink truncate flex-1",
                locale === "ar" ? "text-right" : "text-left"
              )}
              dir="ltr"
              style={{ unicodeBidi: "isolate" }}
            >
              {admin.email}
            </span>
          </a>
        </div>

        {/* Last login */}
        <div className="flex items-center justify-between mt-3 pt-3 border-t border-brand-50">
          <span className="text-[10px] text-ink-soft flex items-center gap-1">
            <Clock className="h-3 w-3" />
            {lastLogin ? (
              timeAgo(admin.lastLoginAt!, locale)
            ) : (
              <span dir={locale === "ar" ? "rtl" : "ltr"}>
                {locale === "ar"
                  ? "لم يسجل دخول بعد"
                  : "Never logged in"}
              </span>
            )}
          </span>
          <span className="text-[10px] text-ink-soft/70 flex items-center gap-1">
            <Calendar className="h-3 w-3" />
            {formatDate(admin.createdAt, locale)}
          </span>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-1.5 mt-4 pt-3 border-t border-brand-50">
          <button
            onClick={onView}
            className="flex-1 flex items-center justify-center gap-1 py-2 rounded-lg bg-brand-50 text-brand-700 hover:bg-brand-100 text-xs font-bold transition"
            title={t.admins.view}
          >
            <Eye className="h-3.5 w-3.5" />
            {t.common.view}
          </button>
          <button
            onClick={onEdit}
            className="w-9 h-9 rounded-lg flex items-center justify-center text-brand-600 hover:bg-brand-50 transition"
            title={t.common.edit}
          >
            <Pencil className="h-4 w-4" />
          </button>
          <button
            onClick={onToggleActive}
            disabled={busy}
            className="w-9 h-9 rounded-lg flex items-center justify-center text-gold-600 hover:bg-gold-50 transition disabled:opacity-50"
            title={
              admin.isActive
                ? locale === "ar"
                  ? "تعطيل"
                  : "Deactivate"
                : locale === "ar"
                  ? "تفعيل"
                  : "Activate"
            }
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Power className="h-4 w-4" />
            )}
          </button>
          <button
            onClick={onDelete}
            disabled={busy}
            className="w-9 h-9 rounded-lg flex items-center justify-center text-coral-500 hover:bg-coral-400/10 transition disabled:opacity-50"
            title={t.common.delete}
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Trash2 className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// View Details Modal (Premium, both names shown)
// ============================================================

function ViewAdminModal({
  open,
  admin,
  onClose,
  t,
  locale,
}: {
  open: boolean;
  admin: AdminUser;
  onClose: () => void;
  t: AdminDictionary;
  locale: AdminLocale;
}) {
  const roleLabel = getAdminRoleLabel(admin, locale, t);
  const genderLabel = getGenderLabel(admin.gender, t);

  // Fetch the admin's RBAC role assignments + effective permissions.
  // useFetch refetches whenever the URL changes (i.e. when a different
  // admin is opened), so we don't need a manual effect for that.
  // While the request is in flight, the LIST payload's `admin.roles`
  // serves as an instant fallback so the modal never flashes empty.
  const { data: rolesData, loading: rolesLoading } =
    useFetch<AdminRolesResponse>(
      `/api/admin/admins/${admin.id}/roles`
    );
  const adminRoles = rolesData?.roles ?? admin.roles ?? [];
  const adminPerms = rolesData?.permissions ?? [];

  // Copy a contact value to the clipboard with a bilingual premium
  // toast. `navigator.clipboard` requires a secure context — the call
  // is guarded so unsupported browsers fail silently instead of
  // crashing the modal.
  const handleCopyText = async (value: string, labelAr: string, labelEn: string) => {
    try {
      await navigator.clipboard.writeText(value);
      premiumToast.success(
        locale === "ar" ? `تم نسخ ${labelAr}` : `${labelEn} copied`
      );
    } catch {
      premiumToast.error(
        locale === "ar"
          ? "تعذّر النسخ — انسخ يدوياً"
          : "Copy failed — please copy manually"
      );
    }
  };

  // Locale-aware display name + job title — only the current locale's
  // strings are shown; the other language stays hidden from the details modal.
  const primaryName = getAdminName(admin, locale);
  const primaryTitle = getAdminTitle(admin, locale);

  const lastLogin = admin.lastLoginAt ? new Date(admin.lastLoginAt) : null;
  const updatedDate = new Date(admin.updatedAt);
  const birthDate = admin.dateOfBirth ? new Date(admin.dateOfBirth) : null;
  const age = admin.dateOfBirth ? calcAge(admin.dateOfBirth) : null;

  return (
    <Modal open={open} onClose={onClose} title={t.admins.details} size="lg">
      <div className="space-y-5">
        {/* Hero header */}
        <div
          className={cn(
            "rounded-2xl p-5 bg-gradient-to-br text-white relative overflow-hidden",
            getRoleAccentClass(resolveAdminRole(admin))
          )}
        >
          <div className="absolute inset-0 opacity-20">
            <div className="absolute top-0 right-0 w-32 h-32 bg-white/20 rounded-full -translate-y-1/2 translate-x-1/2" />
            <div className="absolute bottom-0 left-0 w-24 h-24 bg-white/20 rounded-full translate-y-1/2 -translate-x-1/2" />
          </div>
          <div className="relative flex items-center gap-4">
            <AdminAvatar admin={admin} locale={locale} size="xl" />
            <div className="flex-1 min-w-0">
              <h2 className="text-xl font-bold">{primaryName}</h2>
              <p className="text-xs opacity-80 mt-1">{primaryTitle}</p>
              <div className="flex items-center gap-2 mt-2 flex-wrap">
                <span className="px-2 py-1 rounded-md text-[10px] font-bold bg-white/20 flex items-center gap-1">
                  <RoleIcon role={resolveAdminRole(admin)} className="h-3 w-3" />
                  {roleLabel}
                </span>
                <span className="px-2 py-1 rounded-md text-[10px] font-bold bg-white/20 flex items-center gap-1">
                  {admin.gender === "FEMALE" ? (
                    <Venus className="h-3 w-3" />
                  ) : (
                    <Mars className="h-3 w-3" />
                  )}
                  {genderLabel}
                </span>
                <span className="px-2 py-1 rounded-md text-[10px] font-bold bg-white/20 flex items-center gap-1">
                  {admin.isActive ? (
                    <CheckCircle2 className="h-3 w-3" />
                  ) : (
                    <XCircle className="h-3 w-3" />
                  )}
                  {admin.isActive ? t.common.active : t.common.inactive}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Contact information — premium bilingual rows.
            Labels show BOTH languages (Arabic + English), values render
            in their native script with locale-aware digit formatting and
            always flush-align to the UI's start edge (right in RTL,
            left in LTR) so nothing ever looks misaligned. */}
        <div className="bg-cream rounded-2xl p-4">
          <h4 className="text-xs font-bold text-ink-soft mb-3 flex items-center gap-1.5">
            <Phone className="h-3.5 w-3.5 text-brand-500" />
            {locale === "ar" ? "بيانات التواصل" : "Contact Information"}
            <span
              className="text-[9px] font-medium text-ink-soft/60"
              dir={locale === "ar" ? "ltr" : "rtl"}
            >
              · {locale === "ar" ? "Contact" : "بيانات التواصل"}
            </span>
          </h4>
          <div className="space-y-2">
            {admin.username && (
              <BilingualContactRow
                icon={<AtSign className="h-4 w-4 text-brand-500" />}
                labelAr="اسم المستخدم"
                labelEn="Username"
                value={admin.username}
                locale={locale}
                onCopy={handleCopyText}
              />
            )}
            <BilingualContactRow
              icon={<Phone className="h-4 w-4 text-brand-500" />}
              labelAr="رقم الهاتف"
              labelEn="Phone Number"
              value={toLocaleDigits(admin.phone, locale)}
              copyValue={admin.phone}
              href={`tel:${admin.phone}`}
              locale={locale}
              onCopy={handleCopyText}
            />
            <BilingualContactRow
              icon={<Mail className="h-4 w-4 text-brand-500" />}
              labelAr="البريد الإلكتروني"
              labelEn="Email Address"
              value={admin.email}
              href={`mailto:${admin.email}`}
              locale={locale}
              onCopy={handleCopyText}
            />
          </div>
        </div>

        {/* Personal information — address + date of birth + age.
            The official's NAME is intentionally NOT repeated here — it
            is already displayed prominently in the hero header above. */}
        <div className="bg-cream rounded-2xl p-4">
          <h4 className="text-xs font-bold text-ink-soft mb-3 flex items-center gap-1.5">
            <Cake className="h-3.5 w-3.5" />
            {t.admins.fields.profileInfo}
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="flex items-center gap-2 p-3 bg-white rounded-xl">
              <div className="w-9 h-9 rounded-lg bg-cream flex items-center justify-center flex-shrink-0">
                <MapPin className="h-4 w-4 text-brand-500" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-[10px] text-ink-soft mb-0.5">
                  {t.admins.fields.address}
                </div>
                <div
                  className="text-sm font-bold text-ink"
                  dir={locale === "ar" ? "auto" : "ltr"}
                >
                  {getAdminAddress(admin, locale) || "—"}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 p-3 bg-white rounded-xl">
              <div className="w-9 h-9 rounded-lg bg-cream flex items-center justify-center flex-shrink-0">
                <Cake className="h-4 w-4 text-gold-600" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-[10px] text-ink-soft mb-0.5">
                  {t.admins.fields.dateOfBirth}
                </div>
                <div className="text-sm font-bold text-ink">
                  {birthDate ? formatBirthDate(admin.dateOfBirth!, locale) : "—"}
                  {age !== null && (
                    <span className="text-[10px] font-semibold text-ink-soft ms-1.5">
                      ({age.toLocaleString(locale === "ar" ? "ar-EG" : "en-US")}{" "}
                      {t.admins.fields.years})
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Activity summary */}
        <div className="bg-cream rounded-2xl p-4">
          <h4 className="text-xs font-bold text-ink-soft mb-3 flex items-center gap-1.5">
            <ShieldAlert className="h-3.5 w-3.5" />
            {locale === "ar" ? "ملخص النشاط" : "Activity Summary"}
          </h4>
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-white rounded-xl p-3">
              <div className="text-[10px] text-ink-soft mb-1 flex items-center gap-1">
                <Clock className="h-3 w-3" />
                {t.admins.fields.lastLogin}
              </div>
              <div className="text-sm font-bold text-ink" dir="ltr">
                {lastLogin ? timeAgo(admin.lastLoginAt!, locale) : "—"}
              </div>
            </div>
            <div className="bg-white rounded-xl p-3">
              <div className="text-[10px] text-ink-soft mb-1 flex items-center gap-1">
                <Calendar className="h-3 w-3" />
                {locale === "ar" ? "تاريخ الإنشاء" : "Date Created"}
              </div>
              <div className="text-sm font-bold text-ink" dir="ltr">
                {formatDate(admin.createdAt, locale)}
              </div>
            </div>
            <div className="bg-white rounded-xl p-3 col-span-2">
              <div className="text-[10px] text-ink-soft mb-1 flex items-center gap-1">
                <RefreshCw className="h-3 w-3" />
                {locale === "ar" ? "آخر تحديث" : "Last Updated"}
              </div>
              <div className="text-sm font-bold text-ink" dir="ltr">
                {updatedDate.toLocaleString(
                  locale === "ar" ? "ar-EG" : "en-US",
                  { dateStyle: "short", timeStyle: "short" }
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Login history */}
        <div className="bg-cream rounded-2xl p-4">
          <h4 className="text-xs font-bold text-ink-soft mb-2 flex items-center gap-1.5">
            <KeyRound className="h-3.5 w-3.5" />
            {locale === "ar" ? "سجل تسجيل الدخول" : "Login History"}
          </h4>
          <div className="space-y-2">
            {lastLogin ? (
              <div className="flex items-center gap-2 p-2.5 bg-white rounded-lg">
                <div className="w-7 h-7 rounded-lg bg-green-100 flex items-center justify-center flex-shrink-0">
                  <CheckCircle2 className="h-3.5 w-3.5 text-green-600" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-semibold text-ink">
                    {locale === "ar"
                      ? "آخر تسجيل دخول ناجح"
                      : "Last Successful Login"}
                  </div>
                  <div className="text-[10px] text-ink-soft" dir="ltr">
                    {lastLogin.toLocaleString(
                      locale === "ar" ? "ar-EG" : "en-US",
                      { dateStyle: "long", timeStyle: "short" }
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-xs text-ink-soft text-center py-3">
                {locale === "ar"
                  ? "لا يوجد سجل تسجيل دخول"
                  : "No login history"}
              </div>
            )}
            <p className="text-[10px] text-ink-soft/70 text-center pt-1">
              {locale === "ar"
                ? "سجل الدخول الكامل متاح في صفحة سجل النشاط"
                : "Full login history available on the activity log page"}
            </p>
          </div>
        </div>

        {/* RBAC — assigned roles + effective permissions (premium).
            Roles come from the dedicated endpoint (GET /admins/[id]/roles,
            now returning the actual assignments), with the list payload's
            `admin.roles` as an instant fallback while it loads. Permissions
            are grouped by module and shown with bilingual labels — never
            raw `module.action` codes — plus precise count badges. */}
        <div className="bg-cream rounded-2xl p-4">
          <h4 className="text-xs font-bold text-ink-soft mb-3 flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-brand-500" />
            {locale === "ar" ? "الأدوار والصلاحيات" : "Roles & Permissions"}
          </h4>

          {/* ---- Assigned roles card ---- */}
          <div className="bg-white rounded-xl p-3.5 mb-3 border border-brand-50">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <span className="text-[10px] font-bold text-ink-soft flex items-center gap-1">
                <Shield className="h-3 w-3 text-brand-500" />
                {t.roles.adminRoles}
              </span>
              {/* Count badge — only rendered when roles exist; the empty
                  state below already communicates the zero case. */}
              {adminRoles.length > 0 && (
                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-brand-50 text-brand-700">
                  {assignedRolesLabel(adminRoles.length, locale)}
                </span>
              )}
            </div>
            {rolesLoading && adminRoles.length === 0 ? (
              <div className="flex items-center gap-2 text-xs text-ink-soft py-1">
                <Loader2 className="h-3 w-3 animate-spin" />
                {t.common.loading}
              </div>
            ) : adminRoles.length === 0 ? (
              <div className="text-xs text-ink-soft py-1">
                {t.roles.noRolesAssigned}
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {adminRoles.map((r) => (
                  <span
                    key={r.id}
                    className={cn(
                      "px-2.5 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1.5 shadow-sm",
                      r.isSystem
                        ? "bg-gradient-to-l from-gold-400/90 to-gold-500/90 text-white"
                        : "bg-gradient-to-l from-brand-500/90 to-brand-600/90 text-white",
                      r.isActive === false && "opacity-60"
                    )}
                    title={
                      r.isActive === false
                        ? locale === "ar"
                          ? "دور غير مفعّل"
                          : "Inactive role"
                        : r.description || undefined
                    }
                  >
                    {r.isSystem ? (
                      <Crown className="h-3 w-3" />
                    ) : (
                      <Shield className="h-3 w-3" />
                    )}
                    {getAdminName(r, locale)}
                    {r.isActive === false && (
                      <span className="w-1.5 h-1.5 rounded-full bg-white/70" />
                    )}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* ---- Effective permissions card (grouped by module) ---- */}
          <div className="bg-white rounded-xl p-3.5 border border-brand-50">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <span className="text-[10px] font-bold text-ink-soft flex items-center gap-1">
                <KeyRound className="h-3 w-3 text-gold-600" />
                {t.roles.effectivePermissions}
              </span>
              {adminPerms.length > 0 && (
                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-gold-50 text-gold-700">
                  {permsCountLabel(adminPerms.length, locale)}
                </span>
              )}
            </div>
            {rolesLoading && adminPerms.length === 0 ? (
              <div className="flex items-center gap-2 text-xs text-ink-soft py-1">
                <Loader2 className="h-3 w-3 animate-spin" />
                {t.common.loading}
              </div>
            ) : adminPerms.length === 0 ? (
              <div className="text-xs text-ink-soft py-1">
                {t.roles.noPermissionsAssigned}
              </div>
            ) : (
              <div className="max-h-44 overflow-y-auto admin-scrollbar pe-1 space-y-2.5">
                {/* Group permissions by module, keeping the API's stable
                    module → name sort order. */}
                {Array.from(
                  adminPerms
                    .reduce((map, p) => {
                      const list = map.get(p.module) || [];
                      list.push(p);
                      map.set(p.module, list);
                      return map;
                    }, new Map<string, EffectivePermission[]>())
                    .entries()
                ).map(([module, perms]) => (
                  <div key={module}>
                    <div className="flex items-center gap-1.5 mb-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-brand-400 flex-shrink-0" />
                      <span className="text-[9px] font-bold text-ink-soft/80">
                        {moduleLabelOf(module, t)}
                      </span>
                      <span className="text-[9px] text-ink-soft/50 tabular-nums">
                        ({perms.length})
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {perms.map((p) => (
                        <span
                          key={p.name}
                          className="px-1.5 py-0.5 rounded-md text-[9px] font-semibold bg-brand-50/70 text-brand-700 border border-brand-100/80 flex items-center gap-1"
                          title={p.name}
                        >
                          <Check className="h-2.5 w-2.5 text-brand-500 flex-shrink-0" />
                          {locale === "ar" ? p.nameAr : p.nameEn}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Close button */}
        <div className="flex justify-end pt-2 border-t border-brand-100">
          <button
            onClick={onClose}
            className="btn-secondary !py-2.5 !px-5 !text-sm"
          >
            {t.common.close}
          </button>
        </div>
      </div>
    </Modal>
  );
}

// ============================================================
// BilingualContactRow — premium contact row for the profile modal
// ------------------------------------------------------------
// * Bilingual labels: the Arabic label (bold, primary) and the English
//   label (light, secondary) are BOTH shown, separated by a midpoint —
//   so the row reads perfectly in either interface language.
// * Perfect alignment: the value is rendered LTR-embedded (so emails,
//   usernames and phone numbers keep their natural script order and the
//   leading "+" never flips) while the text aligns flush to the UI's
//   start edge — right edge in Arabic (RTL), left edge in English (LTR).
// * Locale-aware digits: phone numbers display with Arabic-Indic digits
//   (٠-٩) in Arabic and Latin digits (0-9) in English.
// * Premium interactions: tap-to-call/email (tel:/mailto:) + a dedicated
//   copy button that copies the RAW value (Latin digits) with a toast.
// ============================================================

function BilingualContactRow({
  icon,
  labelAr,
  labelEn,
  value,
  copyValue,
  href,
  locale,
  onCopy,
}: {
  icon: React.ReactNode;
  labelAr: string;
  labelEn: string;
  /** Display value (may use locale-aware digits). */
  value: string;
  /** Raw value written to the clipboard (always Latin digits). */
  copyValue?: string;
  href?: string;
  locale: AdminLocale;
  onCopy: (value: string, labelAr: string, labelEn: string) => void;
}) {
  const isRtl = locale === "ar";
  const [copied, setCopied] = useState(false);

  const handleCopy = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onCopy(copyValue ?? value, labelAr, labelEn);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const content = (
    <>
      {/* Icon chip */}
      <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-brand-50 to-cream flex items-center justify-center flex-shrink-0 shadow-sm">
        {icon}
      </div>
      {/* Bilingual labels + perfectly-aligned value */}
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline gap-1.5 flex-wrap mb-0.5">
          <span className="text-[10px] font-bold text-ink-soft leading-none">
            {labelAr}
          </span>
          <span
            className="text-[9px] text-ink-soft/40 leading-none"
            aria-hidden="true"
          >
            ·
          </span>
          <span
            className="text-[9px] font-medium text-ink-soft/60 leading-none"
            dir="ltr"
          >
            {labelEn}
          </span>
        </div>
        <div
          className={cn(
            "text-sm font-bold text-ink truncate",
            isRtl ? "text-right" : "text-left"
          )}
          dir="ltr"
          style={{ unicodeBidi: "isolate" }}
        >
          {value}
        </div>
      </div>
    </>
  );

  return (
    <div className="flex items-center gap-2 p-3 bg-white rounded-xl border border-brand-50 hover:border-brand-200 hover:shadow-md transition-all group/row">
      {href ? (
        <a
          href={href}
          className="flex items-center gap-3 flex-1 min-w-0 py-0.5"
          title={labelEn}
        >
          {content}
        </a>
      ) : (
        <div className="flex items-center gap-3 flex-1 min-w-0 py-0.5">
          {content}
        </div>
      )}
      {/* Copy button — premium micro-interaction */}
      <button
        type="button"
        onClick={handleCopy}
        className={cn(
          "w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 transition-all",
          copied
            ? "bg-brand-500 text-white scale-105"
            : "text-ink-soft/70 hover:text-brand-600 hover:bg-brand-50"
        )}
        aria-label={
          isRtl ? `نسخ ${labelAr}` : `Copy ${labelEn}`
        }
        title={isRtl ? "نسخ" : "Copy"}
      >
        {copied ? (
          <Check className="h-3.5 w-3.5" />
        ) : (
          <Copy className="h-3.5 w-3.5" />
        )}
      </button>
    </div>
  );
}

// ============================================================
// Add/Edit Modal — uses UploadManager for photo upload
// ============================================================

interface AdminFormPayload {
  username: string;
  nameAr: string;
  nameEn: string;
  title: string;
  // Bilingual job title — the English title is REQUIRED
  titleEn: string;
  // Extended profile fields (optional)
  address: string;
  addressEn: string;
  dateOfBirth: string;
  role: AdminRole;
  gender: Gender;
  phone: string;
  email: string;
  password: string;
  photo: string;
  // RBAC — selected role IDs (multi-role assignment)
  roleIds: string[];
}

// ============================================================
// READY-MADE JOB TITLES — preset AR/EN pairs for the Officials
// form. Choosing one fills BOTH title fields at once (the English
// title is mandatory, so presets guarantee a correct translation
// every time). Anything not in the list stays writable as a
// custom title in the two language fields below the picker.
// ============================================================
const JOB_TITLE_PRESETS: ReadonlyArray<{ ar: string; en: string }> = [
  { ar: "المدير التنفيذي", en: "Executive Director" },
  { ar: "رئيس مجلس الإدارة", en: "Chairman of the Board" },
  { ar: "نائب رئيس مجلس الإدارة", en: "Vice Chairman of the Board" },
  { ar: "المدير العام", en: "General Director" },
  { ar: "المدير المالي", en: "Finance Director" },
  { ar: "مدير البرامج", en: "Programs Director" },
  { ar: "مدير الموارد البشرية", en: "HR Director" },
  { ar: "مدير العلاقات العامة والإعلام", en: "PR & Media Director" },
  { ar: "مدير التنمية والمشاريع", en: "Development & Projects Director" },
  { ar: "المدير الإداري", en: "Administrative Director" },
  { ar: "منسق المشاريع", en: "Projects Coordinator" },
  { ar: "مسؤول الإعلام", en: "Media Officer" },
  { ar: "مسؤول المشاريع", en: "Projects Officer" },
  { ar: "مسؤول المتابعة والتقييم", en: "M&E Officer" },
  { ar: "مسؤول التطوع", en: "Volunteer Officer" },
  { ar: "مسؤول جمع التبرعات", en: "Fundraising Officer" },
  { ar: "مسؤول الاتصال والمعلومات", en: "Communication & Information Officer" },
  { ar: "أمين الصندوق", en: "Treasurer" },
  { ar: "مستشار قانوني", en: "Legal Advisor" },
  { ar: "مسؤول المخزون واللوجستيات", en: "Logistics Officer" },
];

/** Value of the preset <select> — "custom" or the AR||EN pair key. */
function presetValueOf(title: string, titleEn: string): string {
  const t = title.trim();
  const te = titleEn.trim();
  const hit = JOB_TITLE_PRESETS.find((p) => p.ar === t && p.en === te);
  return hit ? `${hit.ar}||${hit.en}` : "custom";
}

// ============================================================
// READY-MADE RESIDENCE ADDRESSES — Sudan's 18 states (wilayat) as
// preset AR/EN pairs for the Officials form. Choosing one fills
// BOTH address fields at once; the fields below stay editable so
// the district / city / street can be appended in either language.
// The address is OPTIONAL — it simply displays per visitor language
// when filled (getAdminAddress).
// ============================================================
const ADDRESS_PRESETS: ReadonlyArray<{ ar: string; en: string }> = [
  { ar: "ولاية الخرطوم", en: "Khartoum State" },
  { ar: "ولاية الجزيرة", en: "Gezira State" },
  { ar: "ولاية نهر النيل", en: "River Nile State" },
  { ar: "الولاية الشمالية", en: "Northern State" },
  { ar: "ولاية كسلا", en: "Kassala State" },
  { ar: "ولاية القضارف", en: "Gedaref State" },
  { ar: "ولاية البحر الأحمر", en: "Red Sea State" },
  { ar: "ولاية سنار", en: "Sennar State" },
  { ar: "ولاية النيل الأبيض", en: "White Nile State" },
  { ar: "ولاية النيل الأزرق", en: "Blue Nile State" },
  { ar: "ولاية شمال كردفان", en: "North Kordofan State" },
  { ar: "ولاية جنوب كردفان", en: "South Kordofan State" },
  { ar: "ولاية غرب كردفان", en: "West Kordofan State" },
  { ar: "ولاية شمال دارفور", en: "North Darfur State" },
  { ar: "ولاية جنوب دارفور", en: "South Darfur State" },
  { ar: "ولاية غرب دارفور", en: "West Darfur State" },
  { ar: "ولاية وسط دارفور", en: "Central Darfur State" },
  { ar: "ولاية شرق دارفور", en: "East Darfur State" },
];

/** Value of the address preset <select> — "custom" or the AR||EN key. */
function addressPresetValueOf(address: string, addressEn: string): string {
  const a = address.trim();
  const ae = addressEn.trim();
  const hit = ADDRESS_PRESETS.find((p) => p.ar === a && p.en === ae);
  return hit ? `${hit.ar}||${hit.en}` : "custom";
}

function AdminModal({
  open,
  onClose,
  editing,
  submitting,
  onSubmit,
  t,
  locale,
  availableRoles,
}: {
  open: boolean;
  onClose: () => void;
  editing: AdminUser | null;
  submitting: boolean;
  onSubmit: (payload: AdminFormPayload) => void;
  t: AdminDictionary;
  locale: AdminLocale;
  availableRoles: RbacRole[];
}) {
  // Lazy init from editing prop — no useEffect needed
  const [formData, setFormData] = useState<AdminFormPayload>({
    username: editing?.username || "",
    nameAr: editing?.nameAr || "",
    nameEn: editing?.nameEn || "",
    title: editing?.title || "",
    titleEn: editing?.titleEn || "",
    address: editing?.address || "",
    addressEn: editing?.addressEn || "",
    dateOfBirth: toDateInputValue(editing?.dateOfBirth),
    role: editing?.role || "EDITOR",
    gender: editing?.gender || "MALE",
    phone: editing?.phone || "",
    email: editing?.email || "",
    password: "",
    photo: editing?.photo || "",
    roleIds: editing?.roles?.map((r) => r.id) || [],
  });

  // Language-aware name entry — only the active language's input is
  // rendered. Defaults to the admin's UI locale so officials see their
  // own language first; the other language stays one tab-click away
  // (both names are required, hence the completion dots).
  const [nameTab, setNameTab] = useState<"ar" | "en">(locale);
  // Same premium pattern for the bilingual job title (same column —
  // one field, two language tabs, both required).
  const [titleTab, setTitleTab] = useState<"ar" | "en">(locale);
  // And for the bilingual residence address (one field, two language
  // tabs — optional, so the dots are informational, not mandatory).
  const [addressTab, setAddressTab] = useState<"ar" | "en">(locale);
  const isRtl = locale === "ar";

  const setField = <K extends keyof AdminFormPayload>(
    key: K,
    value: AdminFormPayload[K]
  ) => {
    setFormData((prev) => ({ ...prev, [key]: value }));
  };

  const toggleRole = (roleId: string) => {
    setFormData((prev) => {
      const has = prev.roleIds.includes(roleId);
      return {
        ...prev,
        roleIds: has
          ? prev.roleIds.filter((id) => id !== roleId)
          : [...prev.roleIds, roleId],
      };
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    // Validate the name pair first, auto-switching to the tab that
    // still needs input so the empty field is immediately visible.
    if (!formData.nameAr.trim()) {
      setNameTab("ar");
      toast.error(
        locale === "ar"
          ? "الرجاء إدخال الاسم بالعربية"
          : "Please enter the name in Arabic"
      );
      return;
    }
    if (!formData.nameEn.trim()) {
      setNameTab("en");
      toast.error(
        locale === "ar"
          ? "الرجاء إدخال الاسم بالإنجليزية"
          : "Please enter the name in English"
      );
      return;
    }
    if (!formData.title.trim() || formData.title.trim().length < 2) {
      setTitleTab("ar");
      toast.error(
        locale === "ar"
          ? "الرجاء إدخال المسمى الوظيفي بالعربية"
          : "Please enter the job title in Arabic"
      );
      return;
    }
    if (!formData.titleEn.trim() || formData.titleEn.trim().length < 2) {
      setTitleTab("en");
      toast.error(t.admins.requiredTitleEn);
      return;
    }
    if (
      formData.dateOfBirth &&
      new Date(formData.dateOfBirth).getTime() > Date.now()
    ) {
      toast.error(
        locale === "ar"
          ? "تاريخ الميلاد لا يمكن أن يكون في المستقبل"
          : "Date of birth cannot be in the future"
      );
      return;
    }
    onSubmit({
      ...formData,
      username: formData.username.trim().toLowerCase(),
      nameAr: formData.nameAr.trim(),
      nameEn: formData.nameEn.trim(),
      title: formData.title.trim(),
      titleEn: formData.titleEn.trim(),
      address: formData.address.trim(),
      addressEn: formData.addressEn.trim(),
      dateOfBirth: formData.dateOfBirth.trim(),
      phone: formData.phone.trim(),
      email: formData.email.trim().toLowerCase(),
      password: formData.password.trim(),
      photo: formData.photo.trim(),
    });
  };

  const displayName = getAdminName(formData, locale);
  const photoLabel = t.admins.fields.photo;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? t.admins.edit : t.admins.add}
      size="xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Photo upload via UploadManager */}
        <div className="flex items-start gap-4 p-4 bg-cream rounded-2xl flex-wrap">
          <div className="flex-shrink-0">
            {formData.photo ? (
              <img
                src={formData.photo}
                alt={displayName || (locale === "ar" ? "صورة" : "photo")}
                className="w-20 h-20 rounded-2xl object-cover border-2 border-white shadow-md"
              />
            ) : (
              <div
                className={cn(
                  "w-20 h-20 rounded-2xl flex items-center justify-center text-white font-bold text-2xl border-2 border-white shadow-md",
                  formData.gender === "FEMALE"
                    ? "bg-gradient-to-br from-gold-400 to-gold-500"
                    : "bg-gradient-to-br from-brand-500 to-brand-600"
                )}
              >
                {displayName?.charAt(0) || "?"}
              </div>
            )}
          </div>
          <div className="flex-1 min-w-[240px]">
            <h4 className="text-sm font-bold text-ink mb-1">{photoLabel}</h4>
            <p className="text-[11px] text-ink-soft mb-2">
              {t.admins.fields.photoHint}
            </p>
            {formData.photo && (
              <button
                type="button"
                onClick={() => setField("photo", "")}
                className="text-xs text-coral-500 hover:underline mb-2"
              >
                {locale === "ar" ? "إزالة الصورة" : "Remove photo"}
              </button>
            )}
            <UploadManager
              accept="image/*"
              maxSize={10 * 1024 * 1024} // 10 MB — matches server limit
              category="image"
              multiple={false}
              title={t.admins.fields.photo}
              onCompleted={(item) => {
                if (item.result) {
                  setField("photo", item.result);
                  toast.success(
                    locale === "ar"
                      ? "تم رفع الصورة"
                      : "Photo uploaded"
                  );
                }
              }}
            />
          </div>
        </div>

        {/* Username */}
        <div>
          <label className="block text-xs font-semibold text-ink-soft mb-1.5">
            {locale === "ar" ? "اسم المستخدم" : "Username"}{" "}
            <span className="text-coral-500">*</span>
          </label>
          <div className="relative">
            <span className="absolute top-1/2 -translate-y-1/2 start-3 text-ink-soft text-sm pointer-events-none">@</span>
            <input
              type="text"
              value={formData.username}
              onChange={(e) => setField("username", e.target.value)}
              placeholder={locale === "ar" ? "admin" : "admin"}
              className="form-input !py-2.5 !text-sm ps-7"
              dir="ltr"
              maxLength={50}
              required
            />
          </div>
          <p className="text-[10px] text-ink-soft/70 mt-1">
            {locale === "ar"
              ? "أحرف إنجليزية، أرقام، نقطة، شرطة، شرطة سفلية (3-50 حرف)"
              : "Letters, numbers, dot, hyphen, underscore (3-50 chars)"}
          </p>
        </div>

        {/* Name — language tabs (only the active language's input is
            shown; defaults to the admin's UI locale). Each tab carries a
            completion dot: green = filled, coral = still required. */}
        <div>
          <div className="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
            <label className="block text-xs font-semibold text-ink-soft">
              {nameTab === "ar" ? t.admins.fields.nameAr : t.admins.fields.nameEn}{" "}
              <span className="text-coral-500">*</span>
            </label>
            <div
              className="flex bg-cream rounded-lg p-0.5 gap-0.5 border border-brand-50"
              role="tablist"
              aria-label={locale === "ar" ? "لغة الاسم" : "Name language"}
            >
              {(["ar", "en"] as const).map((lng) => {
                const filled =
                  lng === "ar"
                    ? formData.nameAr.trim().length > 0
                    : formData.nameEn.trim().length > 0;
                return (
                  <button
                    key={lng}
                    type="button"
                    role="tab"
                    aria-selected={nameTab === lng}
                    onClick={() => setNameTab(lng)}
                    className={cn(
                      "px-3 py-1 rounded-md text-[11px] font-bold transition flex items-center gap-1.5",
                      nameTab === lng
                        ? "bg-white text-brand-700 shadow-sm"
                        : "text-ink-soft hover:text-ink",
                    )}
                  >
                    {lng === "ar" ? "العربية" : "English"}
                    <span
                      className={cn(
                        "w-1.5 h-1.5 rounded-full flex-shrink-0 transition-colors",
                        filled ? "bg-green-400" : "bg-coral-400",
                      )}
                      title={
                        filled
                          ? locale === "ar"
                            ? "معبأ"
                            : "Filled"
                          : locale === "ar"
                            ? "غير معبأ — مطلوب"
                            : "Not filled — required"
                      }
                    />
                  </button>
                );
              })}
            </div>
          </div>

          {nameTab === "ar" ? (
            <input
              type="text"
              value={formData.nameAr}
              onChange={(e) => setField("nameAr", e.target.value)}
              placeholder={
                locale === "ar" ? "مثال: أحمد محمد" : "e.g. أحمد محمد"
              }
              className="form-input !py-2.5 !text-sm"
              dir="rtl"
              maxLength={100}
              required
              autoFocus
            />
          ) : (
            <input
              type="text"
              value={formData.nameEn}
              onChange={(e) => setField("nameEn", e.target.value)}
              placeholder="e.g. Ahmed Mohammed"
              className="form-input !py-2.5 !text-sm"
              dir="ltr"
              maxLength={100}
              required
              autoFocus
            />
          )}
          <p className="text-[10px] text-ink-soft/70 mt-1">
            {locale === "ar"
              ? "الاسم مطلوب بالعربية والإنجليزية — النقطة الملونة على كل تبويب تدل على الاكتمال"
              : "The name is required in both Arabic and English — the colored dot on each tab shows completion"}
          </p>
        </div>

        {/* Ready-made job titles — preset picker (fills AR + EN at once).
            Anything not listed stays writable via "custom" below. */}
        <div>
          <label className="flex items-center gap-1.5 text-xs font-semibold text-ink-soft mb-1.5">
            <Briefcase className="h-3.5 w-3.5 text-brand-500" />
            {t.admins.titlePresetsLabel}
          </label>
          <div className="relative">
            <Check
              aria-hidden
              className={cn(
                "pointer-events-none absolute top-1/2 -translate-y-1/2 h-3.5 w-3.5 transition-colors",
                isRtl ? "left-3" : "right-3",
                presetValueOf(formData.title, formData.titleEn) !== "custom"
                  ? "text-brand-500"
                  : "text-ink-soft/40",
              )}
            />
            <select
              value={presetValueOf(formData.title, formData.titleEn)}
              onChange={(e) => {
                const val = e.target.value;
                if (val === "custom") {
                  // Custom = keep whatever is typed (user edits below).
                  return;
                }
                const [ar, en] = val.split("||");
                if (ar && en) {
                  setFormData((prev) => ({ ...prev, title: ar, titleEn: en }));
                  // Show the Arabic tab first so the admin sees the fill.
                  setTitleTab("ar");
                }
              }}
              className={cn(
                "form-input !py-2.5 !text-sm appearance-none cursor-pointer font-medium",
                isRtl ? "!pr-3 !pl-9" : "!pr-9 !pl-3",
              )}
              dir={isRtl ? "rtl" : "ltr"}
            >
              <option value="custom">{t.admins.titlePresetCustom}</option>
              {JOB_TITLE_PRESETS.map((p) => (
                <option key={p.ar} value={`${p.ar}||${p.en}`}>
                  {isRtl ? `${p.ar} — ${p.en}` : `${p.en} — ${p.ar}`}
                </option>
              ))}
            </select>
          </div>
          <p className="text-[10px] text-ink-soft/70 mt-1">
            {t.admins.titlePresetsHint}
          </p>
        </div>

        {/* Job Title — language tabs (same column as the name: one field,
            two language tabs). The English title is REQUIRED; each tab
            carries a completion dot: green = filled, coral = required. */}
        <div>
          <div className="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
            <label className="block text-xs font-semibold text-ink-soft">
              {titleTab === "ar"
                ? t.admins.fields.titleAr
                : t.admins.fields.titleEn}{" "}
              <span className="text-coral-500">*</span>
            </label>
            <div
              className="flex bg-cream rounded-lg p-0.5 gap-0.5 border border-brand-50"
              role="tablist"
              aria-label={locale === "ar" ? "لغة المسمى الوظيفي" : "Job title language"}
            >
              {(["ar", "en"] as const).map((lng) => {
                const filled =
                  lng === "ar"
                    ? formData.title.trim().length > 0
                    : formData.titleEn.trim().length > 0;
                return (
                  <button
                    key={lng}
                    type="button"
                    role="tab"
                    aria-selected={titleTab === lng}
                    onClick={() => setTitleTab(lng)}
                    className={cn(
                      "px-3 py-1 rounded-md text-[11px] font-bold transition flex items-center gap-1.5",
                      titleTab === lng
                        ? "bg-white text-brand-700 shadow-sm"
                        : "text-ink-soft hover:text-ink",
                    )}
                  >
                    {lng === "ar" ? "العربية" : "English"}
                    <span
                      className={cn(
                        "w-1.5 h-1.5 rounded-full flex-shrink-0 transition-colors",
                        filled ? "bg-green-400" : "bg-coral-400",
                      )}
                      title={
                        filled
                          ? locale === "ar"
                            ? "معبأ"
                            : "Filled"
                          : locale === "ar"
                            ? "غير معبأ — مطلوب"
                            : "Not filled — required"
                      }
                    />
                  </button>
                );
              })}
            </div>
          </div>

          {titleTab === "ar" ? (
            <input
              type="text"
              value={formData.title}
              onChange={(e) => setField("title", e.target.value)}
              placeholder={
                locale === "ar" ? "مثال: مدير تنفيذي" : "e.g. المدير التنفيذي"
              }
              className="form-input !py-2.5 !text-sm"
              dir="rtl"
              maxLength={200}
              required
            />
          ) : (
            <input
              type="text"
              value={formData.titleEn}
              onChange={(e) => setField("titleEn", e.target.value)}
              placeholder="e.g. Executive Director"
              className="form-input !py-2.5 !text-sm"
              dir="ltr"
              maxLength={200}
              required
            />
          )}
          <p className="text-[10px] text-ink-soft/70 mt-1">
            {t.admins.titleTabHint}
          </p>
        </div>

        {/* ============ Residence Address (bilingual, premium) ============
            Ready-made Sudan-state preset fills BOTH language fields at
            once (like the job-title picker). Below it: one field with
            two language tabs — the same premium column pattern used
            for the name and the job title. Optional field; displays
            per visitor language when filled. */}
        <div>
          <label className="flex items-center gap-1.5 text-xs font-semibold text-ink-soft mb-1.5">
            <MapPin className="h-3.5 w-3.5 text-brand-500" />
            {t.admins.addressPresetsLabel}
          </label>
          <div className="relative">
            <Check
              aria-hidden
              className={cn(
                "pointer-events-none absolute top-1/2 -translate-y-1/2 h-3.5 w-3.5 transition-colors",
                isRtl ? "left-3" : "right-3",
                addressPresetValueOf(formData.address, formData.addressEn) !==
                  "custom"
                  ? "text-brand-500"
                  : "text-ink-soft/40",
              )}
            />
            <select
              value={addressPresetValueOf(formData.address, formData.addressEn)}
              onChange={(e) => {
                const val = e.target.value;
                if (val === "custom") {
                  // Custom = keep whatever is typed (user edits below).
                  return;
                }
                const [ar, en] = val.split("||");
                if (ar && en) {
                  setFormData((prev) => ({
                    ...prev,
                    address: ar,
                    addressEn: en,
                  }));
                  // Show the Arabic tab first so the admin sees the fill.
                  setAddressTab("ar");
                }
              }}
              className={cn(
                "form-input !py-2.5 !text-sm appearance-none cursor-pointer font-medium",
                isRtl ? "!pr-3 !pl-9" : "!pr-9 !pl-3",
              )}
              dir={isRtl ? "rtl" : "ltr"}
            >
              <option value="custom">{t.admins.addressPresetCustom}</option>
              {ADDRESS_PRESETS.map((p) => (
                <option key={p.ar} value={`${p.ar}||${p.en}`}>
                  {isRtl ? `${p.ar} — ${p.en}` : `${p.en} — ${p.ar}`}
                </option>
              ))}
            </select>
          </div>
          <p className="text-[10px] text-ink-soft/70 mt-1">
            {t.admins.addressPresetsHint}
          </p>
        </div>

        {/* Address — language tabs (one field, two languages; same
            column pattern as the name / job title). Optional — the
            colored dots show completion: green = filled, soft = empty. */}
        <div>
          <div className="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
            <label className="block text-xs font-semibold text-ink-soft">
              {addressTab === "ar"
                ? t.admins.fields.addressAr
                : t.admins.fields.addressEn}
            </label>
            <div
              className="flex bg-cream rounded-lg p-0.5 gap-0.5 border border-brand-50"
              role="tablist"
              aria-label={
                locale === "ar"
                  ? "لغة عنوان السكن"
                  : "Residence address language"
              }
            >
              {(["ar", "en"] as const).map((lng) => {
                const filled =
                  lng === "ar"
                    ? formData.address.trim().length > 0
                    : formData.addressEn.trim().length > 0;
                return (
                  <button
                    key={lng}
                    type="button"
                    role="tab"
                    aria-selected={addressTab === lng}
                    onClick={() => setAddressTab(lng)}
                    className={cn(
                      "px-3 py-1 rounded-md text-[11px] font-bold transition flex items-center gap-1.5",
                      addressTab === lng
                        ? "bg-white text-brand-700 shadow-sm"
                        : "text-ink-soft hover:text-ink",
                    )}
                  >
                    {lng === "ar" ? "العربية" : "English"}
                    <span
                      className={cn(
                        "w-1.5 h-1.5 rounded-full flex-shrink-0 transition-colors",
                        filled ? "bg-green-400" : "bg-ink-soft/30",
                      )}
                      title={
                        filled
                          ? locale === "ar"
                            ? "معبأ"
                            : "Filled"
                          : locale === "ar"
                            ? "غير معبأ — اختياري"
                            : "Not filled — optional"
                      }
                    />
                  </button>
                );
              })}
            </div>
          </div>

          {addressTab === "ar" ? (
            <div className="relative">
              <MapPin
                className={cn(
                  "absolute top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-ink-soft pointer-events-none",
                  isRtl ? "right-3" : "left-3",
                )}
              />
              <input
                type="text"
                value={formData.address}
                onChange={(e) => setField("address", e.target.value)}
                placeholder={t.admins.fields.addressPlaceholder}
                className={cn(
                  "form-input !py-2.5 !text-sm",
                  isRtl ? "!pr-9" : "!pl-9",
                )}
                dir="rtl"
                maxLength={300}
              />
            </div>
          ) : (
            <div className="relative">
              <MapPin
                className={cn(
                  "absolute top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-ink-soft pointer-events-none",
                  isRtl ? "right-3" : "left-3",
                )}
              />
              <input
                type="text"
                value={formData.addressEn}
                onChange={(e) => setField("addressEn", e.target.value)}
                placeholder={t.admins.fields.addressPlaceholderEn}
                className={cn(
                  "form-input !py-2.5 !text-sm",
                  isRtl ? "!pr-9" : "!pl-9",
                )}
                dir="ltr"
                maxLength={300}
              />
            </div>
          )}
          <p className="text-[10px] text-ink-soft/70 mt-1">
            {t.admins.addressTabHint}
          </p>
        </div>

        {/* Date of Birth — extended profile (premium grid) */}
        <div>
            <label className="block text-xs font-semibold text-ink-soft mb-1.5">
              {t.admins.fields.dateOfBirth}
            </label>
            <div className="relative">
              <Cake
                className={cn(
                  "absolute top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gold-600 pointer-events-none",
                  isRtl ? "right-3" : "left-3",
                )}
              />
              <input
                type="date"
                value={formData.dateOfBirth}
                onChange={(e) => setField("dateOfBirth", e.target.value)}
                max={new Date().toISOString().split("T")[0]}
                min="1900-01-01"
                className={cn(
                  "form-input !py-2.5 !text-sm",
                  isRtl ? "!pr-9" : "!pl-9",
                )}
                dir="ltr"
              />
            </div>
            <p className="text-[10px] text-ink-soft/70 mt-1">
              {locale === "ar" ? "اختياري" : "Optional"}
            </p>
        </div>

        {/* Multi-role selector (RBAC) */}
        <div>
          <label className="block text-xs font-semibold text-ink-soft mb-1.5">
            {t.roles.selectRoles}
          </label>
          {availableRoles.length === 0 ? (
            <div className="p-3 bg-cream rounded-xl text-xs text-ink-soft">
              {locale === "ar"
                ? "لا توجد أدوار متاحة. تأكد من إنشاء الأدوار أولاً من صفحة الأدوار والصلاحيات."
                : "No roles available. Create roles first on the Roles & Permissions page."}
            </div>
          ) : (
            <div className="flex flex-wrap gap-1.5 p-3 bg-cream rounded-xl border border-brand-50">
              {availableRoles.map((role) => {
                const selected = formData.roleIds.includes(role.id);
                const name = getAdminName(role, locale);
                return (
                  <button
                    key={role.id}
                    type="button"
                    onClick={() => toggleRole(role.id)}
                    className={cn(
                      "px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition border-2",
                      selected
                        ? role.isSystem
                          ? "border-gold-400 bg-gold-50 text-gold-700"
                          : "border-brand-500 bg-brand-50 text-brand-700"
                        : "border-transparent bg-white text-ink-soft hover:border-brand-200"
                    )}
                    title={role.description || role.name}
                  >
                    {selected ? (
                      <CheckCircle2 className="h-3 w-3" />
                    ) : role.isSystem ? (
                      <Crown className="h-3 w-3" />
                    ) : (
                      <Shield className="h-3 w-3" />
                    )}
                    {name}
                    {role.isSystem && (
                      <span className="text-[9px] opacity-70">
                        ({t.roles.systemRole})
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
          {formData.roleIds.length > 0 && (
            <p className="text-[10px] text-ink-soft mt-1.5">
              {rolesCountLabel(formData.roleIds.length, locale)}
            </p>
          )}
        </div>

        {/* Gender selector */}
        <div>
          <label className="block text-xs font-semibold text-ink-soft mb-1.5">
            {t.admins.fields.gender}{" "}
            <span className="text-coral-500">*</span>
          </label>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { val: "MALE", label: t.admins.fields.male, icon: Mars },
                { val: "FEMALE", label: t.admins.fields.female, icon: Venus },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const selected = formData.gender === opt.val;
              return (
                <button
                  key={opt.val}
                  type="button"
                  onClick={() => setField("gender", opt.val as Gender)}
                  className={cn(
                    "flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border-2 transition",
                    selected
                      ? opt.val === "FEMALE"
                        ? "border-gold-400 bg-gold-50 text-gold-700"
                        : "border-brand-500 bg-brand-50 text-brand-700"
                      : "border-brand-50 bg-cream text-ink-soft hover:border-brand-200"
                  )}
                >
                  <Icon className="h-4 w-4" />
                  <span className="text-xs font-semibold">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Phone + Email */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-ink-soft mb-1.5">
              {t.admins.fields.phone} <span className="text-coral-500">*</span>
            </label>
            <input
              type="tel"
              value={formData.phone}
              onChange={(e) => setField("phone", e.target.value)}
              placeholder="+249..."
              className="form-input !py-2.5 !text-sm"
              dir="ltr"
              maxLength={30}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink-soft mb-1.5">
              {t.admins.fields.email} <span className="text-coral-500">*</span>
            </label>
            <input
              type="email"
              value={formData.email}
              onChange={(e) => setField("email", e.target.value)}
              placeholder="name@example.com"
              className="form-input !py-2.5 !text-sm"
              dir="ltr"
              maxLength={200}
            />
          </div>
        </div>

        {/* Password */}
        <div>
          <label className="block text-xs font-semibold text-ink-soft mb-1.5">
            {t.admins.fields.password}{" "}
            {!editing && <span className="text-coral-500">*</span>}
          </label>
          <input
            type="password"
            value={formData.password}
            onChange={(e) => setField("password", e.target.value)}
            placeholder={
              editing
                ? locale === "ar"
                  ? "اتركها فارغة للإبقاء على كلمة المرور الحالية"
                  : "Leave blank to keep current password"
                : locale === "ar"
                  ? "8 أحرف على الأقل"
                  : "At least 8 characters"
            }
            className="form-input !py-2.5 !text-sm"
            dir="ltr"
            minLength={editing ? 0 : 8}
            maxLength={200}
          />
          {editing && (
            <p className="text-[10px] text-ink-soft/70 mt-1">
              {locale === "ar"
                ? "اتركها فارغة للإبقاء على كلمة المرور الحالية"
                : "Leave blank to keep current password"}
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 pt-3 border-t border-brand-100">
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary !py-2.5 !px-5 !text-sm"
          >
            {t.common.cancel}
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="btn-primary !py-2.5 !px-5 !text-sm disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {t.common.loading}
              </>
            ) : editing ? (
              t.common.save
            ) : (
              t.common.add
            )}
          </button>
        </div>
      </form>
    </Modal>
  );
}
