import { cn } from "@/lib/utils";

// ============================================================
// Premium Skeleton Loaders — v2
// ------------------------------------------------------------
// Built on the upgraded `.skeleton-box` (globals.css):
//   • Diagonal highlight sweep at 1.2s — reads as "loading" at a
//     glance and animates 25% faster than the old flat shimmer.
//   • Faint inset edge so blocks hold their shape on white cards.
//   • `.skeleton-stagger` groups: children enter one-by-one
//     (40ms apart) with a gentle rise — lists never pop in as
//     one solid block.
//   • `prefers-reduced-motion` disables all movement (CSS side).
//
// Every exported component mirrors the exact layout of its live
// counterpart (stat card, table row, media card, list row, proof
// card) so the loading→content swap is pixel-calm — no layout
// shift, no jarring reflow.
// ============================================================

/**
 * Base skeleton block with shimmer animation.
 * Drop-in for any placeholder rectangle.
 */
export function Skeleton({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      className={cn("skeleton-box rounded-md", className)}
      {...props}
    />
  );
}

/**
 * Stat card skeleton — mirrors the unified Premium StatCard v2:
 * icon medallion at the start, big tabular value, label, subtitle.
 * Same padding (p-4), radius (rounded-2xl) and block heights so
 * the loading→content swap causes zero layout shift.
 */
export function SkeletonCard() {
  return (
    <div className="bg-white rounded-2xl p-4 border border-brand-50 shadow-sm space-y-3">
      <div className="flex items-start justify-between">
        <Skeleton className="h-10 w-10 rounded-xl" />
      </div>
      <Skeleton className="h-5 w-20" />
      <Skeleton className="h-3 w-24" />
      <Skeleton className="h-2.5 w-16" />
    </div>
  );
}

/**
 * Row of stat-card skeletons with the stagger entrance.
 * `count` defaults to 9 (the dashboard's 3×3 card grid).
 */
export function SkeletonStatRow({ count = 9 }: { count?: number }) {
  return (
    <div className="skeleton-stagger grid grid-cols-2 md:grid-cols-3 gap-3">
      {Array.from({ length: count }).map((_, i) => (
        <SkeletonCard key={i} />
      ))}
    </div>
  );
}

/**
 * Table skeleton — header row + N body rows.
 * Each row has the same number of columns; the first column is
 * wider (typical label/avatar column) to match live tables.
 */
export function SkeletonTable({
  rows = 5,
  cols = 4,
}: {
  rows?: number;
  cols?: number;
}) {
  return (
    <div className="bg-white rounded-2xl border border-brand-50 overflow-hidden shadow-sm">
      {/* Header */}
      <div
        className="border-b border-brand-50 p-3 grid gap-3"
        style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
      >
        {Array.from({ length: cols }).map((_, i) => (
          <Skeleton key={`h-${i}`} className="h-3" />
        ))}
      </div>
      {/* Body — staggered entrance row-by-row */}
      <div className="skeleton-stagger">
        {Array.from({ length: rows }).map((_, r) => (
          <div
            key={`r-${r}`}
            className="border-b border-brand-50 last:border-0 p-3 grid gap-3 items-center"
            style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: cols }).map((_, c) => (
              <Skeleton
                key={`c-${r}-${c}`}
                className={c === 0 ? "h-4 w-3/4" : "h-4"}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Grid skeleton — N media card placeholders (4:3 thumbnail + title
 * lines). Used for media gallery / blog list loading states.
 */
export function SkeletonGrid({ count = 6 }: { count?: number }) {
  return (
    <div className="skeleton-stagger grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="bg-white rounded-2xl border border-brand-50 overflow-hidden shadow-sm"
        >
          <Skeleton className="aspect-[4/3] w-full rounded-none" />
          <div className="p-3 space-y-2">
            <Skeleton className="h-3 w-3/4" />
            <Skeleton className="h-2 w-1/2" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * List skeleton — N avatar + 2-line text rows + trailing chip.
 * Used for activity log, notifications, newsletter, contact lists.
 */
export function SkeletonList({ count = 4 }: { count?: number }) {
  return (
    <div className="skeleton-stagger space-y-2">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="bg-white rounded-xl border border-brand-50 p-3 flex items-center gap-3 shadow-sm"
        >
          <Skeleton className="h-10 w-10 rounded-full flex-shrink-0" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3 w-1/3" />
            <Skeleton className="h-2 w-1/2" />
          </div>
          <Skeleton className="h-6 w-16 rounded-full flex-shrink-0" />
        </div>
      ))}
    </div>
  );
}

/**
 * Donation-proof card skeleton — mirrors the /admin/proofs compact
 * card (v2): 76px receipt thumbnail on the side, donor rows, method
 * + status chips, tight action row. Gives the premium proofs page a
 * calm loading state that matches the loaded layout 1:1.
 */
export function SkeletonProofCards({ count = 4 }: { count?: number }) {
  return (
    <div className="skeleton-stagger grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="bg-white rounded-xl border border-brand-50 overflow-hidden shadow-sm flex"
        >
          {/* Receipt thumbnail */}
          <Skeleton className="w-[76px] h-auto min-h-[116px] rounded-none flex-shrink-0" />
          {/* Body */}
          <div className="flex-1 p-3 space-y-2.5">
            <div className="flex items-center gap-2">
              <Skeleton className="h-8 w-8 rounded-full flex-shrink-0" />
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-3 w-2/3" />
                <Skeleton className="h-2 w-1/2" />
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <Skeleton className="h-4 w-16 rounded-md" />
              <Skeleton className="h-4 w-12 rounded-md" />
            </div>
            <div className="flex items-center justify-between">
              <Skeleton className="h-2 w-20" />
              <Skeleton className="h-7 w-28 rounded-lg" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Detail-panel skeleton — for modal/detail views: hero image strip,
 * labeled rows, and an action row. Used while a single record
 * loads (e.g. opening a proof).
 */
export function SkeletonDetail() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-40 w-full rounded-xl" />
      <div className="space-y-3">
        <Skeleton className="h-3.5 w-1/3" />
        <Skeleton className="h-3 w-2/3" />
        <Skeleton className="h-3 w-1/2" />
        <Skeleton className="h-3 w-3/5" />
      </div>
      <Skeleton className="h-24 w-full rounded-xl" />
      <div className="flex gap-2 justify-end">
        <Skeleton className="h-10 w-24 rounded-xl" />
        <Skeleton className="h-10 w-24 rounded-xl" />
      </div>
    </div>
  );
}
