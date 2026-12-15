"use client";

// ============================================================
// AdminBasePathGlobal — publishes the server-resolved admin base
// path to window.__ADMIN_BASE_PATH__ (React-19-safe).
// ------------------------------------------------------------
// ROUND 34 — WHY THIS EXISTS: the admin layout used to render an
// inline <script dangerouslySetInnerHTML> for this publication.
// React 19 NEVER executes scripts it renders on the client: it
// deliberately creates them through an innerHTML-parsed container
// (which pre-sets the "already started" flag), swaps them for a
// placeholder <div> and logs a console error
// ("Encountered a script tag while rendering React component…").
// The INITIAL server-rendered load worked only because the browser
// itself executed the script while parsing the HTML — every
// CLIENT-side render of the layout tree (soft navigation entering
// the /admin route tree, hydration-mismatch client re-render, HMR)
// left the global silently UNSET. Under the stealth proxy
// (ADMIN_SECRET_PATH), that degraded adminPath()/adminApiUrl()
// to the guessable /admin prefix — which the proxy 404-masks for
// cookie-less visitors, breaking pre-session login fetches.
//
// This component performs the exact same publication as a plain
// JavaScript property assignment — there is no script tag anywhere
// in the React tree, so there is nothing for React to swallow.
//
// TIMING — useInsertionEffect is the earliest React hook (it runs
// synchronously after the DOM mutation, BEFORE every
// useLayoutEffect and useEffect of the same commit, in tree
// order — and this component is mounted as the FIRST leaf of the
// admin layout). Every reader of the global is lazier than that:
// adminPath()/adminApiUrl() call sites live in effects, event
// handlers and post-auth renders (AdminContent renders the
// authenticated shell only AFTER its auth-check effect flips the
// state, a full effects flush later), and the server side always
// receives the SAME base as an explicit prop — never this global.
// ============================================================

import { useInsertionEffect } from "react";

export function AdminBasePathGlobal({ value }: { value: string }) {
  // useInsertionEffect: client-only (no SSR window), earliest
  // post-commit hook, idempotent write of a server constant —
  // safe under StrictMode double-mount and re-mounts.
  useInsertionEffect(() => {
    window.__ADMIN_BASE_PATH__ = value;
  }, [value]);

  // Renders nothing — pure side-channel publisher.
  return null;
}
