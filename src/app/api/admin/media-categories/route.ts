import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withAdminAuth } from "@/lib/admin/api";
import { z } from "zod";

// ============================================================
// Media Categories API — admin CRUD
// ------------------------------------------------------------
// Used by the admin Media page to populate the category dropdown
// + filter chips with custom colors and icons. POST is PIN-guarded
// on the frontend (usePinGuard). Backend enforces auth + validation.
//
// Round 7 architecture: handlers are wrapped in withAdminAuth
// (src/lib/admin/api.ts) — method allowlist, CSRF, rate gates,
// session, RBAC, Zod body validation and opaque 500 containment
// all live in the shared middleware. GET passes NO permission
// option, so the wrapper falls back to plain admin authentication
// (same requireAdmin gate as before — every authed admin reads
// the category dropdown).
// ============================================================

const createSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2)
    .max(50)
    .regex(/^[A-Z][A-Z0-9_]*$/, "Name must be UPPER_SNAKE_CASE"),
  nameAr: z.string().trim().min(1).max(80),
  nameEn: z.string().trim().min(1).max(80),
  color: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, "Color must be #RRGGBB")
    .default("#1E6B5C"),
  icon: z.string().trim().min(1).max(60).default("Tag"),
  sortOrder: z.number().int().min(0).max(9999).default(0),
  isActive: z.boolean().default(true),
});

// GET — list all categories (ordered by sortOrder asc, then name)
export const GET = withAdminAuth(
  async () => {
    const items = await db.mediaCategoryModel.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    });
    return NextResponse.json({ items });
  },
  { methods: ["GET"] }
);

// POST — create a new category
export const POST = withAdminAuth(
  async (req, { admin, body }) => {
    const data = body as z.infer<typeof createSchema>;

    // Enforce unique name
    const existing = await db.mediaCategoryModel.findUnique({
      where: { name: data.name },
    });
    if (existing) {
      return NextResponse.json(
        { error: "Category name already exists" },
        { status: 409 }
      );
    }

    const item = await db.mediaCategoryModel.create({
      data: {
        name: data.name,
        nameAr: data.nameAr,
        nameEn: data.nameEn,
        color: data.color,
        icon: data.icon,
        sortOrder: data.sortOrder,
        isActive: data.isActive,
        isDefault: false, // user-created categories are never defaults
      },
    });

    await db.activityLog.create({
      data: {
        action: "CREATE",
        entity: "MediaCategoryModel",
        entityId: item.id,
        entityName: item.nameAr,
        summary: `إضافة فئة إعلامية: ${item.nameAr}`,
        adminId: admin.id,
      },
    });

    return NextResponse.json({ success: true, item }, { status: 201 });
  },
  // No dedicated `media_categories.*` permission exists in the seed —
  // treating category management as a privileged settings-level
  // operation (anyone who can update site settings can manage cats).
  { methods: ["POST"], permission: "settings.update", bodySchema: createSchema }
);
