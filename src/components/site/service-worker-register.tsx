"use client";

import { useEffect } from "react";

/**
 * Registers the service worker for offline support.
 * Only registers in production — in development, we unregister any
 * existing SW to avoid caching conflicts with HMR/dev server.
 */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!("serviceWorker" in navigator)) return;

    const isDev = process.env.NODE_ENV === "development";

    if (isDev) {
      // Unregister any existing SW in dev to prevent caching issues
      navigator.serviceWorker
        .getRegistrations()
        .then((registrations) => {
          registrations.forEach((reg) => reg.unregister());
        })
        .catch(() => {});
      return;
    }

    // Production: register SW after window load
    const register = () => {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .catch(() => {
          // Registration failed — silently ignore, site still works online
        });
    };

    if (document.readyState === "complete") {
      register();
    } else {
      window.addEventListener("load", register, { once: true });
      return () => window.removeEventListener("load", register);
    }
  }, []);

  return null;
}
