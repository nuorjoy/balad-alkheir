"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

// ============================================================
// HashScrollHandler — reliable anchor scrolling for `/#section`
// links across the site.
//
// Why this exists: Next.js App Router updates the URL hash via
// history.pushState (no native `hashchange` event) and its
// built-in hash scrolling races against client-side rendering
// (preloader, reveal-on-scroll observers) — so clicking
// "عن المنظمة" changed the URL but never scrolled.
//
// Covered cases:
//  1. Cross-page navigation: /privacy → /#about — the pathname
//     effect scrolls once the target element exists (retries
//     while the page renders).
//  2. Same-page hash clicks via <Link>: a one-time pushState
//     wrapper emits an `app:hashchange` custom event (the same
//     technique Google Analytics uses) and we scroll on it.
//  3. Plain native anchors (<a href="#x">): the browser fires a
//     real `hashchange` — also handled.
//
// The handler is idempotent and renders nothing.
// ============================================================

const MAX_ATTEMPTS = 30; // 30 × 100ms = 3s of render-time tolerance

function scrollToHash(hash: string, attempt = 0): void {
  const id = decodeURIComponent(hash.replace(/^#/, ""));
  if (!id) return;
  const el = document.getElementById(id);
  if (el) {
    // scroll-margin-top (globals.css) offsets the fixed navbar.
    el.scrollIntoView({ behavior: "smooth", block: "start" });
  } else if (attempt < MAX_ATTEMPTS) {
    window.setTimeout(() => scrollToHash(hash, attempt + 1), 100);
  }
}

export function HashScrollHandler() {
  const pathname = usePathname();

  // 1) After a route change — scroll to the hash in the URL.
  useEffect(() => {
    if (!window.location.hash) return;
    const hash = window.location.hash;
    const t = window.setTimeout(() => scrollToHash(hash), 60);
    return () => window.clearTimeout(t);
  }, [pathname]);

  // 2) Same-page hash navigation (pushState) + 3) native anchors.
  useEffect(() => {
    type PatchedPushState = History["pushState"] & {
      __hashScrollPatched?: boolean;
    };

    const original = history.pushState.bind(history) as PatchedPushState;
    if (!original.__hashScrollPatched) {
      const wrapped = function (
        this: History,
        ...args: Parameters<History["pushState"]>
      ) {
        original(...args);
        window.dispatchEvent(new CustomEvent("app:hashchange"));
      } as PatchedPushState;
      wrapped.__hashScrollPatched = true;
      history.pushState = wrapped;
    }

    const onHashNav = () => {
      if (window.location.hash) scrollToHash(window.location.hash);
    };
    window.addEventListener("app:hashchange", onHashNav);
    window.addEventListener("hashchange", onHashNav);
    return () => {
      window.removeEventListener("app:hashchange", onHashNav);
      window.removeEventListener("hashchange", onHashNav);
      // NOTE: the pushState wrapper is intentionally NOT removed —
      // it's idempotent (guarded flag) and other modules may rely
      // on the custom event between remounts.
    };
  }, []);

  return null;
}
