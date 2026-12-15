import { NextRequest, NextResponse } from "next/server";
import { randomUUID, randomBytes } from "crypto";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import sharp from "sharp";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  checkRateLimit,
  rateLimitResponse,
  getClientIP,
  methodNotAllowed,
  badRequest,
  serverError,
  logError,
} from "@/lib/security";
import { notifyAdmins } from "@/lib/services/notification-service";
import {
  CURRENCY_CODES,
  getCurrency,
  isValidAmountInput,
} from "@/lib/currencies";

// ============================================================
// Public Donation Proof API — POST /api/donations/proof
// ------------------------------------------------------------
// Lets a donor report a completed transfer (with an optional
// screenshot) after donating via bank / wallet / online.
//
// Flow:
//   1) Rate limited (3/min/IP) + payload size cap (8MB JSON)
//   2) Strict Zod validation (name, phone, method + REQUIRED
//      amount & currency — round 5: a proof without the transferred
//      amount can't be verified, so the API refuses to store one)
//   3) Optional image: data-URL decoded, magic-byte checked
//      (JPEG/PNG only), re-encoded via sharp (EXIF stripped,
//      max 1600px) and stored in public/uploads/images with a
//      crypto-random filename — same storage rules as the admin
//      upload pipeline but fully unauthenticated-safe.
//   4) Persisted as a structured DonationProof row (donor name,
//      phone, method, amount, reference, note, image) so the
//      dedicated admin "إثباتات التبرع" page (/admin/proofs) can
//      review it with a full status workflow + a NEW_DONATION
//      notification is broadcast to every active admin.
//   5) Activity log entry (no admin actor — public submission).
// ============================================================

const proofSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name too short")
    .max(100, "Name too long")
    .regex(/^[\p{L}\s'.-]+$/u, "Invalid characters in name"),
  phone: z
    .string()
    .trim()
    .min(6, "Phone too short")
    .max(20, "Phone too long")
    .regex(/^[+\d\s()-]+$/, "Invalid phone format"),
  method: z
    .string()
    .trim()
    .min(2, "Method too short")
    .max(120, "Method too long"),
  // The transferred amount is MANDATORY (digits/separators only,
  // both Latin + Arabic-Indic).
  //
  // CURRENCY (round 7): the public proof form no longer exposes a
  // currency picker — the ISO code is now OPTIONAL here and
  // defaults to SDG (the organization's operating currency) so the
  // simplified donor form still stores a meaningful, validated
  // value. Clients that DO send a currency still get it validated
  // against the shared ISO whitelist.
  amount: z
    .string()
    .trim()
    .min(1, "Amount is required")
    .max(40, "Amount too long")
    .refine((a) => isValidAmountInput(a), "Invalid amount"),
  currency: z
    .string()
    .trim()
    .min(1)
    .uppercase()
    .refine((c) => CURRENCY_CODES.includes(c), "Unknown currency")
    .optional()
    .default("SDG"),
  reference: z.string().trim().max(80).optional().or(z.literal("")),
  note: z.string().trim().max(500).optional().or(z.literal("")),
  image: z.string().max(7_500_000).optional().or(z.literal("")),
});

// 3 proofs per minute per IP — generous for humans, tight for bots.
const RATE_LIMIT = { windowMs: 60_000, max: 3 };

// The JSON body is capped at 8MB (the base64 image is the bulk).
const MAX_BODY_BYTES = 8 * 1024 * 1024;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // decoded binary cap (5MB)

interface DecodedImage {
  buffer: Buffer;
  mime: string;
}

/**
 * Decode + verify a data-URL image (JPEG or PNG only).
 * Returns null when the payload is malformed / unsupported /
 * oversized — callers translate that to a friendly 400.
 */
function decodeProofImage(dataUrl: string): DecodedImage | null {
  const match = /^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/=]+)$/.exec(
    dataUrl.trim()
  );
  if (!match) return null;
  const mime = match[1];
  const buffer = Buffer.from(match[2], "base64");
  if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) return null;

  // Magic bytes — never trust the declared MIME.
  const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isPng =
    buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  if (mime === "image/jpeg" && !isJpeg) return null;
  if (mime === "image/png" && !isPng) return null;
  if (!isJpeg && !isPng) return null;

  return { buffer, mime: isPng ? "image/png" : "image/jpeg" };
}

/**
 * Persist the proof image: sharp re-encode (rotated by EXIF,
 * metadata stripped, capped at 1600px, quality 80) then write to
 * public/uploads/images/{uuid-v4}.jpg. The filename is a
 * non-guessable crypto UUID v4 — stored receipts cannot be
 * enumerated by name.
 */
async function saveProofImage(buffer: Buffer): Promise<string> {
  const processed = await sharp(buffer)
    .rotate()
    .resize({ width: 1600, withoutEnlargement: true })
    .jpeg({ quality: 80, mozjpeg: true, progressive: true })
    .toBuffer();

  const filename = `${randomUUID()}.jpg`;
  const dir = path.join(process.cwd(), "public", "uploads", "images");
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, filename), processed);

  return `/uploads/images/${filename}`;
}

// ============================================================
// generateTrackingCode — 8-char alnum, no ambiguous chars
// (no 0/O/1/I/L). 31-char alphabet → 31^8 ≈ 8.5e11 possibilities.
// The donor uses this code to check their proof status via /track.
//
// SECURITY (round 20): REJECTION SAMPLING instead of `byte % 31`.
// The naive modulo has a small but real bias: 256 = 31*8 + 8, so
// alphabet positions 0..7 get 9/256 each while positions 8..30 get
// only 8/256 — a ~0.4% skew. Rejection sampling rejects the 8
// overflow values (bytes 248..255) and redraws, producing a
// perfectly uniform distribution. The expected number of draws per
// character is 256/248 ≈ 1.032, so the cost is negligible (an extra
// ~0.26 random bytes per code on average — well under one extra
// `randomBytes(1)` call per generated code).
// ============================================================
function generateTrackingCode(): string {
  const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const ALPHABET_LEN = 31;
  // The largest multiple of 31 that fits in a single byte. Bytes
  // < 248 produce a uniformly-distributed index 0..30; bytes
  // >= 248 are rejected and a fresh byte is drawn.
  const REJECT_BELOW = 248;
  let code = "";
  for (let i = 0; i < 8; i++) {
    let byte: number;
    do {
      byte = randomBytes(1)[0];
    } while (byte >= REJECT_BELOW);
    code += ALPHABET[byte % ALPHABET_LEN];
  }
  return code;
}

export async function POST(req: NextRequest) {
  try {
    // 1) Rate limit
    const ip = getClientIP(req);
    const { allowed, remaining } = checkRateLimit(`proof:${ip}`, RATE_LIMIT);
    if (!allowed) {
      return rateLimitResponse(60);
    }

    // 2) Body size cap
    const contentLength = req.headers.get("content-length");
    if (contentLength && parseInt(contentLength, 10) > MAX_BODY_BYTES) {
      return badRequest("Payload too large");
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return badRequest("Invalid JSON body");
    }

    // 3) Validate
    const result = proofSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        {
          error: "Validation failed",
          details: result.error.issues.map((i) => ({
            field: i.path.join(".") || "root",
            message: i.message,
          })),
        },
        { status: 400 }
      );
    }
    const { name, phone, method, amount, currency, reference, note, image } =
      result.data;

    // 4) Optional image — decode, verify, save
    let imageUrl: string | null = null;
    if (image) {
      const decoded = decodeProofImage(image);
      if (!decoded) {
        return NextResponse.json(
          { error: "Invalid image (allowed: JPG/PNG up to 5MB)" },
          { status: 400 }
        );
      }
      try {
        imageUrl = await saveProofImage(decoded.buffer);
        await db.fileUpload
          .create({
            data: {
              filename: imageUrl.split("/").pop() as string,
              originalName: "donation-proof.jpg",
              mimeType: "image/jpeg",
              size: decoded.buffer.length,
              path: imageUrl,
              uploadedBy: null,
            },
          })
          .catch(() => {
            /* non-critical */
          });
      } catch {
        // Storage failure shouldn't block the proof itself — submit
        // the textual proof and continue.
        imageUrl = null;
      }
    }

    // 5) Persist as a structured DonationProof row (the dedicated
    // admin "إثباتات التبرع" inbox reviews these with a full status
    // workflow — see /admin/proofs). Generate a unique 8-char
    // tracking code the donor can use to check their status later
    // via /track?code=XXX (premium donor experience, round 19).
    let trackingCode = "";
    let trackingAttempts = 0;
    // Retry up to 5 times in the astronomically rare case of a
    // collision (31^8 ≈ 8.5e11 possibilities, so the chance of a
    // collision after even 10k proofs is ~6e-8).
    while (trackingAttempts < 5) {
      const candidate = generateTrackingCode();
      const exists = await db.donationProof.findUnique({
        where: { trackingCode: candidate },
        select: { id: true },
      });
      if (!exists) {
        trackingCode = candidate;
        break;
      }
      trackingAttempts++;
    }
    if (!trackingCode) {
      // All 5 attempts collided — effectively impossible, but fail
      // closed rather than retrying forever.
      logError("proof-submit-tracking-collision", new Error("all attempts collided"));
      return serverError();
    }

    const proof = await db.donationProof.create({
      data: {
        trackingCode,
        donorName: name,
        phone,
        method,
        amount: amount || null,
        // Persist the ISO code only when an amount exists — a
        // currency without an amount carries no meaning.
        currency: amount ? currency || null : null,
        reference: reference || null,
        note: note || null,
        imageUrl,
        status: "PENDING",
      },
    });

    // 6) Broadcast a NEW_DONATION notification to every active admin
    //    (amount rendered with its ISO code — language-neutral).
    const amountLabel = amount
      ? `${amount}${currency ? ` ${getCurrency(currency)?.code ?? currency}` : ""}`
      : "";
    await notifyAdmins({
      type: "NEW_DONATION",
      title: "إثبات تبرع جديد",
      message: `${name} أرسل إثبات تبرع عبر ${method}${amountLabel ? ` — ${amountLabel}` : ""}`,
      link: "/admin/proofs",
    });

    // 7) Audit log (public submission — no admin actor)
    await db.activityLog
      .create({
        data: {
          action: "CREATE",
          entity: "DonationProof",
          entityId: proof.id,
          entityName: name,
          summary: `إثبات تبرع جديد من ${name} عبر ${method}`,
          ipAddress: ip,
          metadata: JSON.stringify({ method, hasImage: !!imageUrl, trackingCode }),
        },
      })
      .catch(() => {
        /* non-critical */
      });

    return NextResponse.json(
      { success: true, imageUrl, trackingCode, remaining },
      {
        status: 201,
        headers: { "X-RateLimit-Remaining": String(remaining) },
      }
    );
  } catch (err) {
    // Opaque 500 to the client; details only in the server log.
    logError("proof-submit", err, { method: req.method });
    return serverError();
  }
}

export async function GET() {
  return methodNotAllowed("POST");
}
export async function PUT() {
  return methodNotAllowed("POST");
}
export async function DELETE() {
  return methodNotAllowed("POST");
}
export async function PATCH() {
  return methodNotAllowed("POST");
}
