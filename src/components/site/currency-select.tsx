"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";
import {
  CURRENCIES,
  getCurrency,
  currencyRegion,
  currenciesSorted,
  currencySearch,
  CURRENCY_REGION_ORDER,
  REGION_LABELS,
  type CurrencyInfo,
  type RegionKey,
} from "@/lib/currencies";
import { cn } from "@/lib/utils";
import { PickerPopup } from "./picker-popup";

// ============================================================
// CurrencySelect — premium currency picker for the donation
// proof form (v4 — desktop-first Premium redesign)
// ------------------------------------------------------------
// A custom (non-native) listbox: native <select> can't render
// flags beautifully cross-browser.
//
// v4 (desktop premium, user round 6):
//  - TRIGGER: compact "flag + ISO code" segment (unchanged core),
//    slightly bolder typography on desktop.
//  - POPUP rebuilt as a REGION-GROUPED GRID of code tiles:
//      • Search header with live filter + clear button.
//      • Codes are grouped under small-caps region headers
//        ("السودان" / "أفريقيا" / "الخليج" / "المشرق" /
//        "عملات دولية") — 33 codes scan like a keyboard.
//      • Each tile = flag + ISO code + selected check badge,
//        rendered in a 2-column grid (compact, professional,
//        premium hover-lift + gradient selected state).
//      • Searching flattens the grid (headers hidden) so the
//        active-option highlight follows one visual grammar.
//  - Full keyboard support (arrows/Enter/Esc/Home/End) + ARIA
//    combobox semantics, RTL aware, click-outside + Esc close.
//    The open popup eats the FIRST Escape so an enclosing dialog
//    doesn't close at the same time.
// ============================================================

interface CurrencySelectProps {
  /** Selected ISO code ("" = none yet). */
  value: string;
  onChange: (code: string) => void;
  /** Placeholder label (localized by the caller). */
  placeholder: string;
  /** Aria label. */
  ariaLabel?: string;
  /** Disable interaction while submitting. */
  disabled?: boolean;
  /** id for the combobox trigger (form labeling). */
  id?: string;
  /**
   * "standalone" (default) = self-contained bordered trigger.
   * "attached" = borderless segment inside a joined input group
   * (the parent group supplies the border + focus ring).
   */
  variant?: "standalone" | "attached";
  /** Search input placeholder (localized by the caller). */
  searchPlaceholder?: string;
  /** Active site locale — drives the alphabetical order (v5). */
  locale?: "ar" | "en";
}

/** One flat, region-ordered entry per visible currency. */
interface FlatEntry {
  currency: CurrencyInfo;
  region: RegionKey;
}

export function CurrencySelect({
  value,
  onChange,
  placeholder,
  ariaLabel,
  disabled = false,
  id,
  variant = "standalone",
  searchPlaceholder,
  locale = "ar",
}: CurrencySelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const selected = useMemo(() => getCurrency(value), [value]);

  // The flat visible list drives ALL keyboard indexing. When the
  // search box is empty the list is one contiguous block per
  // region (headers are purely visual chunk-marks over this same
  // order) with each block alphabetized by the ACTIVE locale;
  // while searching it is the flat, locale-alphabetized result.
  const visible: FlatEntry[] = useMemo(() => {
    const source = query.trim()
      ? currencySearch(query, locale)
      : currenciesSorted(locale);
    return source.map((currency) => ({
      currency,
      region: currencyRegion(currency.code),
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

  // Focus the search box when the popup opens; keep the
  // highlighted option in view while navigating.
  useEffect(() => {
    if (open) searchRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open || !listRef.current) return;
    const el = listRef.current.querySelector<HTMLElement>(
      `[data-idx="${activeIndex}"]`
    );
    el?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, open]);

  /** Choose a currency — propagates + closes. */
  const choose = (c: CurrencyInfo) => {
    onChange(c.code);
    close();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    switch (e.key) {
      case "Enter":
      case " ":
      case "ArrowDown":
      case "ArrowUp":
        e.preventDefault();
        if (!open) {
          setOpen(true);
          setActiveIndex(
            Math.max(
              0,
              visible.findIndex((f) => f.currency.code === value)
            )
          );
        } else if (e.key === "ArrowDown") {
          setActiveIndex((i) => Math.min(visible.length - 1, i + 1));
        } else if (e.key === "ArrowUp") {
          setActiveIndex((i) => Math.max(0, i - 1));
        } else if (visible[activeIndex]) {
          choose(visible[activeIndex].currency);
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

  // Group the visible flat list into region chunks for rendering.
  // Each group carries its START INDEX in the flat list so the
  // keyboard activeIndex maps 1:1 to the rendered data-idx (the
  // DOM order matches the flat order exactly — headers are pure
  // visual separators).
  const groups = useMemo(() => {
    if (searching) return null;
    const out: { region: RegionKey; start: number; items: FlatEntry[] }[] = [];
    let cursor = 0;
    for (const region of CURRENCY_REGION_ORDER) {
      const start = cursor;
      const items: FlatEntry[] = [];
      while (cursor < visible.length && visible[cursor].region === region) {
        items.push(visible[cursor]);
        cursor++;
      }
      if (items.length) out.push({ region, start, items });
    }
    // Any leftover entries (unknown regions) go into a final group.
    if (cursor < visible.length) {
      out.push({
        region: "international",
        start: cursor,
        items: visible.slice(cursor),
      });
    }
    return out;
  }, [visible, searching]);

  /** Renders ONE currency tile (grid cell). */
  const renderTile = (entry: FlatEntry, flatIdx: number) => {
    const c = entry.currency;
    const isSelected = c.code === value;
    const isActive = flatIdx === activeIndex;
    return (
      <button
        key={c.code}
        type="button"
        data-idx={flatIdx}
        role="option"
        aria-selected={isSelected}
        onMouseEnter={() => setActiveIndex(flatIdx)}
        onClick={() => choose(c)}
        className={cn(
          "group relative flex items-center gap-2.5 rounded-xl px-3 py-2.5",
          "border transition-all duration-150 cursor-pointer text-start",
          "min-w-0 outline-none",
          isSelected
            ? cn(
                "border-brand-400 bg-gradient-to-br from-brand-50 to-brand-100/70",
                "shadow-[0_2px_10px_-4px_rgba(30,107,92,0.35)]"
              )
            : isActive
              ? "border-brand-300 bg-brand-50/70 shadow-sm"
              : "border-brand-100/80 bg-white hover:border-brand-300 hover:bg-brand-50/50 hover:-translate-y-px hover:shadow-sm"
        )}
      >
        <span aria-hidden className="text-lg leading-none w-6 text-center flex-shrink-0">
          {c.flag}
        </span>
        <span
          className={cn(
            "text-sm font-extrabold tracking-wide tabular-nums flex-1 min-w-0",
            isSelected ? "text-brand-800" : "text-ink"
          )}
          dir="ltr"
        >
          {c.code}
        </span>
        {isSelected && (
          <span
            className={cn(
              "w-4 h-4 rounded-full flex items-center justify-center flex-shrink-0",
              "bg-gradient-to-br from-brand-500 to-brand-700 text-white",
              "shadow-[0_1px_4px_rgba(30,107,92,0.4)]"
            )}
          >
            <Check className="h-2.5 w-2.5" strokeWidth={3.5} />
          </span>
        )}
      </button>
    );
  };

  return (
    <div ref={rootRef} className="relative" dir="ltr">
      {/* Trigger — compact flag + ISO code ONLY */}
      <button
        ref={triggerRef}
        type="button"
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={ariaLabel || placeholder}
        aria-controls={id ? `${id}-listbox` : undefined}
        disabled={disabled}
        onClick={() => {
          if (disabled) return;
          const next = !open;
          setOpen(next);
          if (next) {
            setActiveIndex(
              Math.max(
                0,
                visible.findIndex((f) => f.currency.code === value)
              )
            );
          }
        }}
        onKeyDown={handleKeyDown}
        className={cn(
          "w-full flex items-center gap-1.5 text-sm font-bold text-ink",
          "transition-all outline-none",
          attached
            ? cn(
                "h-full rounded-none bg-transparent",
                "hover:bg-brand-50/70 active:bg-brand-50",
                "disabled:opacity-60 disabled:cursor-not-allowed"
              )
            : cn(
                "h-[42px] rounded-xl border-2 bg-cream",
                "focus:border-brand-500 focus:ring-2 focus:ring-brand-200",
                open
                  ? "border-brand-500"
                  : "border-brand-100 hover:border-brand-300"
              ),
          disabled && "opacity-60 cursor-not-allowed"
        )}
        title={selected ? selected.code : placeholder}
      >
        {selected ? (
          <span
            className={cn(
              "flex items-center gap-1.5 min-w-0 flex-1",
              attached ? "justify-center px-1" : "px-3"
            )}
          >
            <span aria-hidden className="text-base leading-none">
              {selected.flag}
            </span>
            <span
              className={cn(
                "font-extrabold text-ink tracking-wide tabular-nums",
                attached ? "text-[13px] sm:text-sm" : "text-sm"
              )}
            >
              {selected.code}
            </span>
          </span>
        ) : (
          <span
            className={cn(
              "flex items-center gap-1.5 min-w-0 flex-1 text-ink-soft/80 font-semibold truncate",
              attached ? "justify-center px-1 text-xs" : "px-3"
            )}
          >
            {attached ? (
              <span aria-hidden className="text-base leading-none">
                🪙
              </span>
            ) : null}
            <span className="truncate">{attached ? "···" : placeholder}</span>
          </span>
        )}
        <ChevronDown
          className={cn(
            "flex-shrink-0 text-ink-soft transition-transform duration-200",
            attached ? "h-3.5 w-3.5 me-2" : "h-4 w-4 me-3",
            open && "rotate-180"
          )}
        />
      </button>

      {/* Popup — region-grouped grid of ISO code tiles (Premium).
          PORTAL-anchored: the joined input group clips overflow
          (rounded corners), which previously cut the dropdown to
          the group's height — the portal escapes that clipping and
          tracks the trigger on dialog scroll. */}
      {open && (
        <PickerPopup
          anchorRef={triggerRef}
          onClose={close}
          align="end"
          widthClass="w-[calc(100vw-2.5rem)] sm:w-72 lg:w-[320px]"
          className={cn(
            "rounded-2xl border-2 border-brand-100 bg-white overflow-hidden",
            "shadow-[0_12px_40px_-12px_rgba(21,32,28,0.25)]",
            "animate-in fade-in-0 zoom-in-95 duration-150"
          )}
        >
          {/* Search box — matches code + localized names */}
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
              placeholder={searchPlaceholder || placeholder}
              aria-label={searchPlaceholder || placeholder}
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

          {/* Grouped tiles / flat search results */}
          <div
            ref={listRef}
            id={id ? `${id}-listbox` : undefined}
            role="listbox"
            aria-label={ariaLabel || placeholder}
            className="max-h-[300px] lg:max-h-[340px] overflow-y-auto p-2"
          >
            {groups
              ? groups.map((g) => (
                  <div key={g.region} className="mb-1.5 last:mb-0">
                    {/* Region header — small-caps with hairline */}
                    <div className="flex items-center gap-2 px-1.5 pb-1 pt-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-brand-700">
                        {REGION_LABELS[g.region].en}
                      </span>
                      <span className="text-[10px] text-ink-soft/70">
                        {REGION_LABELS[g.region].ar}
                      </span>
                      <span className="flex-1 h-px bg-brand-100/70" />
                      <span className="text-[10px] font-bold text-ink-soft/60 tabular-nums">
                        {g.items.length}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {g.items.map((entry, i) =>
                        renderTile(entry, g.start + i)
                      )}
                    </div>
                  </div>
                ))
              : visible.map((entry, i) => renderTile(entry, i))}
            {visible.length === 0 && (
              <div className="px-3 py-6 text-center">
                <span aria-hidden className="text-lg">🔍</span>
                <p className="text-xs text-ink-soft mt-1">
                  {searchPlaceholder || placeholder}
                </p>
              </div>
            )}
          </div>

          {/* Footer hint — live count */}
          <div className="px-3 py-2 border-t border-brand-100/70 bg-cream/60 flex items-center justify-between">
            <span className="text-[10px] text-ink-soft/80 font-semibold tabular-nums">
              {searching
                ? `${visible.length} / ${CURRENCIES.length}`
                : `${CURRENCIES.length} ISO 4217`}
            </span>
            <span className="text-[9px] text-ink-soft/50">
              ↑ ↓ + Enter
            </span>
          </div>
        </PickerPopup>
      )}
    </div>
  );
}
