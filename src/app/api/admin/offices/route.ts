import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withAdminAuth } from "@/lib/admin/api";
import { getClientIP } from "@/lib/security";
import { z } from "zod";
import { invalidateOfficesCache } from "@/lib/offices-cache";

// ============================================================
// Admin Offices API — GET (list) + POST (create)
// ------------------------------------------------------------
// ARCHITECTURE (round 7): handlers are wrapped with
// `withAdminAuth` — method allowlist, CSRF, admin gate rate
// limits, session extraction, RBAC, Zod body validation and
// opaque top-level error containment all live in the shared
// middleware (src/lib/admin/api.ts); the handlers below contain
// ONLY business logic. Verbs other than GET/POST are rejected
// by the wrapper.
//
// Offices are site-structure content, so the guard reuses the
// SECTIONS permission module (admins who can edit sections can
// manage offices — one coherent content-editor role, no new
// permission rows to migrate).
//
// HQ invariant: exactly one office may carry isHeadquarters=true.
// Setting a new HQ (create or update) atomically unsets the
// previous one inside a DB transaction — the site can never show
// two headquarters cards.
//
// Every mutation evicts the shared public /api/offices cache so
// the live site reflects the change on the next request.
// ============================================================

const officeSchema = z.object({
  label: z.string().trim().max(80).optional().or(z.literal("")),
  labelEn: z.string().trim().max(80).optional().or(z.literal("")),
  state: z
    .string()
    .trim()
    .min(2, "State too short")
    .max(80, "State too long"),
  stateEn: z.string().trim().max(80).optional().or(z.literal("")),
  locality: z.string().trim().max(80).optional().or(z.literal("")),
  localityEn: z.string().trim().max(80).optional().or(z.literal("")),
  isHeadquarters: z.boolean().default(false),
  sortOrder: z.number().int().min(0).max(999).default(0),
  isActive: z.boolean().default(true),
});

// GET — list offices (live by default; ?view=trash for soft-deleted)
// ------------------------------------------------------------
// The response also carries `deletedCount` — the REAL number of
// soft-deleted offices — so the page's "المحذوفة" toggle badge is
// a live audit figure (replacing the constant "2" placeholder).
// Additive field: existing consumers of { offices, view } are
// unaffected.
export const GET = withAdminAuth(
  async (req) => {
    const { searchParams } = new URL(req.url);
    const view = searchParams.get("view") || "live";

    const [offices, deletedCount] = await Promise.all([
      db.office.findMany({
        where: view === "trash" ? { isDeleted: true } : { isDeleted: false },
        orderBy: [
          { isHeadquarters: "desc" },
          { sortOrder: "asc" },
          { createdAt: "asc" },
        ],
      }),
      db.office.count({ where: { isDeleted: true } }),
    ]);

    return NextResponse.json({ offices, view, deletedCount });
  },
  { methods: ["GET"], permission: "sections.read" }
);

// POST — create office
export const POST = withAdminAuth(
  async (req, { admin, body }) => {
    const data = body as z.infer<typeof officeSchema>;

    const office = await db.$transaction(async (tx) => {
      // HQ invariant: a new headquarters demotes any current one.
      if (data.isHeadquarters) {
        await tx.office.updateMany({
          where: { isHeadquarters: true, isDeleted: false },
          data: { isHeadquarters: false },
        });
      }
      const created = await tx.office.create({
        data: {
          label: data.label || null,
          labelEn: data.labelEn || null,
          state: data.state,
          stateEn: data.stateEn || null,
          locality: data.locality || null,
          localityEn: data.localityEn || null,
          isHeadquarters: data.isHeadquarters,
          sortOrder: data.sortOrder,
          isActive: data.isActive,
        },
      });
      await tx.activityLog.create({
        data: {
          action: "CREATE",
          entity: "Office",
          entityId: created.id,
          entityName: `${created.state}${created.locality ? ` - ${created.locality}` : ""}`,
          summary: `إضافة مكتب: ${created.state}${created.locality ? ` - ${created.locality}` : ""}`,
          adminId: admin.id,
          ipAddress: getClientIP(req),
          userAgent: req.headers.get("user-agent") ?? null,
        },
      });
      return created;
    });

    invalidateOfficesCache();
    return NextResponse.json({ success: true, office }, { status: 201 });
  },
  { methods: ["POST"], permission: "sections.create", bodySchema: officeSchema }
);
