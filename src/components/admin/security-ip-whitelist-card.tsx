"use client";

import {
  useEffect,
  useReducer,
  useState,
  useCallback,
} from "react";
import {
  Shield,
  Loader2,
  Plus,
  Trash2,
  Globe,
  AlertTriangle,
  Power,
  Check,
  Clock,
  Info,
} from "lucide-react";
import { useAdminLanguage } from "@/lib/admin/admin-language-provider";
import { usePinGuard } from "@/components/admin/pin-dialog";
import { apiCall } from "@/lib/admin/use-fetch";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

// ============================================================
// SecurityIpWhitelistCard — production-grade IP whitelist UI.
// ------------------------------------------------------------
// Features:
//   - Master Switch (shadcn/ui) for enabling/disabling the
//     whitelist. Persists via PUT /api/admin/settings (PIN-guarded).
//   - Current visitor IP with a one-click "Add my IP" button.
//   - Add-new-IP form with client-side IPv4/IPv6 validation.
//   - Clean table of whitelisted IPs: IP, label, status, added
//     date, toggle-active, delete.
//   - Empty state explaining what enabling with zero IPs means.
//   - Strong warning banner when the master switch is ON but the
//     list is empty (lockout risk).
//   - Bilingual labels via useAdminLanguage().
// ============================================================

interface IpItem {
  id: string;
  ipAddress: string;
  label: string | null;
  isActive: boolean;
  createdAt: string;
}

interface ListResponse {
  items: IpItem[];
  count: number;
  currentIp: string;
}

type ListState =
  | { kind: "loading" }
  | { kind: "loaded"; data: ListResponse }
  | { kind: "error"; message: string };

type ListAction =
  | { type: "fetch-start" }
  | { type: "fetch-success"; data: ListResponse }
  | { type: "fetch-error"; message: string }
  | { type: "patch"; data: ListResponse };

function listReducer(state: ListState, action: ListAction): ListState {
  switch (action.type) {
    case "fetch-start":
      return { kind: "loading" };
    case "fetch-success":
      return { kind: "loaded", data: action.data };
    case "fetch-error":
      return { kind: "error", message: action.message };
    case "patch":
      if (state.kind === "loaded") {
        return { kind: "loaded", data: action.data };
      }
      return state;
  }
}

// Same regexes as src/lib/security.ts (kept in sync so the client
// can validate before round-tripping to the server).
const IPV4_RE = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
const IPV6_RE = /^[0-9a-fA-F:]{2,45}$/;
function isValidIpClient(ip: string): boolean {
  if (!ip) return false;
  const v4 = ip.replace(/^::ffff:/, "");
  return IPV4_RE.test(v4) || IPV6_RE.test(ip);
}

function formatDate(iso: string, locale: "ar" | "en"): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString(locale === "ar" ? "ar-EG" : "en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function SecurityIpWhitelistCard({
  enabled,
  onToggleEnabled,
}: {
  enabled: boolean;
  onToggleEnabled: (v: boolean) => void;
}) {
  const { t, locale } = useAdminLanguage();
  const { requirePin } = usePinGuard();
  const [state, dispatch] = useReducer(listReducer, { kind: "loading" });
  const [savingToggle, setSavingToggle] = useState(false);

  // Add-form state
  const [newIp, setNewIp] = useState("");
  const [newLabel, setNewLabel] = useState("");
  const [adding, setAdding] = useState(false);

  // Per-row saving state (for toggle/delete)
  const [rowBusy, setRowBusy] = useState<Record<string, boolean>>({});

  const refresh = useCallback(() => {
    dispatch({ type: "fetch-start" });
    fetch("/api/admin/ip-whitelist", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("failed");
        const data = (await res.json()) as ListResponse;
        dispatch({ type: "fetch-success", data });
      })
      .catch(() => {
        dispatch({ type: "fetch-error", message: t.common.errorOccurred });
      });
  }, [t.common.errorOccurred]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const data = state.kind === "loaded" ? state.data : null;
  const currentIp = data?.currentIp || "—";
  const items = data?.items ?? [];
  const activeCount = items.filter((i) => i.isActive).length;
  const totalCount = items.length;

  // ---------- Toggle master switch ----------
  const performToggle = async (next: boolean) => {
    setSavingToggle(true);
    const res = await apiCall("/api/admin/settings", "PUT", {
      settings: [{ key: "ip_whitelist_enabled", value: String(next) }],
    });
    setSavingToggle(false);
    if (res.success) {
      onToggleEnabled(next);
      toast.success(t.twoFactor.whitelistEnabledSaved);
    } else {
      toast.error(res.error || t.common.errorOccurred);
    }
  };

  const handleToggleEnabled = (next: boolean) => {
    // Strong warning when enabling with zero IPs (lockout risk).
    if (next && activeCount === 0) {
      const ok = window.confirm(t.twoFactor.ipWhitelistLockoutWarning);
      if (!ok) return;
    }
    requirePin(() => performToggle(next), {
      description: t.twoFactor.ipWhitelistToggleAria,
    });
  };

  // ---------- Add IP ----------
  const handleAddIp = async (ip?: string, label?: string) => {
    const ipAddress = (ip ?? newIp).trim();
    const ipLabel = (label ?? newLabel).trim();
    if (!ipAddress) {
      toast.error(t.twoFactor.invalidIp);
      return;
    }
    if (!isValidIpClient(ipAddress)) {
      toast.error(t.twoFactor.invalidIp);
      return;
    }
    // De-dup on the client (the server also handles it, but this
    // avoids a pointless round-trip and gives instant feedback).
    if (items.some((i) => i.ipAddress === ipAddress.replace(/^::ffff:/, ""))) {
      toast.info(t.twoFactor.ipAlreadyExists);
      return;
    }
    setAdding(true);
    const res = await apiCall<{ item: IpItem }>("/api/admin/ip-whitelist", "POST", {
      ipAddress,
      label: ipLabel || undefined,
    });
    setAdding(false);
    if (res.success) {
      toast.success(t.twoFactor.ipAdded);
      setNewIp("");
      setNewLabel("");
      refresh();
    } else {
      toast.error(res.error || t.twoFactor.invalidIp);
    }
  };

  // ---------- Add current IP quick button ----------
  const handleAddCurrentIp = () => {
    if (currentIp === "—" || currentIp === "unknown") {
      toast.error(t.twoFactor.invalidIp);
      return;
    }
    if (items.some((i) => i.ipAddress === currentIp.replace(/^::ffff:/, ""))) {
      toast.info(t.twoFactor.ipAlreadyExists);
      return;
    }
    requirePin(() => handleAddIp(currentIp, locale === "ar" ? "IP الحالي" : "Current IP"));
  };

  // ---------- Toggle active state of a single IP ----------
  const handleToggleActive = (item: IpItem) => {
    requirePin(async () => {
      setRowBusy((prev) => ({ ...prev, [item.id]: true }));
      const res = await apiCall<{ item: IpItem }>(
        `/api/admin/ip-whitelist/${item.id}`,
        "PUT",
        { isActive: !item.isActive }
      );
      setRowBusy((prev) => ({ ...prev, [item.id]: false }));
      if (res.success) {
        toast.success(t.twoFactor.ipUpdated);
        refresh();
      } else {
        toast.error(res.error || t.common.errorOccurred);
      }
    });
  };

  // ---------- Delete IP ----------
  const handleDelete = (item: IpItem) => {
    if (!window.confirm(t.twoFactor.confirmDeleteIp)) return;
    requirePin(async () => {
      setRowBusy((prev) => ({ ...prev, [item.id]: true }));
      const res = await apiCall(`/api/admin/ip-whitelist/${item.id}`, "DELETE");
      setRowBusy((prev) => ({ ...prev, [item.id]: false }));
      if (res.success) {
        toast.success(t.twoFactor.ipRemoved);
        refresh();
      } else {
        toast.error(res.error || t.common.errorOccurred);
      }
    });
  };

  // ---------- Derived: IP input validity for inline feedback ----------
  const newIpValid = newIp.trim().length > 0 && isValidIpClient(newIp.trim());

  return (
    <section className="pt-4 border-t border-brand-50">
      <SectionHeader
        icon={<Shield className="h-5 w-5 text-brand-500" />}
        bg="bg-brand-50"
        title={t.twoFactor.ipWhitelistTitle}
      />

      {/* ---------- Master toggle card ---------- */}
      <div
        className={cn(
          "p-4 rounded-2xl border-2 flex items-start gap-3 transition",
          enabled
            ? "border-green-300 bg-green-50/40"
            : "border-brand-100 bg-cream/40"
        )}
      >
        <div
          className={cn(
            "w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0",
            enabled ? "bg-green-100 text-green-700" : "bg-brand-50 text-brand-600"
          )}
        >
          <Globe className="h-6 w-6" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-3 mb-1">
            <p className="text-sm font-bold text-ink">
              {t.twoFactor.ipWhitelistToggle}
            </p>
            <div className="flex items-center gap-2 flex-shrink-0">
              {savingToggle && <Loader2 className="h-3.5 w-3.5 animate-spin text-ink-soft" />}
              <Switch
                checked={enabled}
                onCheckedChange={handleToggleEnabled}
                disabled={savingToggle}
                aria-label={t.twoFactor.ipWhitelistToggleAria}
              />
            </div>
          </div>
          <p className="text-[11px] text-ink-soft/70">
            {enabled
              ? t.twoFactor.ipWhitelistEnabledHint
              : t.twoFactor.ipWhitelistDisabledHint}
          </p>
          <p className="text-[11px] text-ink-soft/60 mt-1.5">
            {t.twoFactor.ipWhitelistCardDesc}
          </p>
        </div>
      </div>

      {/* ---------- Strong lockout warning (enabled + empty) ---------- */}
      {enabled && activeCount === 0 && (
        <div
          role="alert"
          className="mt-3 p-3 rounded-xl bg-coral-50 border-2 border-coral-300 text-coral-800 flex items-start gap-2.5"
        >
          <AlertTriangle className="h-5 w-5 flex-shrink-0 mt-0.5" />
          <div>
            <p className="text-xs font-bold mb-0.5">
              {locale === "ar" ? "خطر الإغلاق" : "Lockout risk"}
            </p>
            <p className="text-[11px] leading-relaxed">
              {t.twoFactor.ipWhitelistLockoutWarning}
            </p>
          </div>
        </div>
      )}

      {/* ---------- Stats row ---------- */}
      <div className="mt-3 grid grid-cols-3 gap-2">
        <StatBox
          label={t.twoFactor.totalCount}
          value={totalCount}
          icon={<Globe className="h-3.5 w-3.5" />}
          tone="brand"
        />
        <StatBox
          label={t.twoFactor.activeCount}
          value={activeCount}
          icon={<Check className="h-3.5 w-3.5" />}
          tone="green"
        />
        <StatBox
          label={t.twoFactor.currentIp}
          value={currentIp === "unknown" ? "—" : currentIp}
          icon={<Info className="h-3.5 w-3.5" />}
          tone="gold"
          mono
        />
      </div>

      {/* ---------- Current IP + Add-current-IP quick button ---------- */}
      <div className="mt-3 p-3 rounded-xl border border-brand-50 bg-cream/40 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-brand-50 text-brand-600 flex items-center justify-center flex-shrink-0">
            <Globe className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] text-ink-soft/70 leading-tight">
              {t.twoFactor.currentIp}
            </p>
            <p
              className="text-sm font-mono font-bold text-ink truncate"
              dir="ltr"
            >
              {currentIp}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleAddCurrentIp}
          disabled={adding || currentIp === "—" || currentIp === "unknown"}
          className="!py-1.5 !px-3 !text-xs rounded-lg bg-brand-50 hover:bg-brand-100 text-brand-700 font-bold flex items-center gap-1.5 transition disabled:opacity-50 flex-shrink-0"
        >
          <Plus className="h-3 w-3" />
          {t.twoFactor.addCurrentIp}
        </button>
      </div>

      {/* ---------- Add IP form ---------- */}
      <div className="mt-3 p-4 rounded-xl border border-brand-50 bg-white">
        <div className="grid grid-cols-1 md:grid-cols-[1fr_1fr_auto] gap-2 items-end">
          <div>
            <label className="block text-[11px] font-bold text-ink mb-1">
              {t.twoFactor.ipAddressLabel}
            </label>
            <input
              type="text"
              value={newIp}
              onChange={(e) => setNewIp(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && newIpValid) {
                  e.preventDefault();
                  void handleAddIp();
                }
              }}
              placeholder="192.168.1.1"
              dir="ltr"
              className={cn(
                "form-input !py-2 !text-sm font-mono",
                newIp.trim() && !newIpValid && "border-coral-400 focus:border-coral-500"
              )}
            />
            {newIp.trim() && !newIpValid && (
              <p className="text-[10px] text-coral-600 mt-1">
                {t.twoFactor.invalidIp}
              </p>
            )}
          </div>
          <div>
            <label className="block text-[11px] font-bold text-ink mb-1">
              {t.twoFactor.ipLabelField}
            </label>
            <input
              type="text"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && newIpValid) {
                  e.preventDefault();
                  void handleAddIp();
                }
              }}
              placeholder={locale === "ar" ? "مكتب الشركة" : "Office"}
              className="form-input !py-2 !text-sm"
            />
          </div>
          <button
            type="button"
            onClick={() => handleAddIp()}
            disabled={adding || !newIpValid}
            className="btn-primary !py-2 !px-4 !text-xs disabled:opacity-60 flex items-center gap-1.5"
          >
            {adding ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Plus className="h-3.5 w-3.5" />
            )}
            {t.twoFactor.addIp}
          </button>
        </div>
      </div>

      {/* ---------- IP list ---------- */}
      <div className="mt-3">
        {state.kind === "loading" ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-5 w-5 animate-spin text-brand-500" />
          </div>
        ) : state.kind === "error" ? (
          <div className="p-4 text-center text-sm text-coral-600 bg-coral-50 rounded-xl border border-coral-200">
            {state.message}
          </div>
        ) : items.length === 0 ? (
          /* ---------- Empty state ---------- */
          <div className="p-6 text-center bg-cream/40 rounded-xl border border-dashed border-brand-200">
            <div className="w-12 h-12 mx-auto rounded-xl bg-brand-50 flex items-center justify-center mb-2">
              <Shield className="h-6 w-6 text-brand-400" />
            </div>
            <p className="text-sm font-bold text-ink mb-1">
              {t.twoFactor.emptyTitle}
            </p>
            <p className="text-[11px] text-ink-soft/70 max-w-xs mx-auto">
              {t.twoFactor.emptyDesc}
            </p>
          </div>
        ) : (
          /* ---------- Table ---------- */
          <div className="rounded-xl border border-brand-50 bg-white overflow-hidden">
            <div className="max-h-96 overflow-y-auto admin-scrollbar">
              <Table>
                <TableHeader>
                  <TableRow className="bg-cream/40 hover:bg-cream/40 border-brand-100">
                    <TableHead className="text-[11px] font-bold text-ink-soft uppercase tracking-wide">
                      {t.twoFactor.colIp}
                    </TableHead>
                    <TableHead className="text-[11px] font-bold text-ink-soft uppercase tracking-wide">
                      {t.twoFactor.colLabel}
                    </TableHead>
                    <TableHead className="text-[11px] font-bold text-ink-soft uppercase tracking-wide">
                      {t.twoFactor.colStatus}
                    </TableHead>
                    <TableHead className="text-[11px] font-bold text-ink-soft uppercase tracking-wide">
                      {t.twoFactor.colAdded}
                    </TableHead>
                    <TableHead className="text-[11px] font-bold text-ink-soft uppercase tracking-wide text-right">
                      {t.twoFactor.colActions}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((item) => {
                    const busy = !!rowBusy[item.id];
                    const isCurrent =
                      item.ipAddress === currentIp.replace(/^::ffff:/, "") ||
                      item.ipAddress === currentIp;
                    return (
                      <TableRow
                        key={item.id}
                        className={cn(
                          "border-brand-50 transition",
                          !item.isActive && "opacity-60",
                          isCurrent && "bg-green-50/30"
                        )}
                      >
                        <TableCell className="py-2.5">
                          <div className="flex items-center gap-2">
                            <span
                              className="text-xs font-mono font-bold text-ink"
                              dir="ltr"
                            >
                              {item.ipAddress}
                            </span>
                            {isCurrent && (
                              <Badge className="text-[9px] px-1.5 py-0 bg-green-100 text-green-700 hover:bg-green-100">
                                <Check className="h-2.5 w-2.5" />
                                {locale === "ar" ? "الحالي" : "Current"}
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="py-2.5">
                          <span className="text-xs text-ink-soft truncate block max-w-[160px]">
                            {item.label || "—"}
                          </span>
                        </TableCell>
                        <TableCell className="py-2.5">
                          {item.isActive ? (
                            <Badge className="text-[10px] bg-green-100 text-green-700 hover:bg-green-100">
                              <span className="w-1.5 h-1.5 rounded-full bg-green-500" />
                              {t.twoFactor.statusActive}
                            </Badge>
                          ) : (
                            <Badge className="text-[10px] bg-gray-200 text-gray-600 hover:bg-gray-200">
                              <span className="w-1.5 h-1.5 rounded-full bg-gray-400" />
                              {t.twoFactor.statusInactive}
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="py-2.5">
                          <div className="flex items-center gap-1 text-[11px] text-ink-soft">
                            <Clock className="h-3 w-3" />
                            {formatDate(item.createdAt, locale)}
                          </div>
                        </TableCell>
                        <TableCell className="py-2.5">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => handleToggleActive(item)}
                              disabled={busy}
                              className={cn(
                                "w-7 h-7 rounded-lg flex items-center justify-center transition disabled:opacity-50",
                                item.isActive
                                  ? "text-coral-600 hover:bg-coral-50"
                                  : "text-brand-600 hover:bg-brand-50"
                              )}
                              aria-label={
                                item.isActive ? t.twoFactor.disable : t.twoFactor.enable
                              }
                              title={
                                item.isActive ? t.twoFactor.disable : t.twoFactor.enable
                              }
                            >
                              <Power className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(item)}
                              disabled={busy}
                              className="w-7 h-7 rounded-lg flex items-center justify-center text-coral-600 hover:bg-coral-50 transition disabled:opacity-50"
                              aria-label={t.common.delete}
                              title={t.common.delete}
                            >
                              {busy ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Trash2 className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

// ---------- Small stat box (used in the stats row) ----------
function StatBox({
  label,
  value,
  icon,
  tone,
  mono,
}: {
  label: string;
  value: number | string;
  icon: React.ReactNode;
  tone: "brand" | "green" | "gold";
  mono?: boolean;
}) {
  const toneClass = {
    brand: "bg-brand-50 text-brand-700",
    green: "bg-green-50 text-green-700",
    gold: "bg-gold-50 text-gold-700",
  }[tone];
  return (
    <div className="p-2.5 rounded-xl border border-brand-50 bg-white flex items-center gap-2">
      <div
        className={cn(
          "w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0",
          toneClass
        )}
      >
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-[10px] text-ink-soft/70 leading-tight truncate">
          {label}
        </p>
        <p
          className={cn(
            "text-xs font-bold text-ink truncate",
            mono && "font-mono"
          )}
          dir={mono ? "ltr" : undefined}
        >
          {value}
        </p>
      </div>
    </div>
  );
}

// Local SectionHeader — kept here to avoid coupling to the settings
// page's internal helper.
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
