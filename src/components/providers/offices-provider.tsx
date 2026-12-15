"use client";

import {
  createContext,
  useContext,
  useEffect,
  useReducer,
  useState,
  useMemo,
  useCallback,
  type ReactNode,
} from "react";

// ============================================================
// OfficesProvider — live, admin-managed office locations.
//
// Fetches the public `/api/offices` map once (headquarters-first
// ordering baked into the API) and exposes it through context.
// Mirrors the SiteSectionsProvider contract:
//   • SSR + first client paint render the LEGACY dictionary
//     fallbacks (no hydration mismatch — data only arrives
//     post-hydration; components fall back to the old static
//     "المقر الرئيسي / المكتب الفرعي" fields until then).
//   • Admin edits flow to the live site instantly (the admin
//     mutations evict the API's shared cache).
//   • localStorage snapshot (5 min) makes repeat visits instant.
// ============================================================

export interface PublicOffice {
  id: string;
  label: string | null;
  labelEn: string | null;
  state: string;
  stateEn: string | null;
  locality: string | null;
  localityEn: string | null;
  isHeadquarters: boolean;
  sortOrder: number;
}

interface OfficesContextValue {
  /** Active offices (HQ first). Empty array while loading / none. */
  offices: PublicOffice[];
  /** True until the first fetch settles — callers show fallbacks. */
  loading: boolean;
  /** Force a re-fetch. */
  refresh: () => void;
}

const OfficesContext = createContext<OfficesContextValue | null>(null);

const CACHE_KEY = "bilad-alkhair-offices";
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes (API itself caches 60s)

interface CachedPayload {
  at: number;
  offices: PublicOffice[];
}

function readCache(): PublicOffice[] | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedPayload;
    if (
      !parsed ||
      typeof parsed.at !== "number" ||
      Date.now() - parsed.at > CACHE_TTL_MS ||
      !Array.isArray(parsed.offices)
    ) {
      return null;
    }
    return parsed.offices;
  } catch {
    return null;
  }
}

function writeCache(offices: PublicOffice[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      CACHE_KEY,
      JSON.stringify({ at: Date.now(), offices })
    );
  } catch {
    /* ignore quota / privacy mode errors */
  }
}

// ---------- reducer (post-hydration updates only) ----------

interface State {
  offices: PublicOffice[];
  loading: boolean;
}

type Action =
  | { type: "hydrate"; offices: PublicOffice[] }
  | { type: "success"; offices: PublicOffice[] }
  | { type: "fail" };

// IMPORTANT: initial state is EMPTY for server and client first
// render — cached data is applied inside the mount effect
// (post-hydration) so the server HTML always matches the first
// client render (zero hydration mismatches).
const initialState: State = { offices: [], loading: true };

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "hydrate":
      return { offices: action.offices, loading: true };
    case "success":
      return { offices: action.offices, loading: false };
    case "fail":
      return { ...state, loading: false };
  }
}

export function OfficesProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initialState);
  const [refreshTick, setRefreshTick] = useState(0);

  const refresh = useCallback(() => setRefreshTick((n) => n + 1), []);

  useEffect(() => {
    let active = true;
    // 1) Apply cached snapshot post-hydration (repeat visits).
    const cached = readCache();
    if (cached) dispatch({ type: "hydrate", offices: cached });
    // 2) Fetch the fresh office list. `cache` stays at the fetch
    //    default so the browser HTTP cache honors /api/offices'
    //    Cache-Control (public, max-age=60) — repeat navigations
    //    within the minute reuse the cached list instead of
    //    refetching. The API invalidates its server-side cache on
    //    admin mutations; the ≤60s browser staleness window is the
    //    max-age design itself.
    fetch("/api/offices", {
      headers: { Accept: "application/json" },
    })
      .then(async (res) => {
        if (!active || !res.ok) return null;
        const json = (await res.json().catch(() => null)) as {
          offices?: PublicOffice[];
        } | null;
        return Array.isArray(json?.offices) ? json!.offices : null;
      })
      .then((offices) => {
        if (!active) return;
        if (offices) {
          writeCache(offices);
          dispatch({ type: "success", offices });
        } else {
          dispatch({ type: "fail" });
        }
      })
      .catch(() => {
        if (active) dispatch({ type: "fail" });
      });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  const value = useMemo<OfficesContextValue>(
    () => ({
      offices: state.offices,
      loading: state.loading,
      refresh,
    }),
    [state, refresh]
  );

  return (
    <OfficesContext.Provider value={value}>
      {children}
    </OfficesContext.Provider>
  );
}

export function useOffices(): OfficesContextValue {
  const ctx = useContext(OfficesContext);
  if (!ctx) {
    throw new Error("useOffices must be used within an OfficesProvider");
  }
  return ctx;
}

// ---------- localized formatting helpers ----------

/**
 * Localized office address: "state - locality" when both exist
 * (in the ACTIVE locale), else whichever field is present.
 */
export function officeAddress(o: PublicOffice, locale: "ar" | "en"): string {
  const state =
    locale === "en" && o.stateEn ? o.stateEn : o.state;
  const locality =
    (locale === "en" ? o.localityEn || o.locality : o.locality) || "";
  return locality && state
    ? `${state} - ${locality}`
    : locality || state;
}

/**
 * Localized card label: the office's custom label (label/labelEn)
 * or the default "headquarters / branch office" label from the
 * caller's dictionary.
 */
export function officeLabel(
  o: PublicOffice,
  locale: "ar" | "en",
  defaults: { headquarters: string; branch: string }
): string {
  const custom =
    locale === "en"
      ? o.labelEn || o.label
      : o.label || o.labelEn;
  return custom || (o.isHeadquarters ? defaults.headquarters : defaults.branch);
}
