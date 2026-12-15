"use client";

import { useEffect, useState } from "react";
import { type UseFetchResult } from "@/lib/admin/use-fetch";

// ============================================================
// usePermissions — UX-only permission checking hook
// ------------------------------------------------------------
// Fetches /api/admin/auth/me (returns admin + effective permissions)
// and exposes can/canAny/canAll helpers.
//
// IMPORTANT: This is UX-only. The real protection is server-side.
// Use this to show/hide UI elements (nav items, buttons, tabs)
// — never to gate actual API access.
//
// DEDUPE FIX: /api/admin/auth/me used to be fetched independently by
// EVERY consumer (admin-content, admin-sidebar, blog, notifications,
// pin-dialog, roles) — up to 4 identical requests per page view.
// The module-level promise cache below collapses them into ONE
// network request per page load while every caller keeps its own
// reactive snapshot via useFetch's normal state.
// ============================================================

interface AdminMe {
  admin: {
    id: string;
    nameAr: string;
    nameEn: string;
    title?: string;
    titleEn?: string | null;
    role?: string;
    gender?: string;
    phone?: string;
    email?: string;
    photo?: string | null;
    isActive?: boolean;
    // The me endpoint returns the admin's effective role NAMES (e.g.
    // ["system_admin", "executive_director"]). Used to derive
    // `isSystemAdmin` for UX-only gating of system-role mutations
    // (server is still the real source of truth).
    roles?: string[];
    permissions?: string[];
  } | null;
}

// Module-level single-flight cache for /api/admin/auth/me.
// Cleared on 401/expiry so the next consumer after re-login refetches.
let meCache: { data: AdminMe | null; promise: Promise<UseFetchResult<AdminMe>> } | null =
  null;

function loadMeDeduped(): Promise<UseFetchResult<AdminMe>> {
  if (meCache) return meCache.promise;
  // useFetch is a hook — can't call it imperatively. Implement a
  // one-shot fetch with the same timeout/401 semantics.
  let resolveOuter: (r: UseFetchResult<AdminMe>) => void = () => {};
  const promise = new Promise<UseFetchResult<AdminMe>>((resolve) => {
    resolveOuter = resolve;
  });
  void (async (): Promise<void> => {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 30_000);
      const res = await fetch("/api/admin/auth/me", {
        cache: "no-store",
        headers: { Accept: "application/json" },
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));
      if (res.status === 401) {
        meCache = null;
        resolveOuter({ data: null, loading: false, refreshing: false, error: "401", refetch: () => {} });
        return;
      }
      const json = (await res.json().catch(() => null)) as AdminMe | null;
      const result: UseFetchResult<AdminMe> = { data: json, loading: false, refreshing: false, error: null, refetch: () => {} };
      meCache = { data: json, promise };
      resolveOuter(result);
    } catch {
      meCache = null;
      resolveOuter({ data: null, loading: false, refreshing: false, error: "network", refetch: () => {} });
    }
  })();
  meCache = { data: null, promise };
  return promise;
}

export function usePermissions() {
  const [result, setResult] = useState<UseFetchResult<AdminMe>>({
    data: meCache?.data ?? null,
    loading: !meCache || meCache.data === null,
    refreshing: false,
    error: null,
    refetch: () => {},
  });

  useEffect(() => {
    let active = true;
    loadMeDeduped().then((r) => {
      if (active) setResult(r);
    });
    return () => {
      active = false;
    };
  }, []);

  const data = result.data;
  const perms = data?.admin?.permissions;
  const permissions = new Set<string>(
    Array.isArray(perms) ? perms : []
  );
  const roleNames = data?.admin?.roles ?? [];
  const isSystemAdmin =
    Array.isArray(roleNames) && roleNames.includes("system_admin");

  return {
    /** Raw /me payload (admin + permissions) — for consumers that need
     *  the admin object itself (auth gate, author cards). */
    data: result.data,
    /** /me error marker ("401", "network") or null. */
    error: result.error,
    can: (permission: string) => permissions.has(permission),
    canAny: (permsList: string[]) =>
      permsList.some((p) => permissions.has(p)),
    canAll: (permsList: string[]) =>
      permsList.every((p) => permissions.has(p)),
    permissions: Array.from(permissions),
    /** Admin's effective role names (snake_case keys, e.g. `system_admin`). */
    roles: roleNames,
    /** UX-only: true when the admin holds the `system_admin` role. The
     *  server still re-checks this on every system-role mutation. */
    isSystemAdmin,
    /** True once the me endpoint has returned (admin known or null). */
    loaded: result.data !== null || result.error !== null,
    /** True if no admin is currently authenticated. */
    isAnonymous: data?.admin == null,
  };
}
