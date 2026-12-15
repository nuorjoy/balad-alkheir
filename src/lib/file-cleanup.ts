import { unlink } from "fs/promises";
import path from "path";
import { db } from "@/lib/db";

// ============================================================
// Uploaded-file cleanup — safe deletion of replaced media.
// ------------------------------------------------------------
// When an admin replaces a header/hero/logo image (or a donation
// account logo), the OLD uploaded file used to stay on disk
// forever, wasting space and slowing deploys/backups. This module
// deletes it safely:
//
//   • ONLY files under public/uploads are ever removed — the
//     shipped brand assets (/images/hero.jpg, /logo.jpeg, …) are
//     NEVER touched (path containment is verified twice).
//   • Path traversal (../) and non-asset paths are rejected.
//   • The matching FileUpload DB row + generated thumbnails and
//     modern-format variants (avif) are removed with the file.
//   • Deletion failures are swallowed (logged) — a stuck file
//     must never fail the admin's save operation.
// ============================================================

const UPLOADS_ROOT = path.join(process.cwd(), "public", "uploads");

/**
 * True when the URL refers to a file inside public/uploads
 * (the only directory where admin-uploaded files live).
 */
export function isManagedUpload(url: string | null | undefined): boolean {
  if (!url) return false;
  if (!url.startsWith("/uploads/")) return false;
  const rel = url.slice("/uploads/".length);
  // Reject traversal + require a simple relative asset path.
  if (rel.includes("..") || rel.includes("\\")) return false;
  return /^[\w\-./]+\.[a-zA-Z0-9]{2,5}$/.test(rel);
}

/**
 * Delete an uploaded file (and its thumbnail/avif siblings +
 * FileUpload row). Safe no-op for non-managed paths.
 * Returns true when the file was actually removed.
 */
export async function deleteUploadedFile(
  url: string | null | undefined
): Promise<boolean> {
  if (!isManagedUpload(url)) return false;
  const rel = (url as string).slice("/uploads/".length);
  const abs = path.join(UPLOADS_ROOT, rel);

  // Second containment check with the resolved absolute path.
  const resolvedRoot = path.resolve(UPLOADS_ROOT);
  const resolvedFile = path.resolve(abs);
  if (!resolvedFile.startsWith(resolvedRoot + path.sep)) return false;

  let removed = false;
  try {
    await unlink(resolvedFile);
    removed = true;
  } catch {
    /* already gone / permission issue — treat as not removed */
  }

  // Remove generated variants that share the base name:
  //   images/abc.jpg → thumbs/abc.webp + images/abc.avif
  try {
    const parsed = path.parse(rel);
    if (parsed.dir.startsWith("images")) {
      const thumb = path.join(
        UPLOADS_ROOT,
        "thumbs",
        `${parsed.name}.webp`
      );
      await unlink(thumb).catch(() => {});
      const avif = path.join(
        UPLOADS_ROOT,
        "images",
        `${parsed.name}.avif`
      );
      await unlink(avif).catch(() => {});
    }
  } catch {
    /* non-critical */
  }

  // Drop the FileUpload audit row (best-effort).
  try {
    await db.fileUpload.deleteMany({ where: { path: url as string } });
  } catch {
    /* non-critical */
  }

  return removed;
}

/**
 * Settings keys whose old uploaded file should be deleted when
 * the admin replaces the value (logo / hero / about image).
 */
export const REPLACEABLE_IMAGE_SETTING_KEYS = new Set([
  "logo_path",
  "hero_image",
  "about_image",
]);
