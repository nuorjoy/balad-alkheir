"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";

// ============================================================
// PickerPopup — anchored PORTAL popup for the proof-form pickers
// ------------------------------------------------------------
// PROBLEM (fixed here): the currency / phone-country pickers live
// inside JOINED input groups (`rounded-xl overflow-hidden`), which
// CLIPPED their absolutely-positioned dropdown to the 46–58px group
// height — the popup existed in the DOM (snapshots saw its options)
// but was visually invisible below the group's clip rectangle.
//
// SOLUTION (professional pattern, à la Radix): render the popup in
// a portal on document.body with position:fixed, anchored to the
// trigger's live bounding rect:
//   - measured after mount (invisible offscreen pass) so flipping
//     above / clamping can use the real popup size;
//   - tracks the anchor on EVERY scroll event (capture phase — the
//     enclosing dialog's overflow-y-auto scroll is caught too) and
//     on window resize;
//   - closes automatically when the anchor scrolls out of view;
//   - z-index 130 sits above the proof dialog's z-120 overlay.
// ============================================================

const VIEWPORT_MARGIN = 12;
const ANCHOR_GAP = 8;
const POPUP_Z = 130;

interface PickerPopupProps {
  /** The trigger element the popup anchors to. */
  anchorRef: RefObject<HTMLElement | null>;
  /** Called when the anchor scrolls out of view (→ close picker). */
  onClose: () => void;
  /**
   * Horizontal alignment relative to the anchor (logical, LTR):
   *   "start" → popup's LEFT edge at the anchor's left edge.
   *   "end"   → popup's RIGHT edge at the anchor's right edge.
   * The final position is always clamped into the viewport.
   */
  align?: "start" | "end";
  /** Width utility classes, e.g. "w-[320px] lg:w-[360px]". */
  widthClass?: string;
  /** Popup shell classes (border, radius, shadow, animation). */
  className?: string;
  children: ReactNode;
}

export function PickerPopup({
  anchorRef,
  onClose,
  align = "start",
  widthClass,
  className,
  children,
}: PickerPopupProps) {
  const popupRef = useRef<HTMLDivElement>(null);
  // null → measuring pass (offscreen, invisible); once measured →
  // the final fixed position.
  const [style, setStyle] = useState<CSSProperties | null>(null);

  /** Compute the anchored position from the CURRENT anchor rect. */
  const compute = useCallback(() => {
    const anchor = anchorRef.current;
    const popup = popupRef.current;
    if (!anchor || !popup) return;
    const rect = anchor.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // Anchor scrolled out of the viewport → close (the trigger is
    // no longer visible, a floating orphan popup is confusing).
    if (rect.bottom < 0 || rect.top > vh || rect.right < 0 || rect.left > vw) {
      onClose();
      return;
    }

    const pw = popup.offsetWidth;
    const ph = popup.offsetHeight;

    // ---- Horizontal ----
    let left =
      align === "end" ? rect.right - pw : rect.left;
    // Clamp into the viewport with margin.
    left = Math.min(Math.max(left, VIEWPORT_MARGIN), vw - pw - VIEWPORT_MARGIN);

    // ---- Vertical: prefer BELOW; flip ABOVE when there is more
    // room above than below and below doesn't fit. ----
    const roomBelow = vh - rect.bottom - ANCHOR_GAP;
    const roomAbove = rect.top - ANCHOR_GAP;
    let top: number;
    if (ph <= roomBelow || roomBelow >= roomAbove) {
      top = rect.bottom + ANCHOR_GAP;
      // Doesn't fully fit below (and below is still the best side):
      // clamp so the popup bottom hugs the viewport bottom.
      if (top + ph > vh - VIEWPORT_MARGIN) {
        top = Math.max(VIEWPORT_MARGIN, vh - VIEWPORT_MARGIN - ph);
      }
    } else {
      top = Math.max(VIEWPORT_MARGIN, rect.top - ANCHOR_GAP - ph);
    }

    setStyle({
      position: "fixed",
      left: Math.round(left),
      top: Math.round(top),
      zIndex: POPUP_Z,
    });
  }, [align, anchorRef, onClose]);

  // Measure + position after mount, then re-position on every
  // scroll (capture catches the dialog's overflow-y-auto) + resize.
  useLayoutEffect(() => {
    compute();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!style) return; // still measuring
    window.addEventListener("resize", compute);
    // capture: true — scroll events from ANY scrollable ancestor
    // (the dialog card) bubble through document in capture phase.
    document.addEventListener("scroll", compute, true);
    return () => {
      window.removeEventListener("resize", compute);
      document.removeEventListener("scroll", compute, true);
    };
  }, [style, compute]);

  // SSR safety — portal only exists in the browser.
  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      ref={popupRef}
      dir="ltr"
      style={style ?? { position: "fixed", left: -9999, top: -9999, zIndex: POPUP_Z }}
      // Width + visual shell both live on the portal element itself:
      // during the measuring pass it sits offscreen (position:fixed
      // shrinks-to-fit its width class), so offsetWidth/offsetHeight
      // include the real borders + padding for flip calculations.
      className={`${widthClass ?? ""} ${className ?? ""}`.trim()}
      data-picker-portal="true"
    >
      {children}
    </div>,
    document.body
  );
}
