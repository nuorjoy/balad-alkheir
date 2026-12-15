import { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  requirePermission,
  requirePinVerified,
  invalidateIpWhitelistCache,
} from "@/lib/auth";
import {
  methodNotAllowed,
  badRequest,
  serverError,
  sanitizeUrl,
  sanitizeMediaUrl,
} from "@/lib/security";
import { hasPermission } from "@/lib/rbac";
import { invalidatePublicSettingsCache } from "@/lib/public-settings";
import {
  deleteUploadedFile,
  isManagedUpload,
  REPLACEABLE_IMAGE_SETTING_KEYS,
} from "@/lib/file-cleanup";
import { z } from "zod";
import { isSensitiveSettingKey } from "@/lib/services/backup-sanitizer";

// ============================================================
// Settings API — get all as key-value + bulk update
// ============================================================

const bulkUpdateSchema = z.object({
  settings: z
    .array(
      z.object({
        key: z.string().trim().min(1).max(100),
        value: z.string().max(10000),
      })
    )
    .min(1)
    .max(500),
});

// GET — list all settings as key-value object
export async function GET(req: NextRequest) {
  try {
    const { response } = await requirePermission(req, "settings.read");
    if (response) return response;

    const items = await db.setting.findMany({
      orderBy: { key: "asc" },
    });

    // SECURITY (parity with data/export): credential-shaped keys
    // (smtp_password, api_token, *_secret…) are never served to the
    // panel. Today no such keys are stored, but the panel GET must not
    // become an exfiltration path if one is ever added.
    const itemsFiltered = items.filter((i) => !isSensitiveSettingKey(i.key));

    const settings: Record<string, string> = {};
    for (const item of itemsFiltered) {
      settings[item.key] = item.value;
    }

    return NextResponse.json({
      settings,
      count: itemsFiltered.length,
    });
  } catch {
    return serverError();
  }
}

// PUT — bulk update settings
// Destructive operation: requires BOTH `settings.update` permission AND
// a valid `X-PIN-Token` header (issued by /api/admin/verify-pin). The
// PIN guard closes the bypass where a CSRF / stolen-cookie attacker
// could update site settings without re-confirming the admin's PIN.
export async function PUT(req: NextRequest) {
  try {
    const { admin, response } = await requirePinVerified(req);
    if (response) return response;
    const allowed = await hasPermission(admin!.id, "settings.update");
    if (!allowed) {
      return NextResponse.json(
        { error: "Forbidden", code: "FORBIDDEN", required: "settings.update" },
        { status: 403 }
      );
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return badRequest("Invalid JSON body");
    }

    const result = bulkUpdateSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: "Validation failed", details: result.error.issues },
        { status: 400 }
      );
    }

    const { settings } = result.data;

    // SECURITY FIX (stored XSS — defense layer 1/write): social and
    // image setting values are rendered on EVERY public page (footer,
    // contact, error pages, donate page). Only absolute http(s) URLs
    // may persist for *_url keys (javascript:, data:, vbscript:…
    // schemes are neutralized), and only site-relative / http(s)
    // paths for the replaceable image keys. A value that fails the
    // check is REJECTED so the admin immediately sees bad input.
    const URL_KEY_RE = /^[a-z0-9_]+_url$/;
    for (const s2 of settings) {
      if (URL_KEY_RE.test(s2.key)) {
        const cleaned = sanitizeUrl(s2.value);
        if (s2.value.trim() && !cleaned) {
          return NextResponse.json(
            {
              error: `Setting "${s2.key}" must be a valid http(s) URL`,
              code: "INVALID_URL",
            },
            { status: 400 }
          );
        }
        s2.value = cleaned;
      } else if (REPLACEABLE_IMAGE_SETTING_KEYS.has(s2.key)) {
        const cleaned = sanitizeMediaUrl(s2.value);
        if (s2.value.trim() && !cleaned) {
          return NextResponse.json(
            {
              error: `Setting "${s2.key}" must be an uploaded image path or http(s) URL`,
              code: "INVALID_URL",
            },
            { status: 400 }
          );
        }
        s2.value = cleaned;
      }
    }

    // Snapshot the OLD values of replaceable image settings BEFORE
    // the upserts, so we can delete the replaced upload files after.
    const imageKeysTouched = settings
      .map((s) => s.key)
      .filter((k) => REPLACEABLE_IMAGE_SETTING_KEYS.has(k));
    const oldValues = new Map<string, string | null>();
    if (imageKeysTouched.length > 0) {
      const rows = await db.setting.findMany({
        where: { key: { in: imageKeysTouched } },
        select: { key: true, value: true },
      });
      for (const row of rows) oldValues.set(row.key, row.value);
    }

    // Use upsert for each setting in a transaction
    await db.$transaction(
      settings.map((s) =>
        db.setting.upsert({
          where: { key: s.key },
          update: { value: s.value },
          create: { key: s.key, value: s.value },
        })
      )
    );

    // If the IP-whitelist master switch was touched, invalidate the
    // enforcement cache so the change takes effect on the next request.
    if (settings.some((s) => s.key === "ip_whitelist_enabled")) {
      invalidateIpWhitelistCache();
    }

    // CRITICAL FIX (logo not showing): invalidate the shared public
    // settings cache so the new logo / hero image renders on the
    // public site IMMEDIATELY (root layout server render + /api/settings
    // both read this cache).
    invalidatePublicSettingsCache();

    // Housekeeping (free disk space): when the admin REPLACES the logo /
    // hero / about image and the old value was an uploaded file (inside
    // /uploads), delete the old file — it is no longer referenced.
    const removedFiles: string[] = [];
    for (const s of settings) {
      if (!REPLACEABLE_IMAGE_SETTING_KEYS.has(s.key)) continue;
      const old = oldValues.get(s.key) ?? null;
      const next = s.value;
      if (
        old &&
        old !== next &&
        isManagedUpload(old) &&
        old !== "/logo.jpeg" &&
        old !== "/images/hero.jpg" &&
        old !== "/images/about.jpg"
      ) {
        const removed = await deleteUploadedFile(old);
        if (removed) removedFiles.push(old);
      }
    }

    await db.activityLog.create({
      data: {
        action: "UPDATE",
        entity: "Setting",
        summary: `تحديث الإعدادات (${settings.length} مفتاح)`,
        adminId: admin!.id,
        metadata: JSON.stringify({
          keys: settings.map((s) => s.key),
          removedFiles,
        }),
      },
    });

    return NextResponse.json({
      success: true,
      updated: settings.length,
      removedFiles,
    });
  } catch {
    return serverError();
  }
}

export async function POST() {
  return methodNotAllowed("GET, PUT");
}

export async function DELETE() {
  return methodNotAllowed("GET, PUT");
}
