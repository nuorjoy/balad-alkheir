import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  checkRateLimit,
  rateLimitResponse,
  getClientIP,
  methodNotAllowed,
  badRequest,
  serverError,
} from "@/lib/security";
import { notifyAdmins } from "@/lib/services/notification-service";
import { logActivity } from "@/lib/services/audit";

// ============================================================
// Public Newsletter Subscribe API
//
// On POST:
//   1) validates email
//   2) creates / reactivates the subscriber
//   3) looks up newsletter_emails (JSON array) from settings
//   4) creates a NEW_SUBSCRIBER notification for each configured email
//   5) logs activity (with which emails were notified)
// ============================================================

const newsletterSchema = z.object({
  email: z
    .string()
    .trim()
    .min(5, "Email too short")
    .max(100, "Email too long")
    .email("Invalid email format"),
});

const RATE_LIMIT = { windowMs: 60_000, max: 3 };

const DEFAULT_NEWSLETTER_EMAILS = ["info@baladalkheir.org"];

/** Read the newsletter_emails setting (JSON array). Falls back to default. */
async function getNewsletterEmails(): Promise<string[]> {
  try {
    const row = await db.setting.findUnique({
      where: { key: "newsletter_emails" },
      select: { value: true },
    });
    if (!row?.value) return DEFAULT_NEWSLETTER_EMAILS;
    const parsed = JSON.parse(row.value) as unknown;
    if (!Array.isArray(parsed)) return DEFAULT_NEWSLETTER_EMAILS;
    const filtered = parsed
      .filter((e): e is string => typeof e === "string")
      .map((e) => e.trim().toLowerCase())
      .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
    return filtered.length > 0 ? filtered : DEFAULT_NEWSLETTER_EMAILS;
  } catch {
    return DEFAULT_NEWSLETTER_EMAILS;
  }
}

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIP(req);
    if (!checkRateLimit(`public:newsletter:${ip}`, RATE_LIMIT).allowed) {
      return rateLimitResponse(60);
    }

    const contentLength = req.headers.get("content-length");
    if (contentLength && parseInt(contentLength, 10) > 2_000) {
      return badRequest("Payload too large");
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return badRequest("Invalid JSON body");
    }

    const result = newsletterSchema.safeParse(body);
    if (!result.success) {
      return badRequest("Invalid email address");
    }

    const email = result.data.email.toLowerCase().trim();

    // Check if already subscribed
    const existing = await db.newsletterSubscriber.findUnique({
      where: { email },
    });

    if (existing) {
      if (!existing.isActive) {
        // Reactivate
        await db.newsletterSubscriber.update({
          where: { id: existing.id },
          data: { isActive: true },
        });
      }
      // Always return same success message (don't reveal if new or existing)
      return NextResponse.json(
        { success: true, message: "Subscribed successfully" },
        { status: 200 }
      );
    }

    // Create new subscriber
    await db.newsletterSubscriber.create({
      data: { email, source: "website", isActive: true },
    });

    // Pull newsletter_emails from settings (admins who should be notified).
    const newsletterEmails = await getNewsletterEmails();

    // Notify all active admins via the shared helper. Previously this
    // loop created N duplicate broadcast rows — one per configured email —
    // which cluttered the notification feed. Now we create exactly one
    // notification row per active admin (so each can dismiss it).
    // The metadata records which configured emails were "addressed"
    // for audit purposes.
    const notifiedEmails: string[] = [...newsletterEmails];
    await notifyAdmins({
      type: "NEW_SUBSCRIBER",
      title: "مشترك جديد في النشرة",
      message: `اشترك بريد إلكتروني جديد في النشرة البريدية: ${email}`,
      link: "/admin/newsletter",
    });

    // Log activity (with which emails were notified in metadata).
    await logActivity({
      action: "CREATE",
      entity: "NewsletterSubscriber",
      summary: `اشتراك جديد في النشرة البريدية: ${email}`,
      ipAddress: ip,
      metadata: {
        notifiedEmails,
        subscriberEmail: email,
      },
    });

    return NextResponse.json(
      { success: true, message: "Subscribed successfully" },
      { status: 200 }
    );
  } catch {
    return serverError();
  }
}

export async function GET() {
  return methodNotAllowed("POST");
}
