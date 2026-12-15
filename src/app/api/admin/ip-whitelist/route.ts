import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  requireSuperAdmin,
  invalidateIpWhitelistCache,
} from "@/lib/auth";
import { blockDefaultPasswordAdmin } from "@/lib/auth";
import {
  methodNotAllowed,
  serverError,
  badRequest,
  getClientIP,
  isValidIp,
} from "@/lib/security";
import { z } from "zod";

// ============================================================
// IP Whitelist — collection route
// ------------------------------------------------------------
// GET    list all entries (+ the requesting client's IP)
// POST   add a new entry (validated IPv4 / IPv6)
//
// All mutations call `invalidateIpWhitelistCache()` so the
// enforcement layer in `getAdminFromRequest` picks up the
// change on the next request (no 60s lag).
// ============================================================

const addSchema = z.object({
  ipAddress: z.string().min(1).max(45),
  label: z.string().max(100).optional().or(z.literal("")),
});

export async function GET(req: NextRequest) {
  try {
    const { response } = await requireSuperAdmin(req);
    if (response) return response;
    const items = await db.ipWhitelist.findMany({
      orderBy: { createdAt: "desc" },
    });
    const currentIp = getClientIP(req);
    return NextResponse.json({ items, currentIp });
  } catch {
    return serverError();
  }
}

export async function POST(req: NextRequest) {
  try {
    const { admin, response } = await requireSuperAdmin(req);
    if (response) return response;

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return badRequest("Invalid body");
    }

    const result = addSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: "Validation failed", details: result.error.issues },
        { status: 400 }
      );
    }

    // Strict IP validation — IPv4 or IPv6 (shared with getClientIP).
    const ip = result.data.ipAddress.trim();
    if (!isValidIp(ip)) {
      return badRequest("Invalid IP format");
    }

    // Normalize IPv6-mapped IPv4 back to plain IPv4 so we don't end up
    // with both `127.0.0.1` and `::ffff:127.0.0.1` in the list.
    const normalized = ip.replace(/^::ffff:/, "");

    // De-dup — if the IP already exists (even inactive), reactivate it
    // instead of throwing a unique-constraint error.
    const existing = await db.ipWhitelist.findUnique({
      where: { ipAddress: normalized },
    });
    let item;
    if (existing) {
      item = await db.ipWhitelist.update({
        where: { id: existing.id },
        data: {
          isActive: true,
          label: result.data.label || existing.label,
        },
      });
    } else {
      item = await db.ipWhitelist.create({
        data: {
          ipAddress: normalized,
          label: result.data.label || null,
          createdBy: admin.id,
        },
      });
    }

    // Invalidate the enforcement cache so the new IP takes effect
    // immediately on the next authenticated request.
    invalidateIpWhitelistCache();

    await db.activityLog
      .create({
        data: {
          action: "CREATE",
          entity: "IpWhitelist",
          entityId: item.id,
          entityName: normalized,
          summary: `إضافة IP للقائمة البيضاء: ${normalized}`,
          adminId: admin.id,
        },
      })
      .catch(() => {});

    return NextResponse.json({ success: true, item }, { status: 201 });
  } catch {
    return serverError();
  }
}

export async function PUT() {
  return methodNotAllowed("GET, POST");
}
