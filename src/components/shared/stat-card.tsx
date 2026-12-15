"use client";

import {
  useEffect,
  useRef,
  useState,
  isValidElement,
  type ReactNode,
} from "react";
import { TrendingUp, TrendingDown, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

// ============================================================
// StatCard — the ONE unified statistics card for the entire
// project — control panel AND public site (v2, Premium)
// ------------------------------------------------------------
// Lives in components/shared/ so both the admin panel and the
// public site (media center stats band) import the exact same
// design system — one visual language everywhere.
// Before this component existed, seven pages shipped their own
// local variants (StatPill ×6, StatChip ×1) with different
// gradients, sizes and number formatting — the panel looked
// inconsistent page-to-page. Everything now funnels through this
// single design system:
//
//   • Icon medallion — solid gradient tile with ring + shadow
//     (accepts a LucideIcon component OR a ready ReactNode,
//     so migrating the old call-sites needed zero rewrites).
//   • Animated count-up — numbers roll in with eased rAF ticks
//     (650ms, cubic-out). Strings like "95%" animate their
//     numeric part; anything else renders statically. Fully
//     skipped under prefers-reduced-motion.
//   • Sheen sweep on hover (CSS .stat-card::before, RTL-safe
//     physical transform) + corner color aura + lift.
//   • Entrance stagger — add .stat-stagger on the grid wrapper
//     and children cascade in 45ms apart.
//   • tabular-nums so counting digits never jiggle the layout.
//   • Logical CSS (start/end) — RTL flips automatically.
// ============================================================

export type StatColor =
  | "brand"
  | "gold"
  | "coral"
  | "blue"
  | "purple"
  | "green";

interface StatCardProps {
  label: string;
  value: number | string;
  /** LucideIcon component (e.g. `icon={Users}`) or element (`icon={<Users/>}`). */
  icon: LucideIcon | ReactNode;
  color?: StatColor;
  trend?: { value: number; isUp: boolean };
  subtitle?: string;
  onClick?: () => void;
  /** Locale for number formatting (e.g. "ar-EG"). Default: Latin digits. */
  locale?: string;
  /** Entrance delay in ms — normally handled by .stat-stagger. */
  delay?: number;
}

const COLOR_STYLES: Record<
  StatColor,
  { card: string; medallion: string; aura: string }
> = {
  brand: {
    card: "from-white to-brand-50/70 border-brand-100/80 dark:from-[#102521] dark:to-[#0f2a24] dark:border-brand-500/15",
    medallion:
      "from-[#2D8B6E] to-[#1E6B5C] text-white ring-brand-900/10 shadow-brand-600/30",
    aura: "bg-brand-300/30",
  },
  gold: {
    card: "from-white to-gold-50/70 border-gold-200/80 dark:from-[#241f10] dark:to-[#2a2312] dark:border-gold-500/15",
    medallion:
      "from-[#E8B84B] to-[#C9962E] text-white ring-gold-900/10 shadow-gold-600/30",
    aura: "bg-gold-300/30",
  },
  coral: {
    card: "from-white to-coral-400/5 border-coral-400/20 dark:from-[#241410] dark:to-[#2a1611] dark:border-coral-500/15",
    medallion:
      "from-[#E2705A] to-[#B04A30] text-white ring-coral-900/10 shadow-coral-600/30",
    aura: "bg-coral-300/30",
  },
  blue: {
    card: "from-white to-blue-50/70 border-blue-100 dark:from-[#0f1c2a] dark:to-[#111f2e] dark:border-blue-500/15",
    medallion:
      "from-[#4A90C4] to-[#2C6E97] text-white ring-blue-900/10 shadow-blue-600/30",
    aura: "bg-blue-300/30",
  },
  purple: {
    card: "from-white to-purple-50/70 border-purple-100 dark:from-[#1b1024] dark:to-[#20122b] dark:border-purple-500/15",
    medallion:
      "from-[#8B5FA8] to-[#6B4285] text-white ring-purple-900/10 shadow-purple-600/30",
    aura: "bg-purple-300/30",
  },
  green: {
    card: "from-white to-green-50/70 border-green-100 dark:from-[#0f2314] dark:to-[#112a18] dark:border-green-500/15",
    medallion:
      "from-[#4CAF7D] to-[#2E8B5F] text-white ring-green-900/10 shadow-green-600/30",
    aura: "bg-green-300/30",
  },
};

// ---------- number formatting + count-up ----------

function formatNumber(n: number, locale: string | undefined): string {
  try {
    return new Intl.NumberFormat(locale || "en-US").format(n);
  } catch {
    return String(n);
  }
}

/** Split "95%" / "$12" / "12,450" into animatable parts (null = static). */
function parseAnimatable(
  v: number | string
): { num: number; prefix: string; suffix: string } | null {
  if (typeof v === "number") {
    return Number.isFinite(v) ? { num: v, prefix: "", suffix: "" } : null;
  }
  const m = /^([^\d]*)([\d,.\s]+)(.*)$/.exec(v.trim());
  if (!m) return null;
  const num = Number(m[2].replace(/[, ]/g, ""));
  if (!Number.isFinite(num)) return null;
  return { num, prefix: m[1], suffix: m[3] };
}

function useCountUp(
  parsed: { num: number; prefix: string; suffix: string } | null,
  locale: string | undefined
): string {
  const [display, setDisplay] = useState(() =>
    parsed
      ? parsed.prefix + formatNumber(parsed.num, locale) + parsed.suffix
      : ""
  );
  const prev = useRef(0);
  const mounted = useRef(false);

  useEffect(() => {
    if (!parsed) return;
    const final =
      parsed.prefix + formatNumber(parsed.num, locale) + parsed.suffix;

    // First client render already shows the final value (SSR-safe);
    // from mount onward we animate. Reduced motion → static.
    if (
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ) {
      setDisplay(final);
      prev.current = parsed.num;
      return;
    }

    const from = mounted.current ? prev.current : 0;
    prev.current = parsed.num;
    mounted.current = true;
    if (from === parsed.num) {
      setDisplay(final);
      return;
    }

    const duration = 650;
    const start = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      const current = from + (parsed.num - from) * eased;
      setDisplay(
        parsed.prefix +
          formatNumber(Math.round(current), locale) +
          parsed.suffix
      );
      if (p < 1) raf = requestAnimationFrame(step);
      else setDisplay(final);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parsed?.num, locale]);

  return display;
}

// ---------- icon normalization ----------

/**
 * Renders either a component TYPE (LucideIcon — which lucide-react
 * exports as forwardRef OBJECTS, not functions, so `typeof` can not
 * be trusted) or a ready element (the old StatPill/StatChip
 * call-sites pass `<Icon/>` JSX). isValidElement is the only check
 * that reliably separates "element" from "component type".
 */
function StatIcon({ icon }: { icon: LucideIcon | ReactNode }) {
  if (isValidElement(icon)) {
    // Ready element — normalize whatever svg size the caller passed.
    return (
      <span className="flex items-center justify-center [&_svg]:h-[18px] [&_svg]:w-[18px]">
        {icon}
      </span>
    );
  }
  const Icon = icon as LucideIcon;
  return <Icon className="h-[18px] w-[18px]" strokeWidth={2.25} />;
}

// ---------- the card ----------

export function StatCard({
  label,
  value,
  icon,
  color = "brand",
  trend,
  subtitle,
  onClick,
  locale,
  delay,
}: StatCardProps) {
  const styles = COLOR_STYLES[color];
  const parsed = parseAnimatable(value);
  const display = useCountUp(parsed, locale);

  return (
    <div
      onClick={onClick}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      aria-label={`${label}: ${typeof value === "number" ? formatNumber(value, locale) : value}`}
      style={delay ? { animationDelay: `${delay}ms` } : undefined}
      className={cn(
        "stat-card stat-card-in group relative overflow-hidden rounded-2xl p-4 border shadow-sm",
        "bg-gradient-to-br transition-all duration-300 select-none",
        styles.card,
        onClick &&
          "cursor-pointer hover:shadow-lg hover:-translate-y-0.5 active:translate-y-0 focus-visible:ring-2 focus-visible:ring-brand-300 focus-visible:outline-none"
      )}
    >
      {/* Corner color aura (soft, blurred) */}
      <div
        aria-hidden="true"
        className={cn(
          "absolute -top-10 -end-10 w-28 h-28 rounded-full blur-2xl opacity-50 pointer-events-none",
          "transition-opacity duration-300 group-hover:opacity-80",
          styles.aura
        )}
      />

      {/* Top row: icon medallion + optional trend chip */}
      <div className="relative flex items-start justify-between gap-2">
        <div
          className={cn(
            "w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0",
            "bg-gradient-to-br ring-1 shadow-md transition-transform duration-300",
            "group-hover:scale-105",
            styles.medallion
          )}
        >
          <StatIcon icon={icon} />
        </div>
        {trend && (
          <div
            className={cn(
              "flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded-md",
              trend.isUp
                ? "text-green-600 bg-green-50 dark:text-green-300 dark:bg-green-400/15"
                : "text-coral-500 bg-coral-400/10 dark:text-coral-300 dark:bg-coral-400/15"
            )}
          >
            {trend.isUp ? (
              <TrendingUp className="h-2.5 w-2.5" />
            ) : (
              <TrendingDown className="h-2.5 w-2.5" />
            )}
            {Math.abs(trend.value)}%
          </div>
        )}
      </div>

      {/* Value — tabular digits so the count-up never jiggles */}
      <div className="relative mt-3 text-xl font-extrabold text-ink dark:text-white leading-none tracking-tight tabular-nums truncate">
        {display || value}
      </div>

      {/* Label */}
      <div className="relative text-[11px] text-ink-soft dark:text-ink-soft/90 font-semibold truncate mt-1.5">
        {label}
      </div>

      {/* Subtitle */}
      {subtitle && (
        <div className="relative text-[10px] text-ink-soft/70 dark:text-ink-soft/60 truncate mt-0.5">
          {subtitle}
        </div>
      )}
    </div>
  );
}

/**
 * StatsGrid — the canonical responsive wrapper for StatCard rows.
 * Children get the .stat-stagger cascade (45ms entrance offsets).
 * `cols` mirrors the layouts previously used per page so no grid
 * regresses: 3 → 2/3, 4 → 2/2/4, 5 → 2/3/5.
 */
export function StatsGrid({
  children,
  className,
  cols = 4,
}: {
  children: ReactNode;
  className?: string;
  cols?: 3 | 4 | 5;
}) {
  return (
    <div
      className={cn(
        "stat-stagger grid grid-cols-2 gap-3",
        cols === 3 && "md:grid-cols-3",
        cols === 4 && "md:grid-cols-2 xl:grid-cols-4",
        cols === 5 && "md:grid-cols-3 xl:grid-cols-5",
        className
      )}
    >
      {children}
    </div>
  );
}
