"use client";

import { useMemo, useState, useEffect, useReducer } from "react";
import { useFetch, apiCall } from "@/lib/admin/use-fetch";
import { Modal } from "@/components/admin/modal";
import { ErrorState, EmptyState } from "@/components/admin/states";
import { SkeletonList } from "@/components/admin/skeleton";
import {
  useAdminLanguage,
  getAdminName,
} from "@/lib/admin/admin-language-provider";
import { usePinGuard } from "@/components/admin/pin-dialog";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { premiumToast } from "@/lib/admin/toast";
import { usePermissions } from "@/lib/admin/use-permissions";
import type { AdminDictionary, AdminLocale } from "@/lib/admin/i18n";
import { toast } from "sonner";
import {
  Shield,
  ShieldCheck,
  KeyRound,
  Plus,
  Pencil,
  RefreshCw,
  Loader2,
  CheckCircle2,
  XCircle,
  Power,
  Search,
  ChevronDown,
  ChevronUp,
  Lock,
  Users,
  ListChecks,
  Boxes,
  Crown,
  Grid3x3,
  List,
  Trash2,
} from "lucide-react";
import { cn } from "@/lib/utils";

// ============================================================
// Roles & Permissions management — RBAC admin UI
// ------------------------------------------------------------
// Two tabs: Roles (الأدوار) + Permissions (الصلاحيات).
// All mutations are PIN-guarded. Fully RTL-aware, bilingual
// labels via useAdminLanguage(). Server is the real source of
// truth — this UI is only for UX.
// ============================================================

// ---------- Types ----------

interface Role {
  id: string;
  name: string;
  nameAr: string;
  nameEn: string;
  description: string | null;
  isSystem: boolean;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
  // Precise counts — returned as flat fields by GET /api/admin/roles
  // (`_count` kept only as a legacy fallback for older payloads).
  permissionsCount?: number;
  adminsCount?: number;
  _count?: { permissions?: number; admins?: number };
}

interface Permission {
  id: string;
  name: string;
  nameAr: string;
  nameEn: string;
  module: string;
  description: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  // How many roles currently grant this permission (precision metric
  // returned by GET /api/admin/permissions).
  rolesCount?: number;
}

interface RolesListResponse {
  items: Role[];
  total?: number;
}

interface PermissionsListResponse {
  items: Permission[];
  // The API groups permissions by module as an ARRAY of
  // { module, permissions: [...] } — typed accordingly. The UI mostly
  // consumes `items`; the grouped shape is a fallback.
  grouped?: Array<{ module: string; permissions: Permission[] }>;
  count?: number;
}

// ---------- Helpers ----------

function slugify(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s_-]/g, "")
    .replace(/\s+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 60);
}

function moduleLabel(
  module: string,
  t: AdminDictionary
): string {
  const known = t.roles.modules[module as keyof typeof t.roles.modules];
  return known || module;
}

function getRoleName(
  role: { nameAr: string; nameEn: string },
  locale: AdminLocale
): string {
  return getAdminName(role, locale);
}

function getPermissionName(
  perm: { nameAr: string; nameEn: string },
  locale: AdminLocale
): string {
  return getAdminName(perm, locale);
}

// ---------- Module color coding ----------
// Each known module has a brand palette accent. Custom / unknown
// modules fall back to the brand green.
const MODULE_COLORS: Record<
  string,
  { bg: string; text: string; border: string; dot: string; gradient: string }
> = {
  media: {
    bg: "bg-blue-50",
    text: "text-blue-700",
    border: "border-blue-200",
    dot: "bg-blue-500",
    gradient: "from-blue-500 to-blue-600",
  },
  donations: {
    bg: "bg-gold-50",
    text: "text-gold-700",
    border: "border-gold-200",
    dot: "bg-gold-500",
    gradient: "from-gold-400 to-gold-500",
  },
  blog: {
    bg: "bg-purple-50",
    text: "text-purple-700",
    border: "border-purple-200",
    dot: "bg-purple-500",
    gradient: "from-purple-500 to-purple-600",
  },
  sections: {
    bg: "bg-coral-400/10",
    text: "text-coral-600",
    border: "border-coral-400/30",
    dot: "bg-coral-500",
    gradient: "from-coral-400 to-coral-500",
  },
  admins: {
    bg: "bg-pink-50",
    text: "text-pink-700",
    border: "border-pink-200",
    dot: "bg-pink-500",
    gradient: "from-pink-500 to-pink-600",
  },
  newsletter: {
    bg: "bg-indigo-50",
    text: "text-indigo-700",
    border: "border-indigo-200",
    dot: "bg-indigo-500",
    gradient: "from-indigo-500 to-indigo-600",
  },
  settings: {
    bg: "bg-slate-100",
    text: "text-slate-700",
    border: "border-slate-200",
    dot: "bg-slate-500",
    gradient: "from-slate-500 to-slate-600",
  },
  contact: {
    bg: "bg-green-50",
    text: "text-green-700",
    border: "border-green-200",
    dot: "bg-green-500",
    gradient: "from-green-500 to-green-600",
  },
  activity: {
    bg: "bg-amber-50",
    text: "text-amber-700",
    border: "border-amber-200",
    dot: "bg-amber-500",
    gradient: "from-amber-500 to-amber-600",
  },
  trash: {
    bg: "bg-red-50",
    text: "text-red-700",
    border: "border-red-200",
    dot: "bg-red-500",
    gradient: "from-red-500 to-red-600",
  },
  roles: {
    bg: "bg-brand-50",
    text: "text-brand-700",
    border: "border-brand-200",
    dot: "bg-brand-500",
    gradient: "from-brand-500 to-brand-600",
  },
  permissions: {
    bg: "bg-teal-50",
    text: "text-teal-700",
    border: "border-teal-200",
    dot: "bg-teal-500",
    gradient: "from-teal-500 to-teal-600",
  },
  notifications: {
    bg: "bg-emerald-50",
    text: "text-emerald-700",
    border: "border-emerald-200",
    dot: "bg-emerald-500",
    gradient: "from-emerald-500 to-emerald-600",
  },
};

const DEFAULT_MODULE_COLOR = {
  bg: "bg-brand-50",
  text: "text-brand-700",
  border: "border-brand-200",
  dot: "bg-brand-500",
  gradient: "from-brand-500 to-brand-600",
};

function moduleColor(module: string) {
  return MODULE_COLORS[module] || DEFAULT_MODULE_COLOR;
}

// ============================================================
// Page
// ============================================================

export default function RolesPage() {
  const { t, locale, dir } = useAdminLanguage();
  const isRtl = dir === "rtl";
  const { can, isSystemAdmin } = usePermissions();
  const { requirePin } = usePinGuard();

  // Permission flags — UX layer. The real protection is server-side.
  // The system_admin role has roles.* + permissions.* permissions.
  const canCreate = can("roles.create") || can("permissions.create");
  const canEditRole = can("roles.update");
  const canEditPerm = can("permissions.update");
  const canDeleteRole = can("roles.delete");
  const canDeletePerm = can("permissions.delete");
  const canManageRolePerms = can("roles.update");
  // System roles (isSystem=true) can only be mutated by system_admin —
  // the server enforces this on PUT /roles/[id] and PUT
  // /roles/[id]/permissions. We mirror that here so the UI hides the
  // "Manage Permissions" / matrix-cell edit affordances for system
  // roles from non-system_admins instead of letting them attempt
  // the flow only to hit a 403.
  // For a single system_admin user (the seed default), this is a
  // no-op — they pass the check.
  const canManageSystemRole = isSystemAdmin;

  const [tab, setTab] = useState<"roles" | "permissions">("roles");
  const [viewMode, setViewMode] = useState<"list" | "matrix">("list");

  // Roles list
  const {
    data: rolesData,
    loading: rolesLoading,
    error: rolesError,
    refetch: refetchRoles,
  } = useFetch<RolesListResponse>("/api/admin/roles");

  // Permissions list
  const {
    data: permsData,
    loading: permsLoading,
    error: permsError,
    refetch: refetchPerms,
  } = useFetch<PermissionsListResponse>("/api/admin/permissions");

  const roles = useMemo(() => rolesData?.items ?? [], [rolesData]);
  const allPerms = useMemo(() => {
    if (permsData?.items) return permsData.items;
    if (permsData?.grouped) {
      return permsData.grouped.flatMap((g) => g.permissions);
    }
    return [];
  }, [permsData]);

  const refetchAll = () => {
    refetchRoles();
    refetchPerms();
  };

  // Modals state
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<Role | null>(null);
  const [permModalOpen, setPermModalOpen] = useState(false);
  const [editingPerm, setEditingPerm] = useState<Permission | null>(null);
  const [rolePermsModal, setRolePermsModal] = useState<Role | null>(null);
  // Confirm-dialog state for destructive ops
  const [roleDeleteTarget, setRoleDeleteTarget] = useState<Role | null>(null);
  const [permDeleteTarget, setPermDeleteTarget] = useState<Permission | null>(null);
  const [deletingRole, setDeletingRole] = useState(false);
  const [deletingPerm, setDeletingPerm] = useState(false);

  const openCreateRole = () => {
    if (!can("roles.create")) {
      toast.error(t.roles.noPermissionCreate);
      return;
    }
    setEditingRole(null);
    setRoleModalOpen(true);
  };
  const openEditRole = (role: Role) => {
    if (!canEditRole) {
      toast.error(t.roles.noPermissionEdit);
      return;
    }
    setEditingRole(role);
    setRoleModalOpen(true);
  };
  const openCreatePerm = () => {
    if (!can("permissions.create")) {
      toast.error(t.roles.noPermissionCreate);
      return;
    }
    setEditingPerm(null);
    setPermModalOpen(true);
  };
  const openEditPerm = (perm: Permission) => {
    if (!canEditPerm) {
      toast.error(t.roles.noPermissionEdit);
      return;
    }
    setEditingPerm(perm);
    setPermModalOpen(true);
  };

  const totalPerms = allPerms.length;
  const totalRoles = roles.length;

  // Toggle a role's isActive flag (called from RoleCard via PIN guard).
  // Returns whether the API call succeeded so the card can do an
  // optimistic override. The PIN guard is invoked by the card itself.
  const handleToggleRoleActive = async (
    role: Role,
    next: boolean
  ): Promise<boolean> => {
    const res = await apiCall(`/api/admin/roles/${role.id}`, "PUT", {
      isActive: next,
    });
    if (res.success) {
      refetchRoles();
      return true;
    }
    toast.error(res.error || t.common.errorOccurred);
    return false;
  };

  // Toggle a permission's isActive flag (called from PermissionRow via
  // PIN guard).
  const handleTogglePermActive = async (
    perm: Permission,
    next: boolean
  ): Promise<boolean> => {
    const res = await apiCall(`/api/admin/permissions/${perm.id}`, "PUT", {
      isActive: next,
    });
    if (res.success) {
      refetchPerms();
      return true;
    }
    toast.error(res.error || t.common.errorOccurred);
    return false;
  };

  // Delete role (PIN-guarded) — refuses to delete system roles.
  const handleDeleteRole = (role: Role) => {
    if (role.isSystem) {
      toast.error(t.roles.systemOnlyDelete);
      return;
    }
    if (!canDeleteRole) {
      toast.error(t.roles.noPermissionDelete);
      return;
    }
    setRoleDeleteTarget(role);
  };

  // Run the destructive flow (PIN + DELETE) for the role currently
  // staged in `roleDeleteTarget`. Called by ConfirmDialog.onConfirm.
  const runDeleteRole = async () => {
    const role = roleDeleteTarget;
    if (!role) return;
    requirePin(async () => {
      setDeletingRole(true);
      const res = await apiCall(`/api/admin/roles/${role.id}`, "DELETE");
      setDeletingRole(false);
      if (res.success) {
        premiumToast.deleted(t.common.deleteSuccess);
        setRoleDeleteTarget(null);
        refetchRoles();
      } else {
        premiumToast.error(res.error || t.common.errorOccurred);
      }
    });
  };

  // Delete permission (PIN-guarded)
  const handleDeletePerm = (perm: Permission) => {
    if (!canDeletePerm) {
      toast.error(t.roles.noPermissionDelete);
      return;
    }
    setPermDeleteTarget(perm);
  };

  // Run the destructive flow (PIN + DELETE) for the permission
  // currently staged in `permDeleteTarget`. Called by ConfirmDialog.onConfirm.
  const runDeletePerm = async () => {
    const perm = permDeleteTarget;
    if (!perm) return;
    requirePin(async () => {
      setDeletingPerm(true);
      const res = await apiCall(
        `/api/admin/permissions/${perm.id}`,
        "DELETE"
      );
      setDeletingPerm(false);
      if (res.success) {
        premiumToast.deleted(t.common.deleteSuccess);
        setPermDeleteTarget(null);
        refetchPerms();
      } else {
        premiumToast.error(res.error || t.common.errorOccurred);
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
              <Shield className="h-5 w-5" />
            </span>
            {t.roles.title}
          </h1>
          <p className="text-sm text-ink-soft mt-1.5">
            {t.roles.subtitle} —{" "}
            <span className="font-bold text-ink" dir="ltr">
              {totalRoles.toLocaleString(locale === "ar" ? "ar-EG" : "en-US")}
            </span>{" "}
            {t.roles.rolesCount} ·{" "}
            <span className="font-bold text-ink" dir="ltr">
              {totalPerms.toLocaleString(locale === "ar" ? "ar-EG" : "en-US")}
            </span>{" "}
            {t.roles.permissionsCount}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {/* View toggle: list / matrix (only on roles tab) */}
          {tab === "roles" && (
            <div className="bg-white rounded-xl border border-brand-100 p-1 flex">
              <button
                onClick={() => setViewMode("list")}
                className={cn(
                  "w-8 h-8 rounded-lg flex items-center justify-center transition",
                  viewMode === "list"
                    ? "bg-brand-50 text-brand-700"
                    : "text-ink-soft hover:bg-cream"
                )}
                title={t.roles.listView}
                aria-label={t.roles.listView}
              >
                <List className="h-4 w-4" />
              </button>
              <button
                onClick={() => setViewMode("matrix")}
                className={cn(
                  "w-8 h-8 rounded-lg flex items-center justify-center transition",
                  viewMode === "matrix"
                    ? "bg-brand-50 text-brand-700"
                    : "text-ink-soft hover:bg-cream"
                )}
                title={t.roles.matrixView}
                aria-label={t.roles.matrixView}
              >
                <Grid3x3 className="h-4 w-4" />
              </button>
            </div>
          )}
          <button
            onClick={refetchAll}
            className="w-10 h-10 flex items-center justify-center rounded-xl bg-white border border-brand-100 hover:bg-brand-50 transition"
            aria-label={t.common.refresh}
            title={t.common.refresh}
          >
            <RefreshCw className="h-4 w-4 text-brand-600" />
          </button>
          {tab === "roles" ? (
            can("roles.create") && (
              <button
                onClick={openCreateRole}
                className="btn-gold !py-2.5 !px-4 !text-sm"
              >
                <Plus className="h-4 w-4" />
                {t.roles.addRole}
              </button>
            )
          ) : (
            can("permissions.create") && (
              <button
                onClick={openCreatePerm}
                className="btn-gold !py-2.5 !px-4 !text-sm"
              >
                <Plus className="h-4 w-4" />
                {t.roles.addPermission}
              </button>
            )
          )}
        </div>
      </div>

      {/* Tabs */}
      <div
        className="bg-white rounded-2xl border border-brand-50 shadow-sm p-1.5 inline-flex"
        role="tablist"
        aria-label={t.roles.title}
      >
        <TabButton
          active={tab === "roles"}
          onClick={() => setTab("roles")}
          icon={<Shield className="h-4 w-4" />}
          label={t.roles.roles}
          count={totalRoles}
          isRtl={isRtl}
          tabId="roles"
        />
        <TabButton
          active={tab === "permissions"}
          onClick={() => setTab("permissions")}
          icon={<KeyRound className="h-4 w-4" />}
          label={t.roles.permissions}
          count={totalPerms}
          isRtl={isRtl}
          tabId="permissions"
        />
      </div>

      {/* Content */}
      {tab === "roles" ? (
        viewMode === "matrix" ? (
          <PermissionMatrix
            roles={roles}
            permissions={allPerms}
            loading={rolesLoading || permsLoading}
            error={rolesError || permsError}
            t={t}
            locale={locale}
            isRtl={isRtl}
            onRetry={refetchAll}
            onManagePermissions={(r) => setRolePermsModal(r)}
            canManage={canManageRolePerms}
            canManageSystemRole={canManageSystemRole}
          />
        ) : (
          <RolesTab
            roles={roles}
            loading={rolesLoading}
            error={rolesError}
            t={t}
            locale={locale}
            isRtl={isRtl}
            onRetry={refetchRoles}
            onEdit={openEditRole}
            onCreate={openCreateRole}
            onDelete={handleDeleteRole}
            onManagePermissions={(r) => setRolePermsModal(r)}
            onToggleActive={handleToggleRoleActive}
            canEdit={canEditRole}
            canDelete={canDeleteRole}
            canManage={canManageRolePerms}
            canManageSystemRole={canManageSystemRole}
            canCreate={can("roles.create")}
          />
        )
      ) : (
        <PermissionsTab
          permissions={allPerms}
          loading={permsLoading}
          error={permsError}
          t={t}
          locale={locale}
          isRtl={isRtl}
          onRetry={refetchPerms}
          onEdit={openEditPerm}
          onCreate={openCreatePerm}
          onDelete={handleDeletePerm}
          onToggleActive={handleTogglePermActive}
          canEdit={canEditPerm}
          canDelete={canDeletePerm}
          canCreate={can("permissions.create")}
        />
      )}

      {/* Role Modal */}
      {roleModalOpen && (
        <RoleModal
          open={roleModalOpen}
          onClose={() => setRoleModalOpen(false)}
          editing={editingRole}
          t={t}
          locale={locale}
          onSaved={() => {
            setRoleModalOpen(false);
            refetchRoles();
          }}
        />
      )}

      {/* Permission Modal */}
      {permModalOpen && (
        <PermissionModal
          open={permModalOpen}
          onClose={() => setPermModalOpen(false)}
          editing={editingPerm}
          t={t}
          locale={locale}
          onSaved={() => {
            setPermModalOpen(false);
            refetchPerms();
          }}
        />
      )}

      {/* Role Permissions Modal */}
      {rolePermsModal && (
        <RolePermissionsModal
          role={rolePermsModal}
          onClose={() => setRolePermsModal(null)}
          onSaved={() => {
            setRolePermsModal(null);
            refetchRoles();
          }}
        />
      )}

      {/* Premium delete confirmation — role */}
      <ConfirmDialog
        open={roleDeleteTarget !== null}
        onClose={() => {
          if (!deletingRole) setRoleDeleteTarget(null);
        }}
        onConfirm={runDeleteRole}
        variant="danger"
        icon="trash"
        loading={deletingRole}
        title={locale === "ar" ? "حذف الدور" : "Delete Role"}
        description={
          roleDeleteTarget ? (
            <span>
              {locale === "ar" ? (
                <>
                  هل أنت متأكد من حذف دور{" "}
                  <strong className="text-ink">
                    &quot;{getRoleName(roleDeleteTarget, locale)}&quot;
                  </strong>
                  ؟ لا يمكن التراجع عن هذا الإجراء، وقد يؤثر على المشرفين
                  المعيّنين لهذا الدور.
                </>
              ) : (
                <>
                  Are you sure you want to delete role{" "}
                  <strong className="text-ink">
                    &quot;{getRoleName(roleDeleteTarget, locale)}&quot;
                  </strong>
                  ? This cannot be undone and may affect admins assigned to
                  this role.
                </>
              )}
            </span>
          ) : null
        }
        confirmLabel={locale === "ar" ? "نعم، حذف" : "Yes, delete"}
        cancelLabel={t.common.cancel}
      />

      {/* Premium delete confirmation — permission */}
      <ConfirmDialog
        open={permDeleteTarget !== null}
        onClose={() => {
          if (!deletingPerm) setPermDeleteTarget(null);
        }}
        onConfirm={runDeletePerm}
        variant="danger"
        icon="trash"
        loading={deletingPerm}
        title={locale === "ar" ? "حذف الصلاحية" : "Delete Permission"}
        description={
          permDeleteTarget ? (
            <span>
              {locale === "ar" ? (
                <>
                  هل أنت متأكد من حذف صلاحية{" "}
                  <strong className="text-ink">
                    &quot;{getPermissionName(permDeleteTarget, locale)}&quot;
                  </strong>
                  ؟ لا يمكن التراجع عن هذا الإجراء.
                </>
              ) : (
                <>
                  Are you sure you want to delete permission{" "}
                  <strong className="text-ink">
                    &quot;{getPermissionName(permDeleteTarget, locale)}&quot;
                  </strong>
                  ? This action cannot be undone.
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
// Tab Button
// ============================================================

function TabButton({
  active,
  onClick,
  icon,
  label,
  count,
  isRtl,
  tabId,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  count: number;
  isRtl: boolean;
  tabId: "roles" | "permissions";
}) {
  return (
    <button
      type="button"
      role="tab"
      id={`roles-tab-${tabId}`}
      aria-selected={active}
      aria-controls={`roles-panel-${tabId}`}
      tabIndex={active ? 0 : -1}
      onClick={onClick}
      className={cn(
        "flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold transition",
        active
          ? "bg-gradient-to-l from-brand-500 to-brand-600 text-white shadow-md"
          : "text-ink-soft hover:bg-brand-50",
        isRtl ? "flex-row" : "flex-row"
      )}
    >
      {icon}
      <span>{label}</span>
      <span
        className={cn(
          "px-1.5 py-0.5 rounded-md text-[10px] font-bold",
          active ? "bg-white/20" : "bg-brand-50 text-brand-700"
        )}
      >
        {count}
      </span>
    </button>
  );
}

// ============================================================
// Roles Tab
// ============================================================

function RolesTab({
  roles,
  loading,
  error,
  t,
  locale,
  isRtl,
  onRetry,
  onEdit,
  onCreate,
  onDelete,
  onManagePermissions,
  onToggleActive,
  canEdit,
  canDelete,
  canManage,
  canManageSystemRole,
  canCreate,
}: {
  roles: Role[];
  loading: boolean;
  error: string | null;
  t: AdminDictionary;
  locale: AdminLocale;
  isRtl: boolean;
  onRetry: () => void;
  onEdit: (role: Role) => void;
  onCreate: () => void;
  onDelete: (role: Role) => void;
  onManagePermissions: (role: Role) => void;
  onToggleActive: (role: Role, next: boolean) => Promise<boolean>;
  canEdit: boolean;
  canDelete: boolean;
  canManage: boolean;
  canManageSystemRole: boolean;
  canCreate: boolean;
}) {
  if (loading) return <SkeletonList count={6} />;
  if (error) {
    return (
      <div className="bg-white rounded-2xl border border-brand-50 shadow-sm">
        <ErrorState message={error} onRetry={onRetry} />
      </div>
    );
  }
  if (roles.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-brand-50 shadow-sm">
        <EmptyState
          icon={Shield}
          title={t.roles.noRoles}
          message={t.roles.noRolesDesc}
          action={
            canCreate ? (
              <button
                onClick={onCreate}
                className="btn-gold !py-2.5 !px-5 !text-sm"
              >
                <Plus className="h-4 w-4" />
                {t.roles.addRole}
              </button>
            ) : undefined
          }
        />
      </div>
    );
  }
  return (
    <div
      role="tabpanel"
      id="roles-panel-roles"
      aria-labelledby="roles-tab-roles"
      className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5"
    >
      {roles.map((role) => (
        <RoleCard
          key={role.id}
          role={role}
          t={t}
          locale={locale}
          isRtl={isRtl}
          onEdit={() => onEdit(role)}
          onDelete={() => onDelete(role)}
          onManagePermissions={() => onManagePermissions(role)}
          onToggleActive={(next) => onToggleActive(role, next)}
          canEdit={canEdit}
          canDelete={canDelete}
          canManage={canManage}
          canManageSystemRole={canManageSystemRole}
        />
      ))}
    </div>
  );
}

// ============================================================
// Role Card
// ============================================================

function RoleCard({
  role,
  t,
  locale,
  isRtl,
  onEdit,
  onDelete,
  onManagePermissions,
  onToggleActive,
  canEdit,
  canDelete,
  canManage,
  canManageSystemRole,
}: {
  role: Role;
  t: AdminDictionary;
  locale: AdminLocale;
  isRtl: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onManagePermissions: () => void;
  onToggleActive: (next: boolean) => Promise<boolean>;
  canEdit: boolean;
  canDelete: boolean;
  canManage: boolean;
  canManageSystemRole: boolean;
}) {
  const { requirePin } = usePinGuard();
  const [busy, setBusy] = useState(false);
  // Local optimistic override of isActive. Reset to null whenever
  // role.id changes (so the card can be reused for a different role
  // after a refetch without showing stale state). This is the
  // "adjust state during render" pattern sanctioned by React docs
  // instead of setState-in-useEffect.
  const isActive = role.isActive;
  const [override, setOverride] = useState<boolean | null>(null);
  const [prevId, setPrevId] = useState(role.id);
  if (role.id !== prevId) {
    setPrevId(role.id);
    setOverride(null);
  }
  const shownActive = override !== null ? override : isActive;

  const primaryName = getRoleName(role, locale);

  const permsCount = role.permissionsCount ?? role._count?.permissions ?? 0;
  const adminsCount = role.adminsCount ?? role._count?.admins ?? 0;

  const handleToggle = () => {
    requirePin(async () => {
      setBusy(true);
      const ok = await onToggleActive(!shownActive);
      setBusy(false);
      if (ok) {
        setOverride(!shownActive);
        toast.success(t.roles.saved);
      } else {
        toast.error(t.common.errorOccurred);
      }
    });
  };

  return (
    <div
      className={cn(
        "bg-white rounded-2xl border shadow-sm overflow-hidden transition-all hover:shadow-lg hover:-translate-y-0.5",
        isActive ? "border-brand-50" : "border-ink-soft/15 opacity-95"
      )}
    >
      {/* Header gradient banner */}
      <div
        className={cn(
          "h-2 bg-gradient-to-l",
          role.isSystem
            ? "from-gold-400 to-gold-500"
            : "from-brand-500 to-brand-600"
        )}
      />

      <div className="p-5">
        {/* Header: icon + name + badges */}
        <div className="flex items-start gap-3 mb-4">
          <div
            className={cn(
              "w-12 h-12 rounded-2xl flex items-center justify-center text-white shadow-md flex-shrink-0",
              role.isSystem
                ? "bg-gradient-to-br from-gold-400 to-gold-500"
                : "bg-gradient-to-br from-brand-500 to-brand-600"
            )}
          >
            {role.isSystem ? (
              <Crown className="h-6 w-6" />
            ) : (
              <Shield className="h-6 w-6" />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="font-bold text-base text-ink truncate">
              {primaryName}
            </h3>
            <p
              className="text-[10px] text-ink-soft/70 truncate font-mono mt-0.5"
              dir="ltr"
            >
              {role.name}
            </p>
          </div>
          {role.isSystem && (
            <span className="px-2 py-1 rounded-md text-[10px] font-bold bg-gold-100 text-gold-700 flex items-center gap-1 flex-shrink-0">
              <Lock className="h-3 w-3" />
              {t.roles.systemRole}
            </span>
          )}
        </div>

        {/* Description */}
        {role.description && (
          <p className="text-xs text-ink-soft mb-3 line-clamp-2">
            {role.description}
          </p>
        )}

        {/* Counts — precise values from the API (locale-aware digits) */}
        <div className="grid grid-cols-2 gap-2 mb-3">
          <div className="bg-cream rounded-xl p-2.5 text-center">
            <div className="text-lg font-bold text-brand-700 leading-tight tabular-nums">
              {permsCount.toLocaleString(locale === "ar" ? "ar-EG" : "en-US")}
            </div>
            <div className="text-[10px] text-ink-soft">
              {t.roles.permissionsCount}
            </div>
          </div>
          <div className="bg-cream rounded-xl p-2.5 text-center">
            <div className="text-lg font-bold text-gold-700 leading-tight tabular-nums">
              {adminsCount.toLocaleString(locale === "ar" ? "ar-EG" : "en-US")}
            </div>
            <div className="text-[10px] text-ink-soft">
              {t.roles.assignedAdmins}
            </div>
          </div>
        </div>

        {/* Active status */}
        <div className="flex items-center justify-between mb-3">
          <span
            className={cn(
              "px-2 py-1 rounded-md text-[10px] font-bold flex items-center gap-1",
              shownActive
                ? "bg-green-100 text-green-700"
                : "bg-cream-dark text-ink-soft"
            )}
          >
            {shownActive ? (
              <CheckCircle2 className="h-3 w-3" />
            ) : (
              <XCircle className="h-3 w-3" />
            )}
            {shownActive ? t.common.active : t.common.inactive}
          </span>
          {canEdit && (
            <button
              onClick={handleToggle}
              disabled={busy || role.isSystem}
              aria-pressed={shownActive}
              aria-label={
                role.isSystem
                  ? t.roles.systemRole
                  : shownActive
                    ? locale === "ar"
                      ? "تعطيل الدور"
                      : "Deactivate role"
                    : locale === "ar"
                      ? "تفعيل الدور"
                      : "Activate role"
              }
              className={cn(
                "w-9 h-9 rounded-lg flex items-center justify-center transition disabled:opacity-50",
                shownActive
                  ? "text-gold-600 hover:bg-gold-50"
                  : "text-brand-600 hover:bg-brand-50"
              )}
              title={
                role.isSystem
                  ? t.roles.systemRole
                  : shownActive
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
          )}
        </div>

        {/* Actions */}
        <div className="flex items-center gap-1.5 pt-3 border-t border-brand-50">
          {/* System-role protection: only system_admin can mutate a
              system role's permission set. Non-system_admins see a
              locked placeholder so they understand WHY the button is
              gone (instead of guessing the page is broken). */}
          {canManage && (!role.isSystem || canManageSystemRole) ? (
            <button
              onClick={onManagePermissions}
              className="flex-1 flex items-center justify-center gap-1 py-2 rounded-lg bg-brand-50 text-brand-700 hover:bg-brand-100 text-xs font-bold transition"
              title={t.roles.managePermissions}
            >
              <ListChecks className="h-3.5 w-3.5" />
              {t.roles.managePermissions}
            </button>
          ) : canManage && role.isSystem ? (
            <div
              className="flex-1 flex items-center justify-center gap-1 py-2 text-[10px] text-ink-soft/70"
              title={
                locale === "ar"
                  ? "أدوار النظام يمكن تعديلها بمدير النظام فقط"
                  : "System roles can only be modified by a system admin"
              }
            >
              <Lock className="h-3 w-3" />
              {t.roles.managePermissions}
            </div>
          ) : (
            <div className="flex-1 text-center text-[10px] text-ink-soft/60 py-2">
              {t.roles.noPermissionManage}
            </div>
          )}
          {canEdit && (
            <button
              onClick={onEdit}
              className="w-9 h-9 rounded-lg flex items-center justify-center text-brand-600 hover:bg-brand-50 transition"
              title={t.common.edit}
              aria-label={t.common.edit}
            >
              <Pencil className="h-4 w-4" />
            </button>
          )}
          {canDelete && !role.isSystem && (
            <button
              onClick={onDelete}
              className="w-9 h-9 rounded-lg flex items-center justify-center text-coral-500 hover:bg-coral-400/10 transition"
              title={t.common.delete}
              aria-label={t.common.delete}
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================
// Permissions Tab — grouped by module, collapsible, searchable
// ============================================================

function PermissionsTab({
  permissions,
  loading,
  error,
  t,
  locale,
  isRtl,
  onRetry,
  onEdit,
  onCreate,
  onDelete,
  onToggleActive,
  canEdit,
  canDelete,
  canCreate,
}: {
  permissions: Permission[];
  loading: boolean;
  error: string | null;
  t: AdminDictionary;
  locale: AdminLocale;
  isRtl: boolean;
  onRetry: () => void;
  onEdit: (perm: Permission) => void;
  onCreate: () => void;
  onDelete: (perm: Permission) => void;
  onToggleActive: (perm: Permission, next: boolean) => Promise<boolean>;
  canEdit: boolean;
  canDelete: boolean;
  canCreate: boolean;
}) {
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  // Debounce search — setState fires inside the timeout callback,
  // not synchronously in the effect body.
  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(search), 280);
    return () => window.clearTimeout(id);
  }, [search]);

  // Group by module (preserving insertion order)
  const grouped = useMemo(() => {
    const map = new Map<string, Permission[]>();
    for (const p of permissions) {
      const m = p.module || "general";
      if (!map.has(m)) map.set(m, []);
      map.get(m)!.push(p);
    }
    if (!debounced) return map;
    const q = debounced.trim().toLowerCase();
    const filtered = new Map<string, Permission[]>();
    for (const [mod, list] of map.entries()) {
      const modMatch =
        mod.toLowerCase().includes(q) ||
        moduleLabel(mod, t).toLowerCase().includes(q);
      const filteredList = list.filter(
        (p) =>
          modMatch ||
          p.name.toLowerCase().includes(q) ||
          p.nameAr.toLowerCase().includes(q) ||
          p.nameEn.toLowerCase().includes(q) ||
          (p.description || "").toLowerCase().includes(q)
      );
      if (filteredList.length > 0) filtered.set(mod, filteredList);
    }
    return filtered;
  }, [permissions, debounced, t]);

  const modules = Array.from(grouped.keys());

  const toggleModule = (mod: string) => {
    setCollapsed((prev) => ({ ...prev, [mod]: !prev[mod] }));
  };
  const collapseAll = () => {
    const next: Record<string, boolean> = {};
    modules.forEach((m) => (next[m] = true));
    setCollapsed(next);
  };
  const expandAll = () => setCollapsed({});

  if (loading) return <SkeletonList count={5} />;
  if (error) {
    return (
      <div className="bg-white rounded-2xl border border-brand-50 shadow-sm">
        <ErrorState message={error} onRetry={onRetry} />
      </div>
    );
  }
  if (permissions.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-brand-50 shadow-sm">
        <EmptyState
          icon={KeyRound}
          title={t.roles.noPermissions}
          message={t.roles.noPermissionsDesc}
          action={
            canCreate ? (
              <button
                onClick={onCreate}
                className="btn-gold !py-2.5 !px-5 !text-sm"
              >
                <Plus className="h-4 w-4" />
                {t.roles.addPermission}
              </button>
            ) : undefined
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Search + collapse controls */}
      <div className="bg-white rounded-2xl border border-brand-50 shadow-sm p-3 flex items-center gap-2 flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Search
            className={cn(
              "absolute top-1/2 -translate-y-1/2 h-4 w-4 text-ink-soft",
              isRtl ? "right-3" : "left-3"
            )}
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.roles.searchPermissions}
            className={cn(
              "form-input !py-2.5 !text-sm",
              isRtl ? "!pr-10" : "!pl-10"
            )}
            dir="auto"
          />
        </div>
        <button
          onClick={collapseAll}
          className="px-3 py-2 rounded-lg bg-cream text-ink-soft hover:bg-cream-dark text-xs font-semibold flex items-center gap-1"
        >
          <ChevronUp className="h-3.5 w-3.5" />
          {t.roles.collapseAll}
        </button>
        <button
          onClick={expandAll}
          className="px-3 py-2 rounded-lg bg-cream text-ink-soft hover:bg-cream-dark text-xs font-semibold flex items-center gap-1"
        >
          <ChevronDown className="h-3.5 w-3.5" />
          {t.roles.expandAll}
        </button>
      </div>

      {modules.length === 0 ? (
        <div className="bg-white rounded-2xl border border-brand-50 shadow-sm p-8 text-center text-sm text-ink-soft">
          {locale === "ar" ? "لا توجد نتائج" : "No results found"}
        </div>
      ) : (
        modules.map((mod) => {
          const list = grouped.get(mod) || [];
          const isCollapsed = collapsed[mod];
          const activeCount = list.filter((p) => p.isActive).length;
          const color = moduleColor(mod);
          return (
            <div
              key={mod}
              className={cn(
                "bg-white rounded-2xl border shadow-sm overflow-hidden",
                color.border
              )}
            >
              <button
                onClick={() => toggleModule(mod)}
                className="w-full flex items-center justify-between p-4 hover:bg-brand-50/40 transition"
              >
                <div className="flex items-center gap-3">
                  <div
                    className={cn(
                      "w-9 h-9 rounded-xl flex items-center justify-center",
                      color.bg,
                      color.text
                    )}
                  >
                    <Boxes className="h-4 w-4" />
                  </div>
                  <div className="text-start">
                    <div className="font-bold text-sm text-ink">
                      {moduleLabel(mod, t)}
                    </div>
                    <div
                      className="text-[10px] text-ink-soft font-mono"
                      dir="ltr"
                    >
                      {mod}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      "px-2 py-1 rounded-md text-[10px] font-bold",
                      color.bg,
                      color.text
                    )}
                  >
                    {activeCount}/{list.length}
                  </span>
                  {isCollapsed ? (
                    <ChevronDown className="h-4 w-4 text-ink-soft" />
                  ) : (
                    <ChevronUp className="h-4 w-4 text-ink-soft" />
                  )}
                </div>
              </button>
              {!isCollapsed && (
                <div className="border-t border-brand-50 divide-y divide-brand-50">
                  {list.map((perm) => (
                    <PermissionRow
                      key={perm.id}
                      perm={perm}
                      t={t}
                      locale={locale}
                      moduleColor={color}
                      onEdit={() => onEdit(perm)}
                      onDelete={() => onDelete(perm)}
                      onToggleActive={(next) =>
                        onToggleActive(perm, next)
                      }
                      canEdit={canEdit}
                      canDelete={canDelete}
                    />
                  ))}
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}

// ============================================================
// Permission Row
// ============================================================

function PermissionRow({
  perm,
  t,
  locale,
  moduleColor: modColor,
  onEdit,
  onDelete,
  onToggleActive,
  canEdit,
  canDelete,
}: {
  perm: Permission;
  t: AdminDictionary;
  locale: AdminLocale;
  moduleColor: { bg: string; text: string; border: string; dot: string; gradient: string };
  onEdit: () => void;
  onDelete: () => void;
  onToggleActive: (next: boolean) => Promise<boolean>;
  canEdit: boolean;
  canDelete: boolean;
}) {
  const { requirePin } = usePinGuard();
  const [busy, setBusy] = useState(false);
  // Optimistic override; reset on perm.id change (React "adjust during
  // render" pattern) — no setState-in-effect.
  const [override, setOverride] = useState<boolean | null>(null);
  const [prevId, setPrevId] = useState(perm.id);
  if (perm.id !== prevId) {
    setPrevId(perm.id);
    setOverride(null);
  }
  const isActive = override !== null ? override : perm.isActive;

  const name = getPermissionName(perm, locale);

  const handleToggle = () => {
    requirePin(async () => {
      setBusy(true);
      const ok = await onToggleActive(!isActive);
      setBusy(false);
      if (ok) {
        setOverride(!isActive);
        toast.success(t.roles.saved);
      } else {
        toast.error(t.common.errorOccurred);
      }
    });
  };

  return (
    <div className="flex items-center gap-3 p-3 hover:bg-cream/60 transition">
      <div
        className={cn(
          "w-2 h-10 rounded-full flex-shrink-0",
          isActive ? modColor.dot : "bg-ink-soft/20"
        )}
      />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-bold text-ink">{name}</span>
          <span
            className="text-[10px] font-mono text-ink-soft bg-cream px-1.5 py-0.5 rounded"
            dir="ltr"
          >
            {perm.name}
          </span>
          {/* Precision metric — how many roles currently grant this
              permission (returned by the API as `rolesCount`). */}
          {perm.rolesCount !== undefined && (
            <span
              className="text-[9px] font-bold text-ink-soft/80 bg-brand-50/70 px-1.5 py-0.5 rounded-md flex items-center gap-0.5"
              title={
                locale === "ar"
                  ? "عدد الأدوار التي تمنح هذه الصلاحية"
                  : "Number of roles granting this permission"
              }
            >
              <ShieldCheck className="h-2.5 w-2.5 text-brand-500" />
              {perm.rolesCount.toLocaleString(
                locale === "ar" ? "ar-EG" : "en-US"
              )}
            </span>
          )}
        </div>
        {perm.description && (
          <p className="text-[11px] text-ink-soft mt-0.5 line-clamp-1">
            {perm.description}
          </p>
        )}
      </div>
      {canEdit && (
        <button
          onClick={handleToggle}
          disabled={busy}
          aria-pressed={isActive}
          aria-label={
            isActive
              ? locale === "ar"
                ? "تعطيل الصلاحية"
                : "Deactivate permission"
              : locale === "ar"
                ? "تفعيل الصلاحية"
                : "Activate permission"
          }
          className={cn(
            "px-2 py-1 rounded-md text-[10px] font-bold flex items-center gap-1 flex-shrink-0 transition disabled:opacity-50",
            isActive
              ? "bg-green-100 text-green-700"
              : "bg-cream-dark text-ink-soft"
          )}
          title={t.roles.fields.isActive}
        >
          {busy ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : isActive ? (
            <CheckCircle2 className="h-3 w-3" />
          ) : (
            <XCircle className="h-3 w-3" />
          )}
          {isActive ? t.common.active : t.common.inactive}
        </button>
      )}
      {canEdit && (
        <button
          onClick={onEdit}
          className="w-8 h-8 rounded-lg flex items-center justify-center text-brand-600 hover:bg-brand-50 transition flex-shrink-0"
          title={t.common.edit}
          aria-label={t.common.edit}
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>
      )}
      {canDelete && (
        <button
          onClick={onDelete}
          className="w-8 h-8 rounded-lg flex items-center justify-center text-coral-500 hover:bg-coral-400/10 transition flex-shrink-0"
          title={t.common.delete}
          aria-label={t.common.delete}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

// ============================================================
// Role Modal (create / edit) — PIN-guard on submit
// ============================================================

interface RoleFormPayload {
  name: string;
  nameAr: string;
  nameEn: string;
  description: string;
  isActive: boolean;
}

function RoleModal({
  open,
  onClose,
  editing,
  t,
  locale,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  editing: Role | null;
  t: AdminDictionary;
  locale: AdminLocale;
  onSaved: () => void;
}) {
  const { requirePin } = usePinGuard();
  const [submitting, setSubmitting] = useState(false);
  // When `autoName` is true, the `name` field is derived from `nameEn`.
  // The user edits nameEn → we recompute name in the onChange handler
  // (inline, not via useEffect). The moment the user manually edits
  // the `name` field, we flip autoName off so we stop overwriting them.
  const [autoName, setAutoName] = useState(true);

  const [formData, setFormData] = useState<RoleFormPayload>({
    name: editing?.name || "",
    nameAr: editing?.nameAr || "",
    nameEn: editing?.nameEn || "",
    description: editing?.description || "",
    isActive: editing?.isActive ?? true,
  });

  const setField = <K extends keyof RoleFormPayload>(
    key: K,
    value: RoleFormPayload[K]
  ) => {
    setFormData((prev) => ({ ...prev, [key]: value }));
  };

  // Update nameEn; if autoName is on, also derive the name key inline.
  const setNameEn = (val: string) => {
    setFormData((prev) => {
      const next: RoleFormPayload = { ...prev, nameEn: val };
      if (!editing && autoName) {
        next.name = slugify(val);
      }
      return next;
    });
  };

  const setNameKey = (val: string) => {
    setAutoName(false);
    setField("name", val);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.nameAr.trim() || !formData.nameEn.trim()) {
      toast.error(t.common.required);
      return;
    }
    if (!formData.name.trim()) {
      toast.error(
        locale === "ar"
          ? "المعرّف مطلوب"
          : "Name (key) is required"
      );
      return;
    }
    requirePin(async () => {
      setSubmitting(true);
      const payload: RoleFormPayload = {
        name: formData.name.trim(),
        nameAr: formData.nameAr.trim(),
        nameEn: formData.nameEn.trim(),
        description: formData.description.trim(),
        isActive: formData.isActive,
      };
      let res: { success: boolean; error?: string };
      if (editing) {
        res = await apiCall(`/api/admin/roles/${editing.id}`, "PUT", payload);
      } else {
        res = await apiCall("/api/admin/roles", "POST", payload);
      }
      setSubmitting(false);
      if (res.success) {
        toast.success(t.roles.saved);
        onSaved();
      } else {
        toast.error(res.error || t.common.errorOccurred);
      }
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? t.roles.editRole : t.roles.addRole}
      size="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Names */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-ink-soft mb-1.5">
              {t.roles.fields.nameAr}{" "}
              <span className="text-coral-500">*</span>
            </label>
            <input
              type="text"
              value={formData.nameAr}
              onChange={(e) => setField("nameAr", e.target.value)}
              placeholder={
                locale === "ar" ? "مثال: مدير تنفيذي" : "e.g. مدير تنفيذي"
              }
              className="form-input !py-2.5 !text-sm"
              dir="rtl"
              maxLength={100}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink-soft mb-1.5">
              {t.roles.fields.nameEn}{" "}
              <span className="text-coral-500">*</span>
            </label>
            <input
              type="text"
              value={formData.nameEn}
              onChange={(e) => setNameEn(e.target.value)}
              placeholder="e.g. Executive Director"
              className="form-input !py-2.5 !text-sm"
              dir="ltr"
              maxLength={100}
            />
          </div>
        </div>

        {/* Name (key) */}
        <div>
          <label className="block text-xs font-semibold text-ink-soft mb-1.5">
            {t.roles.fields.name} <span className="text-coral-500">*</span>
          </label>
          <input
            type="text"
            value={formData.name}
            onChange={(e) => setNameKey(e.target.value)}
            placeholder="executive_director"
            className="form-input !py-2.5 !text-sm font-mono"
            dir="ltr"
            maxLength={60}
            disabled={!!editing && editing.isSystem}
          />
          <p className="text-[10px] text-ink-soft/70 mt-1">{t.roles.nameHint}</p>
        </div>

        {/* Description */}
        <div>
          <label className="block text-xs font-semibold text-ink-soft mb-1.5">
            {t.roles.fields.description}
          </label>
          <textarea
            value={formData.description}
            onChange={(e) => setField("description", e.target.value)}
            placeholder={
              locale === "ar"
                ? "وصف موجز لمسؤوليات الدور..."
                : "Brief description of role responsibilities..."
            }
            className="form-input !py-2.5 !text-sm min-h-[80px] resize-y"
            dir="auto"
            maxLength={500}
          />
        </div>

        {/* Active toggle */}
        <div className="flex items-center justify-between p-3 bg-cream rounded-xl">
          <div>
            <div className="text-sm font-bold text-ink">
              {t.roles.fields.isActive}
            </div>
            <div className="text-[11px] text-ink-soft">
              {locale === "ar"
                ? "الأدوار غير النشطة لا تمنح صلاحيات"
                : "Inactive roles do not grant permissions"}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setField("isActive", !formData.isActive)}
            className={cn(
              "w-12 h-7 rounded-full p-1 transition flex items-center",
              formData.isActive
                ? "bg-brand-500"
                : "bg-ink-soft/30"
            )}
            aria-pressed={formData.isActive}
          >
            <span
              className={cn(
                "w-5 h-5 rounded-full bg-white shadow transition-transform",
                formData.isActive
                  ? "ltr:translate-x-5 rtl:-translate-x-5"
                  : "translate-x-0"
              )}
            />
          </button>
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

// ============================================================
// Permission Modal (create / edit)
// ============================================================

interface PermFormPayload {
  name: string;
  nameAr: string;
  nameEn: string;
  module: string;
  description: string;
  isActive: boolean;
}

const KNOWN_MODULES = [
  "media",
  "donations",
  "blog",
  "sections",
  "admins",
  "newsletter",
  "notifications",
  "settings",
  "contact",
  "activity",
  "trash",
  "roles",
  "permissions",
];

function PermissionModal({
  open,
  onClose,
  editing,
  t,
  locale,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  editing: Permission | null;
  t: AdminDictionary;
  locale: AdminLocale;
  onSaved: () => void;
}) {
  const { requirePin } = usePinGuard();
  const [submitting, setSubmitting] = useState(false);
  // autoName → derive `name` from (module + nameEn) inside the
  // onChange handlers. Switches off when the user edits `name` directly.
  const [autoName, setAutoName] = useState(true);

  const [formData, setFormData] = useState<PermFormPayload>({
    name: editing?.name || "",
    nameAr: editing?.nameAr || "",
    nameEn: editing?.nameEn || "",
    module: editing?.module || "",
    description: editing?.description || "",
    isActive: editing?.isActive ?? true,
  });

  const setField = <K extends keyof PermFormPayload>(
    key: K,
    value: PermFormPayload[K]
  ) => {
    setFormData((prev) => ({ ...prev, [key]: value }));
  };

  // Compute the auto-derived key from module + nameEn.
  const computeKey = (mod: string, action: string): string => {
    const m = slugify(mod).replace(/_/g, "");
    const a = slugify(action).replace(/_/g, ".");
    if (m && a) return `${m}.${a}`;
    return m || a || "";
  };

  const setModule = (val: string) => {
    setFormData((prev) => {
      const next: PermFormPayload = { ...prev, module: val };
      if (!editing && autoName) {
        next.name = computeKey(val, prev.nameEn);
      }
      return next;
    });
  };

  const setNameEn = (val: string) => {
    setFormData((prev) => {
      const next: PermFormPayload = { ...prev, nameEn: val };
      if (!editing && autoName) {
        next.name = computeKey(prev.module, val);
      }
      return next;
    });
  };

  const setNameKey = (val: string) => {
    setAutoName(false);
    setField("name", val);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !formData.nameAr.trim() ||
      !formData.nameEn.trim() ||
      !formData.module.trim()
    ) {
      toast.error(t.common.required);
      return;
    }
    if (!formData.name.trim()) {
      toast.error(
        locale === "ar"
          ? "المعرّف مطلوب"
          : "Name (key) is required"
      );
      return;
    }
    requirePin(async () => {
      setSubmitting(true);
      const payload: PermFormPayload = {
        name: formData.name.trim(),
        nameAr: formData.nameAr.trim(),
        nameEn: formData.nameEn.trim(),
        module: formData.module.trim(),
        description: formData.description.trim(),
        isActive: formData.isActive,
      };
      let res: { success: boolean; error?: string };
      if (editing) {
        res = await apiCall(
          `/api/admin/permissions/${editing.id}`,
          "PUT",
          payload
        );
      } else {
        res = await apiCall("/api/admin/permissions", "POST", payload);
      }
      setSubmitting(false);
      if (res.success) {
        toast.success(t.roles.saved);
        onSaved();
      } else {
        toast.error(res.error || t.common.errorOccurred);
      }
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? t.roles.editPermission : t.roles.addPermission}
      size="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Module + Action */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-ink-soft mb-1.5">
              {t.roles.fields.module} <span className="text-coral-500">*</span>
            </label>
            <input
              type="text"
              value={formData.module}
              onChange={(e) => setModule(e.target.value)}
              placeholder="media"
              className="form-input !py-2.5 !text-sm font-mono"
              dir="ltr"
              maxLength={60}
              list="rbac-modules-list"
            />
            <datalist id="rbac-modules-list">
              {KNOWN_MODULES.map((m) => (
                <option key={m} value={m}>
                  {moduleLabel(m, t)}
                </option>
              ))}
            </datalist>
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink-soft mb-1.5">
              {t.roles.fields.name} <span className="text-coral-500">*</span>
            </label>
            <input
              type="text"
              value={formData.name}
              onChange={(e) => setNameKey(e.target.value)}
              placeholder="media.create"
              className="form-input !py-2.5 !text-sm font-mono"
              dir="ltr"
              maxLength={100}
            />
          </div>
        </div>

        {/* Names */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-ink-soft mb-1.5">
              {t.roles.fields.nameAr}{" "}
              <span className="text-coral-500">*</span>
            </label>
            <input
              type="text"
              value={formData.nameAr}
              onChange={(e) => setField("nameAr", e.target.value)}
              placeholder={
                locale === "ar" ? "مثال: إنشاء وسيلة" : "e.g. إنشاء وسيلة"
              }
              className="form-input !py-2.5 !text-sm"
              dir="rtl"
              maxLength={100}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink-soft mb-1.5">
              {t.roles.fields.nameEn}{" "}
              <span className="text-coral-500">*</span>
            </label>
            <input
              type="text"
              value={formData.nameEn}
              onChange={(e) => setNameEn(e.target.value)}
              placeholder="e.g. Create media"
              className="form-input !py-2.5 !text-sm"
              dir="ltr"
              maxLength={100}
            />
          </div>
        </div>

        {/* Description */}
        <div>
          <label className="block text-xs font-semibold text-ink-soft mb-1.5">
            {t.roles.fields.description}
          </label>
          <textarea
            value={formData.description}
            onChange={(e) => setField("description", e.target.value)}
            placeholder={
              locale === "ar"
                ? "وصف موجز لما تتيحه هذه الصلاحية..."
                : "Brief description of what this permission allows..."
            }
            className="form-input !py-2.5 !text-sm min-h-[80px] resize-y"
            dir="auto"
            maxLength={500}
          />
        </div>

        {/* Active toggle */}
        <div className="flex items-center justify-between p-3 bg-cream rounded-xl">
          <div>
            <div className="text-sm font-bold text-ink">
              {t.roles.fields.isActive}
            </div>
            <div className="text-[11px] text-ink-soft">
              {locale === "ar"
                ? "الصلاحيات غير النشطة لا تُمنح لأي دور"
                : "Inactive permissions are not granted to any role"}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setField("isActive", !formData.isActive)}
            className={cn(
              "w-12 h-7 rounded-full p-1 transition flex items-center",
              formData.isActive ? "bg-brand-500" : "bg-ink-soft/30"
            )}
            aria-pressed={formData.isActive}
          >
            <span
              className={cn(
                "w-5 h-5 rounded-full bg-white shadow transition-transform",
                formData.isActive
                  ? "ltr:translate-x-5 rtl:-translate-x-5"
                  : "translate-x-0"
              )}
            />
          </button>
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

// ============================================================
// Role Permissions Modal — assign permissions to a role
// ============================================================

type PermCheckState = {
  // Loads permissions list + current role-permission assignments.
  // Uses a reducer to avoid setState-in-effect.
  loading: boolean;
  error: string | null;
  allPerms: Permission[];
  checked: Record<string, boolean>;
  saving: boolean;
  // Bumps when we want to re-fetch (after save).
  reloadKey: number;
};

type PermCheckAction =
  | { type: "start_load" }
  | { type: "load_success"; allPerms: Permission[]; checked: Record<string, boolean> }
  | { type: "load_error"; error: string }
  | { type: "toggle"; id: string; value: boolean }
  | { type: "set_many"; checked: Record<string, boolean> }
  | { type: "start_save" }
  | { type: "end_save" }
  | { type: "request_reload" };

function permCheckReducer(
  state: PermCheckState,
  action: PermCheckAction
): PermCheckState {
  switch (action.type) {
    case "start_load":
      return {
        ...state,
        loading: true,
        error: null,
      };
    case "load_success":
      return {
        ...state,
        loading: false,
        error: null,
        allPerms: action.allPerms,
        checked: action.checked,
      };
    case "load_error":
      return { ...state, loading: false, error: action.error };
    case "toggle":
      return {
        ...state,
        checked: { ...state.checked, [action.id]: action.value },
      };
    case "set_many":
      return { ...state, checked: action.checked };
    case "start_save":
      return { ...state, saving: true };
    case "end_save":
      return { ...state, saving: false };
    case "request_reload":
      return { ...state, reloadKey: state.reloadKey + 1 };
    default:
      return state;
  }
}

function RolePermissionsModal({
  role,
  onClose,
  onSaved,
}: {
  role: Role;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t, locale, dir } = useAdminLanguage();
  const isRtl = dir === "rtl";
  const { requirePin } = usePinGuard();
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [search, setSearch] = useState("");

  const [state, dispatch] = useReducer(permCheckReducer, {
    loading: true,
    error: null,
    allPerms: [],
    checked: {},
    saving: false,
    reloadKey: 0,
  });

  // Load permissions list + role's current assignments.
  // setState (dispatch) only fires inside .then/.catch callbacks — never
  // synchronously inside the effect body.
  useEffect(() => {
    let active = true;
    dispatch({ type: "start_load" });
    Promise.all([
      fetch("/api/admin/permissions", {
        cache: "no-store",
        headers: { Accept: "application/json" },
      }).then((r) => r.json()),
      fetch(`/api/admin/roles/${role.id}/permissions`, {
        cache: "no-store",
        headers: { Accept: "application/json" },
      }).then((r) => r.json()),
    ])
      .then(([permsJson, rolePermsJson]) => {
        if (!active) return;
        const all: Permission[] = permsJson?.items || [];
        const checked: Record<string, boolean> = {};
        // ROUND 28 precision fix: build the checked set from the
        // role's ACTUAL assignments — `permissionIds` when the API
        // provides it, otherwise filter `items` by the `assigned`
        // flag. The previous fallback took every item's id (ALL 48
        // permissions for every role), pre-checking the whole matrix
        // and turning a careless save into a full-permission grant.
        const rolePerms: Permission[] =
          rolePermsJson?.permissions || rolePermsJson?.items || [];
        const ids: string[] =
          rolePermsJson?.permissionIds ||
          rolePerms
            .filter((p) => (p as Permission & { assigned?: boolean }).assigned)
            .map((p) => p.id);
        for (const id of ids) checked[id] = true;
        dispatch({ type: "load_success", allPerms: all, checked });
      })
      .catch(() => {
        if (active) {
          dispatch({
            type: "load_error",
            error: locale === "ar" ? "فشل تحميل الصلاحيات" : "Failed to load permissions",
          });
        }
      });
    return () => {
      active = false;
    };
  }, [role.id, state.reloadKey, locale]);

  // Group permissions by module (filtered by search).
  const grouped = useMemo(() => {
    const map = new Map<string, Permission[]>();
    const q = search.trim().toLowerCase();
    for (const p of state.allPerms) {
      const m = p.module || "general";
      if (
        q &&
        !p.name.toLowerCase().includes(q) &&
        !p.nameAr.toLowerCase().includes(q) &&
        !p.nameEn.toLowerCase().includes(q) &&
        !m.toLowerCase().includes(q) &&
        !moduleLabel(m, t).toLowerCase().includes(q)
      ) {
        continue;
      }
      if (!map.has(m)) map.set(m, []);
      map.get(m)!.push(p);
    }
    return map;
  }, [state.allPerms, search, t]);

  const modules = Array.from(grouped.keys());
  const checkedCount = Object.values(state.checked).filter(Boolean).length;

  const togglePermission = (id: string, value: boolean) => {
    dispatch({ type: "toggle", id, value });
  };

  const toggleModuleAll = (mod: string, value: boolean) => {
    const next = { ...state.checked };
    for (const p of grouped.get(mod) || []) {
      next[p.id] = value;
    }
    dispatch({ type: "set_many", checked: next });
  };

  const selectAll = () => {
    const next: Record<string, boolean> = {};
    for (const p of state.allPerms) next[p.id] = true;
    dispatch({ type: "set_many", checked: next });
  };
  const clearAll = () => {
    dispatch({ type: "set_many", checked: {} });
  };

  const handleSave = () => {
    requirePin(async () => {
      dispatch({ type: "start_save" });
      const permissionIds = state.allPerms
        .filter((p) => state.checked[p.id])
        .map((p) => p.id);
      const res = await apiCall(
        `/api/admin/roles/${role.id}/permissions`,
        "PUT",
        { permissionIds }
      );
      dispatch({ type: "end_save" });
      if (res.success) {
        toast.success(t.roles.saved);
        onSaved();
      } else {
        toast.error(res.error || t.common.errorOccurred);
      }
    });
  };

  const toggleCollapse = (mod: string) => {
    setCollapsed((prev) => ({ ...prev, [mod]: !prev[mod] }));
  };

  const roleName = getRoleName(role, locale);

  return (
    <Modal
      open={true}
      onClose={onClose}
      title={t.roles.permissionsForRole(roleName)}
      size="xl"
    >
      <div className="space-y-4" dir={dir}>
        {/* Role header */}
        <div className="flex items-center gap-3 p-4 bg-gradient-to-br from-brand-500 to-brand-600 rounded-2xl text-white">
          <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center flex-shrink-0">
            {role.isSystem ? (
              <Crown className="h-5 w-5" />
            ) : (
              <Shield className="h-5 w-5" />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <div className="font-bold">{roleName}</div>
            <div
              className="text-[11px] opacity-80 font-mono"
              dir="ltr"
            >
              {role.name}
            </div>
          </div>
          <div className="text-center">
            <div className="text-xl font-bold">{checkedCount}</div>
            <div className="text-[10px] opacity-80">
              {t.roles.permissionsCount}
            </div>
          </div>
        </div>

        {/* Search + bulk actions */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative flex-1 min-w-[200px]">
            <Search
              className={cn(
                "absolute top-1/2 -translate-y-1/2 h-4 w-4 text-ink-soft",
                isRtl ? "right-3" : "left-3"
              )}
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.roles.searchPermissions}
              className={cn(
                "form-input !py-2.5 !text-sm",
                isRtl ? "!pr-10" : "!pl-10"
              )}
              dir="auto"
            />
          </div>
          <button
            onClick={selectAll}
            className="px-3 py-2 rounded-lg bg-brand-50 text-brand-700 hover:bg-brand-100 text-xs font-semibold"
          >
            {t.roles.selectAll}
          </button>
          <button
            onClick={clearAll}
            className="px-3 py-2 rounded-lg bg-cream text-ink-soft hover:bg-cream-dark text-xs font-semibold"
          >
            {t.roles.clearAll}
          </button>
        </div>

        {/* Body — loading / error / list */}
        {state.loading ? (
          <SkeletonList count={5} />
        ) : state.error ? (
          <ErrorState message={state.error} />
        ) : modules.length === 0 ? (
          <EmptyState
            icon={KeyRound}
            title={t.roles.noPermissions}
            message={t.roles.noPermissionsDesc}
          />
        ) : (
          <div className="space-y-3 max-h-[55vh] overflow-y-auto admin-scrollbar pe-1">
            {modules.map((mod) => {
              const list = grouped.get(mod) || [];
              const isCollapsed = collapsed[mod];
              const checkedInMod = list.filter(
                (p) => state.checked[p.id]
              ).length;
              const allChecked =
                checkedInMod === list.length && list.length > 0;
              return (
                <div
                  key={mod}
                  className="bg-white rounded-2xl border border-brand-50 shadow-sm overflow-hidden"
                >
                  <div className="flex items-center justify-between p-3 gap-2">
                    <button
                      onClick={() => toggleCollapse(mod)}
                      className="flex items-center gap-2 flex-1 min-w-0 text-start"
                    >
                      <div className="w-8 h-8 rounded-lg bg-brand-50 text-brand-700 flex items-center justify-center flex-shrink-0">
                        <Boxes className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-ink truncate">
                          {moduleLabel(mod, t)}
                        </div>
                        <div
                          className="text-[10px] text-ink-soft font-mono"
                          dir="ltr"
                        >
                          {mod} · {checkedInMod}/{list.length}
                        </div>
                      </div>
                    </button>
                    <button
                      onClick={() => toggleModuleAll(mod, !allChecked)}
                      className={cn(
                        "px-3 py-1.5 rounded-lg text-[11px] font-bold transition flex-shrink-0",
                        allChecked
                          ? "bg-brand-500 text-white hover:bg-brand-600"
                          : "bg-brand-50 text-brand-700 hover:bg-brand-100"
                      )}
                    >
                      {allChecked ? t.roles.clearAll : t.roles.selectAll}
                    </button>
                    <button
                      onClick={() => toggleCollapse(mod)}
                      className="w-7 h-7 rounded-lg flex items-center justify-center text-ink-soft hover:bg-cream flex-shrink-0"
                    >
                      {isCollapsed ? (
                        <ChevronDown className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronUp className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                  {!isCollapsed && (
                    <div className="border-t border-brand-50 divide-y divide-brand-50">
                      {list.map((perm) => {
                        const checked = !!state.checked[perm.id];
                        const name = getPermissionName(perm, locale);
                        return (
                          <label
                            key={perm.id}
                            className={cn(
                              "flex items-center gap-3 p-3 cursor-pointer hover:bg-cream/60 transition",
                              !perm.isActive && "opacity-60"
                            )}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                togglePermission(perm.id, !checked)
                              }
                              className={cn(
                                "w-5 h-5 rounded-md flex items-center justify-center transition flex-shrink-0 border-2",
                                checked
                                  ? "bg-brand-500 border-brand-500 text-white"
                                  : "bg-white border-brand-200 hover:border-brand-400"
                              )}
                              aria-pressed={checked}
                            >
                              {checked && (
                                <CheckCircle2 className="h-3 w-3" />
                              )}
                            </button>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-sm font-bold text-ink">
                                  {name}
                                </span>
                                <span
                                  className="text-[10px] font-mono text-ink-soft bg-cream px-1.5 py-0.5 rounded"
                                  dir="ltr"
                                >
                                  {perm.name}
                                </span>
                              </div>
                              {perm.description && (
                                <p className="text-[11px] text-ink-soft mt-0.5 line-clamp-1">
                                  {perm.description}
                                </p>
                              )}
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 pt-3 border-t border-brand-100">
          <div className="text-xs text-ink-soft flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5" />
            {checkedCount} {t.roles.permissionsCount}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary !py-2.5 !px-5 !text-sm"
            >
              {t.common.cancel}
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={state.saving || state.loading}
              className="btn-primary !py-2.5 !px-5 !text-sm disabled:opacity-60"
            >
              {state.saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {t.common.loading}
                </>
              ) : (
                <>
                  <ShieldCheck className="h-4 w-4" />
                  {t.common.save}
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

// ============================================================
// PermissionMatrix — roles × permissions grid (overview)
// ------------------------------------------------------------
// For each role, fetches its assigned permission IDs in parallel
// (Promise.all of /api/admin/roles/[id]/permissions). Renders a
// scrollable matrix where rows = permissions (grouped by module)
// and columns = roles. Cells show a green checkmark when the role
// has that permission.
// ============================================================

interface RolePermissionsState {
  // Map of roleId → set of permissionIds
  byRole: Record<string, Set<string>>;
  loading: boolean;
  error: string | null;
}

type MatrixAction =
  | { type: "start" }
  | { type: "success"; byRole: Record<string, Set<string>> }
  | { type: "error"; error: string };

function matrixReducer(
  state: RolePermissionsState,
  action: MatrixAction
): RolePermissionsState {
  switch (action.type) {
    case "start":
      return { byRole: {}, loading: true, error: null };
    case "success":
      return { byRole: action.byRole, loading: false, error: null };
    case "error":
      return { byRole: {}, loading: false, error: action.error };
  }
}

function PermissionMatrix({
  roles,
  permissions,
  loading,
  error,
  t,
  locale,
  isRtl,
  onRetry,
  onManagePermissions,
  canManage,
  canManageSystemRole,
}: {
  roles: Role[];
  permissions: Permission[];
  loading: boolean;
  error: string | null;
  t: AdminDictionary;
  locale: AdminLocale;
  isRtl: boolean;
  onRetry: () => void;
  onManagePermissions: (role: Role) => void;
  canManage: boolean;
  canManageSystemRole: boolean;
}) {
  const [state, dispatch] = useReducer(matrixReducer, {
    byRole: {},
    loading: true,
    error: null,
  });

  // Fetch each role's permission IDs in parallel. setState (dispatch)
  // only fires inside .then/.catch callbacks — sanctioned pattern.
  useEffect(() => {
    if (roles.length === 0) {
      dispatch({ type: "success", byRole: {} });
      return;
    }
    let active = true;
    dispatch({ type: "start" });
    Promise.all(
      roles.map((role) =>
        fetch(`/api/admin/roles/${role.id}/permissions`, {
          cache: "no-store",
          headers: { Accept: "application/json" },
        })
          .then((r) => r.json())
          .then(
            (json: {
              permissionIds?: string[];
              permissions?: Permission[];
            }) => {
              const ids: string[] =
                json.permissionIds ||
                (json.permissions || []).map((p) => p.id);
              return [role.id, new Set(ids)] as const;
            }
          )
          .catch(() => [role.id, new Set<string>()] as const)
      )
    )
      .then((entries) => {
        if (!active) return;
        const byRole: Record<string, Set<string>> = {};
        for (const [id, set] of entries) {
          byRole[id] = set;
        }
        dispatch({ type: "success", byRole });
      })
      .catch(() => {
        if (active) {
          dispatch({
            type: "error",
            error: locale === "ar" ? "فشل تحميل المصفوفة" : "Failed to load matrix",
          });
        }
      });
    return () => {
      active = false;
    };
  }, [roles, locale]);

  // Group permissions by module (preserves insertion order)
  const grouped = useMemo(() => {
    const map = new Map<string, Permission[]>();
    for (const p of permissions) {
      const m = p.module || "general";
      if (!map.has(m)) map.set(m, []);
      map.get(m)!.push(p);
    }
    return map;
  }, [permissions]);

  if (loading || state.loading) {
    return <SkeletonList count={5} />;
  }
  if (error || state.error) {
    return (
      <div className="bg-white rounded-2xl border border-brand-50 shadow-sm">
        <ErrorState message={error || state.error || ""} onRetry={onRetry} />
      </div>
    );
  }
  if (roles.length === 0 || permissions.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-brand-50 shadow-sm">
        <EmptyState
          icon={Grid3x3}
          title={t.roles.permissionMatrix}
          message={t.roles.matrixHint}
        />
      </div>
    );
  }

  const modules = Array.from(grouped.keys());

  return (
    <div className="space-y-3">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-brand-50 shadow-sm p-4">
        <div className="flex items-center gap-2 mb-1">
          <Grid3x3 className="h-4 w-4 text-brand-600" />
          <h3 className="font-bold text-ink text-sm">
            {t.roles.permissionMatrix}
          </h3>
        </div>
        <p className="text-xs text-ink-soft">{t.roles.matrixHint}</p>
      </div>

      {/* Matrix */}
      <div className="bg-white rounded-2xl border border-brand-50 shadow-sm overflow-hidden">
        <div className="overflow-x-auto admin-scrollbar">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-brand-100 bg-cream/40">
                <th className="sticky ltr:left-0 rtl:right-0 bg-cream/40 z-10 text-start p-3 font-bold text-ink min-w-[220px]">
                  {t.roles.permissions}
                </th>
                {roles.map((role) => (
                  <th
                    key={role.id}
                    className="p-3 text-center min-w-[100px] align-bottom"
                  >
                    <div className="flex flex-col items-center gap-1">
                      <div
                        className={cn(
                          "w-8 h-8 rounded-lg flex items-center justify-center text-white shadow-sm",
                          role.isSystem
                            ? "bg-gradient-to-br from-gold-400 to-gold-500"
                            : "bg-gradient-to-br from-brand-500 to-brand-600"
                        )}
                      >
                        {role.isSystem ? (
                          <Crown className="h-4 w-4" />
                        ) : (
                          <Shield className="h-4 w-4" />
                        )}
                      </div>
                      <span className="font-bold text-ink text-[10px] leading-tight">
                        {getRoleName(role, locale)}
                      </span>
                      <span
                        className="text-[9px] text-ink-soft font-mono"
                        dir="ltr"
                      >
                        {role.name}
                      </span>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {modules.map((mod) => {
                const list = grouped.get(mod) || [];
                const color = moduleColor(mod);
                return (
                  <FragmentRows
                    key={mod}
                    module={mod}
                    moduleLabel={moduleLabel(mod, t)}
                    color={color}
                    permissions={list}
                    roles={roles}
                    state={state}
                    locale={locale}
                    onManagePermissions={onManagePermissions}
                    canManage={canManage}
                    canManageSystemRole={canManageSystemRole}
                    t={t}
                    isRtl={isRtl}
                  />
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function FragmentRows({
  module,
  moduleLabel: modLabel,
  color,
  permissions,
  roles,
  state,
  locale,
  onManagePermissions,
  canManage,
  canManageSystemRole,
  t,
  isRtl: _isRtl,
}: {
  module: string;
  moduleLabel: string;
  color: { bg: string; text: string; border: string; dot: string; gradient: string };
  permissions: Permission[];
  roles: Role[];
  state: RolePermissionsState;
  locale: AdminLocale;
  onManagePermissions: (role: Role) => void;
  canManage: boolean;
  canManageSystemRole: boolean;
  t: AdminDictionary;
  isRtl: boolean;
}) {
  return (
    <>
      {/* Module separator row */}
      <tr className={cn("border-b border-brand-50", color.bg)}>
        <td
          colSpan={roles.length + 1}
          className="p-2.5"
        >
          <div className="flex items-center gap-2">
            <Boxes className={cn("h-3.5 w-3.5", color.text)} />
            <span className={cn("font-bold text-xs", color.text)}>
              {modLabel}
            </span>
            <span
              className={cn(
                "text-[9px] font-mono px-1.5 py-0.5 rounded bg-white/60",
                color.text
              )}
              dir="ltr"
            >
              {module}
            </span>
          </div>
        </td>
      </tr>
      {permissions.map((perm) => (
        <tr
          key={perm.id}
          className="border-b border-brand-50 hover:bg-cream/30 transition"
        >
          <td className="p-2.5 ltr:pl-3 rtl:pr-3 sticky ltr:left-0 rtl:right-0 bg-white z-10">
            <div className="flex items-center gap-2">
              <div className={cn("w-1 h-6 rounded-full flex-shrink-0", color.dot)} />
              <div className="min-w-0">
                <div className="text-[11px] font-bold text-ink truncate">
                  {getPermissionName(perm, locale)}
                </div>
                <div
                  className="text-[9px] text-ink-soft font-mono truncate"
                  dir="ltr"
                >
                  {perm.name}
                </div>
              </div>
            </div>
          </td>
          {roles.map((role) => {
            const has = state.byRole[role.id]?.has(perm.id) ?? false;
            // System roles: only system_admin can mutate. The matrix
            // cell is read-only (no click-to-edit) for non-system_admin
            // viewers — the checkmark stays visible, just not
            // clickable.
            const editable =
              canManage && (!role.isSystem || canManageSystemRole);
            const cellAriaLabel = `${t.roles.managePermissions} — ${
              getRoleName(role, locale)
            }${has ? "" : ` — ${locale === "ar" ? "غير ممنوحة" : "not granted"}`}`;
            return (
              <td key={role.id} className="p-2.5 text-center">
                {editable ? (
                  <button
                    onClick={() => onManagePermissions(role)}
                    className="w-7 h-7 rounded-lg flex items-center justify-center transition hover:bg-brand-50"
                    title={t.roles.managePermissions}
                    aria-label={cellAriaLabel}
                  >
                    {has ? (
                      <CheckCircle2 className="h-4 w-4 text-green-600" />
                    ) : (
                      <XCircle className="h-4 w-4 text-ink-soft/30" />
                    )}
                  </button>
                ) : has ? (
                  <CheckCircle2
                    className="h-4 w-4 text-green-600 inline"
                    aria-label={cellAriaLabel}
                    role="img"
                  />
                ) : (
                  <XCircle
                    className="h-4 w-4 text-ink-soft/30 inline"
                    aria-label={cellAriaLabel}
                    role="img"
                  />
                )}
              </td>
            );
          })}
        </tr>
      ))}
    </>
  );
}
