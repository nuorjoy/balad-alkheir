"use client";

import * as React from "react";
import { Loader2, Trash2, AlertTriangle } from "lucide-react";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogAction,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { usePinGuardSafe } from "@/components/admin/pin-dialog";
import { registerOverlay } from "@/lib/admin/overlay-manager";

// ============================================================
// ConfirmDialog — premium confirmation modal built on shadcn
// AlertDialog primitives.
// ------------------------------------------------------------
// Replaces native `confirm()` for destructive admin actions.
// Bilingual labels are passed by the caller (no i18n import here
// so the component stays a pure presentational primitive).
//
// Variants:
//   - "danger"  → coral/red gradient header icon (Trash2 by default,
//                  AlertTriangle if `icon="warning"`)
//   - "default" → brand green gradient header icon (AlertTriangle)
//
// Accessibility:
//   - AlertDialog provides focus trap, ESC-to-close, ARIA roles.
//   - Cancel button is wired so ESC/overlay click cancels safely.
//   - When `loading` is true, both cancel and action are disabled
//     and the action button shows a spinner.
// ============================================================

export interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  description?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "danger" | "default";
  /** Visual emphasis of the header icon for danger variant. */
  icon?: "trash" | "warning";
  loading?: boolean;
  /** Disable the confirm button even when not loading (e.g. for empty inputs). */
  disableConfirm?: boolean;
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  variant = "danger",
  icon = "trash",
  loading = false,
  disableConfirm = false,
}: ConfirmDialogProps) {
  const isDanger = variant === "danger";

  // CRITICAL FIX — "PIN dialog freezes" bug:
  // Radix AlertDialog traps focus inside its content. When the PIN dialog
  // (a custom, non-Radix overlay) opens on top of it, the AlertDialog's
  // FocusScope keeps stealing focus back from the PIN inputs — the user
  // cannot type the PIN and everything appears frozen. Unmounting the
  // AlertDialog while the PIN dialog is open removes the focus trap; the
  // dialog re-appears automatically if the PIN is cancelled, and stays
  // gone when the guarded action completes.
  const pinGuard = usePinGuardSafe();

  // OVERLAY-MANAGER REGISTRATION — the "proofs page freezes" fix:
  // Registering the open dialog as a stack layer means an Escape
  // keypress is dispatched to the TOPMOST overlay only. Without this,
  // a single Esc dismissed this dialog AND cascaded through every
  // window-level listener beneath it (the view-proof Modal closed at
  // the same time, aborting the whole review flow). The registration
  // effect depends only on `open` — stable across re-renders — and is
  // released while the PIN dialog hides this one (hooks run BEFORE
  // the early return below, per the Rules of Hooks).
  const onCloseRef = React.useRef(onClose);
  React.useEffect(() => {
    onCloseRef.current = onClose;
  });
  React.useEffect(() => {
    if (!open || pinGuard?.isPinOpen) return;
    return registerOverlay(() => onCloseRef.current());
  }, [open, pinGuard?.isPinOpen]);

  if (pinGuard?.isPinOpen) return null;

  // Header icon — gradient tile matching the variant
  const Icon = isDanger ? (icon === "warning" ? AlertTriangle : Trash2) : AlertTriangle;

  const headerGradient = isDanger
    ? "linear-gradient(135deg, #E87054 0%, #D45D3E 55%, #B04A30 100%)"
    : "linear-gradient(135deg, #1E6B5C 0%, #2D8B6E 55%, #155448 100%)";

  const headerGlow = isDanger
    ? "0 10px 30px rgba(212, 93, 62, 0.35)"
    : "0 10px 30px rgba(30, 107, 92, 0.35)";

  const confirmClass = cn(
    "relative inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-white transition-all",
    "shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60",
    isDanger
      ? "bg-coral-500 hover:bg-coral-600 focus-visible:ring-coral-500/40 shadow-coral-500/30"
      : "bg-brand-500 hover:bg-brand-600 focus-visible:ring-brand-500/40 shadow-brand-500/30"
  );

  const cancelClass =
    "inline-flex items-center justify-center gap-2 rounded-xl border border-cream-dark bg-cream hover:bg-cream-dark px-5 py-2.5 text-sm font-bold text-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-200";

  // Prevent Radix auto-closing the dialog when the action is clicked
  // while a loading state is in flight — we manage open state externally.
  const handleActionClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    if (loading || disableConfirm) return;
    void onConfirm();
  };

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !loading) onClose();
      }}
    >
      <AlertDialogContent
        className="max-w-md gap-0 overflow-hidden rounded-2xl border-cream-dark bg-cream p-0 shadow-[var(--shadow-deep)]"
      >
        {/* ---------- Premium gradient header ---------- */}
        <div
          className="relative flex flex-col items-center px-6 pb-6 pt-7 text-center"
          style={{ background: headerGradient, color: "white" }}
        >
          {/* soft glow */}
          <span
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-0 h-24 opacity-30 blur-2xl"
            style={{ background: headerGradient }}
          />
          <div
            className="relative mb-3 flex h-16 w-16 items-center justify-center rounded-2xl"
            style={{
              background: "rgba(255,255,255,0.16)",
              boxShadow: headerGlow,
              backdropFilter: "blur(2px)",
            }}
          >
            <Icon className="h-8 w-8 text-white" strokeWidth={2.2} />
          </div>
          <AlertDialogTitle className="text-lg font-bold leading-snug text-white">
            {title}
          </AlertDialogTitle>
        </div>

        {/* ---------- Body ---------- */}
        <AlertDialogHeader className="px-6 pt-5 text-center sm:text-center">
          {description ? (
            <AlertDialogDescription className="text-sm leading-relaxed text-ink-soft [&_strong]:font-bold [&_strong]:text-ink">
              {description}
            </AlertDialogDescription>
          ) : null}
        </AlertDialogHeader>

        {/* ---------- Footer ---------- */}
        <AlertDialogFooter className="flex flex-col-reverse gap-2 px-6 pb-6 pt-5 sm:flex-row sm:justify-center">
          <AlertDialogCancel
            disabled={loading}
            className={cancelClass}
          >
            {cancelLabel}
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={handleActionClick}
            disabled={loading || disableConfirm}
            className={confirmClass}
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{confirmLabel}</span>
              </>
            ) : (
              <>
                <Icon className="h-4 w-4" />
                <span>{confirmLabel}</span>
              </>
            )}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export default ConfirmDialog;
