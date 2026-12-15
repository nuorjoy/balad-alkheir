"use client";

import { toast } from "sonner";

// ============================================================
// Premium unified toast system for the admin dashboard.
// ------------------------------------------------------------
// All admin toasts go through this helper so they share:
//   - Consistent durations (success 3s, info 4s, warning 5s, error 6s)
//   - Bilingual-aware API (caller passes already-localized message)
//   - Optional action button (e.g. "Undo" on delete)
//   - Promise/loading support for async operations
//
// The visual styling (icons, colors, close button) is configured
// globally on the <Toaster /> in src/app/layout.tsx via richColors.
//
// Usage:
//   premiumToast.success(isAr ? "تم الحفظ" : "Saved")
//   premiumToast.deleted(isAr ? "تم حذف الحساب" : "Account deleted", () => undo())
//   premiumToast.promise(fetchFn, { loading: "...", success: "...", error: "..." })
// ============================================================

const DURATIONS = {
  success: 3000,
  info: 4000,
  warning: 5000,
  error: 6000,
  loading: Infinity,
} as const;

interface ToastOpts {
  description?: string;
  duration?: number;
  action?: { label: string; onClick: () => void };
  id?: string | number;
}

export const premiumToast = {
  /** Generic success — green check */
  success(message: string, opts?: ToastOpts) {
    return toast.success(message, {
      description: opts?.description,
      duration: opts?.duration ?? DURATIONS.success,
      action: opts?.action
        ? { label: opts.action.label, onClick: opts.action.onClick }
        : undefined,
      id: opts?.id,
    });
  },

  /** Error — red X */
  error(message: string, opts?: ToastOpts) {
    return toast.error(message, {
      description: opts?.description,
      duration: opts?.duration ?? DURATIONS.error,
      action: opts?.action
        ? { label: opts.action.label, onClick: opts.action.onClick }
        : undefined,
      id: opts?.id,
    });
  },

  /** Warning — amber triangle */
  warning(message: string, opts?: ToastOpts) {
    return toast.warning(message, {
      description: opts?.description,
      duration: opts?.duration ?? DURATIONS.warning,
      action: opts?.action
        ? { label: opts.action.label, onClick: opts.action.onClick }
        : undefined,
      id: opts?.id,
    });
  },

  /** Info — brand blue */
  info(message: string, opts?: ToastOpts) {
    return toast(message, {
      description: opts?.description,
      duration: opts?.duration ?? DURATIONS.info,
      action: opts?.action
        ? { label: opts.action.label, onClick: opts.action.onClick }
        : undefined,
      id: opts?.id,
    });
  },

  /** Delete — with optional Undo action */
  deleted(message: string, onUndo?: () => void, opts?: Omit<ToastOpts, "action">) {
    const isAr = message.match(/[\u0600-\u06FF]/);
    return toast.error(message, {
      description: opts?.description,
      duration: opts?.duration ?? DURATIONS.warning,
      action: onUndo
        ? {
            label: isAr ? "تراجع" : "Undo",
            onClick: onUndo,
          }
        : undefined,
      id: opts?.id,
    });
  },

  /** Create — green plus */
  created(message: string, opts?: ToastOpts) {
    return toast.success(message, {
      description: opts?.description,
      duration: opts?.duration ?? DURATIONS.success,
      action: opts?.action
        ? { label: opts.action.label, onClick: opts.action.onClick }
        : undefined,
      id: opts?.id,
    });
  },

  /** Update — brand pencil */
  updated(message: string, opts?: ToastOpts) {
    return toast.success(message, {
      description: opts?.description,
      duration: opts?.duration ?? DURATIONS.success,
      action: opts?.action
        ? { label: opts.action.label, onClick: opts.action.onClick }
        : undefined,
      id: opts?.id,
    });
  },

  /** Loading toast that resolves to success/error */
  promise<T>(
    promise: Promise<T>,
    opts: {
      loading: string;
      success: string | ((data: T) => string);
      error: string | ((err: unknown) => string);
    }
  ) {
    return toast.promise(promise, {
      loading: opts.loading,
      success: opts.success,
      error: opts.error,
    });
  },

  /** Loading toast (manual dismiss) */
  loading(message: string) {
    return toast.loading(message, { duration: DURATIONS.loading });
  },

  /** Dismiss a specific toast or all */
  dismiss(id?: string | number) {
    toast.dismiss(id);
  },
};

