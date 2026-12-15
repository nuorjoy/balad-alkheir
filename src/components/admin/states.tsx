"use client";

import { Loader2 } from "lucide-react";
import { useAdminLanguage } from "@/lib/admin/admin-language-provider";

export function LoadingState({ message }: { message?: string }) {
  // Bilingual fallback — "Loading..." in the admin's active locale.
  const { t } = useAdminLanguage();
  const text = message ?? t.common.loading;
  return (
    <div className="flex items-center justify-center py-16">
      <div className="text-center">
        <Loader2 className="h-8 w-8 animate-spin text-brand-500 mx-auto mb-3" />
        <p className="text-sm text-ink-soft">{text}</p>
      </div>
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message?: string;
  onRetry?: () => void;
}) {
  // Bilingual strings — error message and retry label follow the
  // admin's active locale (previously hardcoded Arabic-only).
  const { t, locale } = useAdminLanguage();
  const text = message ?? t.common.errorOccurred;
  const retryLabel = locale === "ar" ? "إعادة المحاولة" : "Retry";
  return (
    <div className="flex items-center justify-center py-16">
      <div className="text-center">
        <div className="w-12 h-12 rounded-full bg-coral-400/10 flex items-center justify-center mx-auto mb-3">
          <span className="text-coral-500 text-xl">!</span>
        </div>
        <p className="text-sm text-ink-soft mb-3">{text}</p>
        {onRetry && (
          <button
            onClick={onRetry}
            className="text-sm text-brand-600 hover:underline font-medium"
          >
            {retryLabel}
          </button>
        )}
      </div>
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  message,
  action,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  message?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-center py-16">
      <div className="text-center max-w-sm">
        <div className="w-16 h-16 rounded-2xl bg-brand-50 flex items-center justify-center mx-auto mb-4">
          <Icon className="h-8 w-8 text-brand-300" />
        </div>
        <h3 className="font-bold text-ink mb-1">{title}</h3>
        {message && <p className="text-sm text-ink-soft mb-4">{message}</p>}
        {action}
      </div>
    </div>
  );
}
