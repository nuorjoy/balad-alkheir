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
// SiteSectionsProvider — live, admin-editable site content.
//
// Fetches the public `/api/site-sections` map (visible sections
// only) once per locale and exposes it through context. Site
// components read their section with `useSiteSection(slug)` and
// fall back to the built-in dictionary when a section (or a
// specific field inside it) is missing — so:
//   • SSR + first client paint ALWAYS render dictionary defaults
//     (no hydration mismatch — data only arrives post-hydration).
//   • Admin edits flow to the live site within 60s (API cache) +
//     the provider refreshes when the locale changes.
//
// CONTENT FORMAT (documented in the admin sections page):
//   label: value          → named field (tag/title/subtitle/…)
//   Title | Description   → list item (objectives/methods grids)
//   free text line        → paragraph
// A `tags: a، b، c` field is split on ،/,, rendering tag chips.
// ============================================================

export interface SectionItem {
  title: string;
  desc: string;
}

export interface ParsedSection {
  /** Raw localized title of the section (titleAr / titleEn). */
  title: string;
  /** Raw localized content (verbatim) — for components that need
   *  full-fidelity parsing (e.g. policy pages with `## headings`). */
  raw: string;
  /** `key: value` lines → map (keys are lowercased, trimmed). */
  fields: Record<string, string>;
  /** `key: a، b، c` values split into chips. */
  tagLists: Record<string, string[]>;
  /** `Title | Description` lines, in order. */
  items: SectionItem[];
  /** Free-text (unlabeled) lines, in order. */
  paragraphs: string[];
}

interface SiteSectionsContextValue {
  /** Parsed section by slug (null while loading / if absent). */
  getSection: (slug: string) => ParsedSection | null;
  /**
   * True when the section EXISTS in the DB but the admin HIDDEN it —
   * the owning site component must render nothing. Distinct from
   * "section absent" (component falls back to its dictionary).
   */
  isHidden: (slug: string) => boolean;
  loading: boolean;
  /** Force a re-fetch. */
  refresh: () => void;
}

const SiteSectionsContext = createContext<SiteSectionsContextValue | null>(null);

const CACHE_PREFIX = "bilad-alkhair-site-sections-";
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes (API itself caches 60s)

interface RawSection {
  title: string;
  content: string;
}

interface CachedPayload {
  at: number;
  sections: Record<string, RawSection>;
  hidden: string[];
}

interface CachedSnapshot {
  sections: Record<string, RawSection>;
  hidden: string[];
}

function readCache(locale: string): CachedSnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(CACHE_PREFIX + locale);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedPayload;
    if (
      !parsed ||
      typeof parsed.at !== "number" ||
      Date.now() - parsed.at > CACHE_TTL_MS
    ) {
      return null;
    }
    if (!parsed.sections || typeof parsed.sections !== "object") return null;
    return {
      sections: parsed.sections,
      hidden: Array.isArray(parsed.hidden) ? parsed.hidden : [],
    };
  } catch {
    return null;
  }
}

function writeCache(locale: string, snapshot: CachedSnapshot): void {
  if (typeof window === "undefined") return;
  try {
    const payload: CachedPayload = { at: Date.now(), ...snapshot };
    window.localStorage.setItem(
      CACHE_PREFIX + locale,
      JSON.stringify(payload)
    );
  } catch {
    /* ignore quota / privacy mode errors */
  }
}

// ---------- parser ----------

const FIELD_RE = /^([^:|\n]{1,40}):\s*(.*)$/;
const ITEM_RE = /^(.{1,150})\s*\|\s*(.+)$/;

export function parseSectionContent(
  title: string,
  content: string
): ParsedSection {
  const fields: Record<string, string> = {};
  const tagLists: Record<string, string[]> = {};
  const items: SectionItem[] = [];
  const paragraphs: string[] = [];

  const lines = (content || "").split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const fieldMatch = line.match(FIELD_RE);
    if (fieldMatch) {
      const key = fieldMatch[1].trim().toLowerCase();
      const value = fieldMatch[2].trim();
      // A `key: value` line only counts as a field when the key is a
      // single compact word (Arabic or Latin) — this avoids swallowing
      // natural sentences that merely contain a colon.
      if (/^[\w\u0600-\u06FF-]+$/.test(key)) {
        fields[key] = value;
        if (value) {
          const chips = value
            .split(/[،,]/)
            .map((c) => c.trim())
            .filter(Boolean);
          if (chips.length > 1) tagLists[key] = chips;
        }
        continue;
      }
    }

    const itemMatch = line.match(ITEM_RE);
    if (itemMatch) {
      items.push({ title: itemMatch[1].trim(), desc: itemMatch[2].trim() });
      continue;
    }

    paragraphs.push(line);
  }

  return { title, raw: content || "", fields, tagLists, items, paragraphs };
}

// ---------- reducer (post-hydration updates only) ----------

interface State {
  byLocale: Record<string, Record<string, ParsedSection> | undefined>;
  /** Slugs the admin explicitly hidden (locale-independent). */
  hidden: Set<string>;
  loading: boolean;
}

type Action =
  | { type: "hydrate"; locale: string; sections: Record<string, RawSection>; hidden: string[] }
  | { type: "start" }
  | { type: "success"; locale: string; sections: Record<string, RawSection>; hidden: string[] }
  | { type: "fail" };

// IMPORTANT: the initial state is EMPTY for both server and client
// first render — cached data is applied inside the mount effect
// (post-hydration) so the server HTML always matches the first
// client render (zero hydration mismatches).
const initialState: State = { byLocale: {}, hidden: new Set<string>(), loading: true };

function toParsed(sections: Record<string, RawSection>): Record<string, ParsedSection> {
  const out: Record<string, ParsedSection> = {};
  for (const [slug, raw] of Object.entries(sections)) {
    if (!raw || typeof raw.title !== "string" || typeof raw.content !== "string") {
      continue;
    }
    if (!raw.title && !raw.content) continue;
    out[slug] = parseSectionContent(raw.title, raw.content);
  }
  return out;
}

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "hydrate":
      return {
        byLocale: {
          ...state.byLocale,
          [action.locale]: toParsed(action.sections),
        },
        hidden: new Set(action.hidden),
        loading: true, // fetch still in flight
      };
    case "start":
      return { ...state, loading: true };
    case "success":
      return {
        byLocale: {
          ...state.byLocale,
          [action.locale]: toParsed(action.sections),
        },
        hidden: new Set(action.hidden),
        loading: false,
      };
    case "fail":
      return { ...state, loading: false };
  }
}

export function SiteSectionsProvider({ children }: { children: ReactNode }) {
  // The provider is rendered inside LanguageProvider, but needs the
  // locale BEFORE first paint — reading localStorage directly here is
  // hydration-safe because it only happens inside effects.
  const [locale, setLocaleState] = useState<"ar" | "en">(() => "ar");
  const [state, dispatch] = useReducer(reducer, initialState);
  const [refreshTick, setRefreshTick] = useState(0);

  // Track the live locale (post-hydration) — mirrors language-provider's
  // storage events so switching language re-fetches the localized map.
  useEffect(() => {
    const readLocale = () => {
      try {
        const stored = window.localStorage.getItem("bilad-alkhair-locale");
        if (stored === "ar" || stored === "en") setLocaleState(stored);
        else setLocaleState("ar");
      } catch {
        setLocaleState("ar");
      }
    };
    readLocale();
    const onChange = () => readLocale();
    window.addEventListener("storage", onChange);
    window.addEventListener("localechange", onChange);
    return () => {
      window.removeEventListener("storage", onChange);
      window.removeEventListener("localechange", onChange);
    };
  }, []);

  const refresh = useCallback(() => setRefreshTick((n) => n + 1), []);

  useEffect(() => {
    let active = true;
    // 1) Apply cached snapshot post-hydration (repeat visits).
    const cached = readCache(locale);
    if (cached) {
      dispatch({
        type: "hydrate",
        locale,
        sections: cached.sections,
        hidden: cached.hidden,
      });
    }
    // 2) Fetch the fresh localized map + hidden list. `cache` stays
    //    at the fetch default so the browser HTTP cache honors the
    //    API's Cache-Control (public, s-maxage=60,
    //    stale-while-revalidate=120) — repeat navigations within the
    //    SWR window reuse the cached map and revalidate in the
    //    background instead of blocking on a full refetch. The
    //    provider's own localStorage snapshot (5 min) and the admin
    //    save-side invalidation keep the data current.
    dispatch({ type: "start" });
    fetch(`/api/site-sections?lang=${locale}`, {
      headers: { Accept: "application/json" },
    })
      .then(async (res) => {
        if (!active) return null;
        if (!res.ok) return null;
        const json = (await res.json().catch(() => null)) as {
          sections?: Record<string, RawSection>;
          hidden?: string[];
        } | null;
        if (!json || typeof json.sections !== "object") return null;
        return {
          sections: json.sections,
          hidden: Array.isArray(json.hidden) ? json.hidden : [],
        };
      })
      .then((snapshot) => {
        if (!active || !snapshot) {
          if (active) dispatch({ type: "fail" });
          return;
        }
        writeCache(locale, snapshot);
        dispatch({
          type: "success",
          locale,
          sections: snapshot.sections,
          hidden: snapshot.hidden,
        });
      })
      .catch(() => {
        if (active) dispatch({ type: "fail" });
      });
    return () => {
      active = false;
    };
  }, [locale, refreshTick]);

  const value = useMemo<SiteSectionsContextValue>(() => {
    const parsedMap = state.byLocale[locale];
    const hiddenSet = state.hidden;
    return {
      getSection: (slug: string) => (parsedMap ? parsedMap[slug] ?? null : null),
      isHidden: (slug: string) => hiddenSet.has(slug),
      loading: state.loading,
      refresh,
    };
  }, [state, locale, refresh]);

  return (
    <SiteSectionsContext.Provider value={value}>
      {children}
    </SiteSectionsContext.Provider>
  );
}

export function useSiteSections(): SiteSectionsContextValue {
  const ctx = useContext(SiteSectionsContext);
  if (!ctx) {
    throw new Error("useSiteSections must be used within a SiteSectionsProvider");
  }
  return ctx;
}

/**
 * Read one admin-managed section (parsed). Returns null while
 * loading or when the section is absent/hidden — callers fall
 * back to their dictionary defaults in that case.
 */
export function useSiteSection(slug: string): ParsedSection | null {
  const { getSection } = useSiteSections();
  return getSection(slug);
}

/**
 * True when the admin explicitly HIDDEN this section — the owning
 * component should render NOTHING (the whole section disappears
 * from the live site). False while loading (SSR renders normally;
 * a hidden section unmounts post-hydration once the map resolves).
 */
export function useIsSectionHidden(slug: string): boolean {
  const { isHidden } = useSiteSections();
  return isHidden(slug);
}
