"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search, X } from "lucide-react";
import {
  PHONE_COUNTRIES,
  phoneCountryName,
  phoneRegion,
  phoneCountriesSorted,
  phoneCountrySearch,
  PHONE_REGION_ORDER,
  PHONE_REGION_LABELS,
  type PhoneCountry,
  type PhoneRegionKey,
} from "@/lib/phone-countries";
import { cn } from "@/lib/utils";
import { PickerPopup } from "./picker-popup";

// ============================================================
// PhoneCountrySelect — premium country dial-code prefix for the
// donation-proof phone field (v3 — desktop-first Premium redesign)
// ------------------------------------------------------------
// Renders as an attached prefix control (flag + dial code, e.g.
// "🇸🇩 +249") that opens a REGION-GROUPED, searchable list of
// every supported country. The parent form composes the final
// international number as dial + national digits.
//
// IDENTITY CONTRACT (v5 — US/CA dial-collision fix): the
// component's VALUE is the ISO 3166-1 alpha-2 code ("SD", "US",
// "CA"…), NOT the dial code. Dial codes are NOT unique — the
// NANP block (+1) covers both the United States and Canada, +7
// covers Russia/Kazakhstan — so keying selection on the dial
// made "pick USA" re-render as Canada (first +1 entry). The ISO
// code is unique: the trigger, the highlighted row and the
// parent's stored selection now all agree, and the dial code is
// derived ONLY at submit time (see donate-page).
//
// v3 (desktop premium, user round 6):
//  - POPUP rebuilt with region-grouped sections ("السودان",
//    "أفريقيا", "الخليج", "المشرق", "أوروبا", "آسيا",
//    "الأمريكتين") — 79 countries scan in clearly delimited
//    blocks instead of one endless list.
//  - Each row is a premium chip: flag in a rounded tile +
//    localized name + dial code in a pill. On ≥sm screens the
//    rows render in a 2-COLUMN GRID (compact, professional);
//    single column on the smallest screens.
//  - Search header with live filter + clear button; searching
//    flattens the list (headers hidden).
//  - Full keyboard support (arrows/Enter/Esc/Home/End); ARIA
//    combobox semantics, RTL aware, click-outside + Esc close
//    (the open popup eats the FIRST Escape so an enclosing
//    dialog doesn't close at the same time).
// ============================================================

interface PhoneCountrySelectProps {
  /** Selected ISO 3166-1 alpha-2 code (e.g. "SD", "US"). */
  value: string;
  onChange: (iso: string) => void;
  /** Active site locale. */
  locale: "ar" | "en";
  /** Aria label. */
  ariaLabel: string;
  /** Search input placeholder (localized by the caller). */
  searchPlaceholder: string;
  /** Disable interaction while submitting. */
  disabled?: boolean;
  /** id for the combobox trigger (form labeling + aria-controls). */
  id?: string;
  /**
   * "standalone" (default) = self-contained bordered trigger.
   * "attached" = borderless segment inside a joined input group
   * (the parent group supplies the border + focus ring).
   */
  variant?: "standalone" | "attached";
}

/** One flat, region-ordered entry per visible country. */
interface FlatEntry {
  country: PhoneCountry;
  region: PhoneRegionKey;
}

export function PhoneCountrySelect({
  value,
  onChange,
  locale,
  ariaLabel,
  searchPlaceholder,
  disabled = false,
  id,
  variant = "standalone",
}: PhoneCountrySelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  // Selection identity = ISO code (unique). See the header note —
  // a dial-code lookup here is what made "USA" display as Canada.
  const selected = useMemo(
    () => PHONE_COUNTRIES.find((c) => c.iso === value) ?? null,
    [value]
  );

  // The flat visible list drives ALL keyboard indexing (region
  // group headers are purely visual chunk-marks over this order).
  // ORDERING (v4, user round 9): no query → one contiguous block
  // per region (phoneCountriesSorted) with each block alphabetized
  // by the ACTIVE locale; a query → flat results alphabetized the
  // same way. The old array order leaked a bogus giant "Europe"
  // group — this is the factual, locale-correct ordering.
  const visible: FlatEntry[] = useMemo(() => {
    const source = query.trim()
      ? phoneCountrySearch(query, locale)
      : phoneCountriesSorted(locale);
    return source.map((country) => ({
      country,
      region: phoneRegion(country.iso),
    }));
  }, [query, locale]);

  /** Close + reset the search filter (event-handler scope). */
  const close = () => {
    setOpen(false);
    setQuery("");
  };

  // Close on outside click / Escape
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      // Clicks inside the PORTAL popup (rendered on document.body,
      // outside rootRef's tree) must NOT close the picker.
      const inPortal =
        target instanceof Element && target.closest("[data-picker-portal]");
      if (!inPortal && rootRef.current && !rootRef.current.contains(target)) {
        close();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // The open popup eats the FIRST Escape (stopPropagation so
        // an enclosing dialog doesn't close at the same time).
        e.stopPropagation();
        close();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Focus the search box when opening (DOM sync only — no state
  // writes here; `close()` owns the query reset).
  useEffect(() => {
    if (open) searchRef.current?.focus();
  }, [open]);

  // Keep the highlighted option in view
  useEffect(() => {
    if (!open || !listRef.current) return;
    const el = listRef.current.querySelector<HTMLElement>(
      `[data-idx="${activeIndex}"]`
    );
    el?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, open]);

  const choose = (c: PhoneCountry) => {
    onChange(c.iso);
    close();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    switch (e.key) {
      case "Enter":
      case "ArrowDown":
      case "ArrowUp":
        e.preventDefault();
        if (!open) {
          setOpen(true);
          setActiveIndex(
            Math.max(
              0,
              visible.findIndex((f) => f.country.iso === value)
            )
          );
        } else if (e.key === "ArrowDown") {
          setActiveIndex((i) => Math.min(visible.length - 1, i + 1));
        } else if (e.key === "ArrowUp") {
          setActiveIndex((i) => Math.max(0, i - 1));
        } else if (visible[activeIndex]) {
          choose(visible[activeIndex].country);
        }
        break;
      case "Home":
        if (open) {
          e.preventDefault();
          setActiveIndex(0);
        }
        break;
      case "End":
        if (open) {
          e.preventDefault();
          setActiveIndex(visible.length - 1);
        }
        break;
      case "Escape":
        close();
        break;
    }
  };

  const attached = variant === "attached";
  const searching = query.trim().length > 0;

  // Group the visible flat list into region chunks, carrying each
  // group's START INDEX so keyboard activeIndex maps 1:1 to the
  // rendered data-idx.
  const groups = useMemo(() => {
    if (searching) return null;
    const out: {
      region: PhoneRegionKey;
      start: number;
      items: FlatEntry[];
    }[] = [];
    let cursor = 0;
    for (const region of PHONE_REGION_ORDER) {
      const start = cursor;
      const items: FlatEntry[] = [];
      while (cursor < visible.length && visible[cursor].region === region) {
        items.push(visible[cursor]);
        cursor++;
      }
      if (items.length) out.push({ region, start, items });
    }
    if (cursor < visible.length) {
      out.push({ region: "europe", start: cursor, items: visible.slice(cursor) });
    }
    return out;
  }, [visible, searching]);

  /** Renders ONE country row (grid cell). */
  const renderRow = (entry: FlatEntry, flatIdx: number) => {
    const c = entry.country;
    // Selection compares the UNIQUE ISO code — with shared dial
    // codes (US/CA = +1) exactly ONE row may show as selected.
    const isSelected = c.iso === value;
    const isActive = flatIdx === activeIndex;
    return (
      <button
        key={`${c.iso}-${c.dial}`}
        type="button"
        data-idx={flatIdx}
        role="option"
        aria-selected={isSelected}
        onMouseEnter={() => setActiveIndex(flatIdx)}
        onClick={() => choose(c)}
        className={cn(
          "flex items-center gap-2 rounded-xl px-2.5 py-2",
          "border transition-all duration-150 cursor-pointer text-start",
          "min-w-0 outline-none",
          isSelected
            ? cn(
                "border-brand-400 bg-gradient-to-br from-brand-50 to-brand-100/70",
                "shadow-[0_2px_10px_-4px_rgba(30,107,92,0.35)]"
              )
            : isActive
              ? "border-brand-300 bg-brand-50/70 shadow-sm"
              : "border-transparent hover:border-brand-200 hover:bg-brand-50/50"
        )}
      >
        {/* Flag tile */}
        <span
          aria-hidden
          className={cn(
            "w-8 h-7 rounded-lg flex items-center justify-center flex-shrink-0",
            "bg-cream border border-brand-100/70 text-base leading-none"
          )}
        >
          {c.flag}
        </span>
        {/* Name + ISO */}
        <span className="flex-1 min-w-0">
          <span className="block text-xs font-bold text-ink truncate leading-tight">
            {phoneCountryName(c, locale)}
          </span>
          <span className="block text-[9px] text-ink-soft/80 font-semibold tracking-wide">
            {c.iso}
          </span>
        </span>
        {/* Dial pill */}
        <span
          className={cn(
            "text-xs font-extrabold tabular-nums flex-shrink-0 rounded-lg px-1.5 py-0.5",
            isSelected
              ? "bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-[0_1px_4px_rgba(30,107,92,0.35)]"
              : "bg-cream text-brand-800 border border-brand-100"
          )}
          dir="ltr"
        >
          {c.dial}
        </span>
      </button>
    );
  };

  return (
    <div ref={rootRef} className="relative h-full" dir="ltr">
      {/* Trigger — flag + dial code (compact) */}
      <button
        ref={triggerRef}
        type="button"
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={ariaLabel}
        aria-controls={id ? `${id}-listbox` : "phone-country-listbox"}
        disabled={disabled}
        onClick={() => {
          if (disabled) return;
          const next = !open;
          setOpen(next);
          if (next) {
            setActiveIndex(
              Math.max(
                0,
                visible.findIndex((f) => f.country.iso === value)
              )
            );
          }
        }}
        onKeyDown={handleKeyDown}
        className={cn(
          "w-full flex items-center gap-1.5 text-sm font-bold text-ink transition-all outline-none",
          attached
            ? cn(
                "h-full rounded-none bg-transparent",
                "hover:bg-brand-50/70 active:bg-brand-50"
              )
            : cn(
                "h-[42px] rounded-xl border-2 bg-cream",
                "focus:border-brand-500 focus:ring-2 focus:ring-brand-200",
                open ? "border-brand-500" : "border-brand-100 hover:border-brand-300"
              ),
          disabled && "opacity-60 cursor-not-allowed"
        )}
        title={
          selected
            ? `${phoneCountryName(selected, locale)} (${selected.dial})`
            : ariaLabel
        }
      >
        {selected ? (
          <span
            className={cn(
              "flex items-center gap-1.5 min-w-0 flex-1",
              attached ? "justify-center px-1" : "px-2.5"
            )}
          >
            <span aria-hidden className="text-base leading-none">
              {selected.flag}
            </span>
            <span
              className={cn(
                "font-extrabold text-ink tabular-nums whitespace-nowrap",
                attached ? "text-[13px] sm:text-sm" : "text-sm"
              )}
            >
              {selected.dial}
            </span>
          </span>
        ) : (
          <span
            className={cn(
              "flex items-center flex-1 text-ink-soft/80 font-semibold",
              attached ? "justify-center px-1 text-xs" : "px-2.5"
            )}
          >
            …
          </span>
        )}
        <ChevronDown
          className={cn(
            "flex-shrink-0 text-ink-soft transition-transform duration-200",
            attached ? "h-3.5 w-3.5 me-1.5" : "h-3.5 w-3.5 me-2",
            open && "rotate-180"
          )}
        />
      </button>

      {/* Popup — region-grouped country grid (Premium).
          PORTAL-anchored (escapes the joined group's overflow clip
          and follows the trigger on dialog scroll — see picker-popup). */}
      {open && (
        <PickerPopup
          anchorRef={triggerRef}
          onClose={close}
          align="start"
          widthClass="w-[calc(100vw-2.5rem)] sm:w-[340px] lg:w-[380px]"
          className={cn(
            "rounded-2xl border-2 border-brand-100 bg-white overflow-hidden",
            "shadow-[0_12px_40px_-12px_rgba(21,32,28,0.25)]",
            "animate-in fade-in-0 zoom-in-95 duration-150"
          )}
        >
          {/* Search box */}
          <div className="relative p-2.5 border-b border-brand-100/70 bg-gradient-to-b from-brand-50/50 to-white">
            <Search className="absolute top-1/2 -translate-y-1/2 left-5 h-3.5 w-3.5 text-ink-soft/60 pointer-events-none" />
            <input
              ref={searchRef}
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveIndex(0);
              }}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              className="w-full h-10 rounded-xl bg-cream border border-brand-100 text-sm text-ink placeholder:text-ink-soft/60 focus:outline-none focus:ring-2 focus:ring-brand-200 focus:border-brand-300 transition ps-10 pe-8"
              maxLength={40}
              autoComplete="off"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setActiveIndex(0);
                  searchRef.current?.focus();
                }}
                aria-label="clear"
                className="absolute top-1/2 -translate-y-1/2 right-5 w-5 h-5 rounded-full flex items-center justify-center text-ink-soft/70 hover:text-ink hover:bg-brand-100/60 transition"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          {/* Grouped rows / flat search results */}
          <div
            ref={listRef}
            id={id ? `${id}-listbox` : "phone-country-listbox"}
            role="listbox"
            aria-label={ariaLabel}
            className="max-h-[320px] lg:max-h-[380px] overflow-y-auto p-2"
          >
            {groups ? (
              groups.map((g) => (
                <div key={g.region} className="mb-1.5 last:mb-0">
                  {/* Region header — small-caps with hairline */}
                  <div className="flex items-center gap-2 px-1.5 pb-1 pt-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-brand-700">
                      {PHONE_REGION_LABELS[g.region].en}
                    </span>
                    <span className="text-[10px] text-ink-soft/70">
                      {PHONE_REGION_LABELS[g.region].ar}
                    </span>
                    <span className="flex-1 h-px bg-brand-100/70" />
                    <span className="text-[10px] font-bold text-ink-soft/60 tabular-nums">
                      {g.items.length}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                    {g.items.map((entry, i) => renderRow(entry, g.start + i))}
                  </div>
                </div>
              ))
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                {visible.map((entry, i) => renderRow(entry, i))}
              </div>
            )}
            {visible.length === 0 && (
              <div className="px-3 py-6 text-center">
                <span aria-hidden className="text-lg">🔍</span>
                <p className="text-xs text-ink-soft mt-1">{searchPlaceholder}</p>
              </div>
            )}
          </div>

          {/* Footer hint — live count */}
          <div className="px-3 py-2 border-t border-brand-100/70 bg-cream/60 flex items-center justify-between">
            <span className="text-[10px] text-ink-soft/80 font-semibold tabular-nums">
              {searching
                ? `${visible.length} / ${PHONE_COUNTRIES.length}`
                : `${PHONE_COUNTRIES.length} countries`}
            </span>
            <span className="text-[9px] text-ink-soft/50">↑ ↓ + Enter</span>
          </div>
        </PickerPopup>
      )}
    </div>
  );
}
