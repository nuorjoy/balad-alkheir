import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  checkRateLimit,
  rateLimitResponse,
  getClientIP,
  methodNotAllowed,
  serverError,
  logError,
} from "@/lib/security";
import { formatAmountWithCurrency } from "@/lib/currencies";

// ============================================================
// Public Donation Proof Tracking — GET /api/proofs/track?code=XXX
// ------------------------------------------------------------
// Lets a donor check the status of their submitted proof using the
// 8-char tracking code they received in the premium receipt.
//
// Flow:
//   1) Per-IP rate limit (10/min — generous for a status check,
//      tight for an attacker brute-forcing from one IP)
//   2) Strict Zod validation (8-char alnum, no ambiguous chars)
//   3) PER-CODE rate limit (5/hour/code — an attacker who somehow
//      obtained ONE code can't hammer it as a status oracle, and
//      distributed-IP brute force on a single code is contained)
//   4) Lookup by trackingCode (indexed, O(log n))
//   5) Return a PUBLIC-safe status object:
//      • status (PENDING / REVIEWED / CONFIRMED / REJECTED / CANCELLED)
//      • donorFirstName (first name only, title-stripped, for
//        verification — see extractFirstName below)
//      • amount + currency (for verification)
//      • method label (control-char + bidi-override stripped)
//      • createdAt + reviewedAt (timestamps)
//      • adminNote (only when REJECTED — the donor needs to know why)
//   6) NO phone, NO reference, NO imageUrl — those are PII that
//      could leak if an attacker brute-forces the code (8-char alnum
//      from a 31-char alphabet = 31^8 ≈ 8.5e11 possibilities, so the
//      rate limits make exhaustive search infeasible).
//
// The response shape is designed for the /track page's premium
// status display: a clean status chip + summary + timeline.
//
// SECURITY (round 20 hardening):
//   • Two-layer rate limiting — IP-wide + per-code — closes the
//     "attacker got hold of one code via leaked screenshot" path:
//     even with a botnet of IPs, each code can only be queried
//     5×/hour total across all callers.
//   • Defensively strips control chars + bidi-override chars from
//     the user-controlled `method` + `donorName` surfaces before
//     they're returned in the JSON response (defense in depth —
//     React escapes, but a downstream consumer might not).
//   • Smart first-name extraction strips common academic + prof.
//     titles (Dr., Mr., أ., د., م., الشيخ, السيد, …) so "Dr. محمد"
//     returns "محمد", not "Dr.".
//   • The 404 vs soft-deleted paths share the SAME code path
//     (findUnique → isDeleted check) so timing doesn't leak which.
// ============================================================

const trackSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .length(8, "Code must be 8 characters")
    .regex(
      /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/,
      "Invalid code format"
    ),
});

// 10 status checks per minute per IP — generous for a human
// checking their proof status, tight for an attacker trying to
// brute-force the 31^8 code space from a single IP.
const IP_RATE_LIMIT = { windowMs: 60_000, max: 10 };
// 5 status checks per HOUR per CODE — an attacker who obtained a
// code via a leaked screenshot / forwarded receipt can't hammer
// it as a status oracle, even from a distributed-IP botnet. The
// legit donor only needs a handful of checks across the proof's
// lifecycle (submit → review → decision), so 5/hour is plenty
// while making automated exfiltration pointless.
const CODE_RATE_LIMIT = { windowMs: 60 * 60_000, max: 5 };

// Common academic + professional titles a donor might prefix their
// name with. Stripped before the first-name extraction so "Dr. محمد"
// returns "محمد", not "Dr.". Latin + Arabic forms (with + without
// the trailing dot some donors type). The matcher is case-insensitive
// for the Latin forms (so "dr." and "Dr." both match); Arabic forms
// are case-insensitive by definition.
const NAME_TITLE_PREFIXES = new Set([
  // English titles
  "dr", "dr.", "mr", "mr.", "mrs", "mrs.", "ms", "ms.", "miss",
  "prof", "prof.", "eng", "eng.", "sir", "lady", "sr", "sr.",
  "sgt", "sgt.", "capt", "capt.", "rev", "rev.",
  // Arabic titles (with + without trailing dot — keep both forms)
  "د", "د.", "أ", "أ.", "أ.د", "أ.د.", "م", "م.", "م.د", "م.د.", "د.م", "د.م.",
  "الشيخ", "شيخ", "أستاذ", "الأستاذ", "الاستاذ",
  "السيد", "السيدة", "سيد", "سيدة",
]);

/**
 * Extract a donor's first name from their full submitted name,
 * stripping leading academic / professional titles (Dr., Mr.,
 * أ., د., م., الشيخ, السيد, …) so the verification surface shows
 * the actual name token, not the title. Always keeps at least one
 * token (a single-token name that happens to match a title is
 * returned as-is — never returns an empty string).
 */
function extractFirstName(fullName: string): string {
  const trimmed = fullName.trim();
  if (!trimmed) return trimmed;
  const tokens = trimmed.split(/\s+/);
  let i = 0;
  while (i < tokens.length - 1) {
    const t = tokens[i];
    const tLower = t.toLowerCase();
    if (NAME_TITLE_PREFIXES.has(t) || NAME_TITLE_PREFIXES.has(tLower)) {
      i++;
    } else {
      break;
    }
  }
  return tokens[i] || tokens[0];
}

// Control chars + Unicode bidi-override chars (LRE, RLE, PDF, LRO,
// RLO, LRI, RLI, FSI, PDI) — stripped from user-controlled strings
// (method, donorFirstName) before they're returned. Defense in
// depth: React escapes by default, but a downstream consumer
// (CSV export, log aggregator, third-party webhook) might not, and
// the bidi overrides can swap the visual order of mixed-script
// text in a security-misleading way (e.g. "123ARAB" rendered as
// "ARAB123" via RLO).
const UNSAFE_TEXT_RE =
  /[\x00-\x1f\x7f\u202A-\u202E\u2066-\u2069]/g;

function sanitizePublicText(str: string): string {
  return str.replace(UNSAFE_TEXT_RE, "").trim();
}

export async function GET(req: NextRequest) {
  try {
    // 1) Per-IP rate limit — wide net against distributed-IP flood
    // attackers hammering the endpoint with random codes.
    const ip = getClientIP(req);
    const ipCheck = checkRateLimit(`proof-track:${ip}`, IP_RATE_LIMIT);
    if (!ipCheck.allowed) {
      return rateLimitResponse(60);
    }

    // 2) Validate the code from the query string
    const url = new URL(req.url);
    const rawCode = url.searchParams.get("code") || "";
    const result = trackSchema.safeParse({ code: rawCode });
    if (!result.success) {
      return NextResponse.json(
        {
          error: "Invalid code format",
          details: result.error.issues.map((i) => ({
            field: i.path.join(".") || "root",
            message: i.message,
          })),
        },
        { status: 400 }
      );
    }

    // 3) PER-CODE rate limit — a single attacker who somehow
    // obtained this code (leaked screenshot, forwarded receipt)
    // can't hammer it as a status oracle. Applied AFTER Zod so
    // invalid codes (which never hit the DB) don't burn the
    // per-code budget. The 5/hour budget is shared across ALL
    // callers (IP-independent) — a botnet doesn't help here.
    const codeCheck = checkRateLimit(
      `proof-track-code:${result.data.code}`,
      CODE_RATE_LIMIT
    );
    if (!codeCheck.allowed) {
      // 3600s = 1h (the per-code window). Tells legit donors
      // when to retry and signals attackers the limit is fixed.
      return rateLimitResponse(3600);
    }

    // 4) Lookup by trackingCode (indexed, O(log n))
    const proof = await db.donationProof.findUnique({
      where: { trackingCode: result.data.code },
    });

    // 5) Not found / soft-deleted → 404 (don't reveal whether the
    // code exists vs. was deleted — opaque to prevent enumeration).
    // The two paths share the SAME code path (findUnique returns
    // the row in both cases — a soft-deleted row IS in the table)
    // so there's no timing difference to distinguish them.
    if (!proof || proof.isDeleted) {
      return NextResponse.json(
        { error: "No proof found with this code" },
        { status: 404 }
      );
    }

    // 6) Return the PUBLIC-safe status object. We include the
    // donor's first name (title-stripped) so they can verify it's
    // their proof, but NOT the full name / phone / reference /
    // image — those are PII that shouldn't leak on a brute-forced
    // code. Control chars + bidi-override chars are stripped from
    // the user-controlled `method` + `donorFirstName` surfaces
    // before they're returned (defense in depth). The fallback
    // (when the extracted name sanitizes to empty) is the full
    // sanitized donorName — never the raw PII.
    const donorFirstName =
      sanitizePublicText(extractFirstName(proof.donorName)) ||
      sanitizePublicText(proof.donorName);
    const methodLabel = sanitizePublicText(proof.method);
    const amountLabel = proof.amount
      ? formatAmountWithCurrency(proof.amount, proof.currency)
      : null;

    // Status timeline: which steps are done / active / todo
    const timeline = buildTimeline(proof.status);

    // adminNote is returned ONLY when REJECTED — the donor needs
    // to know why their proof was rejected. For other statuses,
    // the adminNote is internal (admin-only — see the admin proofs
    // page's hint text that now correctly says "shown to the donor
    // only when the proof is rejected"). Stripped of control + bidi
    // chars for the same defense-in-depth reason as method.
    const adminNote =
      proof.status === "REJECTED" && proof.adminNote
        ? sanitizePublicText(proof.adminNote)
        : null;

    // The remaining IP-budget is what the client sees in the
    // X-RateLimit-Remaining header (the per-code budget is internal
    // — exposing it would tell an attacker exactly when to retry).
    return NextResponse.json(
      {
        success: true,
        proof: {
          trackingCode: proof.trackingCode,
          status: proof.status,
          donorFirstName,
          method: methodLabel,
          amount: amountLabel,
          currency: proof.currency,
          createdAt: proof.createdAt.toISOString(),
          // reviewedAt is a TIMESTAMP (not admin identity) — the
          // donor has a legitimate interest in knowing when their
          // proof was reviewed; no admin identity or session info
          // is leaked.
          reviewedAt: proof.reviewedAt?.toISOString() || null,
          adminNote,
          timeline,
        },
        remaining: ipCheck.remaining,
      },
      {
        status: 200,
        headers: { "X-RateLimit-Remaining": String(ipCheck.remaining) },
      }
    );
  } catch (err) {
    logError("proof-track", err, { method: req.method });
    return serverError();
  }
}

// ============================================================
// buildTimeline — returns the 3-step status timeline for the
// premium /track page UI. Each step has a state: done / active / todo.
//   Step 1: Proof received (done as soon as the proof exists)
//   Step 2: Under review (active when REVIEWED, done when decided)
//   Step 3: Decision (active when CONFIRMED/REJECTED/CANCELLED,
//           todo while PENDING/REVIEWED)
// ============================================================
type StepState = "done" | "active" | "todo";

interface TimelineStep {
  key: "received" | "review" | "decision";
  state: StepState;
  label: string;
  labelEn: string;
}

function buildTimeline(status: string): TimelineStep[] {
  const steps: TimelineStep[] = [
    {
      key: "received",
      state: "done",
      label: "تم استلام الإثبات",
      labelEn: "Proof received",
    },
    {
      key: "review",
      state: "todo",
      label: "قيد المراجعة",
      labelEn: "Under review",
    },
    {
      key: "decision",
      state: "todo",
      label: "القرار النهائي",
      labelEn: "Final decision",
    },
  ];

  switch (status) {
    case "PENDING":
      steps[1].state = "active";
      break;
    case "REVIEWED":
      steps[1].state = "done";
      steps[2].state = "active";
      break;
    case "CONFIRMED":
    case "REJECTED":
    case "CANCELLED":
      steps[1].state = "done";
      steps[2].state = "done";
      break;
  }

  return steps;
}

export async function POST() {
  return methodNotAllowed("GET");
}
export async function PUT() {
  return methodNotAllowed("GET");
}
export async function DELETE() {
  return methodNotAllowed("GET");
}
