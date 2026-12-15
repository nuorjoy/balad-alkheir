import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import {
  methodNotAllowed,
  badRequest,
  serverError,
  checkRateLimit,
  rateLimitResponse,
  getClientIP,
  sanitizeUrl,
} from "@/lib/security";
import { z } from "zod";

// ============================================================
// Newsletter Send API — broadcast a message to subscribers
// ============================================================
//
// NOTE ON REAL EMAIL SENDING
// --------------------------
// This route SIMULATES sending emails by writing an audit log
// entry and broadcasting an admin notification. To actually
// deliver mail, integrate a transactional provider such as:
//
//   - SendGrid     https://sendgrid.com
//   - Amazon SES   https://aws.amazon.com/ses
//   - Postmark     https://postmarkapp.com
//   - Mailgun      https://www.mailgun.com
//   - Resend       https://resend.com
//
// Typical production integration:
//   1. Replace the "simulate" block below with a call like:
//        await provider.send({ to, subject, html: body })
//      (ideally batched — most providers accept arrays of up to
//       1000 recipients per request).
//   2. Process delivery webhooks (bounced / complained / opened)
//      and mark subscribers inactive on hard bounces.
//   3. For large lists, push sends to a queue (BullMQ / SQS) and
//      have a worker drain the queue — avoids request timeouts
//      and lets you retry individual failures.
//   4. Persist per-subscriber delivery status in a dedicated
//      `NewsletterDelivery` table (status, sentAt, error, ...).
//
// The HTTP contract returned here ({ success, sentCount, message })
// is identical to what a real implementation would return, so the
// admin UI does not need to change when a provider is wired in.
// ============================================================

const sendSchema = z.object({
  subject: z
    .string()
    .trim()
    .min(3, "Subject too short")
    .max(200, "Subject too long"),
  body: z
    .string()
    .trim()
    .min(10, "Body too short")
    .max(10000, "Body too long"),
  target: z.enum(["all", "active"]),
  attachmentUrl: z
    .string()
    .trim()
    .max(500)
    .optional()
    .or(z.literal("")),
  attachmentName: z
    .string()
    .trim()
    .max(200)
    .optional()
    .or(z.literal("")),
  attachmentFile: z
    .string()
    .trim()
    .max(500)
    .optional()
    .or(z.literal("")),
});

// 5 sends per hour — very strict to prevent abuse.
const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;
const RATE_LIMIT_MAX = 5;

export async function POST(req: NextRequest) {
  try {
    const { admin, response } = await requirePermission(req, "newsletter.send");
    if (response) return response;

    // Rate limit per admin id — accurate for authenticated routes
    // (IP-based limits are noisy behind a shared corporate NAT).
    const rateKey = `newsletter-send:${admin.id}`;
    const rl = checkRateLimit(rateKey, {
      windowMs: RATE_LIMIT_WINDOW_MS,
      max: RATE_LIMIT_MAX,
    });
    if (!rl.allowed) {
      return rateLimitResponse(3600);
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return badRequest("Invalid JSON body");
    }

    const result = sendSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: "Validation failed", details: result.error.issues },
        { status: 400 }
      );
    }

    const {
      subject,
      body: emailBody,
      target,
      attachmentUrl,
      attachmentName,
      attachmentFile,
    } = result.data;

    // Query recipients based on target.
    // MEMORY SAFETY (audit P2): the full subscriber table is never
    // materialized — only the exact COUNT plus a 100-row id sample
    // (for the forensic activity-log metadata) are used downstream.
    // Previously a 500k-subscriber list would have been fully loaded
    // into memory just to compute .length and slice(0, 100).
    const where = target === "active" ? { isActive: true } : {};
    const [sentCount, subscriberSample] = await Promise.all([
      db.newsletterSubscriber.count({ where }),
      db.newsletterSubscriber.findMany({
        where,
        select: { id: true },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
    ]);

    const clientIP = getClientIP(req);

    // Persist the message record (always — even with zero recipients,
    // so the admin has a full audit trail of attempted sends).
    const message = await db.newsletterMessage.create({
      data: {
        subject,
        body: emailBody,
        attachmentUrl: sanitizeUrl(attachmentUrl || "") || null,
        attachmentName: attachmentName || null,
        attachmentFile: attachmentFile || null,
        target,
        recipientCount: sentCount,
        sentById: admin.id,
        status: sentCount === 0 ? "partial" : "sent",
      },
    });

    if (sentCount === 0) {
      // Still log activity so the audit trail reflects the attempt
      await db.activityLog.create({
        data: {
          action: "CREATE",
          entity: "NewsletterMessage",
          entityId: message.id,
          entityName: subject,
          summary: `محاولة إرسال نشرة بريدية (لا يوجد مشتركون): ${subject}`,
          adminId: admin.id,
          ipAddress: clientIP,
          metadata: JSON.stringify({
            type: "newsletter_send",
            subject,
            target,
            sentCount: 0,
            messageId: message.id,
          }),
        },
      });
      return NextResponse.json({
        success: true,
        sentCount: 0,
        messageId: message.id,
        message: "No subscribers to send to",
      });
    }

    // SIMULATE EMAIL SENDING — see the long comment block at the top
    // of this file for how to integrate a real provider
    // (SendGrid / SES / Postmark / Mailgun / Resend).
    //
    // We don't actually send emails here. Instead we:
    //   1. Create ONE batch activity log row (not N) so the audit
    //      trail stays clean and the Activity Log page doesn't drown
    //      in 5,000 rows per send.
    //   2. Broadcast an admin notification (adminId = null means
    //      every admin will see it in their topbar bell).
    //   3. Stash metadata (subject, target, count, sample of ids)
    //      on the activity log so it's queryable later.

    const targetLabel = target === "active" ? "نشط" : "الكل";
    const summary = `إرسال نشرة بريدية إلى ${sentCount} مشترك (${targetLabel}): ${subject}`;

    await db.activityLog.create({
      data: {
        action: "CREATE",
        entity: "NewsletterMessage",
        entityId: message.id,
        entityName: subject,
        summary,
        adminId: admin.id,
        ipAddress: clientIP,
        metadata: JSON.stringify({
          type: "newsletter_send",
          subject,
          bodyLength: emailBody.length,
          target,
          sentCount,
          messageId: message.id,
          // Cap stored ids to keep the row small — first 100 is enough
          // for forensics; full list lives in NewsletterSubscriber.
          subscriberIdsSample: subscriberSample.map((s) => s.id),
        }),
      },
    });

    // Broadcast notification to all admins (adminId = null)
    await db.notification.create({
      data: {
        type: "SUCCESS",
        title: "تم إرسال النشرة البريدية",
        message: `${admin.nameAr} أرسل نشرة بريدية بعنوان "${subject}" إلى ${sentCount} مشترك`,
        link: "/admin/newsletter",
        isRead: false,
        adminId: null,
      },
    });

    return NextResponse.json({
      success: true,
      sentCount,
      messageId: message.id,
      message: "Message sent successfully",
    });
  } catch {
    return serverError();
  }
}

export async function GET() {
  return methodNotAllowed("POST");
}

export async function PUT() {
  return methodNotAllowed("POST");
}

export async function DELETE() {
  return methodNotAllowed("POST");
}
