"use client";

// ============================================================
// Overlay Manager — single source of truth for stacked overlays
// ------------------------------------------------------------
// WHY THIS EXISTS (the "إثباتات التبرع freeze" root cause):
// The admin panel stacks FOUR kinds of overlays — the custom
// Modal (z-100), the Radix AlertDialog ConfirmDialog (z-50 —
// INVISIBLE under the modal), the PIN dialog (z-200) and ad-hoc
// lightboxes. Each one independently:
//   • set document.body.style.overflow = "hidden" and restored
//     *something* on close (last-closer wins → scroll-lock
//     orphaning: the page cannot scroll — "frozen");
//   • attached its own window "keydown" Escape listener (one Esc
//     press cascaded through EVERY open layer → dialogs closing
//     together / lightboxes orphaned behind closed modals);
//   • Radix's react-remove-scroll additionally strips pointer
//     events from everything outside its own (invisible, z-50)
//     dialog while the visible z-100 modal sat on top → the page
//     appeared completely dead until a hard refresh.
//
// THE FIX — one manager, three guarantees:
//   1. REFERENCE-COUNTED scroll lock: the body scrolls-lock is
//      acquired by every registered overlay and released on
//      unmount; the ORIGINAL pre-lock overflow value is restored
//      exactly when the LAST overlay goes away (no orphan locks,
//      no racing restores, no stale "prev" snapshots).
//   2. TOPMOST-ONLY Escape dispatch: a single window keydown
//      listener dispatches Esc to the TOPMOST registered layer
//      only. Lower layers ignore the key entirely (no cascade).
//      Radix layers (ConfirmDialog) register too, so an Esc that
//      dismisses a Radix dialog never falls through to the modal
//      beneath it in the same keypress.
//   3. LAYER REGISTRY: `overlayCount()` / `isTopmost()` let
//      components reason about what is above them.
//
// Usage (inside an overlay component):
//   useEffect(() => {
//     if (!open) return;
//     const unregister = registerOverlay(() => closeRef.current());
//     return unregister; // releases lock + removes layer
//   }, [open]);
// ============================================================

interface OverlayLayer {
  id: number;
  onEscape: () => void;
}

let nextLayerId = 1;
const layers: OverlayLayer[] = [];

// Body scroll lock state — captured ONCE when the first layer
// registers, restored when the last one unregisters.
let savedOverflow: string | null = null;
let savedPaddingRight: string | null = null;

function applyScrollLock(): void {
  if (typeof document === "undefined") return;
  if (savedOverflow !== null) return; // already locked
  const body = document.body;
  const cs = window.getComputedStyle(body);
  savedOverflow = body.style.overflow;
  savedPaddingRight = body.style.paddingRight;
  // Lock scroll. If the body itself doesn't scroll (rare), this is
  // a harmless no-op assignment.
  body.style.overflow = "hidden";
  // Compensate for the disappearing scrollbar so centered overlay
  // content does not shift horizontally (only when the scrollbar
  // was actually taking layout space).
  const scrollbar = window.innerWidth - document.documentElement.clientWidth;
  if (scrollbar > 0 && cs.overflowY === "visible" && body.scrollHeight > window.innerHeight) {
    const current = parseFloat(cs.paddingRight) || 0;
    body.style.paddingRight = `${current + scrollbar}px`;
  }
}

function releaseScrollLock(): void {
  if (typeof document === "undefined") return;
  if (savedOverflow === null) return; // not locked by us
  document.body.style.overflow = savedOverflow;
  if (savedPaddingRight !== null) {
    document.body.style.paddingRight = savedPaddingRight;
  }
  savedOverflow = null;
  savedPaddingRight = null;
}

// ---------- The single Escape dispatcher ----------
// Attached to window only while at least one layer is registered.
// Uses the CAPTURE phase so it runs before any document-level
// bubble listeners (e.g. Radix DismissableLayer) and can stop the
// event from cascading further down the stack.
function onKeyDownCapture(e: KeyboardEvent): void {
  if (e.key !== "Escape") return;
  const top = layers[layers.length - 1];
  if (!top) return;
  // Consume: lower custom layers no longer have their own
  // listeners (they all route through this dispatcher), and
  // stopping propagation keeps any remaining document-bubble
  // handlers (Radix) from ALSO reacting to the same keypress —
  // one Esc = exactly one layer closed.
  e.stopPropagation();
  top.onEscape();
}

function ensureKeyListener(): void {
  if (typeof window === "undefined") return;
  window.addEventListener("keydown", onKeyDownCapture, true);
}

function maybeRemoveKeyListener(): void {
  if (typeof window === "undefined") return;
  if (layers.length === 0) {
    window.removeEventListener("keydown", onKeyDownCapture, true);
  }
}

/**
 * Register an overlay layer. While at least one layer exists the
 * body scroll is locked and a single Escape dispatcher is active.
 *
 * @param onEscape called when THIS layer is the topmost and the
 *                 user presses Escape. Always close through this
 *                 callback (not on any other listener).
 * @returns unregister — call on unmount / close (idempotent).
 */
export function registerOverlay(onEscape: () => void): () => void {
  const layer: OverlayLayer = { id: nextLayerId++, onEscape };
  const wasEmpty = layers.length === 0;
  layers.push(layer);
  if (wasEmpty) {
    applyScrollLock();
    ensureKeyListener();
  }
  let unregistered = false;
  return () => {
    if (unregistered) return;
    unregistered = true;
    const idx = layers.findIndex((l) => l.id === layer.id);
    if (idx !== -1) layers.splice(idx, 1);
    if (layers.length === 0) {
      releaseScrollLock();
      maybeRemoveKeyListener();
    }
  };
}

/** Number of currently registered overlay layers. */
export function overlayCount(): number {
  return layers.length;
}

// ---------- Ref-based handle variant ----------
// Components that need `isTopmost` semantics expose the layer id.
export interface OverlayHandle {
  /** Unregister the layer (idempotent). */
  release: () => void;
  /** True while this layer is the topmost registered overlay. */
  isTopmost: () => boolean;
}

/**
 * Register an overlay layer and receive a handle with live
 * `isTopmost()` reporting (used by nested popups that must not
 * propagate their own Esc to the modal below them).
 */
export function registerOverlayHandle(onEscape: () => void): OverlayHandle {
  const id = nextLayerId++;
  const layer: OverlayLayer = { id, onEscape };
  const wasEmpty = layers.length === 0;
  layers.push(layer);
  if (wasEmpty) {
    applyScrollLock();
    ensureKeyListener();
  }
  let released = false;
  return {
    release: () => {
      if (released) return;
      released = true;
      const idx = layers.findIndex((l) => l.id === id);
      if (idx !== -1) layers.splice(idx, 1);
      if (layers.length === 0) {
        releaseScrollLock();
        maybeRemoveKeyListener();
      }
    },
    isTopmost: () => !released && layers.length > 0 && layers[layers.length - 1].id === id,
  };
}
