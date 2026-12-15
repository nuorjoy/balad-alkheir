import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAdminFromRequest, hashPassword,
  blockDefaultPasswordAdmin,
} from "@/lib/auth";
import {
  methodNotAllowed,
  badRequest,
  serverError,
  checkRateLimit,
  rateLimitResponse,
  getClientIP,
  csrfCheck,
} from "@/lib/security";
import { z } from "zod";
import { logActivity } from "@/lib/services/audit";
import { hasPermission } from "@/lib/rbac";

// ============================================================
// Admins API — list (NEVER expose passwordHash) + create
// ------------------------------------------------------------
// RBAC notes:
//   - Listing admins requires `admins.read`.
//   - Creating admins requires `admins.create`.
// The Admin model no longer has a `role` enum field — roles are
// assigned via /api/admin/admins/[id]/roles (AdminRoleAssignment).
// ============================================================

const adminSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, "Username must be at least 3 characters")
    .max(50, "Username too long")
    .regex(/^[a-zA-Z0-9_.-]+$/, "Username can only contain letters, numbers, dots, hyphens, and underscores"),
  nameAr: z.string().trim().min(2).max(100),
  nameEn: z.string().trim().min(2).max(100),
  title: z.string().trim().min(2).max(200),
  // Bilingual job title — the English title is REQUIRED for new officials
  titleEn: z.string().trim().min(2).max(200, "English job title required"),
  // Extended profile fields (optional but shown in the profile view)
  // Bilingual residence address — Arabic + English mirror (both
  // optional; the form offers ready-made Sudan state presets).
  address: z.string().trim().max(300).optional().or(z.literal("")),
  addressEn: z.string().trim().max(300).optional().or(z.literal("")),
  dateOfBirth: z
    .string()
    .trim()
    .optional()
    .or(z.literal(""))
    .refine((v) => !v || !Number.isNaN(new Date(v).getTime()), {
      message: "Invalid date of birth",
    })
    .refine((v) => !v || new Date(v).getTime() <= Date.now(), {
      message: "Date of birth cannot be in the future",
    })
    .refine((v) => !v || new Date(v).getTime() >= new Date("1900-01-01").getTime(), {
      message: "Date of birth is out of range",
    }),
  gender: z.enum(["MALE", "FEMALE"]),
  phone: z.string().trim().min(4).max(30),
  email: z.string().trim().toLowerCase().email("Invalid email"),
  password: z.string().min(8, "Password must be at least 8 characters").max(200),
  photo: z.string().trim().max(500).optional().or(z.literal("")),
});

// Fields always excluded when returning an admin record
const adminSelect = {
  id: true,
  username: true,
  nameAr: true,
  nameEn: true,
  title: true,
  titleEn: true,
  address: true,
  addressEn: true,
  dateOfBirth: true,
  gender: true,
  phone: true,
  email: true,
  photo: true,
  isActive: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
};

// GET — list all admins (no passwordHash ever)
export async function GET(req: NextRequest) {
  try {
    const admin = await getAdminFromRequest(req);
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    // SECURITY (password-rotation gate): refuse while the seeded default
    // password is still in effect — mirrors the requireAdmin gate for
    // routes that authenticate via getAdminFromRequest directly.
    const defaultPwBlock = blockDefaultPasswordAdmin(admin);
    if (defaultPwBlock) return defaultPwBlock;
    const allowed = await hasPermission(admin.id, "admins.read");
    if (!allowed) {
      return NextResponse.json(
        { error: "Forbidden", code: "FORBIDDEN" },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(req.url);
    const includeDeleted = searchParams.get("includeDeleted") === "true";
    const search = searchParams.get("search");
    const page = parseInt(searchParams.get("page") || "1", 10) || 1;
    const limit = Math.min(parseInt(searchParams.get("limit") || "50", 10) || 1, 100);

    const where: Record<string, unknown> = {};
    if (search) {
      where.OR = [
        { nameAr: { contains: search } },
        { nameEn: { contains: search } },
        { email: { contains: search } },
        { phone: { contains: search } },
        { title: { contains: search } },
        { titleEn: { contains: search } },
        { address: { contains: search } },
        { addressEn: { contains: search } },
      ];
    }

    // Admins are soft-deleted by setting isActive=false.
    if (!includeDeleted) where.isActive = true;

    const [items, total] = await Promise.all([
      db.admin.findMany({
        where,
        select: {
          ...adminSelect,
          adminRoles: {
            select: {
              role: {
                select: { id: true, name: true, nameAr: true, nameEn: true, isSystem: true },
              },
            },
          },
        },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      db.admin.count({ where }),
    ]);

    return NextResponse.json({
      items: items.map((a) => ({
        ...a,
        roles: a.adminRoles.map((ar) => ar.role),
        adminRoles: undefined,
      })),
      total,
      page,
      totalPages: Math.ceil(total / limit),
    });
  } catch {
    return serverError();
  }
}

// POST — create new admin
export async function POST(req: NextRequest) {
  try {
    // SECURITY FIX (CSRF): POST previously used getAdminFromRequest +
    // hasPermission WITHOUT csrfCheck — the only mutation routes in
    // the panel missing the second CSRF layer (SameSite=strict alone
    // is not treated as sufficient defense anywhere else in this
    // codebase). Same-origin is now verified before the auth check,
    // exactly like every other mutation route.
    const csrf = csrfCheck(req);
    if (csrf) return csrf;

    // Rate limit: 5 admin-creations per minute per actor — bcrypt is
    // CPU-expensive and unthrottled creation is a DoS vector.
    const ip = getClientIP(req);
    const rl = checkRateLimit(`admins-create:${ip}`, {
      windowMs: 60_000,
      max: 5,
    });
    if (!rl.allowed) return rateLimitResponse(60);

    const admin = await getAdminFromRequest(req);
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    // SECURITY (password-rotation gate): refuse while the seeded default
    // password is still in effect — mirrors the requireAdmin gate for
    // routes that authenticate via getAdminFromRequest directly.
    const defaultPwBlock = blockDefaultPasswordAdmin(admin);
    if (defaultPwBlock) return defaultPwBlock;
    const allowed = await hasPermission(admin.id, "admins.create");
    if (!allowed) {
      return NextResponse.json(
        { error: "Forbidden", code: "FORBIDDEN" },
        { status: 403 }
      );
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return badRequest("Invalid JSON body");
    }

    const result = adminSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: "Validation failed", details: result.error.issues },
        { status: 400 }
      );
    }

    const data = result.data;

    const existing = await db.admin.findUnique({
      where: { email: data.email },
      select: { id: true },
    });
    if (existing) {
      return badRequest("Email already in use");
    }

    const passwordHash = hashPassword(data.password);

    const newAdmin = await db.admin.create({
      data: {
        username: data.username,
        nameAr: data.nameAr,
        nameEn: data.nameEn,
        title: data.title,
        titleEn: data.titleEn,
        address: data.address || null,
        addressEn: data.addressEn || null,
        dateOfBirth: data.dateOfBirth ? new Date(data.dateOfBirth) : null,
        gender: data.gender,
        phone: data.phone,
        email: data.email,
        photo: data.photo || null,
        passwordHash,
        // pin + pinChangedAt fall back to schema defaults (default PIN).
        // `requirePinVerified` blocks destructive operations until the
        // admin rotates the PIN, so a freshly-created admin cannot
        // perform destructive actions until they've changed their PIN.
        isActive: true,
      },
      select: adminSelect,
    });

    await logActivity({
      action: "CREATE",
      entity: "Admin",
      entityId: newAdmin.id,
      entityName: newAdmin.nameAr,
      summary: `إضافة مشرف جديد: ${newAdmin.nameAr}`,
      adminId: admin.id,
      ipAddress: getClientIP(req),
      userAgent: req.headers.get("user-agent") ?? null,
      afterData: {
        nameAr: newAdmin.nameAr,
        nameEn: newAdmin.nameEn,
        title: newAdmin.title,
        titleEn: newAdmin.titleEn,
        email: newAdmin.email,
      },
    });

    return NextResponse.json({ success: true, item: newAdmin }, { status: 201 });
  } catch {
    return serverError();
  }
}

export async function PUT() {
  return methodNotAllowed("GET, POST");
}

export async function DELETE() {
  return methodNotAllowed("GET, POST");
}
