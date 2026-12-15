import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { serverError, sanitizeCsvValue } from "@/lib/security";

// ============================================================
// Donation proofs CSV export
// ------------------------------------------------------------
// GET /api/admin/proofs/export
// Supports the same filter params as the list endpoint:
//   status, search
// Returns a CSV file (Content-Type: text/csv) with the headers:
//   id, donorName, phone, method, amount, currency, reference,
//   note, imageUrl, status, adminNote, createdAt, reviewedAt
//
// SECURITY (CSV/Formula Injection): every donor-controlled value
// is passed through `sanitizeCsvValue` FIRST (same hardening as
// the contact export) — values beginning with "=", "+", "-",
// "@", tab or CR are apostrophe-prefixed so Excel/Sheets treat
// them as text. RFC-4180 quoting is applied afterwards.
// ============================================================

const STATUSES = [
  "PENDING",
  "REVIEWED",
  "CONFIRMED",
  "REJECTED",
  "CANCELLED",
] as const;
type Status = (typeof STATUSES)[number];

const STATUS_AR: Record<Status, string> = {
  PENDING: "قيد الانتظار",
  REVIEWED: "قيد المراجعة",
  CONFIRMED: "مؤكد",
  REJECTED: "مرفوض",
  CANCELLED: "ملغي",
};

function csvEscape(value: unknown): string {
  if (value === null || value === undefined) return "";
  const str = sanitizeCsvValue(value);
  if (/[",\n\r]|^\s|\s$/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function GET(req: NextRequest) {
  try {
    const { response } = await requirePermission(req, "donations.read");
    if (response) return response;

    const { searchParams } = new URL(req.url);
    const statusParam = searchParams.get("status");
    const search = searchParams.get("search")?.trim();

    const status: Status | null = STATUSES.includes(statusParam as Status)
      ? (statusParam as Status)
      : null;

    const where: Record<string, unknown> = { isDeleted: false };
    if (status) where.status = status;
    if (search) {
      where.OR = [
        { donorName: { contains: search } },
        { phone: { contains: search } },
        { method: { contains: search } },
        { amount: { contains: search } },
        { currency: { contains: search } },
        { reference: { contains: search } },
        { note: { contains: search } },
      ];
    }

    const items = await db.donationProof.findMany({
      where,
      orderBy: { createdAt: "desc" },
    });

    const header = [
      "id",
      "اسم المتبرع",
      "الهاتف",
      "وسيلة التبرع",
      "المبلغ",
      "العملة",
      "رقم العملية",
      "ملاحظات المتبرع",
      "صورة الإثبات",
      "الحالة",
      "ملاحظة الإدارة",
      "تاريخ الإرسال",
      "تاريخ المراجعة",
    ].join(",");

    const rows = items.map((p) =>
      [
        p.id,
        p.donorName,
        p.phone,
        p.method,
        p.amount ?? "",
        p.currency ?? "",
        p.reference ?? "",
        p.note ?? "",
        p.imageUrl ?? "",
        STATUS_AR[p.status],
        p.adminNote ?? "",
        p.createdAt.toISOString(),
        p.reviewedAt ? p.reviewedAt.toISOString() : "",
      ]
        .map(csvEscape)
        .join(",")
    );

    const csv = "\uFEFF" + [header, ...rows].join("\r\n");

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="donation-proofs.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return serverError();
  }
}
