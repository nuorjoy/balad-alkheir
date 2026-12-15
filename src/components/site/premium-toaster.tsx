"use client";

import { useEffect, useState } from "react";
import { Toaster as Sonner, ToasterProps } from "sonner";

// ============================================================
// PremiumToaster — unified toast experience (site + admin)
// ------------------------------------------------------------
// One premium toast design everywhere:
//   • Direction-aware — mirrors the page dir (RTL ↔ LTR) live by
//     observing <html dir>, and flips the anchor corner to feel
//     native in both Arabic and English
//   • TOP ANCHOR (user round 10): notifications surface at the
//     TOP of the viewport — direction-mirrored corners (top-left
//     in RTL, top-right in LTR) so they appear at the natural
//     reading-start edge, immediately visible without scrolling
//     or squinting at the page bottom. The premium card design
//     (rounded-2xl surfaces, accent ring, soft shadow) slides in
//     from the anchored corner and floats above every layer.
//   • Brand design — rounded-2xl surfaces, colored accent ring,
//     bold titles, soft description, premium shadow
//   • Works in light AND dark mode (dark counterparts live in
//     globals.css under `.dark [data-sonner-toast]`)
// ============================================================

type Dir = "rtl" | "ltr";

function usePageDir(): Dir {
  const [dir, setDir] = useState<Dir>("rtl");

  useEffect(() => {
    const read = () => {
      const value = document.documentElement.getAttribute("dir");
      setDir(value === "ltr" ? "ltr" : "rtl");
    };
    read();
    // Re-read whenever a language provider toggles the html attrs
    const observer = new MutationObserver(read);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["dir"],
    });
    return () => observer.disconnect();
  }, []);

  return dir;
}

export function PremiumToaster(props: ToasterProps) {
  const dir = usePageDir();

  return (
    <Sonner
      dir={dir}
      // TOP placement (user round 10) — mirrored per direction:
      // top-left for RTL (reading starts right, so the far corner
      // is left), top-right for LTR. Immediately visible, never
      // buried under the fold.
      position={dir === "rtl" ? "top-left" : "top-right"}
      richColors
      closeButton
      expand
      duration={4000}
      gap={10}
      toastOptions={{
        classNames: {
          toast:
            "!rounded-2xl !border !font-medium !text-sm !overflow-hidden " +
            "!shadow-[0_12px_40px_-10px_rgba(6,26,22,0.35)] " +
            "!backdrop-blur-sm",
          title: "!font-bold !text-sm !tracking-tight",
          description: "!text-xs !opacity-80 !leading-relaxed",
          actionButton:
            "!rounded-xl !font-bold !text-xs !px-3 !py-1.5",
          cancelButton:
            "!rounded-xl !font-bold !text-xs !px-3 !py-1.5",
          closeButton:
            "!opacity-40 hover:!opacity-100 !transition-opacity",
          icon: "!w-5 !h-5",
        },
        style: {
          borderInlineStartWidth: "4px",
        },
      }}
      {...props}
    />
  );
}

export { PremiumToaster as Toaster };
