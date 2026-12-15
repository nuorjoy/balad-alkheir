import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { serverError, sanitizeCsvValue } from "@/lib/security";

// ============================================================
// Contact messages CSV export
// ------------------------------------------------------------
// GET /api/admin/contact/export
// Supports the same filter params as the list endpoint:
//   isRead, isReplied, isArchived, search, fromDate, toDate
// Returns a CSV file (Content-Type: text/csv) with the headers:
//   id, name, phone, email, social, subject, message,
//   isRead, isReplied, isArchived, createdAt
//
// SECURITY (CSV/Formula Injection): every user-controlled value is
// passed through `sanitizeCsvValue` FIRST — values beginning with
// "=", "+", "-", "@", a tab or a carriage return are prefixed with
// an apostrophe so Excel/LibreOffice/Sheets treat them as text
// instead of evaluating them as formulas (=cmd|…, @SUM(…), …).
// RFC-4180 quoting is applied afterwards by csvEscape.
// ============================================================

function parseBool(v: string | null): boolean | undefined {
  if (v === "true") return true;
  if (v === "false") return false;
  return undefined;
}

function csvEscape(value: unknown): string {
  if (value === null || value === undefined) return "";
  // (1) Neutralize formula injection (OWASP): dangerous leading
  //     characters get an apostrophe prefix that forces text mode.
  const str = sanitizeCsvValue(value);
  // (2) RFC-4180 quoting: if the field contains a comma, quote,
  //     newline, or leading/trailing whitespace, wrap in quotes and
  //     double any embedded quotes.
  if (/[",\n\r]|^\s|\s$/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function GET(req: NextRequest) {
  try {
    const { response } = await requirePermission(req, "contact.read");
    if (response) return response;

    const { searchParams } = new URL(req.url);
    const isReadParam = searchParams.get("isRead");
    const isRepliedParam = searchParams.get("isReplied");
    const isArchivedParam = searchParams.get("isArchived");
    const search = searchParams.get("search");
    const fromDate = searchParams.get("fromDate");
    const toDate = searchParams.get("toDate");
    // Hard cap on the export — protects the server from absurdly
    // large dumps.
    const limit = Math.min(
      parseInt(searchParams.get("limit") || "5000", 10) || 1,
      10000
    );

    const where: Record<string, unknown> = {};
    const isRead = parseBool(isReadParam);
    const isReplied = parseBool(isRepliedParam);
    const isArchived = parseBool(isArchivedParam);
    if (isRead !== undefined) where.isRead = isRead;
    if (isReplied !== undefined) where.isReplied = isReplied;
    if (isArchived !== undefined) where.isArchived = isArchived;
    if (search) {
      where.OR = [
        { name: { contains: search } },
        { phone: { contains: search } },
        { email: { contains: search } },
        { subject: { contains: search } },
        { message: { contains: search } },
      ];
    }
    const createdAt: Record<string, Date> = {};
    if (fromDate) {
      const d = new Date(fromDate);
      if (!isNaN(d.getTime())) createdAt.gte = d;
    }
    if (toDate) {
      const d = new Date(toDate);
      if (!isNaN(d.getTime())) {
        d.setHours(23, 59, 59, 999);
        createdAt.lte = d;
      }
    }
    if (Object.keys(createdAt).length > 0) {
      where.createdAt = createdAt;
    }

    const items = await db.contactMessage.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: limit,
    });

    const headers = [
      "id",
      "name",
      "phone",
      "email",
      "social",
      "subject",
      "message",
      "isRead",
      "isReplied",
      "isArchived",
      "createdAt",
    ];

    const rows = items.map((item) =>
      [
        item.id,
        item.name,
        item.phone,
        item.email || "",
        item.social || "",
        item.subject || "",
        item.message,
        item.isRead ? "true" : "false",
        item.isReplied ? "true" : "false",
        item.isArchived ? "true" : "false",
        item.createdAt.toISOString(),
      ]
        .map(csvEscape)
        .join(",")
    );

    const csv = [headers.join(","), ...rows].join("\r\n");

    // Force a download via Content-Disposition. The filename includes
    // the current date so re-exports are easy to distinguish.
    const dateStr = new Date().toISOString().slice(0, 10);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="contact-messages-${dateStr}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return serverError();
  }
}

// Reject mutations on this endpoint
export async function POST() {
  return NextResponse.json({ error: "Method not allowed" }, { status: 405 });
}
export async function PUT() {
  return NextResponse.json({ error: "Method not allowed" }, { status: 405 });
}
export async function DELETE() {
  return NextResponse.json({ error: "Method not allowed" }, { status: 405 });
}
