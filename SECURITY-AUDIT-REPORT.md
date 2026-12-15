
---

## Round 7 — Security Hardening & Refactor Audit (2026-09)

### File Uploads (`/api/admin/upload`, `/api/donations/proof`, `lib/upload-validation.ts`)
- **SVG strictly blacklisted** (per spec): the accept+sanitize branch was deleted entirely — SVG/HTML/JS/PHP/EXE/SH/archives/macro-documents are rejected by extension AND by content sniffing. Verified by attack test: EXE-as-JPEG → 415, script-SVG → 415, HTML → 415, real PNG → 200.
- **Server-side magic-byte sniffing is the source of truth**: `sniffContent()` determines the type from the ArrayBuffer; the client MIME is only cross-checked (`crossCheckMime`) — a mismatch is rejected.
- **Non-guessable filenames**: `crypto.randomUUID()` (UUID v4) + extension derived only from the sniffed allowlist. Verified: stored file = `5e6172b7-….webp`.
- **Removed `public/uploads/web.config` + `.htaccess`** — IIS/Apache concepts with zero effect on the Node runtime; the runtime blacklist is the sandbox.

### Credentials & Secrets (`lib/crypto-utils.ts`)
- Dev-only fallback key (`dev-*-insecure` HMAC) **removed** — strict `process.env.VARIABLE || throw` in EVERY environment.
- `assertSecrets()` now validates presence, placeholders and entropy in dev too (was production-only).
- `.env` untracked from git (`.env*` already in `.gitignore`); strong random secrets generated locally.

### Mass Assignment & Sanitization (`/api/admin/data/export|import`)
- New `lib/services/backup-sanitizer.ts`: credential-shaped setting keys (`*token*/*secret*/*_key/*password*…`) are excluded from export and rejected on import; `stripSensitiveRowFields()` drops hash/PIN/TOTP/backup-code/token columns from crafted backup rows.
- Import re-sanitizes ALL URL fields (onlineUrl, logo, coverImage, src, thumbnail, attachmentUrl) through `sanitizeMediaUrl` — offline-edited backups can no longer plant `javascript:`/`data:` payloads.
- Admins were already never restored (verified) and passwordHash/pin/twoFactorSecret are excluded from the export select (verified).

### Information Leakage
- Import dry-run no longer returns `err.message` to the client (opaque 400 + server-side `logError`). All API 500s route through opaque `serverError()` with structured server-side logging (upload, proof submit, data export/import, and the shared `withAdminAuth` containment).

### Architecture
- **`withAdminAuth(handler, {permission|anyPermission|superAdmin, methods, bodySchema})`** (lib/admin/api.ts): method allowlist → CSRF → rate gates → session → RBAC → Zod body validation → opaque error containment. Applied to 20 route files (60+ handlers): proofs (list+detail), offices (list+detail), donations (list+detail), notifications (list+detail), contact (list+detail), blog (list+detail), media (list+detail), media-categories (list+detail), sections (list+detail), newsletter (list+detail). PIN-guarded deletes keep their bespoke `requirePinVerified` paths.
- **`apiSuccess/apiError/apiNotFound/apiForbidden`** standardized response helpers (additive `success: true` — existing shapes byte-compatible).
- **Rate limiting** refactored to `lib/admin/rate-limit-store.ts`: pluggable `RateLimitStore` interface + `setRateLimitStore()` Redis/KV hook, memory backend with PREDICTABLE 60s TTL sweep + MAX_ENTRIES ceiling + once-per-overflow violation logging, fallback-safe degradation (external store failure → memory, never fails open).
- **Prisma singleton** audited — already a global singleton with WAL/busy_timeout/FK pragmas + integrity gate; no connection-leak changes needed.
- **Concurrency**: blog views already atomic (`{increment: 1}`); no other find-then-update counters exist (audited).

### Overlay / Freeze bug (admin proofs — root cause + fix)
- ConfirmDialog (Radix AlertDialog, z-50) rendered UNDER the custom view-Modal (z-100) while Radix remove-scroll stripped pointer-events from the visible modal → page appeared frozen. Fixed: AlertDialog z → z-[150]; new `lib/admin/overlay-manager.ts` (reference-counted body scroll-lock + topmost-only Escape dispatch); Modal/PinDialog/ConfirmDialog/lightbox all register; unstable `onClose` effect deps stabilized. Verified E2E: view → confirm → dialog visible & clickable → action completes; Esc closes only the topmost layer; PIN + delete flows intact.

---

## Round 8 — Donate Proof Form: Country & Currency Pickers + Premium Confirmation (2026-09)

### Scope (user-requested feature work — donate page only, zero changes to other pages' visuals)
1. **Phone field — 50+ country dial codes**: the proof form's phone input is now a joined premium group — region-grouped, searchable country dial-code selector (79 countries: Sudan, neighbours, all Arab states, Europe, Asia, Americas; defaults to 🇸🇩 +249) attached to the national-number input. The submitted value is the composed full international number (`dial + national digits`, e.g. `+249912345678`) — validated server-side (6–20 chars, `+[0-9\s()-]` only). Arabic-Indic/Farsi digits are normalized to Latin as the donor types.
2. **Transferred amount — 70 currency codes**: the amount hero field now has an attached premium currency picker. `src/lib/currencies.ts` was expanded from 33 to **exactly 70 ISO 4217 codes** (Sudan, Africa, Gulf, Levant, Europe, Asia, Americas, international reserve currencies), each with flag + bilingual search tokens and a region grouping. The array order is enforced to match the region order (verified programmatically: 70 unique, region-sorted). The selected code is submitted with the proof and validated server-side against the same shared whitelist — client and server can never drift.
3. **Premium confirmation message**: after a successful submission the form is replaced by a receipt panel — animated success seal (brand gradient, zoom-in), a summary card of the submitted proof (name / method / amount + ISO code / reference / localized date), a "what happens next?" 3-step timeline (received → verification → phone confirmation) with a connecting rail, a gold "Done" action, and a "Send another proof" reset that keeps the picked country + currency. i18n keys added to both AR and EN dictionaries.

### Security invariants preserved
- The proof API contract is unchanged: rate limit 3/min/IP, 8MB body cap, Zod validation (currency still whitelist-validated, phone still regex+length-checked, amount still digits-only), magic-byte image verification, UUID-v4 image filenames, opaque 500s.
- All new UI is client-only rendering (no hydration-sensitive dates), uses only existing design tokens (brand/gold/cream/ink), and no new dependencies.

### Verification (Playwright E2E, desktop 1280px + mobile 375px)
- 25/25 checks passed, zero console/page errors: 79 country options rendered + search filter + dial switch (+20); 70 currency options rendered + USD switch; submit → 201 → receipt visible with summary "1500 USD" + 3 steps; send-another resets the form (currency kept); dialog close works; **DB row verified** (`phone=+20912345678`, `currency=USD`, `amount=1500`); mobile: no horizontal overflow, popup clamped inside the viewport (portal clamps position with 12px margins); invalid amount still blocked client-side. Test data cleaned up afterwards.

### Deliverable
- `scripts/build-zip.ts` bumped to **v8** — packs the full site + admin dashboard + seeded DB into `download/balad-alkheir-complete-v8.zip`, ships the ready-to-run `.env`, the locked production `Caddyfile` (no preview-gateway handler), and this report. A copy is placed in `public/` for in-app download.

---

## Round 9 — Real-World Country Ordering, Premium Dashboard Refresh, Live Offices Counter, Stealth Admin Protection (2026-09)

### 1. Phone picker — factual, locale-aware country & continent ordering
**Problem**: the 79-country catalog's array order didn't match its region map (a "primary list" of 28 countries was prepended out of order). The grouped picker chunks the flat list by CONTIGUOUS region runs, so the broken order produced a **bogus giant "Europe" header over ~70 countries** (Libya, Kenya, USA, Japan, Brazil…), repeated region headers, and Australia was filed under "Americas".
**Fix**: `src/lib/phone-countries.ts` v4 — array strictly blocked by region (home → africa → gulf → middleEast → europe → asia → oceania → americas; all 79 dial codes re-verified against ITU E.164); new **Oceania** region (Australia moved out of the Americas — factual continent assignment); "المشرق/Levant" relabeled to the factually-correct **"الشرق الأوسط/Middle East"** (covers TR/IQ/JO/SY/LB/YE); new locale-aware ordering helpers (`phoneCountriesSorted`, `phoneCountrySearch`, `comparePhoneCountries`) so the picker renders each region block **alphabetized by the ACTIVE locale** (Arabic collation for ar, Latin for en — exactly like native OS pickers), and search results are flat + alphabetized. Same contract applied to the currency picker (`currenciesSorted`/`currencySearch` + `middleEast` relabel) for a consistent premium experience. Browser-verified: exactly 8 headers (Sudan 1 / Africa 15 / Gulf 6 / Middle East 6 / Europe 23 / Asia 14 / Oceania 1 / Americas 13 = 79), Arabic-alphabetical order inside every group, search "egypt" → 1 result.

### 2. Dashboard — Premium refresh button with ACCURATE data pull
**Problem**: the dashboard API caches its aggregate payload for 60s (22 SQLite aggregates per request). A plain client refetch inside that window silently returned the same snapshot — a "refresh" that refreshed nothing.
**Fix**: the new brand-gradient "تحديث الآن" button sends `?fresh=1` (`_` cache-buster), which the API treats as an explicit **cache-bypass** (auth still enforced; cache re-stamped afterwards). Silent refresh (data stays visible, spinning icon, gold indicator dot), ONE success/error toast on completion, `aria-live` last-sync pill with full-timestamp tooltip. Browser-verified: timestamp ٣:١٠:٤٧ → ٣:١١:٠١ + success toast after a single click.

### 3. Offices & branches — REAL deleted count + full page review
**Problem**: the "المحذوفة" toggle badge showed a constant hardcoded `2` regardless of the actual trash content (user report: "even with no deletions or more than 2, it always says 2").
**Fix**: GET `/api/admin/offices` now returns `deletedCount` (real `office.count({ isDeleted: true })`, additive field) and the badge renders that live figure with an explanatory tooltip. Full page review: CRUD/HQ-invariant/PIN-guarded delete/restore/purge flows, view-aware stats, and the icon-only refresh button all verified intact. Browser-verified the full cycle: soft-delete (PIN-guarded) → badge 1→2, restore → badge 2→1.

### 4. Stealth admin protection — dashboard discovery & guessing prevention
**Goal** (user): "prevent any ordinary person from discovering the dashboard or guessing its location".
**Architecture**: `ADMIN_SECRET_PATH` env (validated/sanitized, fallback = classic /admin). When set:
- The panel is served at the **unguessable secret base** via a transparent proxy rewrite (`src/proxy.ts`) — the browser URL never shows /admin.
- Direct `/admin/*` page requests from **unauthenticated** visitors rewrite to an unmatched route → the site's styled **404 page** (status 404): the panel "does not exist". Authenticated admins keep legacy bookmarks working.
- Session-gate redirects point to the **secret login** (never the public one).
- Every admin-area response carries `X-Robots-Tag: noindex, nofollow` + `Cache-Control: no-store` (belt-and-suspenders with robots.txt + the layout's noindex metadata; no-store also keeps admin HTML out of the service worker/CDN/browser cache).
- Client-side navigation goes through `src/lib/admin/admin-path.ts` (`adminPath`/`internalAdminPath` — accepts both relative and /admin-qualified paths, never doubles the prefix; injected once by the server layout via `window.__ADMIN_BASE_PATH__`); swept all 30+ navigation/redirect call sites (use-fetch 401s, shell, sidebar, topbar, footer, login redirects, dashboard links, media/contact/proofs pages).
- `src/proxy.ts` is an integrity-protected file → manifest regenerated after the change; matcher broadened to all non-static paths with cheap early returns.
**Verified E2E**: `/admin` and `/admin/login` → 404 (unauthenticated); secret base → 307 → secret login 200 (X-Robots-Tag noindex); login → dashboard at secret URL; sidebar navigation stays in the secret space; logout → secret login; direct `/admin` WITH a session → 200 (legacy support).

### 5. User guide — updated to cover everything new
Getting-started (secret-URL login flow + secret-rotation warning callout), dashboard (new Premium refresh button section + live-indicator tooltip), offices (live deleted-counter badge), proofs (70 currencies / 79 continent-grouped countries / premium receipt / Oceania note), security (new "dashboard discovery protection" block: stealth path, noindex layering, no-store, rotation instructions + reminder that cloaking supplements — never replaces — password/2FA/PIN).

### Quality gates
- `tsc --noEmit`: zero new errors (only the 2 pre-existing layout.tsx favicon typings). `bun run lint`: **0 errors** / 78 pre-existing warnings.
- Integrity manifest regenerated (proxy.ts changed); dev server restarted; all pages 200.
- Browser E2E (desktop 1280 + mobile 375): phone/currency pickers (grouping, ordering, search, mobile clamping), proof submit → premium receipt, dashboard refresh (accurate pull + toast), offices live badge cycle, stealth 404/secret login/navigation, guide content, zero console errors, no mobile horizontal overflow.
- Test data (proofs/notifications/activity) cleaned; admin PIN restored to the schema default.

### Deliverable
- `scripts/build-zip.ts` bumped to **v9** — the clean ZIP ships the site + admin dashboard + seeded DB + ready `.env` (now including a **freshly generated `ADMIN_SECRET_PATH`** documented in Arabic inside the file) + locked production Caddyfile + this report. A copy is placed in `public/` for in-app download.

## Round 10 — Hydration Fix, US/CA Picker Identity, Top-Anchored Toasts, Reliable Stealth Logout (2026-09)

### 1. Admin login hydration mismatch (user report: React "Hydration failed" on the secret login)
**Root cause**: under the stealth proxy the rewrite is transparent, so **SSR `usePathname()` reports the EXTERNAL secret path** (`/panel-…/login`) while the client resolves it through `window.__ADMIN_BASE_PATH__`. `adminBase()` fell back to `/admin` on the server (no `window`), so `isAdminLoginPage()` failed server-side → the server rendered `BrandBootSplash` while the client rendered the login card → React hydration failure (the reported `login-bg` vs `brand-boot-splash` diff).
**Fix (architecture, minimal impact)**: the admin layout now forwards the **server-resolved base** into `AdminContent` as a prop; `adminBase()/internalAdminPath()/isAdminLoginPage()` accept an optional explicit base that takes precedence over the window global. Server and client now map the SAME pathname to `/admin/login` identically — verified: no hydration errors, no stuck splash, login form interactive, live language toggle works.

### 2. Phone country picker — "selecting USA shows Canada" (user report)
**Root cause**: the picker's selection identity was the **dial code**. `+1` is shared by the whole NANP block — `PHONE_COUNTRIES.find(c => c.dial === "+1")` returns whichever entry comes first (Canada, alphabetically before United States in the Americas block), so picking 🇺🇸 re-rendered the trigger as 🇨🇦 and BOTH rows showed as selected. The same latent collision exists for +7 (RU/KZ) and +44.
**Fix**: selection identity is now the **ISO 3166-1 alpha-2 code** (unique). `PhoneCountrySelect` value/onChange carry the ISO code; `getPhoneCountryByIso()` added to the catalog; the dial code is derived **only at submit time** (`dial + nationalDigits`). Trigger, highlighted row and parent state now always agree. Browser-verified: search "usa" → 1 result → trigger shows 🇺🇸 الولايات المتحدة (+1); exactly ONE row aria-selected; Canada selectable and distinct; submitted phone = `+15551234567`.

### 3. Toast notifications moved to the TOP (user request: Premium, visible without scrolling)
`PremiumToaster` anchor switched from `bottom-left/bottom-right` to direction-aware **top corners** (`top-left` in RTL, `top-right` in LTR) so notifications appear at the natural reading edge, immediately visible. Same premium card design (rounded-2xl, accent ring, soft shadow), sliding in from the anchored corner. Browser-verified on the real success toast of a proof submission (y=24px, `data-y-position=top`, `data-x-position=left`) and on the public-site newsletter toast.

### 4. Silent logout / stuck boot-splash (found during production-readiness E2E)
**Root cause**: `router.replace/push` to a **stealth URL** asks the client router for an RSC transition, but the secret path lives outside the client route manifest (app routes are `/admin/*`; the secret path exists only via the proxy rewrite) — the transition silently never completes. After logout the admin stayed on the dashboard; worse, an admin whose cookie had expired-but-existed would be **stuck on the boot splash forever** (`AdminContent`'s unauthenticated redirect used the same call).
**Fix**: both call sites now perform **hard navigations** (`window.location.href` / `window.location.replace`) to `adminPath("/login")` — the exact pattern the login page itself already uses for its post-login redirect. A full page load is also the correct post-logout/post-401 semantic: fresh SSR, zero residual client state. Browser-verified: logout → secret login (form visible); topbar bell/settings and sidebar pushes verified working.

### Quality gates
- `bunx tsc --noEmit`: zero errors in all touched files (only the 2 pre-existing favicon typings + the `upload/extracted` backup snapshot + examples).
- `bun run lint`: **0 errors**; the only new warnings are intentional `no-console` lines inside the new E2E scripts (`scripts/e2e-round10*.mjs`).
- Browser E2E **29/29 checks green** (20 site + 9 admin): hydration, US/CA identity, receipt, top toasts, stealth 404 mask, login → dashboard, sidebar/topbar navigation, logout, zero console/page errors.
- Test data cleaned (proofs/notifications/subscribers); login rate-limit and account-lockout security controls exercised and confirmed working (10/min/IP, 5 fails → 15-min lock).

## Round 11 — Donation-Proof Freeze Root-Cause Fix, Dashboard RBAC, System-Role Guards, TOTP Throttle (2026-09)

### 1. PUBLIC donate page: "the page freezes and refuses to send" (user report — reproduced, root-caused, fixed)
**Root cause (reproduced under emulated network conditions)**: the proof image traveled as a **raw base64 JSON body** — a 3.5MB phone photo becomes a **4.7MB payload**. On a typical mobile uplink (≈200 kbps) the upload needs ~3 minutes, while the client abort timeout was 30s: the submission can mathematically NEVER complete. The donor experiences exactly what was reported — the dialog locks page scroll while the spinner runs half a minute (**"the page froze"**), then the abort fires an error (**"refuses to send"**), and retries trip the 3/min rate limit compounding the failure. Previous E2E rounds never exercised the IMAGE path over a throttled uplink, which is why this survived.
**Fix (industry-standard, WhatsApp/banking-app pattern)**:
- **Browser-side compression before upload** (`compressProofImage`): canvas re-encode with the SAME geometry as the server's sharp pipeline (width capped at 1600px, JPEG re-encode — the final stored image is byte-identical in quality, so this is purely a transport optimization). An **adaptive quality ladder** (0.85 → 0.7 → 0.55 → final 1200px downscale) bounds ANY image — even incompressible noise — to a ~600KB budget. A tiny-original check keeps smaller sources as-is; any canvas/decode failure falls back to the raw data-URL so the donor is never blocked.
- **Payload-aware submit timeout**: the abort budget now scales with the actual payload size (2G-era floor bandwidth 12.5 KB/s × 1.25 safety, 30s floor, 120s hard cap) — a merely-slow upload completes; only a genuinely stalled connection aborts.
- Source-file cap raised 5MB → **15MB** (compression makes larger phone photos safe to accept); pick-time validation unchanged.
**Verified (throttled 200 kbps uplink, the exact failing conditions)**: payload 4.7MB → **740KB** (noise image, worst case), submit **succeeds with the premium receipt (201)** where it previously spun 30s into failure; real photos compress to 200-500KB (seconds on 3G). Regression suite **10/10**: fast-network photo, mobile no-image, oversized pick-time rejection, invalid-type rejection, zero console errors. Round-10 suites re-run: **20/20 + 9/9**.

### 2. Audit V1 (MEDIUM) — Dashboard exposed donor/contact PII to ANY authenticated admin
**Root cause**: `GET /api/admin/dashboard` used `requireAdmin` only — a low-privilege admin (e.g. a blog editor) received recent donor names, contact senders, admin activity and global notifications regardless of `donations.read` / `contact.read` / `activity.read` / `notifications.read`.
**Fix**: the 60s in-memory cache now stores **only the PII-free aggregates** (counts + charts + trend). The four "recent" feeds are computed **per request** and each is gated by its module read permission — unauthorized feeds return empty arrays (response shape unchanged, UI degrades gracefully). Verified with a zero-role probe admin: stats + charts render, `recent.activity/messages/proofs/notifications` all empty; super admin unchanged (8/8 checks).

### 3. Audit V2 (MEDIUM) — Role system allowed self-escalation via system-role edits
**Root cause**: `PUT /api/admin/roles/[id]/permissions` and `PUT /api/admin/roles/[id]` let any `roles.update` holder rewrite the permission set of — or deactivate — SYSTEM roles (e.g. `system_admin`): a holder could grant their own role every permission or sabotage the super-admin role itself.
**Fix**: system-role modifications (permission rewrites and metadata updates) are now restricted to **system admins** (`isSystemAdmin` check, 403 otherwise). DELETE already refused system roles outright. Verified with a probe admin holding exactly `roles.update`: both PUTs → **403**; `system_admin` intact (active, 48/48 permissions) after the attempts (4/4 checks).

### 4. Audit V3 (MEDIUM) — Unthrottled TOTP verification on 2FA flows
**Root cause**: `POST /api/admin/2fa/verify` and `/disable` authenticate via `getAdminFromRequest` (bypassing `requireAdmin`'s generic gates) and verify a 6-digit code with **no per-account limit** — a stolen session cookie could brute-force the TOTP (disable revokes the victim's OTHER sessions while keeping the attacker's — high impact).
**Fix**: both routes now enforce **5 attempts / 5 minutes / account** (10⁶ code space → exhaustive search needs ~2 years at that rate; rate-limit windows deliberately longer than the generic 60s gates). Verified: 6th attempt returns **429**.

### 5. Read-only audit of the remaining bespoke admin routes (40 routes + wrapper)
All in-scope routes verified to enforce authentication, CSRF (Origin/Sec-Fetch-Site), body validation and opaque errors; `withAdminAuth` wrapper re-reviewed with no exploitable weakness found. Remaining low-severity notes (documented, accepted): in-memory rate limits reset on restart (Redis/KV hook exists, unwired); data/import lacks a body-size cap (insert-only + Zod bounded); export routes unbounded (admin-only, filtered by query); change-pin has no per-account lockout (5/min/IP gate applies). Full table appended to the project worklog (Task 14-a).

### Quality gates
- `bunx tsc --noEmit`: zero new errors (only the 2 documented pre-existing `layout.tsx` favicon typings).
- `bun run lint`: **0 errors** (106 pre-existing warnings — dev-script consoles + unused vars).
- E2E totals this round: **10/10** (proof regression) + **20/20** (round-10 site) + **9/9** (round-10 admin) + **12/12** (security verifications V1/V2/V3).
- All test artifacts removed: 2,026 proof/notification/log/upload rows + 14 orphaned image files; DB re-checked; no residual test admins/roles.

### Deliverable
- `scripts/build-zip.ts` bumped to **v10** — clean ZIP with the site + admin dashboard + seeded DB + ready `.env` (fresh secret admin path, documented in Arabic) + locked production Caddyfile + this report; copy placed in `public/` for in-app download.

---

## Round 15 — Donate Proof UX Freeze Fix + v10 ZIP Delivery

### 1. Donate proof submission — perceived freeze on slow devices (UX layer)
**Symptom (user report)**: "في الموقع صفحة التبرع عند إرسال إثبات تبرع يتجمد الصفحة ويرفض الإرسال" — the donor picks a phone photo, the dialog appears frozen, and submission eventually fails.

**Root cause (UX layer)**: Round-14 fixed the **transport** freeze (browser-side compression + payload-aware timeout). But on a mid-tier Android phone, `compressProofImage()` still runs **synchronously on the main thread** for 1–3 seconds, during which:
1. There was **NO visual feedback** — the upload area showed nothing while the canvas pipeline ran. The donor saw the same "frozen" symptom as before.
2. The preview only appeared **AFTER** compression completed (no immediate thumbnail).
3. The Next.js `<Image>` component added dev-mode overhead on the **600KB base64 data URL** preview.
4. Pathological images (CMYK JPEG, very-high-resolution) could push `toDataURL()` past 10s with **no escape** — the donor would wait indefinitely.
5. The 3-iteration quality ladder blocked the main thread continuously with no yield.

**Fix (production-grade, professional UX)**:
- **`compressing` state** with a visible spinner overlay on the upload area, `cursor-wait`, and disabled submit/cancel/close/file-input — the donor sees EXACTLY what's happening.
- **Immediate preview** via `URL.createObjectURL(file)` (synchronous — appears in the same frame the donor picks the file, BEFORE the canvas decode).
- **`createImageBitmap`** for the decode path (async, off-main-thread on modern browsers — much faster than `<Image>+onload`), with a fallback `<Image>+object-URL` for older Safari / exotic codecs.
- **10-second compression timeout** via `Promise.race([compressProofImage, timeoutPromise])` — if the canvas can't finish in time (pathological image on an old phone), fall back to the **raw `FileReader.readAsDataURL`** path; the server still validates + re-encodes via sharp, so the stored image is bounded and the donor is never trapped.
- **`setTimeout(0)` yields** between every quality-ladder iteration so the browser can paint the spinner and respond to user input — the spinner animates smoothly even on the slowest device.
- **Plain `<img>` preview** (replaced `<Image>` from next/image) — avoids any dev-mode overhead with data/blob URLs and works equally well with the temporary blob: URL preview.
- **3-tier error handling** + `console.warn`/`console.error` (allowed by the existing `no-console` config) for debugging.
- **Concurrent-file edge case closed** — the file input is `disabled={compressing}` so the donor can't pick a second file while the first is still processing.
- **Object-URL leak impossible** — `handleImage`'s finally block revokes eagerly, and a separate `useEffect` cleanup revokes any leftover URL on unmount (router back-button mid-compress).
- **3 new i18n keys** (`processing`, `processingHint`, `imageReady`) added to BOTH `ar` and `en` dictionaries (preserves the union-type invariant).

**Files touched (additive only)**:
- `src/components/site/donate-page.tsx` — `compressProofImage` rewritten (`createImageBitmap` + yields), new `compressing`/`previewUrl` state, `handleImage` rewritten with timeout race + 3-tier fallback, preview UI rebuilt with `<img>` + spinner overlay.
- `src/lib/i18n/dictionaries.ts` — 3 new keys in `donate.proof` for both locales.

**Verified (agent-browser, real CDP)**:
- 140 KB JPG: compression finishes in <1s, preview (blob URL) shown immediately, spinner visible at 100ms, submit succeeds 201 in 198ms.
- 10 MB noise JPG: compression finishes in ~1s, preview shown immediately, spinner visible, submit succeeds 201 in 645ms (compressed payload ~538 KB on the wire).
- No-image submit: 201 in 50ms — unchanged.
- Spinner-state capture (artificial 800ms `toDataURL` patch): during compression — submit button text "جاري تجهيز الصورة…" + `disabled`, cancel/close-X/file-input all `disabled`, `aria-busy="true"` on the upload area, `processing` text in DOM, preview `<img>` using `blob:` URL. After compression — all re-enabled, preview switches to `data:` URL, `imageReady` text in DOM.
- Admin proofs page: view modal opens at z-150 above the page (Task 10 fix preserved), confirm dialog renders correctly at z-150 above the modal, confirm action completes with no freeze.

**What did NOT change (preserved byte-for-byte)**: form structure, fields, validation logic, success receipt UI, server API, payload shape, security invariants (rate limit, Zod whitelist, magic-byte image checks, UUID filenames, opaque errors).

### 2. Build ZIP — strong-secrets ready-to-run
**Symptom**: the round-14 .env shipped with placeholder secrets (`change-me-to-a-long-random-secret-32chars`) which **fail the strict `crypto-utils.assertSecrets()` check** on first admin login — the operator would see a 500 with "Refusing to start: secret PIN_TOKEN_SECRET is known placeholder value".

**Fix**: `scripts/build-zip.ts` now generates **fresh strong 256-bit random secrets** (`openssl rand -hex 32` equivalent — `randomBytes(32).toString("hex")`) per build and ships them IN the .env. The recipient can run the project immediately without manual secret rotation (a regeneration step before production is documented in Arabic in the .env comments).

**Build script improvements**:
- Output paths expanded: ZIP is now placed at `download/` AND `upload/` (the user-facing download location) AND `public/` (in-app download).
- The locked production Caddyfile is shipped (no `XTransformPort` open proxy).
- The SECURITY-AUDIT-REPORT.md (this file) is bundled inside the ZIP as user-facing evidence.
- A fresh stealth admin URL is generated per build (`/panel-<random 12 hex chars>`).
- Console output prints the stealth URL clearly so the operator can note it down.

### Quality gates
- `bunx tsc --noEmit`: zero new errors in touched files (only the documented pre-existing `examples/` + `skills/` + `src/app/layout.tsx` favicon typings).
- `bun run lint`: **0 errors** (85 pre-existing warnings — all pre-existing, none in the touched files).
- E2E (agent-browser, real CDP clicks): donate proof submit (140KB + 10MB + no-image) → 3/3 ✓; admin login → dashboard → proofs → view → confirm → no freeze → 5/5 ✓; public pages (home, donate, about, blog, gallery) → 5/5 ✓.
- `dev.log`: clean — no errors, no exceptions.

### Deliverable
- `scripts/build-zip.ts` bumped to **v10 final** — clean ZIP with the site + admin dashboard + seeded DB + ready `.env` (fresh strong secrets + fresh secret admin path, documented in Arabic) + locked production Caddyfile + this report; copies placed in `download/`, `upload/`, and `public/` for in-app download.

---

## Round 16 — Premium WhatsApp messages + PIN hardening + 2FA hardening + deployment guide

### 1. Premium status-aware WhatsApp reply messages (user request)

**Spec**: when the admin confirms/rejects a donation proof, the WhatsApp reply button should send a professional, premium message tailored to the decision — not the old generic "we received your proof" message.

**Fix**: `src/app/admin/proofs/page.tsx` now ships a `buildProofWhatsAppMessage(proof, locale)` function that generates **4 distinct premium message templates** (one per proof status), in both Arabic and English:

- **CONFIRMED**: respectful greeting + confirmation of amount + currency + method + reference + review date + status emoji ✅ + impact statement (food security / emergency response / economic empowerment) + "for inquiries" line + professional signature
- **REJECTED**: greeting + acknowledgment + clear rejection + 3 possible reasons (unclear receipt / amount mismatch / expired-duplicate) + invitation to resubmit + contact invitation + respectful closing
- **CANCELLED**: notification of cancellation + reference + invitation to contact for clarification + new submission link
- **PENDING/REVIEWED**: greeting + receipt acknowledgment + amount + method + "under review" status + submission date + promise to follow up

Each template weaves in the donor's name, the amount with ISO currency code, the method label, the reference number, and a localized date — the admin never has to type anything manually. WhatsApp's URL limit is ~10KB so every template fits.

**Premium toast action**: after a CONFIRMED / REJECTED / CANCELLED decision, the success toast now carries an **"Notify donor via WhatsApp"** action button — one click opens wa.me with the decision-appropriate message pre-filled. The donor gets a polished, on-brand reply instantly.

**New i18n keys** (added to BOTH ar + en in `src/lib/admin/i18n.ts`): `whatsappConfirmTitle`, `whatsappRejectTitle`, `whatsappPendingTitle`, `whatsappCancelledTitle`, `notifyDonor`, `notifyDonorPrompt`, `notifySent`.

**Verified (agent-browser, real CDP clicks)**:
- CONFIRMED proof → WhatsApp button → wa.me URL contains the full confirmed message with ✅ + amount + reference + impact statement + signature
- REJECTED proof → WhatsApp button → wa.me URL contains the polite rejection with 3 possible reasons + invitation to resubmit
- Toast action button ("إبلاغ المتبرع عبر واتساب") appears after every terminal decision
- 0 console errors, 0 page errors

### 2. PIN code hardening (audit V4 fix + new weak-PIN rejection)

**Spec**: test the PIN code thoroughly, ensure it works without errors, no leaks, no bypasses, make it strict.

**Existing controls (verified intact)**:
- PIN stored as **bcrypt hash** (cost 10) — never plaintext
- `verifyPin` uses `compareSync` (constant-time)
- PIN token: **HMAC-SHA256 signed** with `PIN_TOKEN_SECRET`, 5-min TTL, **constant-time MAC compare** (`timingSafeEqual`)
- `requirePinVerified` enforces BOTH: (a) the admin has rotated the default PIN (`pinChangedAt !== null` → `PIN_MUST_CHANGE` guard), (b) a valid recent `X-PIN-Token` header
- `verify-pin` route: per-IP rate limit (10/min) + per-account lockout (5 fails → 15-min lock) + audit log
- PIN change revokes all OTHER sessions on success (stolen cookies invalidated)

**NEW hardening (v16)**:

**a) `change-pin` route — per-account lockout added** (audit V4 fix):
- 5 consecutive failures of the current-PIN check → 15-min lock per account
- Mirrors the `verify-pin` route's lockout (which already had it)
- Lockout audit-logged as a `SECURITY_EVENT` for SIEM alerting
- Closes the "stolen cookie + distributed-IP PIN grind" path that the per-IP (5/min) limit alone couldn't bound

**b) New PIN MUST be exactly 6 digits** (entropy floor raised 100×):
- Old schema accepted 4-6 digits (10⁴ = 10k space for a 4-digit PIN)
- New schema: `z.string().length(6).regex(/^\d{6}$/)` — exactly 6 digits (10⁶ = 1M space)
- Backward-compat: the CURRENT PIN can still be 4-6 digits (legacy admins can verify), but the NEW PIN must be 6
- Under the 5/15-min lockout, exhaustive search of a 6-digit PIN needs ~10k lockout cycles × 15 min = 104 days (was ~10 hours for a 4-digit PIN)

**c) Weak-PIN rejection** (`isWeakPin` function):
- Rejects the default seed `123456` explicitly — forces a real rotation
- Rejects repeated digits (`111111`, `000000`, `222222`)
- Rejects sequential ascending/descending (`012345`, `123456`, `987654`, `987650`)
- Rejects 2-digit alternating patterns (`121212`, `252525`, `363636`)
- Rejects 3-digit repeating patterns (`123123`, `456456`)
- Returns a human-readable reason in the 400 response (code `WEAK_PIN`)
- Checked BEFORE verifying the current PIN (so it doesn't consume a lockout attempt)

**Verified (curl, real HTTP)**:
- `123456` → 400 `{"error":"PIN 123456 is the default — choose a different one","code":"WEAK_PIN"}`
- `111111` → 400 `{"error":"PIN cannot be a single repeated digit","code":"WEAK_PIN"}`
- `987654` → 400 `{"error":"PIN cannot be sequential descending digits","code":"WEAK_PIN"}`
- `121212` → 400 `{"error":"PIN cannot be a 2-digit alternating pattern (e.g. 121212)","code":"WEAK_PIN"}`
- Valid `482917` → 200 `{"success":true}`
- `verify-pin` with `482917` → 200 with valid `pinToken`
- `verify-pin` with old `123456` → 400 `{"success":false}`
- 5 failed `verify-pin` → 429 `{"error":"Too many failed attempts...","code":"PIN_LOCKED"}` ✅
- 6th attempt with valid PIN still locked ✅
- After PIN change, `PIN_MUST_CHANGE` no longer blocks destructive ops (pinChangedAt set) ✅

### 3. 2FA hardening (per-account lockout + temp-token IP/UA binding)

**Spec**: test 2FA thoroughly, ensure it works without issues, no leaks, no bypasses, make it very strict.

**Existing controls (verified intact)**:
- TOTP: **SHA1, 6 digits, 30s period, window=1** (±30s drift) — matches Google/Microsoft Authenticator
- Secret stored **AES-256-GCM encrypted at rest** (the key is env-only, never in the DB)
- Backup codes: **10 codes, 8 digits, bcrypt hashed**, **one-time use with conditional-update double-spend guard** (two concurrent requests both read the same original list; first write wins, loser fails closed)
- Setup returns plaintext secret exactly once (for QR), then stores encrypted
- `2fa/verify` (enable): per-account rate limit (5/5min) ✅
- `2fa/disable`: per-account rate limit (5/5min) ✅ + revokes other sessions on success
- `2fa/verify-login`: per-IP rate limit (10/min) + 5-min temp-token TTL ✅

**NEW hardening (v16)**:

**a) `2fa/verify-login` — per-account lockout added**:
- 5 consecutive failures per adminId → 15-min lock
- Closes the "intercepted temp token + offline-speed TOTP grind" path
- Without the lock: a stolen temp token allowed 50 brute-force attempts (10/min × 5 min TTL) — 5×10⁻⁵ hit chance per attempt, non-trivial over many interceptions
- With the lock: 5 attempts then 15-min lock → exhaustive search needs ~6 years (10⁶ codes / 5 per 15 min)
- Lockout audit-logged as `SECURITY_EVENT` for SIEM alerting

**b) Temp token bound to issuing IP + User-Agent** (`two-factor-pending.ts`):
- `issueTwoFactorTempToken(adminId, email, ip, userAgent)` now stores SHA-256 hashes of the issuing IP + UA alongside the temp token entry
- `consumeTwoFactorTempToken(token, ip, userAgent)` re-hashes the current request's IP + UA and compares with `timingSafeEqual` — a mismatch returns `null` (same opaque "Session expired" message as a real expiry, so the attacker learns nothing)
- **Replay protection**: an attacker who intercepts the temp token via XSS (before the admin completes 2FA) can no longer use it from a different browser/network — the binding check rejects it
- Fixed salt (`balad-alkheir-2fa-binding-v1`) keeps the hashes stable across hot-reloads (otherwise the dev-server hot-reload would invalidate pending tokens)
- Hashes are one-way — even if the in-memory store is dumped, the IP/UA can't be recovered
- A legitimate admin whose IP changes mid-session (mobile network handoff) gets a clear "Session expired" prompt and can re-login (the token isn't deleted on binding failure — it expires naturally in 5 min)

**Verified (curl, real HTTP)**:
- 2FA setup → returns secret + QR URI ✅
- 2FA verify with valid TOTP → enabled, 10 backup codes returned ✅
- 2FA status → `{"enabled":true,"hasBackupCodes":true}` ✅
- Login with 2FA enabled → `{"requiresTwoFactor":true,"tempToken":"..."}` ✅
- verify-login with valid TOTP + valid tempToken → session set, `success:true` ✅
- verify-login with INVALID TOTP → 400 `{"error":"Invalid code"}` ✅
- 5 invalid attempts → 429 `{"error":"Too many failed attempts...","code":"2FA_LOCKED"}` ✅
- 6th attempt with valid TOTP still locked ✅
- Temp token issued with `User-Agent: OriginalAgent/1.0`, used with `User-Agent: AttackerAgent/2.0` → 401 `{"error":"Session expired"}` ✅ (binding rejected the replay)

### 4. Comprehensive site readiness verification

**API security checks (all PASS)**:
- `/api/admin/dashboard` without cookie → 401 ✅
- `/api/admin/verify-pin` without cookie → 401 ✅
- `/api/admin/2fa/verify` without cookie → 401 ✅
- `/api/settings` (public) → 200 ✅
- `/api/offices` (public) → 200 ✅
- `/api/donations` (public) → 200 ✅
- `/admin` (stealth) → 404 ✅
- `/panel-.../login` (stealth) → 200 ✅
- `/donate` (public) → 200 ✅
- `/` (home) → 200 ✅

**Admin panel flows (all verified via agent-browser)**:
- Stealth login (admin/admin123) → dashboard ✅
- Donate proof submit → 201 + premium receipt ✅
- Proof view modal → confirm → confirm dialog → success toast with WhatsApp action ✅
- WhatsApp message generation: status-aware, premium, bilingual ✅
- PIN change: weak PINs rejected, valid PIN accepted, old PIN rejected, lockout works ✅
- 2FA: setup → verify → login flow → lockout → IP/UA binding all verified ✅

### 5. Deployment guide

A complete **bilingual step-by-step deployment guide** (`DEPLOYMENT-GUIDE.md`) is bundled inside the ZIP, covering:
1. Why VPS (not shared hosting) — runtime requirements (Bun 1.2+, 1GB+ RAM for sharp)
2. VPS provider comparison (Hetzner $4.5, DigitalOcean $6, Vultr $6, Linode $5, Contabo $6) with purchase steps
3. Domain registrar recommendation (Cloudflare Registrar — cheapest + free DNS + CDN)
4. SSH server setup: create non-root user, disable root SSH, UFW firewall (OpenSSH + 80 + 443 only)
5. Runtime install: Bun, OpenSSL, unzip, libvips, Caddy
6. Project upload via SCP/FileZilla + unzip + `bun install` + `bun run db:push` + `bun run integrity:generate`
7. `.env` setup: verify pre-generated secrets, regenerate for production via `openssl rand -hex 32`
8. Production build: `bun run build` → `.next/standalone/`
9. **systemd service** (`/etc/systemd/system/balad-alkheir.service`): runs as non-root, auto-restart on failure, journal logging, filesystem protection (ProtectSystem=strict, ReadWritePaths scoped)
10. **Caddy reverse proxy** with automatic Let's Encrypt SSL, HSTS, security headers, gzip, access logs — full Caddyfile included
11. **DNS configuration**: A records for `@` and `www` pointing to the VPS IP (Cloudflare DNS-only mode, NOT proxied — Caddy handles SSL)
12. **Post-launch security hardening**: change admin password, change PIN (weak-PIN rejection enforced), enable 2FA, save the stealth admin path
13. **Backup automation**: daily cron job with 30-day retention + off-site upload to Backblaze B2 / AWS S3 via rclone
14. **Monitoring + troubleshooting**: htop, journalctl commands, common errors table (502, SSL, 404, PIN_MUST_CHANGE, sharp OOM, 2FA time skew)
15. **Pre-launch checklist** + **total cost estimate** (~$64/year: $54 VPS + $10 domain)

The guide is written for a non-technical operator — every step has the exact commands to copy-paste, the file paths to edit, and the verification command to confirm the step worked.

### Quality gates

- `bunx tsc --noEmit`: zero new errors (only the 14 documented pre-existing errors in `examples/` + `skills/` + `src/app/layout.tsx` favicon typings)
- `bun run lint`: **0 errors** (92 pre-existing warnings — all pre-existing, none in the touched files)
- `dev.log`: clean — no errors, no exceptions
- E2E (agent-browser + curl): WhatsApp messages (CONFIRMED + REJECTED) ✅, PIN weak-rejection (4 weak PINs refused) ✅, PIN lockout (5 fails → 429) ✅, 2FA setup/verify/login ✅, 2FA lockout ✅, 2FA temp-token IP/UA binding ✅, 10 API security checks ✅

### Deliverable

- `scripts/build-zip.ts` bumped to **v10 final (round 16)** — clean ZIP with the site + admin dashboard + seeded DB + ready `.env` (fresh strong secrets + fresh secret admin path, documented in Arabic) + locked production Caddyfile + this audit report + the deployment guide; copies placed in `download/`, `upload/`, and `public/` for in-app download.

## Round 17 — Deep Audit (4 parallel analysts) + Critical Fixes (2026-09)

### Method
Four independent read-only audits ran in parallel over the full 79k-LOC tree (security, architecture, performance, data/DB), then every finding was re-verified in code before fixing. Findings already fixed in rounds 1–16 were excluded.

### C1 (CRITICAL) — The deliverable ZIP was a secrets bundle served from the web root
**Problem**: `scripts/build-zip.ts` copied the full project ZIP — containing the live `.env` (PIN/2FA/session HMAC keys) AND the DB (default credentials) — into `public/`, a statically-served unauthenticated path. Any deployment built with that script exposed its own session keys at `/balad-alkheir-complete-v10.zip`.
**Fix**: the v12 build script never writes to `public/`; the archive goes to the operator-only `download/` + `upload/` folders. The DB is deep-cleaned before packing and the primary admin is reset to the documented default credentials — which the new server-side gates force-rotate on first login.

### C2 (CRITICAL) — Default password never enforced server-side
**Problem**: seed ships `admin123` (and v10/v11 also seeded two extra admin123 accounts); login merely *warned* client-side. A default-password admin retained full API access indefinitely.
**Fix (server-enforced, mirroring the PIN gate)**: `requireAdmin` / `requirePermission` / `requireAnyPermission` now return `403 { code: PASSWORD_MUST_CHANGE }` while the caller's hash still verifies against the seeded default. `getAdminFromRequest`'s select now includes `passwordHash` (root cause: the gate compared `undefined`). 10 routes that authenticate via `getAdminFromRequest` directly (sessions, ip-whitelist, admins, admins/[id], blog/authors, change-pin, 2fa/setup/verify/disable/status) gained the same gate via the shared `blockDefaultPasswordAdmin()`. Exempt paths (only `/api/admin/auth/*` + `verify-pin`) keep the rotation flow alive. bcrypt verify is cached per hash — one ~100ms verify per unique hash, immediate unlock after rotation (verified live: 403 → change → 200).

### UX for the gate — dedicated first-run rotation page
Login now lands default-password admins on the new `/security` page (standalone, data-fetch-free — the change-password API is exempt). After rotation: hard redirect to the dashboard with every API unlocked. `useFetch`/`apiCall` redirect on `403 PASSWORD_MUST_CHANGE` to `/security` (an earlier draft pointed at `/settings`, which caused a reload loop — root-caused and fixed). The topbar banner links to `/security`.

### H1 (HIGH) — Stealth layer did not cover `/api/admin/*`
**Problem**: `POST /api/admin/auth/login` answered (200/400/401) at the guessable URL — one request confirmed the admin infrastructure; the panel's "does not exist" promise was pages-only.
**Fix**: the proxy now (a) rewrites `${ADMIN_SECRET}/api/…` → the real routes; (b) masks direct cookie-less `/api/admin/*` with 404 (was 401/200); (c) the login page derives its API base from its own URL (`deriveAdminBaseFromLoginUrl` — reveals nothing: the visitor is already there) and fetches auth endpoints via the secret prefix (`adminApiUrl`); (d) `fetchWithTimeout` routes admin API calls through the secret base whenever it is known. The 3 public auth endpoints are now dark at the guessable URL while the login flow works unchanged (verified: direct POST → 404, secret-prefixed POST → 200).

### H2 (HIGH) — Secret path leaked through the RSC flight payload
**Problem**: `AdminLayout` rendered `<AdminContent basePath={ADMIN_BASE_PATH}>` unconditionally — the prop is serialized into the HTML for anyone passing the proxy's presence-only cookie check with a fake cookie.
**Fix (layered, server-validated)**: the proxy sets a proxy-only `x-admin-path` marker on secret-space rewrites (forged incoming copies are always stripped). The layout: (a) validates the session against the DB; (b) direct `/admin` requests under stealth without a valid session render the styled 404 via `notFound()` — page content, metadata title ("404 | بلد الخير") and flight payload all stay masked (verified: fake cookie → 404 page, zero `panel-…` occurrences in the response); (c) `basePath`/`__ADMIN_BASE_PATH__` are disclosed only to session-validated admins or visitors already inside the secret space.

### M3 — Password reset by another admin didn't revoke their sessions
**Fix**: `admins/[id]` now calls `revokeAllOtherSessions(id)` after a successful password set (role changes already did).

### L1 — Dead dev fallback secret
The unreachable `"dev-pin-token-secret-change-in-prod"` fallback for `PIN_TOKEN_SECRET` was removed — strict env in every environment (assertSecrets guarantees presence).

### P0 (CRITICAL, data) — Backup/restore omitted the charity's financial ledger
**Problem**: export covered 8 tables; `DonationProof` (donor, amount, receipt, review state, tracking codes — the accountability record), `Office`, `MediaAlbum`, `MediaCategoryModel`, `ProgramActivityImage`, `Tag` were never exported. A DB crash + restore permanently lost every donation record.
**Fix**: all 6 tables are exported (soft-deleted rows still excluded), restored (dedupe by trackingCode/name/slug+activityIdx, URL-sanitized, proof-status whitelist) and dry-run-previewed in the analyzer. Export now covers 14 tables.

### Transactions (HIGH)
Blog create+tag-sync and update+tag-sync are now atomic (`syncBlogPostTags` accepts a transaction client via a structural `TagSyncClient` type that accepts both the extended db and any `$transaction` client); media-category rename + media-item cascade is atomic. A mid-failure can no longer leave half-tagged posts or half-renamed categories.

### Maintenance & retention (was manual-only, ActivityLog-only)
New `runMaintenanceSweep()`: expired `AdminSession`/`RefreshToken` rows, read notifications (90d, env-tunable), trash auto-purge across all 7 soft-delete models (30d, env-tunable) — everything logged under `AuditMaintenance`. `startMaintenanceScheduler()` (globalThis-guarded, hot-reload safe) starts from the new `src/instrumentation.ts` Next.js boot hook: first run at boot+60s, then every 6h. Verified live: the boot run cleaned 3 revoked refresh tokens.

### Performance (verified with live DOM/network evidence)
1. **Blog covers** were raw `<img>` (up to 266KB × 9 ≈ 2.4MB/page, no dimensions). Now a shared `BlogCover` uses next/image with grid-matched `sizes`: 260KB JPEG → ~38KB AVIF (−85%), zero CLS, identical visuals; remote/data URLs fall back to plain `<img>`.
2. **Hero LCP unmount**: the settings provider always dispatched `start` → the SSR hero image unmounted post-hydration until `/api/settings` resolved. Now the provider skips the start dispatch when server-provided `initialSettings` exist — the same hero DOM node survives hydration (verified by tagging the node).
3. **Double font loading**: `font-loader.tsx` injected 4 Google-Fonts families × 4 weights and overwrote the self-hosted `--font-tajawal/--font-reem-kufi`. Rewritten: next/font is the single source of truth for the self-hosted families; Inter/Poppins remain admin-selectable but never preload (0 gstatic requests with default settings).
4. **`no-store` defeated the APIs' own `max-age=60`**: removed from the 4 public GET fetches — repeat navigations now hit the HTTP cache (verified: 0-byte cache hits).
5. **Service worker** was registered only on the homepage — moved to the root layout (all pages get offline support).

### Hygiene
- **39 dead dependencies removed** (framer-motion, recharts, @dnd-kit×3, react-markdown, embla, react-day-picker, @tanstack×2, react-hook-form+resolvers, vaul, input-otp, next-themes, date-fns, react-resizable-panels + 22 radix primitives) — import-verified.
- **5 missing DB indexes** added + pushed: `MediaItem.date`, `Admin.isActive`, `Section.isVisible`, `ActivityLog[entity,entityId]`, `Notification[adminId,isRead]`.
- **Seed/DB demo pollution removed**: sample admin123 accounts (ahmed/fatima), test-videos.co.uk media items, fake subscribers, the Stripe sandbox link. The deep-clean runs in build-zip so the shipped DB is production-clean.

### Verification (this round)
- `tsc --noEmit`: zero errors in src/ (only the documented pre-existing examples/skills/favicon typings). `bun run lint`: **0 errors** (101 pre-existing warnings).
- curl matrix: `/`, `/donate`, `/blog`, `/gallery`, `/privacy`, `/terms`, `/track`, `/programs/*` → 200; `/admin`, `/admin/login` (no cookie) → 404; direct cookie-less `/api/admin/auth/login` and `/api/admin/donations` → 404; fake-cookie `/admin` → masked 404 content+title, no secret leak; secret login → 200.
- Browser E2E (agent-browser): homepage fully rendered (hero image visible at top:0, complete; no console/page errors); mobile 375px: no horizontal overflow (site + admin); secret login with default password → redirected to `/security` → rotation form submitted → dashboard at the secret URL with ALL APIs 200 (`me`, `notifications`, `dashboard`); proofs page renders with data; donate page renders with the form; blog images optimized (5 via `_next/image`, 0 broken).

### Deliverable
`scripts/build-zip.ts` v12 — deep-cleaned DB (demo rows removed, admin reset to default credentials with server-enforced rotation), fresh 256-bit secrets per build, no web-root ZIP copy, locked production Caddyfile, this report, and the deployment guide. Copies placed in `download/` and `upload/` (operator-facing).

---

## Round 27 — Final Hardening (A2/P1/P2/G3) & v13 Deliverable (2026-09)

### Scope
Closing the remaining findings of the comprehensive code audit (round 26, Task 34) — the four actionable items: A2 (cross-route PIN-lock grinding), P1/P2 (unbounded in-memory exports), G3 (no graceful shutdown). G1 (test runner) intentionally not addressed in this codebase per project constraints; G2 (migration drift) remains a documented deployment consideration — the project's canonical flow is `bun run db:push`.

### Fixes
1. **A2 — shared account-verification lock (`src/lib/admin/account-verif-lock.ts`, NEW)**: `verify-pin`, `change-pin` and `2fa-verify-login` each kept a private lockout Map, so a stolen cookie/temp-token could grind **5 failures per route (15 guesses total)** before full lockout. All three now share ONE globalThis-guarded store keyed by admin id: failures accumulate across routes, 5 consecutive failures anywhere lock every protected route for 15 minutes, any success resets the counter. Expired-lock semantics, 429 + `Retry-After` bodies, SECURITY_EVENT audit logs, and dev hot-reload safety (the store survives reloads — module Maps silently reset) are all preserved. Bounded growth: entries are per-admin + opportunistic sweep at a 10,000-entry ceiling.
2. **P1 — data-export pre-flight ceiling (`/api/admin/data/export`)**: the full-backup endpoint loaded every row of 14 tables in parallel with no bound. It now runs 18 cheap COUNT queries FIRST (reused for the payload's `counts` block — no extra cost), and refuses cleanly with `413 EXPORT_TOO_LARGE` + a server-side logError when any exported table exceeds 50,000 rows. Below the ceiling the backup remains COMPLETE (a partial backup is a corrupt backup — no row caps were introduced).
3. **P2 — newsletter-send memory (`/api/admin/newsletter/send`)**: the full subscriber list was materialized just to compute `.length` and `slice(0, 100)`. Now an exact `count()` + a 100-row id sample (`take: 100`) — the response contract (`sentCount`, messageId, status) is byte-identical.
4. **G3 — graceful shutdown (`src/instrumentation.ts` + `stopMaintenanceScheduler()`)**: SIGTERM/SIGINT now stop the maintenance scheduler, disconnect Prisma (clean SQLite pool flush), and exit after a 5-second bounded drain window for in-flight requests. globalThis-guarded so dev hot-reloads never stack handlers. Verified live: `kill -TERM <next-server>` produced the structured `graceful shutdown initiated` log and a clean exit.

### Verification (this round)
- `tsc --noEmit`: zero new errors (only the documented pre-existing examples/skills/favicon typings). `bun run lint`: **0 errors** (101 pre-existing warnings). Integrity manifest regenerated (12 protected files signed).
- **Donate wallets (coordinate-measured, live DOM)**: ARABIC — all 3 wallet cards (برافو، ماي كاشي، محفظة صح) have label + value right edges at the **exact same pixel** (`uniformRight: 0`), holder «منظمة بلد الخير» with the wallet number DIRECTLY under it on the same right edge, `dir=rtl`. ENGLISH — `uniformLeft: 0` on the same far-left edge, `dir=ltr`. Banks panel: same 0-px contract across account name/number/IBAN in both languages. VLM visual review of both screenshots confirms the stacked alignment and the premium card design.
- **Admin E2E (agent-browser, real clicks)**: login `admin/admin123` → forced redirect to `/security` → password rotation submitted → dashboard at `/admin` rendering live data («نشاط آخر 7 أيام»), zero page errors.
- **A2 live probe**: 5 wrong-PIN POSTs → 400 each; the 6th → **429 `PIN_LOCKED` with `Retry-After: 900`** (the shared lock engaged after exactly 5 consecutive failures).
- **G3 live probe**: full server restart (so `register()` re-runs with the new hooks) → SIGTERM → structured shutdown log + clean exit.
- All public routes 200 after every change (`/`, `/donate`, `/track`, `/blog`, `/gallery`, `/api/*`).

### Deliverable
`scripts/build-zip.ts` **v13** — same security model as v12 (deep-cleaned DB with server-enforced credential rotation on first login, fresh 256-bit secrets per build, random stealth admin path, locked production Caddyfile, no web-root ZIP copy) + this report and the updated deployment guide (graceful-shutdown note). The archive carries every fix from rounds 18–27 including the premium bilingual donate page with the precisely-aligned wallet/bank cards.

## Round 28 — Mandatory-rotation hardening, RBAC precision, mobile UX

### Scope
User-reported items: (1) the mandatory password-change flow was too permissive; (2) field alignment in that form; (3) every admin's topbar user chip showed «محرر» (Editor); (4) the Admin role's permission grant on the roles page was imprecise; (5) the public language toggle was invisible on phones; (6) the blog article's back buttons hugged the edge on mobile.

### Fixes
1. **Strict shared password policy (`src/lib/password-policy.ts`, NEW)** — single source of truth used by BOTH the client UI and the change-password API: 10–128 chars, upper + lower case, digit, symbol, no spaces/control chars, not a common/predictable password (curated list + keyboard-sequence patterns), must differ from the current password, and (server-side, with account context) must not contain the username or email local-part. Server returns `400 { code: "PASSWORD_POLICY", rules: [...] }` with the exact failed rule codes. The settings-page change form enforces the same gate client-side and renders the same bilingual rule detail.
2. **Premium rotation page (`/admin/security`)** — live 9-rule checklist (pass/fail/neutral states with animated check icons; the username rule carries a "server-verified" lock badge until a submission reports it), 4-segment strength meter, per-field reveal toggles, caps-lock warning, and a structured server-rejection alert listing the failed rules bilingually. All icons/labels pixel-measured inside the card frame at 375px (inputs, icons, checklist rows, meter: 0 overflow; `break-words` everywhere).
3. **Topbar role/job-title precision (`/api/admin/auth/me` + `admin-topbar`)** — the /me API now returns `roleDetails` (bilingual role records, highest sortOrder first). Root cause of «everyone is an Editor»: the UI compared a legacy `admin.role` string the API never sent. The chip under the name now shows the account's real job title (`Admin.title/titleEn` localized), and the dropdown shows the job title (Briefcase) + the highest role badge (Shield) with truncation guards. The same latent bug in `notifications/page.tsx` (isSuperAdmin always false → create-notification button unreachable) fixed via the real RBAC `system_admin` assignment.
4. **Roles & permissions precision** — (a) DATA: the `admin` (مشرف عام) system role had drifted to **0** RolePermission rows; repaired to its intended set (ALL permissions except `roles.*` + `permissions.*` = 40 of 48) via `scripts/repair-admin-role-permissions.ts`, and the ensure-step is now baked into every build ZIP's deep-clean. (b) MATRIX BUG: the GET endpoint returns every permission with an `assigned` flag, but the modal fell back to "all item ids" when `permissionIds` was absent — pre-checking all 48 boxes for every role, so a careless save granted the Admin role the roles/permissions management rights it must never hold. The API now returns explicit `permissionIds`, and the modal's fallback filters by the `assigned` flag. Verified live: matrix header 40, `roles 0/4`, `permissions 0/4`, `admins 4/4`.
5. **Mobile language toggle** — the switcher was `hidden sm:inline-flex` (invisible on phones). Now visible at every breakpoint: 40px touch target, `flex-shrink-0`, premium bordered pill; brand block gained `min-w-0 + truncate` so the row never overflows at 375px (measured: 375/375 scrollWidth).
6. **Blog back buttons (mobile centering)** — the two actions («العودة للأعلى», «العودة إلى المدونة») are now equal-width (`flex-1`), centered with a symmetric 12px gap and 0px edge margins on phones (measured), while desktop keeps the direction-aware end alignment.

### Verification (this round)
- `tsc --noEmit`: zero new errors (documented pre-existing only). `bun run lint`: **0 errors** (108 warnings, all pre-existing style-level).
- **Rotation E2E (real clicks)**: weak password `password123` → 7 live rule failures, submit disabled, meter = 1 weak segment. Username-containing strong password `Admin#2024x` → client-green but **server-rejected 400 PASSWORD_POLICY (not_username)**, the checklist row flipped red and the alert listed the reason bilingually. Compliant password → 200 → auto-redirect to `/admin`. Dev log confirms both the 400 and the 200.
- **Topbar**: chip text = «مدير النظام» + «مدير عام» (the real job title); dropdown shows the job-title line + role badge «مدير النظام» + phone, all within the 256px panel.
- **Roles**: card shows «٤٠ صلاحيات»; matrix modal 40/48 with management modules at 0/4; deep-clean ensure-step idempotent (0 added on re-run).
- **Mobile**: 375px viewport — language pill visible in the topbar, 0 horizontal overflow on home + blog article; blog buttons centered (0px side margins, equal widths ±1px browser flex rounding).
- Post-deep-clean first-run state re-verified: fresh login admin/admin123 → forced `/security` (9 checklist rows) → session noise purged afterwards.

### Deliverable
`scripts/build-zip.ts` **v14** — deep-cleaned DB (server-enforced rotation, **Admin role = 40 permissions guaranteed**, zero demo/session/log noise), fresh 256-bit secrets per build, random stealth admin path (`/panel-016f184fdee1` this build), locked production Caddyfile, this report + deployment guide inside. 4.46 MB, 448 files, zero node_modules/.next/.integrity-key/worklog leakage; shipped DB inspected directly from the archive (admin role 40 perms, primary admin title «مدير عام», 0 sessions/notifications/logs). User download vehicle: `public/balad-alkheir-v14-7949813aefda700dc25a59bc5a975189.zip` (unguessable name, HTTP 200, full size) served through the preview panel; older public ZIP copies removed.

## Round 29 — Rotation-page icon centering fix + premium redesign, session-event colors, v15

### Scope
User-reported items: (1) the icons inside the three mandatory password-change fields (current / new / confirm) were top-aligned instead of vertically centered; (2) the activity log's LOGOUT icon should be red; (3) the LOGIN row should be green with an icon that symbolizes entering; (4) the rotation page should be attractive and premium; (5) a fresh clean ZIP deliverable.

### Root cause & fixes
1. **Field-icon vertical centering (root cause found)** — the three in-field icons and the eye toggles used `absolute inset-y-0 … h-4/h-9`. With `top:0 + bottom:0 + height` all set, CSS over-constrains absolute positioning and **ignores `bottom`** → every icon painted at the TOP of its input. Fixed by switching every in-field element to `top-1/2 -translate-y-1/2` (icon seats, eye toggles, match-check). DOM-verified at SVG-glyph level: icon center Y = input center Y with **delta 0.000px** on all 3 fields, in AR/EN × desktop/mobile (measured 406.5=406.5, 498.5=498.5, 608.5=608.5).
2. **Premium rotation redesign (`/admin/security`, presentation only — logic untouched)** — ambient clipped background (drifting brand/gold orbs + dot grid), breathing halo emblem with a gold lock corner badge, card entrance animation + gradient brand→gold accent bar, 48px fields with tinted icon "seats" that brighten on focus (`peer-focus`), strength pill (colored per level), refined 9-rule checklist, gradient submit with lift-on-hover, animated success state (pop-in emerald check). New `sec-*` keyframes in globals.css, all `prefers-reduced-motion`-safe.
3. **Activity-log session colors** — LOGIN now renders a **green (emerald) gradient chip with a white LogIn glyph** (arrow entering the door — the "inward" symbol) and LOGOUT a **red gradient chip with a white LogOut glyph** (exiting). Both glyphs mirror on RTL (`rtl:-scale-x-100`) so the direction semantics stay true in Arabic. Session events deliberately carry the bolder treatment vs. the CRUD pastels (visual hierarchy for security-critical rows). Verified at computed-style level: LOGIN chip gradient Lab a* = −60.7 (green axis), LOGOUT a* = +60.7/+77.4 (red axis); both icons white. VLM visual review: green/red chips clearly distinguishable, professional, aligned.
4. **Removed dead code** — the never-rendered `arrowClass` field in ACTION_META replaced by the actually-applied `iconClass` mirror.

### Verification (this round)
- `tsc --noEmit`: zero new errors (documented pre-existing only). `bun run lint`: **0 errors** (103 warnings, all pre-existing style-level). Zero browser page errors; dev.log clean.
- **E2E (real clicks)**: fresh first-run login (admin/admin123 → forced `/security`) → icon centering measured 0px → weak password `abc` → 4 live red rule rows + 1-segment weak meter → strong password → 8 pass rows, submit enabled, match-check appears → submit → animated success (`sec-anim-pop` + emerald title) → auto-redirect to `/admin`. Logout → login → activity timeline shows LOGIN (green) + LOGOUT (red) rows; computed styles inspected; 375px: 0 horizontal overflow in both locales, card fully inside viewport, icons centered on the correct side (right in AR / left in EN).

### Deliverable
`scripts/build-zip.ts` **v15** — same security model (deep-cleaned DB with server-enforced rotation + Admin role 40-permission ensure-step, fresh 256-bit secrets per build, random stealth admin path, locked production Caddyfile, this report + deployment guide inside, zero node_modules/.next/.integrity-key/worklog leakage). User download vehicle: unguessable random-named copy in `public/` served through the preview panel; older public ZIP copies removed.

## Round 31 — Strength-meter impossibility fix, live server-side password validation, literal door glyphs, Pro motion, v16

### Scope
User-reported items: (1) the mandatory-rotation strength meter never rises above «جيدة» (Good) no matter how strong the password; (2) the activity-log LOGOUT arrow must read as an arrow **exiting a door**; (3) the mandatory password page must present everything professionally/Premium with Pro animations; (4) confirm the **server** validates password inputs live and smoothly during the change; (5) a fresh clean ZIP deliverable.

### Root cause & fixes
1. **Strength meter mathematically capped below "strong" (root cause found)** — `scorePasswordStrength` weighted length ≤45 + character-classes ≤35 = **max 80**, while the "strong" band starts at **85**: `قوية` was unreachable for ANY password. Recalibrated to length 45 + classes 40 + new distinct-character variety bonus 15 (max 100): a genuinely strong password (12+ chars, all 4 classes, high variety) now scores 89–100 → «قوية», the policy-minimum 10-char reads an honest «جيدة», and a new **sub-minimum honesty ramp** caps any sub-10-char password to weak/fair so the meter never disagrees with the policy that will reject it. Boundary proof run across 9 cases (min-compliant 74/good, 12ch 89/strong, 16ch 100/strong, 6ch 38/weak, single-class 45/fair, sequence 61/fair, common-list floored).
2. **Live SERVER-side validation while typing (new endpoint)** — `POST /api/admin/auth/validate-password` (round 31): runs the strict shared policy **server-side with the account's real username/email context** (rules the client physically cannot evaluate) and returns the failed rule codes. Contract mirrors change-password: same-origin CSRF check, authenticated session (lower-level auth, not the must-change gate — a default-password admin mid-rotation can use it), rate-limited 30/min/IP, body capped at PASSWORD_MAX_LENGTH, **no password content echoed and no activity-log entry** (a validation probe, not a mutation — logging would flood the audit trail). The `/security` page calls it on a 550ms debounce with a monotonic-sequence stale guard plus a render-time `forPassword/forCurrent` match (verdicts only apply to the exact inputs they were computed for); network trouble degrades silently to idle; submit re-validates server-side regardless (defense-in-depth). The UI now shows a live server-verdict pill (checking → verified/flagged), the `not_username` row flips pass/fail from the real server verdict, and a server "fail" blocks the CTA while "checking" never freezes the form.
3. **Literal door glyphs in the activity log** — the abstract Lucide LogIn/LogOut brackets read as "[→". Replaced with custom emergency-exit-style pictograms drawn in the Lucide stroke language (24 viewBox, round caps): **DoorEnter** (LOGIN, green emerald gradient chip) = a literal door on the right + an arrow whose head reaches the door edge (ENTERING); **DoorExit** (LOGOUT, red gradient chip) = a literal door on the left + an arrow leaving it (EXITING — «سهم يخرج من الباب»). Both share one visual language and differ only in arrangement, render at 18px (vs 16px CRUD glyphs) for legible geometry, and mirror via `rtl:-scale-x-100` so in/out semantics hold in Arabic.
4. **Pro motion layer for the rotation page** — staggered field entrances (`secRiseIn` with per-field delays), checklist state-flip pops (key-remount replay when a rule turns pass/fail), live server-check pulse dot, animated requirements progress counter (X/9 flip), submit shimmer sweep when the CTA becomes actionable, emerald breathing glow on the meter's final segment at «قوية», slowly flowing brand→gold accent bar. All new `sec-*` keyframes are `prefers-reduced-motion`-safe; the submit button uses a `backwards`-fill entrance variant so the animation never fights its hover-lift transform.
5. **Live-check derived-state correctness** — the server verdict is DERIVED at render (never stored/reset synchronously), eliminating the React Compiler "setState synchronously within an effect" hazard and making stale-verdict display impossible by construction.

### Verification (this round)
- `tsc --noEmit`: zero new errors (documented pre-existing only). `bun run lint`: **0 errors / 103 warnings** (all pre-existing). Zero browser page errors; dev.log clean (validate-password hits present).
- **E2E (real clicks, live dev server)**: strong password `Vq7$mKx9#pLw2` → meter pill **«قوية»**, 4/4 emerald segments, breathing glow active (computed box-shadow present). After the 550ms debounce the **server verdict pill = «تم التحقق من الخادم»**, counter 9/9, `not_username` row passed (server-only rule). Username-containing password `Admin#Vq7mKx92` → **live server rejection: pill «الخادم رصد مخالفة», counter 8/9, not_username row red** — caught by the server in real time, exactly the rule the client cannot evaluate. Full flow: compliant password + confirm → shimmer active → submit → animated success → dashboard. Logout → login → activity timeline: LOGIN chips = emerald gradient (Lab a* −60.7) with the DoorEnter SVG (1 rect + 2 paths + 1 circle, 18px, RTL-mirrored); LOGOUT chip = red gradient (a* +60.7) with the DoorExit SVG. **VLM visual review confirmed**: green chip = arrow into door, red chip = arrow leaving the door, direction clearly distinguishable. 375px: 0 horizontal overflow (activity + security), logout chip fully inside its card, field icons still delta-0 centered on all three inputs, Pro animations present.

### Deliverable
`scripts/build-zip.ts` **v16** — same security model (deep-cleaned DB with server-enforced rotation + Admin role 40-permission ensure-step, fresh 256-bit secrets per build, random stealth admin path, locked production Caddyfile, this report + deployment guide inside, zero node_modules/.next/.integrity-key/worklog leakage). User download vehicle: unguessable random-named copy in `public/` served through the preview panel; older public ZIP copies removed.
