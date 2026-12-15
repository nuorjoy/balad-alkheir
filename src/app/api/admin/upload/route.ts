import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import sharp from "sharp";
import { db } from "@/lib/db";
import {
  getAdminFromRequest,
  blockDefaultPasswordAdmin,
} from "@/lib/auth";
import {
  csrfCheck,
  checkRateLimit,
  rateLimitResponse,
  methodNotAllowed,
  serverError,
  logError,
  getClientIP,
} from "@/lib/security";
import {
  sniffContent,
  crossCheckMime,
  isBlockedExtension,
  MAX_IMAGE_SIZE,
  MAX_VIDEO_SIZE,
} from "@/lib/upload-validation";

// ============================================================
// Admin Upload API — POST /api/admin/upload (multipart/form-data)
// ------------------------------------------------------------
// ARCHITECTURE NOTE (why this file exists):
//   This is THE canonical binary-upload endpoint for the whole
//   panel. The client-side upload pipeline
//   (src/lib/admin/upload-store.ts → UPLOAD_ENDPOINT) posts every
//   admin file — avatars, logo/hero/about images, media gallery
//   photos, program/section images, newsletter attachments — to
//   THIS route. It once went missing from the tree (a packaging
//   exclusion bug also dropped it from early ZIPs), which made
//   every upload fail with 404. It is now:
//     • listed in scripts/generate-integrity-manifest.ts
//       (PROTECTED_FILES — signed at every boot), and
//     • asserted present inside the shipped ZIP by
//       scripts/build-zip.ts (KEY_FILES check — the build FAILS
//       if it is ever missing again).
//
// SECURITY MODEL:
//   1. Same-origin (CSRF) + authenticated admin session +
//      default-password rotation gate — mirrors every admin API.
//   2. Rate limit: 30 uploads / minute / IP (burst-safe for the
//      10-image batch flow, tight for scripted abuse).
//   3. Content is NEVER trusted from the client:
//        • strict extension blacklist (upload-validation.ts),
//        • executable/script signature blocklist (fail-closed),
//        • magic-byte SNIFFING decides the stored extension —
//          the declared MIME is only a cross-check,
//        • size caps enforced server-side (10MB images / 250MB
//          videos), not just client-side.
//   4. Files land under public/uploads/{images|videos}/ with
//      crypto-random names (no enumeration, no collisions) and
//      image thumbnails in public/uploads/thumbs/.
//   5. Every stored file is tracked in the FileUpload table and
//      audited in the activity log (replaced-file cleanup in
//      src/lib/file-cleanup.ts depends on that row).
//
// RESPONSE CONTRACT (matched by upload-store.ts):
//   { success: true, path, thumbnail?, filename, originalName,
//     mimeType, size, kind }
// ============================================================

// 30 uploads/min/IP — the batch modal fires up to 3 concurrent
// XHRs and MAX_BATCH_FILES images in a burst.
const UPLOAD_RATE_LIMIT = { windowMs: 60_000, max: 30 };

// Request body ceiling (safety net above the per-kind caps —
// protects the server from a giant multipart before the file is
// even buffered by formData()).
const MAX_MULTIPART_BYTES = 300 * 1024 * 1024;

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UPLOADS_ROOT = path.join(process.cwd(), "public", "uploads");

/** Crypto-random, non-guessable base name for a stored file. */
function randomBaseName(): string {
  return randomBytes(16).toString("hex");
}

interface StoredImage {
  buffer: Buffer;
  ext: string;
}

/**
 * Re-encode an image with sharp: EXIF-rotate, strip ALL metadata
 * (privacy + EXIF-XSS surface), cap the long edge at 1920px and
 * re-encode in the sniffed format at sane quality. GIFs are stored
 * byte-for-byte (re-encoding would drop animation).
 */
async function processImage(
  buffer: Buffer,
  sniffedMime: string
): Promise<StoredImage> {
  if (sniffedMime === "image/gif") {
    return { buffer, ext: "gif" };
  }
  const pipeline = sharp(buffer)
    .rotate() // honor EXIF orientation before resizing
    .resize({ width: 1920, height: 1920, withoutEnlargement: true });

  if (sniffedMime === "image/png") {
    const out = await pipeline.png({ compressionLevel: 9 }).toBuffer();
    return { buffer: out, ext: "png" };
  }
  if (sniffedMime === "image/webp") {
    const out = await pipeline.webp({ quality: 82 }).toBuffer();
    return { buffer: out, ext: "webp" };
  }
  const out = await pipeline
    .jpeg({ quality: 82, mozjpeg: true, progressive: true })
    .toBuffer();
  return { buffer: out, ext: "jpg" };
}

/** 480px WebP thumbnail (gallery grids read /uploads/thumbs/*_thumb.webp). */
async function makeThumbnail(buffer: Buffer): Promise<Buffer | null> {
  try {
    return await sharp(buffer)
      .rotate()
      .resize({ width: 480, withoutEnlargement: true })
      .webp({ quality: 78 })
      .toBuffer();
  } catch {
    // A thumbnail failure must never fail the upload itself.
    return null;
  }
}

export async function POST(req: NextRequest) {
  try {
    // ---------- 1) Same-origin CSRF defense ----------
    const csrf = csrfCheck(req);
    if (csrf) return csrf;

    // ---------- 2) Authenticated session + rotation gate ----------
    const admin = await getAdminFromRequest(req);
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const defaultPwBlock = blockDefaultPasswordAdmin(admin);
    if (defaultPwBlock) return defaultPwBlock;

    // ---------- 3) Rate limit (per IP + per admin) ----------
    const ip = getClientIP(req);
    const { allowed, remaining } = checkRateLimit(
      `upload:${ip}:${admin.id}`,
      UPLOAD_RATE_LIMIT
    );
    if (!allowed) {
      return rateLimitResponse(60);
    }

    // ---------- 4) Body-size ceiling ----------
    const contentLength = req.headers.get("content-length");
    if (contentLength && parseInt(contentLength, 10) > MAX_MULTIPART_BYTES) {
      return NextResponse.json(
        { error: "Payload too large", code: "PAYLOAD_TOO_LARGE" },
        { status: 413 }
      );
    }

    // ---------- 5) Parse multipart ----------
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return NextResponse.json(
        { error: "Invalid multipart body", code: "INVALID_FORM" },
        { status: 400 }
      );
    }

    // The client appends exactly one field: "file".
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: 'Missing "file" field', code: "FILE_MISSING" },
        { status: 400 }
      );
    }

    const originalName = (file.name || "untitled").slice(0, 200);

    // ---------- 6) Content validation (bytes are the truth) ----------
    if (file.size === 0) {
      return NextResponse.json(
        { error: "Empty file", code: "EMPTY_FILE" },
        { status: 400 }
      );
    }
    if (isBlockedExtension(originalName)) {
      return NextResponse.json(
        { error: "File type not allowed", code: "BLOCKED_TYPE" },
        { status: 415 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());

    // Size cap by sniffed KIND (not the client's claim).
    const sniffed = sniffContent(buffer);
    if (sniffed.kind === "blocked" || sniffed.kind === "text") {
      return NextResponse.json(
        { error: "File content is not allowed", code: "BLOCKED_CONTENT" },
        { status: 415 }
      );
    }
    if (sniffed.kind === "unknown") {
      return NextResponse.json(
        { error: "Unrecognized file format", code: "UNKNOWN_FORMAT" },
        { status: 415 }
      );
    }

    const maxForKind =
      sniffed.kind === "image" ? MAX_IMAGE_SIZE : MAX_VIDEO_SIZE;
    if (buffer.length > maxForKind) {
      return NextResponse.json(
        {
          error: `File exceeds the ${Math.round(maxForKind / 1024 / 1024)}MB limit`,
          code: "TOO_LARGE",
        },
        { status: 413 }
      );
    }

    // Declared MIME must agree with the sniffed content (spoof gate).
    const mimeMismatch = crossCheckMime(file.type, sniffed);
    if (mimeMismatch) {
      return NextResponse.json(
        {
          error: "Declared type does not match file content",
          code: "MIME_MISMATCH",
        },
        { status: 400 }
      );
    }

    // ---------- 7) Persist ----------
    const base = randomBaseName();
    let storedPath: string;
    let thumbnailPath: string | null = null;
    let storedMime: string;
    let storedSize = buffer.length;

    if (sniffed.kind === "image") {
      const processed = await processImage(buffer, sniffed.mime);
      const imagesDir = path.join(UPLOADS_ROOT, "images");
      await mkdir(imagesDir, { recursive: true });
      const filename = `${base}.${processed.ext}`;
      await writeFile(path.join(imagesDir, filename), processed.buffer);
      storedPath = `/uploads/images/${filename}`;
      storedMime = sniffed.mime;
      storedSize = processed.buffer.length;

      const thumb = await makeThumbnail(buffer);
      if (thumb) {
        const thumbsDir = path.join(UPLOADS_ROOT, "thumbs");
        await mkdir(thumbsDir, { recursive: true });
        const thumbName = `${base}_thumb.webp`;
        await writeFile(path.join(thumbsDir, thumbName), thumb);
        thumbnailPath = `/uploads/thumbs/${thumbName}`;
      }
    } else {
      const videosDir = path.join(UPLOADS_ROOT, "videos");
      await mkdir(videosDir, { recursive: true });
      const filename = `${base}.${sniffed.mime === "video/webm" ? "webm" : "mp4"}`;
      await writeFile(path.join(videosDir, filename), buffer);
      storedPath = `/uploads/videos/${filename}`;
      storedMime = sniffed.mime;
    }

    // ---------- 8) FileUpload row + audit ----------
    await db.fileUpload
      .create({
        data: {
          filename: storedPath.split("/").pop() as string,
          originalName,
          mimeType: storedMime,
          size: storedSize,
          path: storedPath,
          uploadedBy: admin.id,
        },
      })
      .catch(() => {
        /* tracking row is non-critical — the file itself is stored */
      });

    await db.activityLog
      .create({
        data: {
          action: "CREATE",
          entity: "FileUpload",
          entityName: originalName,
          summary: `رفع ملف: ${originalName}`,
          adminId: admin.id,
          ipAddress: ip === "unknown" ? null : ip,
          metadata: JSON.stringify({
            path: storedPath,
            kind: sniffed.kind,
            size: storedSize,
            thumbnail: thumbnailPath,
          }),
        },
      })
      .catch(() => {
        /* audit is non-critical */
      });

    return NextResponse.json(
      {
        success: true,
        path: storedPath,
        thumbnail: thumbnailPath,
        filename: storedPath.split("/").pop(),
        originalName,
        mimeType: storedMime,
        size: storedSize,
        kind: sniffed.kind,
        remaining,
      },
      { status: 201 }
    );
  } catch (err) {
    logError("admin-upload", err, { method: req.method });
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
