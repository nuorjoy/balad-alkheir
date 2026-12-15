"use client";

import {
  useEffect,
  useReducer,
  useState,
  useCallback,
} from "react";
import QRCode from "qrcode";
import {
  ShieldCheck,
  ShieldAlert,
  Loader2,
  Lock,
  X,
  Copy,
  Check,
  Smartphone,
  Download,
  ArrowRight,
  CheckCircle2,
} from "lucide-react";
import { useAdminLanguage } from "@/lib/admin/admin-language-provider";
import { usePinGuard } from "@/components/admin/pin-dialog";
import { TwoFactorInput } from "@/components/admin/two-factor-input";
import { apiCall } from "@/lib/admin/use-fetch";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

// ============================================================
// SecurityTwoFactorCard — 2FA management UI shown in the
// Security tab of the Settings page.
// ------------------------------------------------------------
// PREMIUM MULTI-STEP WIZARD
//
// When 2FA is disabled:
//   User clicks "Enable 2FA" → opens a 3-step wizard modal:
//     Step 1: QR code display (with manual entry key + copy)
//     Step 2: 6-digit verification input (premium OTP input)
//     Step 3: Backup codes (8 codes, download/copy)
//
// When 2FA is enabled:
//   Shows status + "Disable" button (PIN-guarded) → opens a
//   modal asking for the 6-digit code to confirm disable.
// ============================================================

// The setup endpoint returns the otpauth URI in `qrCodeUrl` (not a
// data URL — we render the URI as a QR code client-side using the
// `qrcode` package).
interface SetupResponse {
  secret: string;
  qrCodeUrl: string;
  manualEntry: string;
}

interface VerifyResponse {
  success: boolean;
  backupCodes: string[];
}

type FetchState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "loaded"; enabled: boolean; hasBackupCodes: boolean }
  | { kind: "error"; message: string };

type FetchAction =
  | { type: "fetch-start" }
  | { type: "fetch-success"; enabled: boolean; hasBackupCodes: boolean }
  | { type: "fetch-error"; message: string };

function fetchReducer(state: FetchState, action: FetchAction): FetchState {
  switch (action.type) {
    case "fetch-start":
      return { kind: "loading" };
    case "fetch-success":
      return {
        kind: "loaded",
        enabled: action.enabled,
        hasBackupCodes: action.hasBackupCodes,
      };
    case "fetch-error":
      return { kind: "error", message: action.message };
  }
}

export function SecurityTwoFactorCard() {
  const { t, locale } = useAdminLanguage();
  const { requirePin } = usePinGuard();

  const [state, dispatch] = useReducer(fetchReducer, { kind: "loading" });
  const [setupModalOpen, setSetupModalOpen] = useState(false);
  const [disableModalOpen, setDisableModalOpen] = useState(false);

  const refresh = useCallback(() => {
    dispatch({ type: "fetch-start" });
    fetch("/api/admin/2fa/status", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("unauthorized");
        const data = (await res.json()) as { enabled?: boolean; hasBackupCodes?: boolean };
        dispatch({
          type: "fetch-success",
          enabled: !!data.enabled,
          hasBackupCodes: !!data.hasBackupCodes,
        });
      })
      .catch(() => {
        dispatch({ type: "fetch-success", enabled: false, hasBackupCodes: false });
      });
  }, []);

  // Initial fetch (sanctioned pattern: dispatch inside effect)
  useEffect(() => {
    refresh();
  }, [refresh]);

  const handleSetupSuccess = () => {
    setSetupModalOpen(false);
    refresh();
    toast.success(t.twoFactor.enabledSuccess);
  };

  const handleDisableSuccess = () => {
    setDisableModalOpen(false);
    refresh();
    toast.success(t.twoFactor.disabledSuccess);
  };

  const handleDisableClick = () => {
    // PIN guard before showing the disable modal.
    requirePin(() => {
      setDisableModalOpen(true);
    });
  };

  const enabled = state.kind === "loaded" ? state.enabled : false;

  return (
    <section className="pt-4 border-t border-brand-50">
      <div className="flex items-center gap-2 mb-4">
        <div className="w-9 h-9 rounded-lg bg-brand-50 flex items-center justify-center">
          <ShieldCheck className="h-5 w-5 text-brand-600" />
        </div>
        <h2 className="text-base font-bold text-ink">{t.twoFactor.title}</h2>
      </div>

      <div
        className={cn(
          "p-4 rounded-2xl border-2 flex items-start gap-3 transition",
          enabled
            ? "border-green-300 bg-green-50/40"
            : "border-brand-100 bg-cream/40"
        )}
      >
        <div
          className={cn(
            "w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0",
            enabled
              ? "bg-green-100 text-green-700"
              : "bg-brand-50 text-brand-600"
          )}
        >
          {enabled ? (
            <ShieldCheck className="h-6 w-6" />
          ) : (
            <ShieldAlert className="h-6 w-6" />
          )}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            <p className="text-sm font-bold text-ink">
              {t.twoFactor.title}
            </p>
            <span
              className={cn(
                "text-[10px] px-2 py-0.5 rounded-full font-bold",
                enabled
                  ? "bg-green-200 text-green-800"
                  : "bg-cream-dark text-ink-soft"
              )}
            >
              {enabled ? t.twoFactor.enabled : t.twoFactor.notEnabled}
            </span>
          </div>
          <p className="text-[11px] text-ink-soft/70 mb-3">
            {enabled
              ? locale === "ar"
                ? "حسابك محمي بمصادقة ثنائية. ستحتاج إلى رمز من تطبيق المصادقة عند كل تسجيل دخول."
                : "Your account is protected with 2FA. You'll need a code from your authenticator app at every login."
              : t.twoFactor.desc}
          </p>

          {enabled ? (
            <button
              type="button"
              onClick={handleDisableClick}
              className="bg-coral-500 hover:bg-coral-600 text-white !py-2 !px-4 !text-xs rounded-xl font-bold flex items-center gap-2 transition shadow-sm"
            >
              <Lock className="h-3.5 w-3.5" />
              {t.twoFactor.disable}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setSetupModalOpen(true)}
              className="btn-primary !py-2 !px-4 !text-xs"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {t.twoFactor.enable}
            </button>
          )}
        </div>
      </div>

      {/* Setup wizard modal (3 steps) */}
      {setupModalOpen && (
        <SetupTwoFactorWizard
          onClose={() => setSetupModalOpen(false)}
          onSuccess={handleSetupSuccess}
        />
      )}

      {/* Disable modal */}
      {disableModalOpen && (
        <DisableTwoFactorModal
          onClose={() => setDisableModalOpen(false)}
          onSuccess={handleDisableSuccess}
        />
      )}
    </section>
  );
}

// ============================================================
// SetupTwoFactorWizard — premium 3-step wizard
// ------------------------------------------------------------
// Step 1: QR code display (POST /api/admin/2fa/setup)
// Step 2: 6-digit verification (POST /api/admin/2fa/verify)
// Step 3: Backup codes display + download/copy
//
// setState is only ever called from inside async callbacks
// (never synchronously inside an effect body).
// ============================================================

type WizardStep = 1 | 2 | 3;

function SetupTwoFactorWizard({
  onClose,
  onSuccess,
}: {
  onClose: () => void;
  onSuccess: () => void;
}) {
  const { t, locale, dir } = useAdminLanguage();
  const isRtl = dir === "rtl";

  const [step, setStep] = useState<WizardStep>(1);
  const [setupData, setSetupData] = useState<SetupResponse | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  // Step 1 "Next" button is disabled until user explicitly acknowledges
  // they've scanned the QR (premium UX — they need time to scan).
  const [scanAcknowledged, setScanAcknowledged] = useState(false);

  // Body scroll lock + Escape (only allow escape if not verifying)
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !verifying) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose, verifying]);

  // Fetch the setup secret on mount. setState only fires inside
  // .then/.catch/.finally callbacks (sanctioned — NOT in the effect body).
  const setupErrorText = t.twoFactor.setupError;
  const commonErrorText = t.common.errorOccurred;
  useEffect(() => {
    let active = true;
    apiCall<SetupResponse>("/api/admin/2fa/setup", "POST")
      .then((res) => {
        if (!active) return;
        if (res.success && res.data) {
          setSetupData(res.data);
        } else {
          setError(res.error || setupErrorText);
        }
      })
      .catch(() => {
        if (active) setError(commonErrorText);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [setupErrorText, commonErrorText]);

  // Convert the otpauth URI into a QR data URL using the `qrcode`
  // package. Uses brand colors for a premium look.
  useEffect(() => {
    if (!setupData) return;
    let active = true;
    QRCode.toDataURL(setupData.qrCodeUrl, {
      width: 240,
      margin: 2,
      color: {
        // Brand primary color — the QR dots match the organization's
        // signature green so the code feels native to the brand.
        dark: "#1E6B5C", // brand-500
        light: "#FFFFFF", // white background
      },
      errorCorrectionLevel: "H",
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [setupData]);

  const handleVerify = async (code: string) => {
    if (code.length !== 6) return;
    setVerifying(true);
    setError(null);
    const res = await apiCall<VerifyResponse>("/api/admin/2fa/verify", "POST", {
      token: code,
    });
    setVerifying(false);
    if (res.success && res.data?.success) {
      setBackupCodes(res.data.backupCodes || []);
      setStep(3);
    } else {
      setError(res.error || t.twoFactor.invalidCode);
    }
  };

  const handleCopySecret = async () => {
    if (!setupData) return;
    try {
      await navigator.clipboard.writeText(setupData.manualEntry);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error(commonErrorText);
    }
  };

  const handleCopyAll = async () => {
    if (backupCodes.length === 0) return;
    try {
      await navigator.clipboard.writeText(backupCodes.join("\n"));
      toast.success(t.twoFactor.backupCopied);
    } catch {
      toast.error(commonErrorText);
    }
  };

  const handleDownload = () => {
    if (backupCodes.length === 0) return;
    const header =
      locale === "ar"
        ? "رموز النسخ الاحتياطي للمصادقة الثنائية — بلد الخير\n" +
          "احفظ هذه الرموز في مكان آمن. كل رمز يُستخدم مرة واحدة.\n" +
          "========================================\n\n"
        : "Balad Alkheir — Two-Factor Authentication Backup Codes\n" +
          "Save these codes in a safe place. Each code can be used once.\n" +
          "========================================\n\n";
    const blob = new Blob([header + backupCodes.join("\n")], {
      type: "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "balad-alkheir-2fa-backup-codes.txt";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success(t.twoFactor.codesDownloaded);
  };

  // Step labels
  const stepLabels = [
    locale === "ar" ? "QR" : "QR",
    locale === "ar" ? "تحقق" : "Verify",
    locale === "ar" ? "نسخ احتياطي" : "Backup",
  ];

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      dir={dir}
    >
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-md"
        onClick={() => {
          if (!verifying) onClose();
        }}
      />
      <div className="relative w-full max-w-md rounded-3xl overflow-hidden shadow-2xl bg-white max-h-[92vh] overflow-y-auto admin-scrollbar">
        {/* Header — brand gradient */}
        <div
          className="relative px-5 pt-5 pb-5 text-center"
          style={{
            background:
              "linear-gradient(135deg, var(--brand-800) 0%, var(--brand-500) 55%, var(--brand-400) 100%)",
            color: "white",
          }}
        >
          <button
            type="button"
            onClick={() => {
              if (!verifying) onClose();
            }}
            disabled={verifying}
            aria-label={t.common.close}
            className="absolute top-3 ltr:right-3 rtl:left-3 w-9 h-9 rounded-xl flex items-center justify-center bg-white/10 hover:bg-white/20 text-white transition disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>

          <div className="relative w-14 h-14 mx-auto mb-2.5">
            <div
              className="relative w-14 h-14 rounded-2xl flex items-center justify-center"
              style={{
                background: "linear-gradient(135deg, var(--gold-400), var(--gold-500))",
                boxShadow: "0 8px 24px rgba(232,153,71,0.45)",
              }}
            >
              <Smartphone className="h-6 w-6 text-white" />
            </div>
          </div>

          <h2 className="text-base font-bold mb-1">{t.twoFactor.setupTitle}</h2>
          <p className="text-[11px] text-white/75 px-4">{t.twoFactor.setupHint}</p>

          {/* Step indicator (1 → 2 → 3) */}
          <div className="flex items-center justify-center gap-2 mt-4">
            {[1, 2, 3].map((s, idx) => {
              const isActive = step === s;
              const isDone = step > s;
              return (
                <div key={s} className="flex items-center gap-2">
                  <div
                    className={cn(
                      "w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold transition-all",
                      isActive && "bg-white text-brand-700 ring-2 ring-white/40",
                      isDone && "bg-green-400 text-white",
                      !isActive && !isDone && "bg-white/15 text-white/70"
                    )}
                  >
                    {isDone ? (
                      <CheckCircle2 className="h-4 w-4" />
                    ) : (
                      s
                    )}
                  </div>
                  {idx < 2 && (
                    <div
                      className={cn(
                        "w-6 h-0.5 rounded-full transition-all",
                        isDone ? "bg-green-400" : "bg-white/20"
                      )}
                    />
                  )}
                </div>
              );
            })}
          </div>
          <div className="flex items-center justify-center gap-6 mt-1.5">
            {stepLabels.map((label, idx) => (
              <span
                key={idx}
                className={cn(
                  "text-[10px] font-medium transition-all",
                  step === idx + 1 ? "text-white" : "text-white/50"
                )}
              >
                {label}
              </span>
            ))}
          </div>
        </div>

        {/* Body — renders the current step */}
        <div className="p-5">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-brand-500" />
              <p className="text-sm text-ink-soft mt-3">{t.common.loading}</p>
            </div>
          ) : step === 1 ? (
            <Step1QR
              setupData={setupData}
              qrDataUrl={qrDataUrl}
              copied={copied}
              onCopySecret={handleCopySecret}
              scanAcknowledged={scanAcknowledged}
              onAcknowledge={() => setScanAcknowledged(true)}
              onNext={() => {
                setError(null);
                setStep(2);
              }}
              onCancel={onClose}
              t={t}
              isRtl={isRtl}
            />
          ) : step === 2 ? (
            <Step2Verify
              error={error}
              verifying={verifying}
              onSubmit={handleVerify}
              onBack={() => {
                setError(null);
                setStep(1);
              }}
              t={t}
              isRtl={isRtl}
            />
          ) : step === 3 ? (
            <Step3BackupCodes
              codes={backupCodes}
              onCopyAll={handleCopyAll}
              onDownload={handleDownload}
              onConfirm={onSuccess}
              t={t}
              isRtl={isRtl}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}

// ============================================================
// Step 1 — QR Code Display
// ============================================================

function Step1QR({
  setupData,
  qrDataUrl,
  copied,
  onCopySecret,
  scanAcknowledged,
  onAcknowledge,
  onNext,
  onCancel,
  t,
  isRtl,
}: {
  setupData: SetupResponse | null;
  qrDataUrl: string | null;
  copied: boolean;
  onCopySecret: () => void;
  scanAcknowledged: boolean;
  onAcknowledge: () => void;
  onNext: () => void;
  onCancel: () => void;
  t: ReturnType<typeof useAdminLanguage>["t"];
  isRtl: boolean;
}) {
  if (!setupData) {
    return (
      <div className="text-center py-8">
        <p className="text-sm text-coral-600">{t.twoFactor.setupError}</p>
        <button
          type="button"
          onClick={onCancel}
          className="mt-4 px-4 py-2 rounded-xl bg-cream hover:bg-cream-dark text-ink text-sm font-bold"
        >
          {t.common.close}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Title + instructions */}
      <div className="text-center">
        <h3 className="text-base font-bold text-ink mb-1">
          {t.twoFactor.step1Title}
        </h3>
        <p className="text-xs text-ink-soft px-2">{t.twoFactor.step1Hint}</p>
      </div>

      {/* QR code */}
      <div className="flex flex-col items-center gap-3">
        <div
          className="p-2.5 bg-white rounded-2xl border-2 border-brand-100 shadow-sm"
          style={{
            boxShadow:
              "0 8px 24px -8px rgba(30,107,92,0.25), inset 0 0 0 4px rgba(30,107,92,0.04)",
          }}
        >
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt="QR code"
              width={176}
              height={176}
              className="rounded-lg"
            />
          ) : (
            <div className="w-[176px] h-[176px] flex items-center justify-center text-ink-soft text-xs">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
          )}
        </div>
      </div>

      {/* Manual entry */}
      <div className="p-3 rounded-xl bg-cream/60 border border-brand-50">
        <p className="text-[11px] font-bold text-ink mb-2">
          {t.twoFactor.orManual}
        </p>
        <div className="flex items-center gap-2">
          <code
            dir="ltr"
            className="flex-1 text-xs font-mono text-ink bg-white px-2 py-1.5 rounded border border-brand-100 break-all"
          >
            {setupData.manualEntry}
          </code>
          <button
            type="button"
            onClick={onCopySecret}
            className="w-9 h-9 rounded-lg bg-white border border-brand-100 hover:bg-brand-50 text-brand-600 flex items-center justify-center transition flex-shrink-0"
            aria-label={t.common.copy}
          >
            {copied ? (
              <Check className="h-4 w-4 text-green-600" />
            ) : (
              <Copy className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {/* Acknowledge checkbox */}
      <label className="flex items-center gap-2 cursor-pointer p-2 rounded-lg hover:bg-cream/40 transition">
        <button
          type="button"
          onClick={onAcknowledge}
          className={cn(
            "w-5 h-5 rounded-md flex items-center justify-center transition flex-shrink-0 border-2",
            scanAcknowledged
              ? "bg-brand-500 border-brand-500 text-white"
              : "bg-white border-brand-200 hover:border-brand-400"
          )}
          aria-pressed={scanAcknowledged}
        >
          {scanAcknowledged && <Check className="h-3 w-3" />}
        </button>
        <span className="text-xs text-ink-soft">
          {t.twoFactor.scannedAck}
        </span>
      </label>

      {/* Actions */}
      <div className="flex items-center justify-between gap-2 pt-2 border-t border-brand-50">
        <button
          type="button"
          onClick={onCancel}
          className="btn-secondary !py-2.5 !px-5 !text-sm"
        >
          {t.common.cancel}
        </button>
        <button
          type="button"
          onClick={onNext}
          disabled={!scanAcknowledged}
          className="btn-primary !py-2.5 !px-5 !text-sm disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
        >
          {t.twoFactor.next}
          <ArrowRight className={cn("h-4 w-4", isRtl && "rotate-180")} />
        </button>
      </div>
    </div>
  );
}

// ============================================================
// Step 2 — Enter Verification Code
// ============================================================

function Step2Verify({
  error,
  verifying,
  onSubmit,
  onBack,
  t,
  isRtl,
}: {
  error: string | null;
  verifying: boolean;
  onSubmit: (code: string) => void;
  onBack: () => void;
  t: ReturnType<typeof useAdminLanguage>["t"];
  isRtl: boolean;
}) {
  const [code, setCode] = useState("");
  const isComplete = code.length === 6;

  return (
    <div className="space-y-5">
      {/* Title + instructions */}
      <div className="text-center">
        <h3 className="text-base font-bold text-ink mb-1">
          {t.twoFactor.step2Title}
        </h3>
        <p className="text-xs text-ink-soft px-2">{t.twoFactor.step2Hint}</p>
      </div>

      {/* OTP input — premium 6-digit */}
      <TwoFactorInput
        error={error}
        disabled={verifying}
        onSubmit={onSubmit}
        onChange={setCode}
        label={t.twoFactor.enterCode}
        autoSubmit={false}
      />

      {verifying && (
        <p className="text-xs text-ink-soft flex items-center justify-center gap-1.5">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          {t.twoFactor.verifying}
        </p>
      )}

      {/* Actions */}
      <div className="flex items-center justify-between gap-2 pt-2 border-t border-brand-50">
        <button
          type="button"
          onClick={onBack}
          disabled={verifying}
          className="btn-secondary !py-2.5 !px-5 !text-sm disabled:opacity-50 flex items-center gap-1.5"
        >
          <ArrowRight className={cn("h-4 w-4", isRtl && "rotate-180")} />
          {t.twoFactor.prev}
        </button>
        <button
          type="button"
          onClick={() => isComplete && onSubmit(code)}
          disabled={!isComplete || verifying}
          className="btn-primary !py-2.5 !px-5 !text-sm disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
        >
          {verifying ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              {t.twoFactor.verifying}
            </>
          ) : (
            <>
              <ShieldCheck className="h-4 w-4" />
              {t.twoFactor.verifyEnable}
            </>
          )}
        </button>
      </div>
    </div>
  );
}

// ============================================================
// Step 3 — Backup Codes
// ============================================================

function Step3BackupCodes({
  codes,
  onCopyAll,
  onDownload,
  onConfirm,
  t,
  isRtl,
}: {
  codes: string[];
  onCopyAll: () => void;
  onDownload: () => void;
  onConfirm: () => void;
  t: ReturnType<typeof useAdminLanguage>["t"];
  isRtl: boolean;
}) {
  const [downloaded, setDownloaded] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleDownload = () => {
    onDownload();
    setDownloaded(true);
  };

  const handleCopy = () => {
    onCopyAll();
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="space-y-5">
      {/* Title + instructions */}
      <div className="text-center">
        <div className="w-12 h-12 mx-auto mb-2 rounded-2xl bg-green-100 text-green-600 flex items-center justify-center">
          <CheckCircle2 className="h-6 w-6" />
        </div>
        <h3 className="text-base font-bold text-ink mb-1">
          {t.twoFactor.step3Title}
        </h3>
        <p className="text-xs text-ink-soft px-2">{t.twoFactor.step3Hint}</p>
      </div>

      {/* Warning */}
      <div className="p-3 rounded-xl bg-coral-400/10 border border-coral-400/30 text-coral-700 text-[11px] font-medium">
        {t.twoFactor.backupWarning}
      </div>

      {/* Codes grid — 2 cols × 4 rows */}
      {codes.length > 0 ? (
        <div className="grid grid-cols-2 gap-2" dir="ltr">
          {codes.map((code, i) => (
            <div
              key={i}
              className="px-3 py-2.5 rounded-lg bg-cream/60 border border-brand-50 font-mono text-base font-bold text-ink text-center"
            >
              {code}
            </div>
          ))}
        </div>
      ) : (
        <div className="text-center text-sm text-ink-soft py-4">
          {t.common.noData}
        </div>
      )}

      {/* Quick actions */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={handleDownload}
          className={cn(
            "py-2.5 px-3 rounded-xl font-bold text-xs transition flex items-center justify-center gap-1.5",
            downloaded
              ? "bg-green-100 text-green-700"
              : "bg-cream hover:bg-cream-dark text-ink"
          )}
        >
          {downloaded ? (
            <Check className="h-3.5 w-3.5" />
          ) : (
            <Download className="h-3.5 w-3.5" />
          )}
          {t.twoFactor.downloadCodes}
        </button>
        <button
          type="button"
          onClick={handleCopy}
          className={cn(
            "py-2.5 px-3 rounded-xl font-bold text-xs transition flex items-center justify-center gap-1.5",
            copied
              ? "bg-green-100 text-green-700"
              : "bg-cream hover:bg-cream-dark text-ink"
          )}
        >
          {copied ? (
            <Check className="h-3.5 w-3.5" />
          ) : (
            <Copy className="h-3.5 w-3.5" />
          )}
          {t.twoFactor.copyAll}
        </button>
      </div>

      {/* Confirm */}
      <button
        type="button"
        onClick={onConfirm}
        className="w-full py-3 px-4 rounded-xl text-white font-bold text-sm transition flex items-center justify-center gap-2"
        style={{
          background: "linear-gradient(135deg, var(--brand-500) 0%, var(--brand-400) 100%)",
          boxShadow: "0 8px 20px rgba(30,107,92,0.35)",
        }}
      >
        <Check className="h-4 w-4" />
        {t.twoFactor.savedAndEnable}
        <ArrowRight className={cn("h-4 w-4", isRtl && "rotate-180")} />
      </button>
    </div>
  );
}

// ============================================================
// DisableTwoFactorModal — asks for a 6-digit code (or backup code),
// disables 2FA on success.
// ============================================================

function DisableTwoFactorModal({
  onClose,
  onSuccess,
}: {
  onClose: () => void;
  onSuccess: () => void;
}) {
  const { t, dir } = useAdminLanguage();
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !verifying) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose, verifying]);

  const handleVerify = async (code: string) => {
    if (code.length < 6) return;
    setVerifying(true);
    setError(null);
    const res = await apiCall<{ success: boolean }>(
      "/api/admin/2fa/disable",
      "POST",
      { token: code }
    );
    setVerifying(false);
    if (res.success && res.data?.success) {
      onSuccess();
    } else {
      setError(res.error || t.twoFactor.invalidCode);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      dir={dir}
    >
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-md"
        onClick={() => {
          if (!verifying) onClose();
        }}
      />
      {/* Disable modal header — compact to match the setup wizard */}
      <div className="relative w-full max-w-sm rounded-3xl overflow-hidden shadow-2xl bg-white">
        {/* Header (coral — destructive) */}
        <div
          className="relative px-5 pt-5 pb-5 text-center"
          style={{
            background:
              "linear-gradient(135deg, #6B1F14 0%, #D45D3E 55%, #B84A30 100%)",
            color: "white",
          }}
        >
          <button
            type="button"
            onClick={() => {
              if (!verifying) onClose();
            }}
            disabled={verifying}
            aria-label={t.common.close}
            className="absolute top-3 ltr:right-3 rtl:left-3 w-9 h-9 rounded-xl flex items-center justify-center bg-white/10 hover:bg-white/20 text-white transition disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
          <div className="w-14 h-14 mx-auto mb-2.5 rounded-2xl bg-white/15 flex items-center justify-center">
            <ShieldAlert className="h-6 w-6 text-white" />
          </div>
          <h2 className="text-base font-bold mb-1">{t.twoFactor.disable}</h2>
          <p className="text-[11px] text-white/75 px-4">{t.twoFactor.enterCode}</p>
        </div>

        <div className="p-5 space-y-4">
          <TwoFactorInput
            error={error}
            disabled={verifying}
            onSubmit={handleVerify}
            label={t.twoFactor.enterCode}
          />
          <p className="text-[11px] text-ink-soft/70 text-center">
            {t.twoFactor.orUseBackup}
          </p>
          {verifying && (
            <p className="text-xs text-ink-soft flex items-center justify-center gap-1.5">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              {t.twoFactor.verifying}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
