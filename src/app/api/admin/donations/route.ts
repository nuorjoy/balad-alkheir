import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withAdminAuth } from "@/lib/admin/api";
import { sanitizeUrl, sanitizeMediaUrl } from "@/lib/security";
import { normalizeDonationColor } from "@/lib/donation-colors";
import { invalidateDonationsCache } from "@/lib/donations-cache";
import { z } from "zod";

// ============================================================
// Donation accounts API — list (with filters) + create
// ------------------------------------------------------------
// ARCHITECTURE (round 7): handlers are wrapped with
// `withAdminAuth` — method allowlist, CSRF, admin gate rate
// limits, session extraction, RBAC, Zod body validation and
// opaque top-level error containment all live in the shared
// middleware (src/lib/admin/api.ts); the handlers below contain
// ONLY business logic. Verbs other than GET/POST are rejected
// by the wrapper.
// ============================================================

const donationSchema = z.object({
  type: z.enum(["BANK", "WALLET", "ONLINE"]),
  bankName: z.string().trim().max(200).optional().or(z.literal("")),
  bankNameEn: z.string().trim().max(200).optional().or(z.literal("")),
  walletName: z.string().trim().max(200).optional().or(z.literal("")),
  walletNameEn: z.string().trim().max(200).optional().or(z.literal("")),
  accountName: z.string().trim().min(2).max(200),
  accountNameEn: z.string().trim().max(200).optional().or(z.literal("")),
  accountNumber: z.string().trim().max(100).optional().or(z.literal("")),
  iban: z.string().trim().max(100).optional().or(z.literal("")),
  phoneNumber: z.string().trim().max(50).optional().or(z.literal("")),
  onlineProvider: z.string().trim().max(100).optional().or(z.literal("")),
  onlineUrl: z.string().trim().max(500).optional().or(z.literal("")),
  iconColor: z.string().trim().max(50).optional().or(z.literal("")),
  logo: z.string().trim().max(500).optional().or(z.literal("")),
  sortOrder: z.number().int().min(0).max(9999).default(0),
  isActive: z.boolean().default(true),
});

// GET — list donation accounts (with filters)
export const GET = withAdminAuth(
  async (req) => {
    const { searchParams } = new URL(req.url);
    const type = searchParams.get("type");
    const includeDeleted = searchParams.get("includeDeleted") === "true";
    // TRASH FIX: onlyDeleted=true serves ONLY soft-deleted rows — the
    // trash page previously fetched the first 100 rows of the MIXED
    // list and client-filtered, so once a table grew past ~100 live
    // rows its deleted items silently vanished from the trash.
    const onlyDeleted = searchParams.get("onlyDeleted") === "true";
    const search = searchParams.get("search");
    const page = parseInt(searchParams.get("page") || "1", 10) || 1;
    const limit = Math.min(parseInt(searchParams.get("limit") || "50", 10) || 1, 100);

    const where: Record<string, unknown> = {};
    if (onlyDeleted) {
      where.isDeleted = true;
    } else if (!includeDeleted) {
      where.isDeleted = false;
    }
    if (type && type !== "all") where.type = type;
    if (search) {
      where.OR = [
        { accountName: { contains: search } },
        { accountNameEn: { contains: search } },
        { bankName: { contains: search } },
        { bankNameEn: { contains: search } },
        { walletName: { contains: search } },
        { walletNameEn: { contains: search } },
        { accountNumber: { contains: search } },
        { iban: { contains: search } },
        { phoneNumber: { contains: search } },
        { onlineProvider: { contains: search } },
      ];
    }

    const [items, total] = await Promise.all([
      db.donationAccount.findMany({
        where,
        orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      db.donationAccount.count({ where }),
    ]);

    return NextResponse.json({
      items,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    });
  },
  { methods: ["GET"], permission: "donations.read" }
);

// POST — create donation account
export const POST = withAdminAuth(
  async (req, { admin, body }) => {
    const data = body as z.infer<typeof donationSchema>;

    // STRICT REQUIRED FIELDS (bilingual completeness): the English
    // fields are what English-speaking donors read on the donate popup
    // (AR-only values previously leaked to EN visitors). Per-type name
    // fields are mandatory too.
    const enMissing: string[] = [];
    if (!data.accountNameEn?.trim()) enMissing.push("accountNameEn");
    if (data.type === "BANK" && !data.bankNameEn?.trim())
      enMissing.push("bankNameEn");
    if (data.type === "WALLET" && !data.walletNameEn?.trim())
      enMissing.push("walletNameEn");
    if (data.type === "BANK" && !data.bankName?.trim())
      enMissing.push("bankName");
    if (data.type === "WALLET" && !data.walletName?.trim())
      enMissing.push("walletName");
    if (enMissing.length > 0) {
      return NextResponse.json(
        {
          error: `Required fields are empty: ${enMissing.join(
            ", "
          )}. Fill both Arabic and English values before saving.`,
        },
        { status: 400 }
      );
    }

    const item = await db.donationAccount.create({
      data: {
        type: data.type,
        bankName: data.bankName || null,
        bankNameEn: data.bankNameEn || null,
        walletName: data.walletName || null,
        walletNameEn: data.walletNameEn || null,
        accountName: data.accountName,
        accountNameEn: data.accountNameEn || null,
        accountNumber: data.accountNumber || null,
        iban: data.iban || null,
        phoneNumber: data.phoneNumber || null,
        onlineProvider: data.onlineProvider || null,
        // SECURITY FIX (stored XSS): onlineUrl is rendered as an
        // <a href> on the PUBLIC donate page — only absolute http(s)
        // URLs may persist (javascript:/data: are rejected).
        onlineUrl: sanitizeUrl(data.onlineUrl || "") || null,
        // Normalize: empty/invalid/legacy values are stored as the
        // per-type default hex so no INVALID_COLOR can ever persist.
        iconColor: normalizeDonationColor(data.iconColor, data.type),
        logo: sanitizeMediaUrl(data.logo || "") || null,
        sortOrder: data.sortOrder,
        isActive: data.isActive,
      },
    });

    await db.activityLog.create({
      data: {
        action: "CREATE",
        entity: "DonationAccount",
        entityId: item.id,
        entityName: item.accountName,
        summary: `إضافة حساب تبرع: ${item.accountName}`,
        adminId: admin.id,
      },
    });

    // New account is live on the public donate page immediately.
    invalidateDonationsCache();

    return NextResponse.json({ success: true, item }, { status: 201 });
  },
  { methods: ["POST"], permission: "donations.create", bodySchema: donationSchema }
);
