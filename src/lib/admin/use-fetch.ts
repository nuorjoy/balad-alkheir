"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { getPinToken } from "@/lib/admin/pin-token";
import { adminPath, adminApiUrl } from "@/lib/admin/admin-path";

// ============================================================
// Admin client API layer — fetch + mutations
// ------------------------------------------------------------
// ROBUSTNESS CONTRACT (the "never-frozen UI" guarantee):
//   1. Every request is bounded by an AbortController timeout —
//      a dropped connection or a hung proxy can NEVER leave a
//      spinner/`confirming` state stuck forever. This was the
//      root cause of the "إثباتات التبرع actions freeze the page"
//      report: `fetch()` without a timeout resolves nothing when
//      the connection dies mid-flight.
//   2. `useFetch` keeps the previous data while refetching
//      (silent refresh) — clicking an action no longer flashes
//      skeletons over the whole grid; the UI stays interactive.
//   3. 401 on a mutation redirects to the admin login (same
//      behavior the GET path always had) instead of a dead-end
//      error toast with an expired session.
// ============================================================

interface FetchOptions {
  cache?: RequestCache;
  /** Override the GET timeout (default 30s). */
  timeoutMs?: number;
}

interface UseFetchResult<T> {
  data: T | null;
  loading: boolean;
  /** True while a silent refresh is in flight (data still shown). */
  refreshing: boolean;
  error: string | null;
  refetch: () => void;
}
export type { UseFetchResult };

type State<T> = {
  data: T | null;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
};

// Default bounds: mutations 20s, reads 30s. Both far above any
// sane server response time, but infinitely better than "never".
export const MUTATION_TIMEOUT_MS = 20_000;
export const READ_TIMEOUT_MS = 30_000;

/** Bounded fetch with AbortController (always settles). Exported so
 * page-level raw fetches (media/contact/trash/pin-dialog…) get the
 * same "never-frozen UI" guarantee without rewriting to useFetch. */
export async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  // STEALTH ROUTING: admin API calls travel through the secret prefix
  // when the base is known (injected by the admin layout for
  // session-validated admins / derived by the login page from its own
  // URL). The proxy rewrites them transparently to the real routes —
  // cookie-less direct /api/admin/* requests are masked with 404.
  // Non-admin URLs and classic mode are byte-identical to before.
  const routedUrl = url.startsWith("/api/admin/")
    ? adminApiUrl(url.slice("/api/admin".length))
    : url;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(routedUrl, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** Human-friendly message for a timeout/network failure. */
function networkErrorMessage(err: unknown, locale?: "ar" | "en"): string {
  const timedOut =
    err instanceof DOMException && err.name === "AbortError";
  const isAr = locale !== "en";
  if (timedOut) {
    return isAr
      ? "انتهت مهلة الاتصال بالخادم — تحقّق من الشبكة وحاول مجدداً"
      : "The request timed out — check your connection and try again";
  }
  return isAr ? "فشل الاتصال بالخادم" : "Connection to the server failed";
}

// Generic fetch hook for admin API calls
export function useFetch<T = unknown>(
  url: string,
  options?: FetchOptions
): UseFetchResult<T> {
  const [state, setState] = useState<State<T>>({
    data: null,
    loading: true,
    refreshing: false,
    error: null,
  });
  const [refetchCount, setRefetchCount] = useState(0);
  // Latest-data guard: a slow first load resolving AFTER a newer
  // refetch must not clobber the fresh response.
  const requestId = useRef(0);
  // Unmount guard: a response resolving after navigation must not
  // call setState on an unmounted component.
  // NOTE: reset on MOUNT (not just at declaration) — React StrictMode
  // mount→unmount→mounts the same component instance in dev, and the
  // simulated first cleanup would otherwise leave the flag false
  // forever, silently dropping every response (eternal skeletons).
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const refetch = useCallback(() => setRefetchCount((c) => c + 1), []);

  useEffect(() => {
    const id = ++requestId.current;
    // First load (no data yet) shows skeletons; a refetch keeps
    // the current data visible (silent refresh) so actions never
    // blank out the page.
    const isFirstLoad = state.data === null && state.error === null;
    setState((prev) => ({
      data: prev.data,
      loading: isFirstLoad,
      refreshing: !isFirstLoad,
      error: null,
    }));

    fetchWithTimeout(
      url,
      {
        cache: options?.cache || "no-store",
        headers: { Accept: "application/json" },
      },
      options?.timeoutMs ?? READ_TIMEOUT_MS
    )
      .then(async (res) => {
        if (!mounted.current) return;
        if (res.status === 401) {
          window.location.href = adminPath("/login");
          return;
        }
        // A 502/504 HTML page from a proxy must not crash the
        // JSON parse — treat it as a server error.
        const text = await res.text();
        let json: unknown = null;
        try {
          json = text ? JSON.parse(text) : null;
        } catch {
          json = null;
        }
        if (requestId.current !== id) return;
        // Default-password rotation gate (server-enforced): the admin
        // must change the seeded password before any admin API responds
        // with data — land on the settings page with the rotation form.
        if (
          res.status === 403 &&
          (json as { code?: string } | null)?.code === "PASSWORD_MUST_CHANGE"
        ) {
          window.location.href = adminPath("/security");
          return;
        }
        if (!res.ok) {
          setState({
            data: null,
            loading: false,
            refreshing: false,
            error:
              (json as { error?: string } | null)?.error || "حدث خطأ",
          });
        } else {
          setState({
            data: (json as T) ?? null,
            loading: false,
            refreshing: false,
            error: null,
          });
        }
      })
      .catch((err) => {
        if (!mounted.current || requestId.current !== id) return;
        setState({
          data: null,
          loading: false,
          refreshing: false,
          error: networkErrorMessage(err),
        });
      });

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, refetchCount]);

  return { ...state, refetch };
}

// Mutation helper
// Automatically attaches the `X-PIN-Token` header when a PIN-verified
// token is in memory (set by PinDialog after a successful /verify-pin).
// Destructive endpoints (settings PUT, admins DELETE, data import, …)
// require this header — without it they return 403 PIN_REQUIRED.
//
// ROUND 32: the helper now passes the server error `code` through
// (structured handling, e.g. PIN_MUST_CHANGE) and translates the
// PIN_MUST_CHANGE rejection bilingually instead of surfacing the
// raw English server message in an Arabic toast.
export async function apiCall<
  T = unknown,
>(
  url: string,
  method: "POST" | "PUT" | "PATCH" | "DELETE" = "POST",
  body?: unknown,
  opts?: { timeoutMs?: number; locale?: "ar" | "en" }
): Promise<{
  success: boolean;
  data?: T;
  error?: string;
  code?: string;
  timedOut?: boolean;
}> {
  try {
    const pinToken = getPinToken();
    const headers: Record<string, string> = {};
    if (body) headers["Content-Type"] = "application/json";
    if (pinToken) headers["X-PIN-Token"] = pinToken;
    const res = await fetchWithTimeout(
      url,
      {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
      },
      opts?.timeoutMs ?? MUTATION_TIMEOUT_MS
    );

    // Session expired mid-action → land on the login page (the
    // GET path already did this; mutations now behave the same).
    // adminPath keeps the redirect inside the STEALTH base when
    // ADMIN_SECRET_PATH is configured.
    if (res.status === 401) {
      window.location.href = adminPath("/login");
      return {
        success: false,
        error: opts?.locale === "en" ? "Session expired" : "انتهت الجلسة",
      };
    }

    // Non-JSON body (proxy error pages etc.) — parse safely.
    const text = await res.text();
    let json: Record<string, unknown> | null = null;
    try {
      json = text ? (JSON.parse(text) as Record<string, unknown>) : null;
    } catch {
      json = null;
    }

    // Default-password rotation gate (server-enforced): redirect to
    // the settings page hosting the rotation form instead of surfacing
    // an error the admin cannot act on.
    if (
      res.status === 403 &&
      (json as { code?: string } | null)?.code === "PASSWORD_MUST_CHANGE"
    ) {
      window.location.href = adminPath("/security");
      return {
        success: false,
        error:
          opts?.locale === "en"
            ? "Change the default password first"
            : "غيّر كلمة المرور الافتراضية أولاً",
      };
    }

    if (!res.ok) {
      const errCode = (json as { code?: string } | null)?.code;
      // If the server says the PIN token is missing/expired, clear our
      // stale copy so the next attempt prompts for PIN again.
      if (errCode === "PIN_REQUIRED") {
        // Lazy import to avoid a circular dependency at module load time.
        void import("@/lib/admin/pin-token").then((m) => m.clearPinToken());
      }
      // ROUND 32 — server rejected the operation because the account
      // is still on the DEFAULT PIN (requirePinVerified's rotation
      // gate). Translate it so Arabic admins don't get an English
      // dead-end toast; also drop the useless token.
      if (errCode === "PIN_MUST_CHANGE") {
        void import("@/lib/admin/pin-token").then((m) => m.clearPinToken());
        return {
          success: false,
          code: "PIN_MUST_CHANGE",
          error:
            opts?.locale === "en"
              ? "You must change the default PIN (123456) before performing this action — change it in Settings → Security"
              : "يجب تغيير رمز PIN الافتراضي (123456) قبل تنفيذ هذا الإجراء — غيّره من الإعدادات ← الأمان",
        };
      }
      return {
        success: false,
        code: errCode,
        error:
          (json?.error as string | undefined) ||
          networkErrorMessage(null, opts?.locale),
      };
    }
    return { success: true, data: json as T };
  } catch (err) {
    const timedOut =
      err instanceof DOMException && err.name === "AbortError";
    return {
      success: false,
      timedOut,
      error: networkErrorMessage(err, opts?.locale),
    };
  }
}
