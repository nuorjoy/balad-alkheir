"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAdminLanguage } from "@/lib/admin/admin-language-provider";
import { registerOverlay } from "@/lib/admin/overlay-manager";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
  /** Accessible label for the close (×) button — optional override.
   *  Falls back to the admin dictionary's "Close" in the active locale. */
  closeLabel?: string;
}

const SIZES = {
  sm: "max-w-md",
  md: "max-w-lg",
  lg: "max-w-2xl",
  xl: "max-w-4xl",
};

export function Modal({
  open,
  onClose,
  title,
  children,
  size = "md",
  closeLabel,
}: ModalProps) {
  // Bilingual close-button label — dictionary "Close" in the admin's
  // active locale, unless the caller overrides it via `closeLabel`.
  const { t } = useAdminLanguage();
  const resolvedCloseLabel = closeLabel ?? t.common.close;

  // A11Y (focus management): on open, move focus INTO the dialog
  // (close button — a stable, always-present target) and restore it
  // to the previously-focused element on close. Tab order inside the
  // dialog is unchanged; visuals are untouched.
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);

  // Keep the latest onClose in a ref — the overlay registration
  // effect below then depends ONLY on `open`, so parent re-renders
  // (which recreate the onClose identity every render) can never
  // churn the body scroll-lock or the Escape dispatcher. The ref is
  // synced in a passive effect (never written during render) and is
  // only READ from event handlers / the Escape dispatcher.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!open) return;
    // Register with the shared overlay manager:
    //  • reference-counted body scroll lock (restored exactly when
    //    the LAST overlay closes — never orphaned);
    //  • Escape is dispatched to the TOPMOST overlay only, so an
    //    Esc that closes a ConfirmDialog / PIN dialog / lightbox
    //    stacked above this modal can never cascade into closing
    //    this modal at the same time.
    const unregister = registerOverlay(() => onCloseRef.current());
    return unregister;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    restoreFocusRef.current = document.activeElement as HTMLElement | null;
    // Defer one frame so the dialog content is mounted.
    const raf = requestAnimationFrame(() => {
      closeBtnRef.current?.focus();
    });
    return () => {
      cancelAnimationFrame(raf);
      restoreFocusRef.current?.focus?.();
      restoreFocusRef.current = null;
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      {/* Overlay */}
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
        onClick={() => onCloseRef.current()}
      />

      {/* Content */}
      <div
        className={cn(
          "relative w-full rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] bg-cream",
          SIZES[size]
        )}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-brand-100 flex-shrink-0">
          <h3 className="font-bold text-lg text-ink">{title}</h3>
          <button
            ref={closeBtnRef}
            onClick={() => onCloseRef.current()}
            className="w-8 h-8 flex items-center justify-center rounded-lg bg-white/60 hover:bg-white text-ink-soft hover:text-ink transition"
            aria-label={resolvedCloseLabel}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto admin-scrollbar p-5">
          {children}
        </div>
      </div>
    </div>
  );
}
