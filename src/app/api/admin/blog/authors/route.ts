import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAdminFromRequest,
  blockDefaultPasswordAdmin,
} from "@/lib/auth";
import { methodNotAllowed, serverError } from "@/lib/security";
import { hasAnyPermission } from "@/lib/rbac";

// ============================================================
// Blog Authors — GET /api/admin/blog/authors
// ------------------------------------------------------------
// Lightweight author picker feed for the blog editor. Returns the
// ACTIVE admins (id + bilingual name + bilingual job title + photo
// + gender) so a post can be attributed to a specific official.
//
// RBAC: requires ANY of [blog.create, blog.update, blog.read] — NOT
// admins.read. An editor who can only write posts must still be
// able to pick an author; the full admins list stays restricted.
// ============================================================

export async function GET(req: NextRequest) {
  try {
    const admin = await getAdminFromRequest(req);
    if (!admin) {
      return NextResponse.json(
        { error: "Unauthorized", code: "UNAUTHORIZED" },
        { status: 401 }
      );
    }
    // SECURITY (password-rotation gate): refuse while the seeded default
    // password is still in effect — mirrors the requireAdmin gate for
    // routes that authenticate via getAdminFromRequest directly.
    const defaultPwBlock = blockDefaultPasswordAdmin(admin);
    if (defaultPwBlock) return defaultPwBlock;
    const allowed = await hasAnyPermission(admin.id, [
      "blog.read",
      "blog.create",
      "blog.update",
    ]);
    if (!allowed) {
      return NextResponse.json(
        { error: "Forbidden", code: "FORBIDDEN" },
        { status: 403 }
      );
    }

    const authors = await db.admin.findMany({
      where: { isActive: true },
      select: {
        id: true,
        nameAr: true,
        nameEn: true,
        title: true,
        titleEn: true,
        photo: true,
        gender: true,
      },
      orderBy: [{ nameAr: "asc" }],
    });

    return NextResponse.json({ items: authors, total: authors.length });
  } catch {
    return serverError();
  }
}

export async function POST() {
  return methodNotAllowed("GET");
}
