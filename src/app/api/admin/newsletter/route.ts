import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withAdminAuth } from "@/lib/admin/api";
import { badRequest } from "@/lib/security";
import { z } from "zod";

// ============================================================
// Newsletter API — list subscribers + manually add
// ------------------------------------------------------------
// Round 7 architecture: handlers are wrapped in withAdminAuth
// (src/lib/admin/api.ts) — method allowlist, CSRF, rate gates,
// session, RBAC, Zod body validation and opaque 500 containment
// all live in the shared middleware.
// ============================================================

const subscriberSchema = z.object({
  email: z.string().trim().toLowerCase().email("Invalid email"),
  isActive: z.boolean().default(true),
  source: z.string().trim().max(100).optional().or(z.literal("")),
});

// GET — list subscribers (with filters)
export const GET = withAdminAuth(
  async (req) => {
    const { searchParams } = new URL(req.url);
    const isActiveParam = searchParams.get("isActive");
    const search = searchParams.get("search");
    const page = parseInt(searchParams.get("page") || "1", 10) || 1;
    const limit = Math.min(parseInt(searchParams.get("limit") || "50", 10) || 1, 100);

    const where: Record<string, unknown> = {};
    if (isActiveParam === "true") where.isActive = true;
    if (isActiveParam === "false") where.isActive = false;
    if (search) {
      where.email = { contains: search };
    }

    const [items, total, activeCount] = await Promise.all([
      db.newsletterSubscriber.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      db.newsletterSubscriber.count({ where }),
      db.newsletterSubscriber.count({ where: { isActive: true } }),
    ]);

    return NextResponse.json({
      items,
      total,
      activeCount,
      page,
      totalPages: Math.ceil(total / limit),
    });
  },
  { methods: ["GET"], permission: "newsletter.read" }
);

// POST — manually add subscriber
export const POST = withAdminAuth(
  async (req, { admin, body }) => {
    const data = body as z.infer<typeof subscriberSchema>;

    // Check for existing email
    const existing = await db.newsletterSubscriber.findUnique({
      where: { email: data.email },
    });
    if (existing) {
      // If exists but inactive, reactivate
      if (!existing.isActive && data.isActive) {
        const item = await db.newsletterSubscriber.update({
          where: { id: existing.id },
          data: { isActive: true, source: data.source || "admin" },
        });
        await db.activityLog.create({
          data: {
            action: "UPDATE",
            entity: "NewsletterSubscriber",
            entityId: item.id,
            entityName: item.email,
            summary: `إعادة تفعيل مشترك: ${item.email}`,
            adminId: admin.id,
          },
        });
        return NextResponse.json({ success: true, item });
      }
      return badRequest("Email already subscribed");
    }

    const item = await db.newsletterSubscriber.create({
      data: {
        email: data.email,
        isActive: data.isActive,
        source: data.source || "admin",
      },
    });

    await db.activityLog.create({
      data: {
        action: "CREATE",
        entity: "NewsletterSubscriber",
        entityId: item.id,
        entityName: item.email,
        summary: `إضافة مشترك يدوياً: ${item.email}`,
        adminId: admin.id,
      },
    });

    return NextResponse.json({ success: true, item }, { status: 201 });
  },
  { methods: ["POST"], permission: "newsletter.create", bodySchema: subscriberSchema }
);
