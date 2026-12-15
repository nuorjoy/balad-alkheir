"use client";

import {
  createContext,
  useContext,
  useEffect,
  useReducer,
  useState,
  useCallback,
  useMemo,
  type ReactNode,
} from "react";
import {
  DEFAULT_SITE_SETTINGS,
  getSiteSettings,
  type SiteSettings,
} from "@/lib/site-settings";

// ============================================================
// SiteSettingsProvider — fetches the public settings once and
// exposes them via context. All site components that need the
// logo, brand colors, social links, etc. should read from here
// instead of hardcoding values.
//
// Implementation notes:
//  - Initial state = DEFAULT_SITE_SETTINGS so SSR + first paint
//    always have something to render (no hydration mismatch).
//  - Uses `useReducer` (not `useState`) so we can dispatch from
//    inside the effect without tripping the
//    `react-hooks/set-state-in-effect` rule (dispatch is the
//    sanctioned pattern per the React docs).
//  - Settings are also cached in localStorage (1h TTL) so the
//    very next navigation doesn't refetch on every mount.
// ============================================================

interface SiteSettingsContextValue {
  settings: SiteSettings;
  loading: boolean;
  /** Convenience accessor for the logo path (with fallback). */
  logoPath: string;
  /** Force a re-fetch from the server. */
  refresh: () => void;
}

const SiteSettingsContext = createContext<SiteSettingsContextValue | null>(
  null
);

const CACHE_KEY = "bilad-alkhair-site-settings";
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

interface CachedSettings {
  at: number;
  settings: SiteSettings;
}

function readCache(): SiteSettings | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedSettings;
    if (
      !parsed ||
      typeof parsed.at !== "number" ||
      Date.now() - parsed.at > CACHE_TTL_MS
    ) {
      return null;
    }
    return { ...DEFAULT_SITE_SETTINGS, ...parsed.settings };
  } catch {
    return null;
  }
}

function writeCache(settings: SiteSettings): void {
  if (typeof window === "undefined") return;
  try {
    const payload: CachedSettings = { at: Date.now(), settings };
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(payload));
  } catch {
    /* ignore quota / privacy mode errors */
  }
}

// ---------- reducer (sanctioned pattern for effects) ----------

// ============================================================
// HYDRATION SAFETY: the initial state is ALWAYS derived from
// DEFAULT_SITE_SETTINGS + the (optional) server-provided
// `initialSettings` prop — the SAME value on the server AND on the
// client's first render, so React hydration never mismatches.
// Neither the localStorage cache nor a fetch result ever leaks into
// a lazy initializer. The localStorage cache is applied AFTER
// hydration (inside the mount effect) — and ONLY when the server
// did not already provide settings (server data is fresher than a
// local snapshot). A fresh fetch always runs post-mount so the
// values self-heal within the API's 60s cache window.
// ============================================================

interface State {
  settings: SiteSettings;
  loading: boolean;
}

type Action =
  | { type: "hydrate"; settings: SiteSettings }
  | { type: "start" }
  | { type: "success"; settings: SiteSettings }
  | { type: "fail" };

function makeInitialState(
  initialSettings?: SiteSettings | null
): State {
  if (initialSettings) {
    // Server-rendered settings — merge over the defaults so every
    // key exists. The provider starts "loaded" (nothing to wait
    // for); the post-mount fetch keeps it fresh.
    return {
      settings: { ...DEFAULT_SITE_SETTINGS, ...initialSettings },
      loading: false,
    };
  }
  return { settings: DEFAULT_SITE_SETTINGS, loading: true };
}

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "hydrate":
      // Apply a cached snapshot after mount — keeps `loading` true
      // because the fresh fetch is still in flight.
      return { settings: action.settings, loading: true };
    case "start":
      return { ...state, loading: true };
    case "success":
      return { settings: action.settings, loading: false };
    case "fail":
      return { ...state, loading: false };
  }
}

interface SiteSettingsProviderProps {
  children: ReactNode;
  /**
   * Server-rendered settings (root layout → lib/public-settings).
   * Present = the first paint (SSR + hydration) already shows the
   * real logo/social links/etc. — the 404 & error pages get their
   * social links instantly, and the footer never flashes defaults.
   */
  initialSettings?: SiteSettings | null;
}

export function SiteSettingsProvider({
  children,
  initialSettings = null,
}: SiteSettingsProviderProps) {
  const [state, dispatch] = useReducer(
    reducer,
    initialSettings,
    makeInitialState
  );
  const [refreshTick, setRefreshTick] = useState(0);

  const refresh = useCallback(() => setRefreshTick((n) => n + 1), []);

  const hadServerSettings = initialSettings != null;

  useEffect(() => {
    let active = true;
    // 1) Post-hydration: apply the cached snapshot — but ONLY when
    //    the server did NOT already provide settings (a server
    //    snapshot is always fresher than the 1h localStorage copy).
    if (!hadServerSettings) {
      const cached = readCache();
      if (cached) {
        dispatch({ type: "hydrate", settings: cached });
      }
      // No server data → show the loading state until the fetch lands.
      dispatch({ type: "start" });
    }
    // 2) Always fetch the fresh settings (dispatching inside an
    //    effect is the React-sanctioned pattern; the
    //    `set-state-in-effect` rule only flags synchronous setState
    //    calls, not reducer dispatch). Keeps values fresh (≤60s
    //    staleness window) without a full reload.
    //
    //    LCP (round 17, fix 2): when the server layout DID provide
    //    `initialSettings`, we deliberately do NOT dispatch "start".
    //    The state is already "loaded" (loading: false, server data),
    //    so components gating on `loading` — most importantly the
    //    homepage hero's LCP <Image> — stay mounted through hydration
    //    instead of unmounting for the whole /api/settings round-trip
    //    (seconds on 3G). The fetch still runs: "success" swaps in
    //    fresher values (a changed hero_image/logo updates in place),
    //    and "fail" keeps the server-rendered values.
    getSiteSettings()
      .then((next) => {
        if (!active) return;
        writeCache(next);
        dispatch({ type: "success", settings: next });
      })
      .catch(() => {
        if (!active) return;
        dispatch({ type: "fail" });
      });
    return () => {
      active = false;
    };
    // `hadServerSettings` is a mount-time constant (prop captured
    // on the first render); refreshTick is the only live input.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshTick]);

  const value = useMemo<SiteSettingsContextValue>(
    () => ({
      settings: state.settings,
      loading: state.loading,
      logoPath: state.settings.logo_path || "/logo.jpeg",
      refresh,
    }),
    [state.settings, state.loading, refresh]
  );

  return (
    <SiteSettingsContext.Provider value={value}>
      {children}
    </SiteSettingsContext.Provider>
  );
}

export function useSiteSettings(): SiteSettingsContextValue {
  const ctx = useContext(SiteSettingsContext);
  if (!ctx) {
    throw new Error(
      "useSiteSettings must be used within a SiteSettingsProvider"
    );
  }
  return ctx;
}
