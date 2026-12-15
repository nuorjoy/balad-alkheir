"use client";

import { useEffect } from "react";

/**
 * Global error boundary — replaces the root layout on fatal errors.
 * Must be self-contained (own html/body) since the root layout may have crashed.
 *
 * Security:
 * - NEVER exposes error.message, stack trace, or digest to the user
 * - Logs only to server console (server-side), client-side logs are generic
 * - Bilingual content based on document language
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Log error safely — only the digest (opaque ID) is safe to correlate.
    // Never log error.message or stack to any user-visible surface.
    // In production, send digest to monitoring service (Sentry, etc.)
    if (process.env.NODE_ENV === "production") {
      // Production: only log the digest, not the message
      console.error("Global error digest:", error.digest ?? "no-digest");
    } else {
      // Dev: full error for debugging
      console.error("Global error:", error);
    }
  }, [error]);

  // Detect language from document or browser (best-effort, no throw)
  let isAr = true;
  try {
    if (typeof document !== "undefined") {
      isAr = document.documentElement.lang !== "en";
    } else if (typeof navigator !== "undefined") {
      isAr = navigator.language.startsWith("ar");
    }
  } catch {
    isAr = true;
  }

  const title = isAr ? "خطأ في الخادم" : "Server Error";
  const desc = isAr
    ? "حدث خطأ ما من جانبنا. فريقنا يعمل على إصلاح المشكلة في أسرع وقت."
    : "Something went wrong on our end. Our team is working to fix the issue as soon as possible.";
  const tryAgain = isAr ? "حاول مرة أخرى" : "Try Again";
  const backHome = isAr ? "العودة للرئيسية" : "Back to Home";
  const brandName = isAr ? "بلد الخير" : "Balad Alkheir";

  return (
    <html lang={isAr ? "ar" : "en"} dir={isAr ? "rtl" : "ltr"}>
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#0A2A24",
          color: "#FBF7F1",
          fontFamily: isAr
            ? "system-ui, 'Segoe UI', sans-serif"
            : "system-ui, -apple-system, sans-serif",
          padding: "1.5rem",
          textAlign: "center",
        }}
      >
        <div style={{ maxWidth: "32rem" }}>
          <h1
            style={{
              fontSize: "clamp(6rem, 20vw, 12rem)",
              fontWeight: 900,
              lineHeight: 1,
              margin: 0,
              background: "linear-gradient(135deg, #E89947 0%, #D45D3E 100%)",
              WebkitBackgroundClip: "text",
              backgroundClip: "text",
              WebkitTextFillColor: "transparent",
            }}
          >
            500
          </h1>
          <h2
            style={{
              fontSize: "1.875rem",
              fontWeight: 700,
              marginTop: "1rem",
              marginBottom: "1rem",
            }}
          >
            {title}
          </h2>
          <p style={{ opacity: 0.7, fontSize: "1.125rem", marginBottom: "2rem" }}>
            {desc}
          </p>
          <div
            style={{
              display: "flex",
              gap: "1rem",
              justifyContent: "center",
              flexWrap: "wrap",
            }}
          >
            <button
              onClick={reset}
              style={{
                background: "linear-gradient(135deg, #E89947 0%, #D97F3A 100%)",
                color: "white",
                padding: "0.75rem 1.5rem",
                borderRadius: "0.875rem",
                fontWeight: 700,
                border: "none",
                cursor: "pointer",
                fontSize: "1rem",
              }}
            >
              {tryAgain}
            </button>
            <a
              href="/"
              style={{
                background: "transparent",
                color: "#E89947",
                padding: "0.75rem 1.5rem",
                borderRadius: "0.875rem",
                fontWeight: 700,
                border: "2px solid #E89947",
                textDecoration: "none",
                fontSize: "1rem",
              }}
            >
              {backHome}
            </a>
          </div>
          <p style={{ marginTop: "2rem", opacity: 0.5, fontSize: "0.875rem" }}>
            {brandName}
          </p>
        </div>
      </body>
    </html>
  );
}
