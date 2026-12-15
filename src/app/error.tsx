"use client";

import { useEffect } from "react";
import { ErrorDisplay } from "@/components/site/error-display";
import { useLanguage } from "@/components/providers/language-provider";

interface ErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

/**
 * Route-level error boundary.
 * Security: never exposes error.message or stack to the user.
 * Only logs digest (opaque ID) in production for correlation.
 */
export default function Error({ error, reset }: ErrorProps) {
  const { locale } = useLanguage();

  useEffect(() => {
    if (process.env.NODE_ENV === "production") {
      // Production: only log the digest, never the message/stack
      console.error("App error digest:", error.digest ?? "no-digest");
    } else {
      console.error("App error:", error);
    }
  }, [error]);

  return (
    <div className="relative">
      <ErrorDisplay code="500" />
      {/* Hidden reset button for programmatic retry */}
      <button
        onClick={reset}
        className="sr-only"
        aria-label={locale === "ar" ? "إعادة المحاولة" : "Retry"}
        type="button"
      >
        {locale === "ar" ? "إعادة المحاولة" : "Retry"}
      </button>
    </div>
  );
}
