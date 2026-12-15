"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Loader2, Lock, ShieldAlert, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAdminLanguage } from "@/lib/admin/admin-language-provider";
import { apiCall } from "@/lib/admin/use-fetch";
import { setPinToken } from "@/lib/admin/pin-token";
import { registerOverlay } from "@/lib/admin/overlay-manager";
import { adminPath } from "@/lib/admin/admin-path";

// ============================================================
// Premium PIN Dialog + Pin Guard Provider
// ------------------------------------------------------------
// 6-digit PIN input (one box per digit) with auto-advance,
// backspace-to-previous, paste support, shake-on-error, and
// loading state. Used to gate destructive admin operations.
//
// The PIN is the same as the admin's password — verified via
// POST /api/admin/verify-pin (rate-limited, audit-logged).
//
// Usage:
//   // Wrap the admin tree once with <PinGuardProvider>.
//   // Then in any page:
//   const { requirePin } = usePinGuard();
//   requirePin(() => { /* destructive action */ });
// ============================================================

// ---------- Context ----------

interface PinGuardContextValue {
  /** Open the PIN dialog; on successful verification, run `callback`. */
  requirePin: (
    callback: () => void | Promise<void>,
    opts?: { title?: string; description?: string }
  ) => void;
  /** True while the PIN dialog is on screen. Radix dialogs (ConfirmDialog)
   *  must unmount while the PIN is open — otherwise their focus trap keeps
   *  stealing focus from the PIN inputs and the dialog appears frozen. */
  isPinOpen: boolean;
}

const PinGuardContext = createContext<PinGuardContextValue | null>(null);

interface PendingGuard {
  callback: () => void | Promise<void>;
  title?: string;
  description?: string;
}

export function PinGuardProvider({ children }: { children: ReactNode }) {
  const { t } = useAdminLanguage();
  const [pending, setPending] = useState<PendingGuard | null>(null);

  const requirePin = useCallback(
    (
      callback: () => void | Promise<void>,
      opts?: { title?: string; description?: string }
    ) => {
      setPending({ callback, title: opts?.title, description: opts?.description });
    },
    []
  );

  const handleClose = useCallback(() => {
    setPending(null);
  }, []);

  const handleSuccess = useCallback(() => {
    const cb = pending?.callback;
    setPending(null);
    if (cb) {
      // Fire-and-forget — caller handles its own toasts.
      Promise.resolve(cb()).catch(() => {
        /* swallow — caller is responsible for error UX */
      });
    }
  }, [pending]);

  const isPinOpen = pending !== null;

  const value = useMemo<PinGuardContextValue>(
    () => ({ requirePin, isPinOpen }),
    [requirePin, isPinOpen]
  );

  return (
    <PinGuardContext.Provider value={value}>
      {children}
      {pending && (
        <PinDialog
          title={pending.title || t.pin.title}
          description={pending.description || t.pin.description}
          onClose={handleClose}
          onSuccess={handleSuccess}
        />
      )}
    </PinGuardContext.Provider>
  );
}

export function usePinGuard(): PinGuardContextValue {
  const ctx = useContext(PinGuardContext);
  if (!ctx) {
    throw new Error("usePinGuard must be used within PinGuardProvider");
  }
  return ctx;
}

/**
 * Null-tolerant variant for shared primitives (e.g. ConfirmDialog) that are
 * always rendered under PinGuardProvider in the admin tree but must not
 * crash when used in isolation (tests / storybook).
 */
export function usePinGuardSafe(): PinGuardContextValue | null {
  return useContext(PinGuardContext);
}

// ============================================================
// PIN Dialog — 6 boxes, auto-advance, paste, shake on error
// ============================================================

const PIN_LENGTH = 6;

// ---------- Anti-autofill input strategy ----------
// GHOST-DIGIT BUG (fixed): browser password managers treat the six
// `type="password"` boxes as credential fields and silently stuff a
// saved-password character into one of them — typically box 2 (box 1
// was `autocomplete="one-time-code"`, which they skip) — WITHOUT any
// user interaction, breaking the PIN from the moment the dialog opens.
//
// Fix, layered:
//   1. When the engine supports `-webkit-text-security` (Chromium,
//      Safari, Edge, Firefox ≥ 135 — i.e. every browser with the
//      aggressive autofill behavior) render the boxes as type="text"
//      masked by the CSS disc. Password managers ignore text inputs,
//      so the ghost digit becomes impossible while masking is kept.
//   2. Engines without the CSS property fall back to type="password"
//      (masking guaranteed) with `autocomplete="new-password"` +
//      per-box names — the documented combination that stops managers
//      from matching saved credentials.
//   3. `one-time-code` is GONE from every box (it actively invited
//      WebOTP/password-manager autofill).
//   4. A mount-time DOM sweep force-clears any value a browser may
//      have restored programmatically (autofill does NOT go through
//      React, so controlled state alone can leave a visible ghost).
const MASKED_TEXT_INPUT: boolean = (() => {
  try {
    return (
      typeof CSS !== "undefined" &&
      typeof CSS.supports === "function" &&
      CSS.supports("-webkit-text-security", "disc")
    );
  } catch {
    return false;
  }
})();

function PinDialog({
  title,
  description,
  onClose,
  onSuccess,
}: {
  title: string;
  description: string;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const { t, dir } = useAdminLanguage();
  const isRtl = dir === "rtl";

  const [digits, setDigits] = useState<string[]>(Array(PIN_LENGTH).fill(""));
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(false);

  // ---------- ROUND 32: default-PIN pre-flight ----------
  // When the dialog opens we ask /me whether this account is still
  // on the DEFAULT PIN. If so, the destructive endpoint would reject
  // the operation AFTER a successful PIN entry (403 PIN_MUST_CHANGE —
  // "PIN confirmation required") — a dead-end the admin can't act on
  // from inside the dialog. Instead we swap the input boxes for a
  // guidance state + a direct CTA to the PIN-rotation card
  // (Settings → Security). One small fetch, only while the dialog is
  // open; on failure we fall back to the normal input flow (the
  // apiCall PIN_MUST_CHANGE translation is the safety net).
  const [pinMustChange, setPinMustChange] = useState<null | boolean>(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // Plain GET fetch — apiCall is mutation-shaped (POST default);
        // /me is a cheap authenticated read (cookies ride along
        // automatically on same-origin requests).
        const res = await fetch("/api/admin/auth/me", {
          headers: { Accept: "application/json" },
        });
        const json = (await res.json()) as {
          admin?: { pinMustChange?: boolean } | null;
        };
        if (cancelled) return;
        setPinMustChange(res.ok && !!json?.admin?.pinMustChange);
      } catch {
        if (!cancelled) setPinMustChange(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const goToPinSettings = () => {
    onClose();
    window.location.href = adminPath("/settings?tab=security");
  };

  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);

  // ---------- Overlay-manager registration (scroll lock + Esc) ----------
  // The PIN dialog registers with the shared overlay stack: the
  // reference-counted body scroll lock is released exactly when the
  // last overlay closes, and Escape is dispatched to the TOPMOST
  // layer only (previously this dialog had its own window keydown
  // listener whose effect re-ran on every render because of the
  // unstable [onClose, verifying] deps — tearing down and restoring
  // the body lock mid-verification and cascading Esc to layers
  // beneath it).
  const handleCloseRef = useRef(onClose);
  useEffect(() => {
    handleCloseRef.current = onClose;
  });
  const verifyingRef = useRef(verifying);
  useEffect(() => {
    verifyingRef.current = verifying;
  });
  useEffect(() => {
    const unregister = registerOverlay(() => {
      if (!verifyingRef.current) handleCloseRef.current();
    });
    return unregister;
  }, []);

  // ---------- Auto-focus + anti-autofill sweep on mount ----------
  // 60ms after mount (after browsers apply autofill): force every
  // box's DOM value back to "" (React state is already "" — a browser
  // autofill writes the DOM directly and never tells React), then
  // focus box 1. This is the belt-and-suspenders layer that makes a
  // ghost digit impossible even if an engine still fills a text input.
  // (Skipped while the default-PIN guidance state is on screen —
  // there are no boxes to focus there.)
  useEffect(() => {
    if (pinMustChange === true) return;
    const sweepId = window.setTimeout(() => {
      for (const el of inputsRef.current) {
        if (el && el.value !== "") el.value = "";
      }
    }, 60);
    const focusId = window.setTimeout(() => {
      inputsRef.current[0]?.focus();
      inputsRef.current[0]?.select();
    }, 80);
    return () => {
      window.clearTimeout(sweepId);
      window.clearTimeout(focusId);
    };
  }, [pinMustChange]);

  const isComplete = digits.every((d) => d.length === 1);

  // ---------- Focus a specific box ----------
  const focusBox = (idx: number) => {
    const clamped = Math.max(0, Math.min(PIN_LENGTH - 1, idx));
    const el = inputsRef.current[clamped];
    if (el) {
      el.focus();
      el.select();
    }
  };

  // ---------- Handle digit input ----------
  const handleChange = (idx: number, raw: string) => {
    setError(null);
    // Only keep digits
    const cleaned = raw.replace(/\D/g, "");
    if (cleaned === "") {
      // user cleared this box
      setDigits((prev) => {
        const next = [...prev];
        next[idx] = "";
        return next;
      });
      return;
    }

    // If user typed multiple digits (paste-as-they-type) — distribute
    if (cleaned.length > 1) {
      const incoming = cleaned.split("");
      setDigits((prev) => {
        const next = [...prev];
        let cursor = idx;
        for (const ch of incoming) {
          if (cursor >= PIN_LENGTH) break;
          next[cursor] = ch;
          cursor++;
        }
        return next;
      });
      // Focus the last filled box (or last box if full)
      const lastFilled = Math.min(idx + incoming.length, PIN_LENGTH) - 1;
      focusBox(lastFilled + 1 >= PIN_LENGTH ? PIN_LENGTH - 1 : lastFilled + 1);
      // If we just filled everything, focus last box and maybe auto-submit
      if (idx + incoming.length >= PIN_LENGTH) {
        focusBox(PIN_LENGTH - 1);
      }
      return;
    }

    // Single digit
    setDigits((prev) => {
      const next = [...prev];
      next[idx] = cleaned;
      return next;
    });
    // Auto-advance
    if (idx < PIN_LENGTH - 1) {
      focusBox(idx + 1);
    }
  };

  // ---------- Handle backspace ----------
  const handleKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace") {
      if (digits[idx]) {
        // box has a digit — clear it (default behavior will do this; we just
        // clear our state explicitly because the input is "controlled")
        // Let the change handler do the clearing; do nothing extra here.
        return;
      }
      // box is empty — move to previous and clear it
      if (idx > 0) {
        e.preventDefault();
        setDigits((prev) => {
          const next = [...prev];
          next[idx - 1] = "";
          return next;
        });
        focusBox(idx - 1);
      }
      return;
    }
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      focusBox(isRtl ? idx + 1 : idx - 1);
      return;
    }
    if (e.key === "ArrowRight") {
      e.preventDefault();
      focusBox(isRtl ? idx - 1 : idx + 1);
      return;
    }
    if (e.key === "Enter") {
      if (isComplete && !verifying) {
        e.preventDefault();
        void verify();
      }
      return;
    }
  };

  // ---------- Handle paste (full 6-digit paste) ----------
  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const text = e.clipboardData.getData("text").replace(/\D/g, "");
    if (!text) return;
    const incoming = text.slice(0, PIN_LENGTH).split("");
    setDigits((prev) => {
      const next = [...prev];
      for (let i = 0; i < PIN_LENGTH; i++) {
        next[i] = incoming[i] || "";
      }
      return next;
    });
    setError(null);
    const last = Math.min(incoming.length, PIN_LENGTH) - 1;
    focusBox(last >= 0 ? last : 0);
    // Auto-submit if complete
    if (incoming.length >= PIN_LENGTH) {
      focusBox(PIN_LENGTH - 1);
    }
  };

  // ---------- Verify PIN via API ----------
  async function verify() {
    if (!isComplete || verifying) return;
    setVerifying(true);
    setError(null);
    const pin = digits.join("");
    const res = await apiCall<{ success?: boolean; pinToken?: string }>("/api/admin/verify-pin", "POST", { pin });
    setVerifying(false);

    if (res.success && res.data?.success === true && res.data.pinToken) {
      // Persist the short-lived signed PIN token in memory so the next
      // apiCall() can attach it as `X-PIN-Token` for the destructive op.
      setPinToken(res.data.pinToken);
      // Clear state before letting caller run, so a new PIN prompt starts fresh
      setDigits(Array(PIN_LENGTH).fill(""));
      onSuccess();
      return;
    }

    // Wrong PIN (or rate limited / network error) — shake + clear
    const isRateLimited =
      res.error && /too many|rate|محاولات/i.test(res.error);
    setError(isRateLimited ? t.pin.locked : t.pin.wrong);
    setShake(true);
    window.setTimeout(() => setShake(false), 500);
    setDigits(Array(PIN_LENGTH).fill(""));
    // Refocus first box for retry
    window.setTimeout(() => focusBox(0), 50);
  }

  // ---------- Submit handler ----------
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isComplete) {
      setError(t.pin.tooShort);
      setShake(true);
      window.setTimeout(() => setShake(false), 500);
      return;
    }
    void verify();
  };

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      dir={dir}
    >
      {/* Dark overlay with blur */}
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-md"
        onClick={() => {
          if (!verifying) onClose();
        }}
      />

      {/* Card */}
      <div
        className={cn(
          "relative w-full max-w-md rounded-3xl overflow-hidden shadow-2xl",
          "bg-white flex flex-col",
          shake && "pin-shake"
        )}
      >
        {/* Brand gradient header */}
        <div
          className="relative px-6 pt-7 pb-6 text-center"
          style={{
            background:
              "linear-gradient(135deg, var(--brand-800) 0%, var(--brand-500) 55%, var(--brand-400) 100%)",
            color: "white",
          }}
        >
          {/* Cancel button */}
          <button
            type="button"
            onClick={() => {
              if (!verifying) onClose();
            }}
            disabled={verifying}
            aria-label={t.pin.cancel}
            className="absolute top-3 ltr:right-3 rtl:left-3 w-9 h-9 rounded-xl flex items-center justify-center bg-white/10 hover:bg-white/20 text-white transition disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>

          {/* Lock icon with pulse */}
          <div className="relative w-16 h-16 mx-auto mb-3">
            <span
              className="absolute inset-0 rounded-full"
              style={{
                background:
                  "radial-gradient(circle, rgba(232,153,71,0.35) 0%, transparent 70%)",
                animation: "pin-pulse 2s ease-in-out infinite",
              }}
            />
            <div
              className="relative w-16 h-16 rounded-2xl flex items-center justify-center"
              style={{
                background:
                  "linear-gradient(135deg, var(--gold-400), var(--gold-500))",
                boxShadow: "0 8px 24px rgba(232,153,71,0.45)",
              }}
            >
              <Lock className="h-7 w-7 text-white" />
            </div>
          </div>

          <h2 className="text-lg font-bold mb-1">{title}</h2>
          <p className="text-xs text-white/75">{description}</p>
        </div>

        {/* Body — 6 input boxes, or the default-PIN guidance state */}
        {pinMustChange === true ? (
          <div className="p-6 space-y-5" dir={dir}>
            <div className="flex items-start gap-3 rounded-2xl border-2 border-gold-300/70 bg-gold-50/60 p-4">
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
                style={{
                  background: "linear-gradient(135deg, var(--gold-400), var(--gold-500))",
                  boxShadow: "0 6px 16px rgba(232,153,71,0.35)",
                }}
              >
                <ShieldAlert className="h-5 w-5 text-white" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-ink mb-1">
                  {t.pin.mustChangeTitle}
                </p>
                <p className="text-xs leading-relaxed text-ink-soft">
                  {t.pin.mustChangeDesc}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-3 px-4 rounded-xl bg-cream hover:bg-cream-dark text-ink font-bold text-sm transition"
              >
                {t.pin.cancel}
              </button>
              <button
                type="button"
                onClick={goToPinSettings}
                className="flex-1 py-3 px-4 rounded-xl text-white font-bold text-sm transition flex items-center justify-center gap-2"
                style={{
                  background: "linear-gradient(135deg, var(--gold-400) 0%, var(--gold-500) 100%)",
                  boxShadow: "0 8px 20px rgba(232,153,71,0.4)",
                }}
              >
                <Lock className="h-4 w-4" />
                {t.pin.goChangePin}
              </button>
            </div>
          </div>
        ) : (
        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div
            className={cn(
              "flex items-center justify-between gap-2",
              shake && "pin-shake"
            )}
            dir="ltr"
          >
            {Array.from({ length: PIN_LENGTH }).map((_, i) => (
              <input
                key={i}
                ref={(el) => {
                  inputsRef.current[i] = el;
                }}
                type={MASKED_TEXT_INPUT ? "text" : "password"}
                inputMode="numeric"
                autoComplete={MASKED_TEXT_INPUT ? "off" : "new-password"}
                name={`pin-box-${i + 1}`}
                maxLength={1}
                value={digits[i]}
                disabled={verifying}
                onChange={(e) => handleChange(i, e.target.value)}
                onKeyDown={(e) => handleKeyDown(i, e)}
                onPaste={handlePaste}
                onFocus={(e) => e.target.select()}
                aria-label={`PIN digit ${i + 1}`}
                className={cn(
                  "w-12 h-14 sm:w-14 sm:h-16 rounded-xl text-center text-2xl font-bold",
                  "border-2 outline-none transition-all",
                  "bg-cream focus:bg-white dark:bg-cream-dark dark:focus:bg-[#1C3A33] dark:text-white",
                  error
                    ? "border-coral-400 text-coral-600"
                    : digits[i]
                      ? "border-brand-500 text-brand-700 bg-brand-50/40"
                      : "border-brand-100 text-ink focus:border-brand-500",
                  verifying && "opacity-60"
                )}
                style={{
                  // Hide the actual digit but keep caret visible
                  WebkitTextSecurity: "disc",
                } as React.CSSProperties}
              />
            ))}
          </div>

          {/* Error / status message */}
          <div className="min-h-[1.25rem] text-center">
            {error && (
              <p className="text-xs font-bold text-coral-600 flex items-center justify-center gap-1.5">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-coral-500" />
                {error}
              </p>
            )}
            {verifying && !error && (
              <p className="text-xs font-medium text-ink-soft flex items-center justify-center gap-1.5">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {t.pin.verifying}
              </p>
            )}
          </div>

          {/* Footer buttons */}
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={verifying}
              className="flex-1 py-3 px-4 rounded-xl bg-cream hover:bg-cream-dark text-ink font-bold text-sm transition disabled:opacity-50"
            >
              {t.pin.cancel}
            </button>
            <button
              type="submit"
              disabled={!isComplete || verifying}
              className="flex-1 py-3 px-4 rounded-xl text-white font-bold text-sm transition disabled:opacity-50 flex items-center justify-center gap-2"
              style={{
                background:
                  "linear-gradient(135deg, var(--brand-500) 0%, var(--brand-400) 100%)",
                boxShadow: isComplete
                  ? "0 8px 20px rgba(30,107,92,0.35)"
                  : "none",
              }}
            >
              {verifying ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {t.pin.verifying}
                </>
              ) : (
                <>
                  <Lock className="h-4 w-4" />
                  {t.pin.confirm}
                </>
              )}
            </button>
          </div>
        </form>
        )}
      </div>

      {/* Animations */}
      <style>{`
        @keyframes pin-pulse {
          0%, 100% { transform: scale(1); opacity: 0.6; }
          50% { transform: scale(1.25); opacity: 0.2; }
        }
        @keyframes pin-shake {
          0%, 100% { transform: translateX(0); }
          20% { transform: translateX(-8px); }
          40% { transform: translateX(8px); }
          60% { transform: translateX(-5px); }
          80% { transform: translateX(5px); }
        }
        .pin-shake { animation: pin-shake 0.45s ease-in-out; }
      `}</style>
    </div>
  );
}
