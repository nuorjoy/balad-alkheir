"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { useLanguage } from "@/components/providers/language-provider";
import { useSiteSettings } from "@/components/providers/site-settings-provider";

/**
 * Preloader shown on first paint to prevent white screen.
 * Hides automatically after mount + short delay.
 * Uses the original design (logo + pulse animation + loading bar).
 */
export function Preloader() {
  const [hidden, setHidden] = useState(false);
  const { t } = useLanguage();
  const { logoPath } = useSiteSettings();

  useEffect(() => {
    // Hide shortly after mount — the React tree has hydrated by then.
    const t1 = window.setTimeout(() => setHidden(true), 300);
    // Fallback: force hide after 2s no matter what
    const t2 = window.setTimeout(() => setHidden(true), 2000);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, []);

  return (
    <div
      className={`preloader ${hidden ? "hidden" : ""}`}
      role="status"
      aria-live="polite"
      aria-busy={!hidden}
    >
      <Image
        src={logoPath}
        alt={t.nav.brandName}
        width={80}
        height={80}
        className="loader-logo"
        priority
      />
      <div className="loader-text font-display">{t.nav.brandName}</div>
      <div className="loader-bar" />
    </div>
  );
}
