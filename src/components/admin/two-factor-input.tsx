"use client";

import {
  useCallback,
  useEffect,
  useReducer,
  useRef,
  type ClipboardEvent,
  type KeyboardEvent,
} from "react";
import { cn } from "@/lib/utils";
import { useAdminLanguage } from "@/lib/admin/admin-language-provider";

// ============================================================
// TwoFactorInput — premium 6-digit OTP input
// ------------------------------------------------------------
// - 6 input boxes, auto-advance on type
// - Backspace clears current box, then jumps to previous
// - Arrow Left/Right navigation (RTL-aware)
// - Paste: distributes digits across boxes
// - Shake + clear on error (when `error` prop flips)
// - Calls `onComplete(code)` when all 6 digits are filled
// - Calls `onClear()` when the boxes become empty
//
// Designed to be reused:
//   - Login 2FA screen
//   - Settings → Security → Enable 2FA modal
//   - Settings → Security → Disable 2FA modal
//
// `value` is uncontrolled internally — use the `onComplete` callback
// to read the assembled code. Pass `error` (string|true) to trigger a
// shake animation and reset.
// ============================================================

const TOTP_LENGTH = 6;

interface TwoFactorInputProps {
  /** Triggered whenever the full code is filled (6 digits). */
  onComplete?: (code: string) => void;
  /** Triggered whenever the code becomes incomplete / empty. */
  onChange?: (code: string) => void;
  /** Set to a truthy value to shake + reset (treated as a "reset signal"). */
  error?: string | boolean | null;
  /** Disable all inputs (e.g. during verification). */
  disabled?: boolean;
  /** Auto-submit when all 6 digits are filled. Default true. */
  autoSubmit?: boolean;
  /** Called when the boxes are filled AND autoSubmit is true. */
  onSubmit?: (code: string) => void;
  /** Optional label (bilingual handled by caller via i18n). */
  label?: string;
  /** Show a "1 2 3 4 5 6" hint under the boxes. Default false. */
  hint?: boolean;
  /** Force input type to text (visible digits) instead of password. Default false (digits are visible). */
  masked?: boolean;
  /** Auto-focus on mount. Default true. */
  autoFocus?: boolean;
  className?: string;
}

// Reducer state — keeps digits + shake flag together so we can drive
// transitions from a single dispatch call (sanctioned pattern that
// avoids setState-in-effect lint errors).
interface InputState {
  digits: string[];
  shake: boolean;
  // Monotonic counter that bumps every time `error` flips truthy — used
  // as an effect dependency so the effect can fire-and-forget timers
  // without calling setState synchronously in its body.
  errorTick: number;
}

type InputAction =
  | { type: "set-digit"; idx: number; value: string }
  | { type: "set-batch"; start: number; chars: string[] }
  | { type: "clear" }
  | { type: "clear-and-shake" }
  | { type: "stop-shake" }
  | { type: "report-error" };

function init(): InputState {
  return {
    digits: Array(TOTP_LENGTH).fill(""),
    shake: false,
    errorTick: 0,
  };
}

function reducer(state: InputState, action: InputAction): InputState {
  switch (action.type) {
    case "set-digit": {
      const next = [...state.digits];
      next[action.idx] = action.value;
      return { ...state, digits: next };
    }
    case "set-batch": {
      const next = [...state.digits];
      let cursor = action.start;
      for (const ch of action.chars) {
        if (cursor >= TOTP_LENGTH) break;
        next[cursor] = ch;
        cursor++;
      }
      return { ...state, digits: next };
    }
    case "clear":
      return { ...state, digits: Array(TOTP_LENGTH).fill("") };
    case "clear-and-shake":
      return {
        ...state,
        digits: Array(TOTP_LENGTH).fill(""),
        shake: true,
        errorTick: state.errorTick + 1,
      };
    case "stop-shake":
      return { ...state, shake: false };
    case "report-error":
      // Bump errorTick so the effect can react to a new error even if
      // shake was already true. Digits are cleared too.
      return {
        ...state,
        digits: Array(TOTP_LENGTH).fill(""),
        shake: true,
        errorTick: state.errorTick + 1,
      };
    default:
      return state;
  }
}

export function TwoFactorInput({
  onComplete,
  onChange,
  error,
  disabled,
  autoSubmit = true,
  onSubmit,
  label,
  hint = false,
  masked = false,
  autoFocus = true,
  className,
}: TwoFactorInputProps) {
  const { dir } = useAdminLanguage();
  const isRtl = dir === "rtl";

  const [state, dispatch] = useReducer(reducer, undefined, init);
  const { digits, shake } = state;
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);

  // ---------- Auto-focus on mount ----------
  useEffect(() => {
    if (!autoFocus) return;
    const id = window.setTimeout(() => {
      inputsRef.current[0]?.focus();
      inputsRef.current[0]?.select();
    }, 80);
    return () => window.clearTimeout(id);
  }, [autoFocus]);

  // ---------- React to error prop changes via ref comparison ----------
  // We track the previous error value in a ref and, when it flips from
  // falsy → truthy, dispatch a "report-error" action. Dispatching is
  // the sanctioned pattern (vs. calling setState synchronously).
  const prevErrorRef = useRef<string | boolean | null | undefined>(undefined);
  useEffect(() => {
    const hadError = !!prevErrorRef.current;
    const hasError = !!error;
    prevErrorRef.current = error;
    if (!hadError && hasError) {
      dispatch({ type: "report-error" });
    }
  }, [error]);

  // ---------- Stop shake after 500ms ----------
  useEffect(() => {
    if (!shake) return;
    const id = window.setTimeout(() => {
      dispatch({ type: "stop-shake" });
    }, 500);
    return () => window.clearTimeout(id);
  }, [shake, state.errorTick]);

  // ---------- Refocus first box when error tick bumps ----------
  useEffect(() => {
    if (state.errorTick === 0) return;
    const id = window.setTimeout(() => {
      inputsRef.current[0]?.focus();
      inputsRef.current[0]?.select();
    }, 60);
    return () => window.clearTimeout(id);
  }, [state.errorTick]);

  const isComplete = digits.every((d) => d.length === 1);

  // ---------- Notify parent of changes (debounced via rAF) ----------
  const notifyRef = useRef<number | null>(null);
  const notify = useCallback(
    (next: string[]) => {
      if (notifyRef.current !== null) {
        window.cancelAnimationFrame(notifyRef.current);
      }
      notifyRef.current = window.requestAnimationFrame(() => {
        const code = next.join("");
        onChange?.(code);
        if (code.length === TOTP_LENGTH) {
          onComplete?.(code);
          if (autoSubmit) onSubmit?.(code);
        }
      });
    },
    [autoSubmit, onChange, onComplete, onSubmit]
  );

  // ---------- Focus helpers ----------
  const focusBox = (idx: number) => {
    const clamped = Math.max(0, Math.min(TOTP_LENGTH - 1, idx));
    const el = inputsRef.current[clamped];
    if (el) {
      el.focus();
      el.select();
    }
  };

  // ---------- Handle digit input ----------
  const handleChange = (idx: number, raw: string) => {
    const cleaned = raw.replace(/\D/g, "");
    if (cleaned === "") {
      dispatch({ type: "set-digit", idx, value: "" });
      const next = [...digits];
      next[idx] = "";
      notify(next);
      return;
    }
    // Multi-digit (paste-as-they-type) — distribute
    if (cleaned.length > 1) {
      const incoming = cleaned.split("");
      dispatch({ type: "set-batch", start: idx, chars: incoming });
      const next = [...digits];
      let cursor = idx;
      for (const ch of incoming) {
        if (cursor >= TOTP_LENGTH) break;
        next[cursor] = ch;
        cursor++;
      }
      notify(next);
      const lastFilled = Math.min(idx + incoming.length, TOTP_LENGTH) - 1;
      if (idx + incoming.length >= TOTP_LENGTH) {
        focusBox(TOTP_LENGTH - 1);
      } else {
        focusBox(lastFilled + 1);
      }
      return;
    }
    // Single digit
    dispatch({ type: "set-digit", idx, value: cleaned });
    const next = [...digits];
    next[idx] = cleaned;
    notify(next);
    if (idx < TOTP_LENGTH - 1) focusBox(idx + 1);
  };

  // ---------- Handle backspace ----------
  const handleKeyDown = (
    idx: number,
    e: KeyboardEvent<HTMLInputElement>
  ) => {
    if (e.key === "Backspace") {
      if (digits[idx]) {
        // Let the change handler clear this box.
        return;
      }
      if (idx > 0) {
        e.preventDefault();
        dispatch({ type: "set-digit", idx: idx - 1, value: "" });
        const next = [...digits];
        next[idx - 1] = "";
        notify(next);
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
      if (isComplete && !disabled) {
        e.preventDefault();
        onSubmit?.(digits.join(""));
      }
      return;
    }
  };

  // ---------- Handle paste ----------
  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const text = e.clipboardData.getData("text").replace(/\D/g, "");
    if (!text) return;
    const incoming = text.slice(0, TOTP_LENGTH).split("");
    dispatch({ type: "set-batch", start: 0, chars: incoming });
    const next = [...digits];
    for (let i = 0; i < TOTP_LENGTH; i++) {
      next[i] = incoming[i] || "";
    }
    notify(next);
    const last = Math.min(incoming.length, TOTP_LENGTH) - 1;
    focusBox(last >= 0 ? last : 0);
    if (incoming.length >= TOTP_LENGTH) focusBox(TOTP_LENGTH - 1);
  };

  return (
    <div className={cn("w-full", className)}>
      {label && (
        <label className="block text-sm font-medium text-ink mb-2 text-center">
          {label}
        </label>
      )}
      <div
        className={cn(
          "flex items-center justify-between gap-2",
          shake && "two-factor-shake"
        )}
        dir="ltr"
      >
        {Array.from({ length: TOTP_LENGTH }).map((_, i) => (
          <input
            key={i}
            ref={(el) => {
              inputsRef.current[i] = el;
            }}
            type={masked ? "password" : "text"}
            inputMode="numeric"
            autoComplete={i === 0 ? "one-time-code" : "off"}
            maxLength={1}
            value={digits[i]}
            disabled={disabled}
            onChange={(e) => handleChange(i, e.target.value)}
            onKeyDown={(e) => handleKeyDown(i, e)}
            onPaste={handlePaste}
            onFocus={(e) => e.target.select()}
            aria-label={`OTP digit ${i + 1}`}
            className={cn(
              "w-12 h-14 sm:w-14 sm:h-16 rounded-xl text-center text-2xl font-bold",
              "border-2 outline-none transition-all",
              "bg-cream focus:bg-white dark:bg-cream-dark dark:focus:bg-[#1C3A33] dark:text-white",
              error
                ? "border-coral-400 text-coral-600"
                : digits[i]
                  ? "border-brand-500 text-brand-700 bg-brand-50/40"
                  : "border-brand-100 text-ink focus:border-brand-500",
              disabled && "opacity-60"
            )}
          />
        ))}
      </div>
      {hint && (
        <p className="mt-2 text-[11px] text-ink-soft/70 text-center">
          1 2 3 4 5 6
        </p>
      )}
      <style>{`
        @keyframes two-factor-shake {
          0%, 100% { transform: translateX(0); }
          20% { transform: translateX(-8px); }
          40% { transform: translateX(8px); }
          60% { transform: translateX(-5px); }
          80% { transform: translateX(5px); }
        }
        .two-factor-shake { animation: two-factor-shake 0.45s ease-in-out; }
      `}</style>
    </div>
  );
}

