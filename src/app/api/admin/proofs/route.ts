import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withAdminAuth } from "@/lib/admin/api";

// ============================================================
// Donation Proofs API — list + stats (read-only here; the
// review/delete mutations live on [id]).
// ------------------------------------------------------------
// ARCHITECTURE (round 7): the handler is wrapped with
// `withAdminAuth` — method allowlist, CSRF, admin gate rate
// limits, session extraction, RBAC and opaque top-level error
// containment all live in the shared middleware
// (src/lib/admin/api.ts); the handler below is pure business
// logic. Verbs other than GET are rejected by the wrapper.
// ------------------------------------------------------------
// Supported query params:
//   status  — PENDING | REVIEWED | CONFIRMED | REJECTED | CANCELLED
//             (omit = all)
//   search  — free-text across donorName/phone/method/amount/
//             reference/note
//   page / limit — pagination (limit capped at 100)
//
// Response:
//   items[] — proofs (newest first) + the reviewing admin's name
//             resolved for the audit trail display
//   stats   — counts per status (for the tab badges + stat cards)
//   total / page / totalPages
// ============================================================

const STATUSES = [
  "PENDING",
  "REVIEWED",
  "CONFIRMED",
  "REJECTED",
  "CANCELLED",
] as const;
type Status = (typeof STATUSES)[number];

export const GET = withAdminAuth(
  async (req) => {
    const { searchParams } = new URL(req.url);
    const statusParam = searchParams.get("status");
    const search = searchParams.get("search")?.trim();
    const page = Math.max(parseInt(searchParams.get("page") || "1", 10) || 1, 1);
    const limit = Math.min(
      Math.max(parseInt(searchParams.get("limit") || "50", 10) || 1, 1),
      100
    );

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
        // round 19 — allow admins to search by tracking code too
        { trackingCode: { contains: search.toUpperCase() } },
      ];
    }

    // Stats are ALWAYS global (across all statuses) so the tab
    // badges stay meaningful while a filter is active.
    const [items, total, pending, reviewed, confirmed, rejected, cancelled] =
      await Promise.all([
        db.donationProof.findMany({
          where,
          orderBy: { createdAt: "desc" },
          skip: (page - 1) * limit,
          take: limit,
        }),
        db.donationProof.count({ where }),
        db.donationProof.count({
          where: { isDeleted: false, status: "PENDING" },
        }),
        db.donationProof.count({
          where: { isDeleted: false, status: "REVIEWED" },
        }),
        db.donationProof.count({
          where: { isDeleted: false, status: "CONFIRMED" },
        }),
        db.donationProof.count({
          where: { isDeleted: false, status: "REJECTED" },
        }),
        db.donationProof.count({
          where: { isDeleted: false, status: "CANCELLED" },
        }),
      ]);

    // Resolve reviewer names for the audit display (reviewedBy is
    // a plain string — no FK — so resolve manually, null-safe).
    const reviewerIds = [
      ...new Set(items.map((p) => p.reviewedBy).filter(Boolean)),
    ] as string[];
    const reviewers = reviewerIds.length
      ? await db.admin.findMany({
          where: { id: { in: reviewerIds } },
          select: { id: true, nameAr: true, nameEn: true },
        })
      : [];
    const reviewerMap = new Map(reviewers.map((r) => [r.id, r]));

    return NextResponse.json({
      items: items.map((p) => {
        const reviewer = p.reviewedBy ? reviewerMap.get(p.reviewedBy) : null;
        return {
          ...p,
          reviewerNameAr: reviewer?.nameAr ?? null,
          reviewerNameEn: reviewer?.nameEn ?? null,
        };
      }),
      stats: {
        total: pending + reviewed + confirmed + rejected + cancelled,
        pending,
        reviewed,
        confirmed,
        rejected,
        cancelled,
      },
      total,
      page,
      totalPages: Math.max(Math.ceil(total / limit), 1),
    });
  },
  { methods: ["GET"], permission: "donations.read" }
);
