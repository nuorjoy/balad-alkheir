import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  checkRateLimit,
  rateLimitResponse,
  getClientIP,
  sanitizeForUrl,
  methodNotAllowed,
  badRequest,
  serverError,
} from "@/lib/security";
import { notifyAdmins } from "@/lib/services/notification-service";

// ============================================================
// Public Contact Form API
//
// On POST:
//   1) validates + sanitizes input
//   2) looks up the org_whatsapp + contact_emails settings
//   3) builds a WhatsApp URL with the sanitized message
//   4) creates a ContactMessage row
//   5) creates a single broadcast notification for all admins
//   6) logs activity + which emails were notified
//
// The actual email delivery is out-of-band (admin triggers
// mailto: from the dashboard or forwards the WhatsApp link).
// ============================================================

const contactSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name too short")
    .max(100, "Name too long")
    // Allow letters (any script), spaces, apostrophes, hyphens, periods
    .regex(/^[\p{L}\s'.-]+$/u, "Invalid characters in name"),
  phone: z
    .string()
    .trim()
    .min(6, "Phone too short")
    .max(20, "Phone too long")
    .regex(/^[+\d\s()-]+$/, "Invalid phone format"),
  email: z
    .string()
    .trim()
    .max(100, "Email too long")
    .email("Invalid email format")
    .optional()
    .or(z.literal("")),
  social: z
    .string()
    .trim()
    .max(200, "Social link too long")
    .url("Invalid URL")
    .refine(
      (val) => val === "" || /^https?:\/\//i.test(val),
      "Only http(s) URLs allowed"
    )
    .optional()
    .or(z.literal("")),
  subject: z.string().trim().max(100).optional().or(z.literal("")),
  message: z
    .string()
    .trim()
    .min(5, "Message too short")
    .max(1000, "Message too long"),
});

// Rate limit: 5 requests per minute per IP
const RATE_LIMIT = { windowMs: 60_000, max: 5 };

// Fallbacks — only used when settings aren't present in the DB.
const DEFAULT_ORG_WHATSAPP = "249123456789";
const DEFAULT_CONTACT_EMAILS = ["info@baladalkheir.org"];

/** Read the org_whatsapp setting; falls back to the default. */
async function getOrgWhatsapp(): Promise<string> {
  try {
    const row = await db.setting.findUnique({
      where: { key: "org_whatsapp" },
      select: { value: true },
    });
    const v = row?.value?.trim();
    if (!v) return DEFAULT_ORG_WHATSAPP;
    // Strip everything except digits so wa.me URLs are valid.
    const digits = v.replace(/[^\d]/g, "");
    return digits || DEFAULT_ORG_WHATSAPP;
  } catch {
    return DEFAULT_ORG_WHATSAPP;
  }
}

/** Read the contact_emails setting (JSON array). Falls back to default. */
async function getContactEmails(): Promise<string[]> {
  try {
    const row = await db.setting.findUnique({
      where: { key: "contact_emails" },
      select: { value: true },
    });
    if (!row?.value) return DEFAULT_CONTACT_EMAILS;
    const parsed = JSON.parse(row.value) as unknown;
    if (!Array.isArray(parsed)) return DEFAULT_CONTACT_EMAILS;
    const filtered = parsed
      .filter((e): e is string => typeof e === "string")
      .map((e) => e.trim().toLowerCase())
      .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
    return filtered.length > 0 ? filtered : DEFAULT_CONTACT_EMAILS;
  } catch {
    return DEFAULT_CONTACT_EMAILS;
  }
}

export async function POST(req: NextRequest) {
  try {
    // Rate limit check
    const ip = getClientIP(req);
    const { allowed, remaining } = checkRateLimit(`public:contact:${ip}`, RATE_LIMIT);
    if (!allowed) {
      return rateLimitResponse(60);
    }

    // Parse body — limit size to prevent payload attacks
    const contentLength = req.headers.get("content-length");
    if (contentLength && parseInt(contentLength, 10) > 10_000) {
      return badRequest("Payload too large");
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return badRequest("Invalid JSON body");
    }

    // Validate input strictly
    const result = contactSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        {
          error: "Validation failed",
          // Only return field-level errors, not internal details
          details: result.error.issues.map((i) => ({
            field: i.path.join(".") || "root",
            message: i.message,
          })),
        },
        { status: 400 }
      );
    }

    const { name, phone, email, social, subject, message } = result.data;

    // Sanitize all values before constructing the WhatsApp URL
    // (defense in depth — even though Zod validated, we strip again)
    const safeName = sanitizeForUrl(name, 100);
    const safePhone = sanitizeForUrl(phone, 20);
    const safeEmail = email ? sanitizeForUrl(email, 100) : "N/A";
    const safeSocial = social ? sanitizeForUrl(social, 200) : "N/A";
    const safeSubject = subject ? sanitizeForUrl(subject, 100) : "General";
    const safeMessage = sanitizeForUrl(message, 1000);

    // Pull the org_whatsapp + contact_emails from settings (in parallel)
    const [orgWhatsapp, contactEmails] = await Promise.all([
      getOrgWhatsapp(),
      getContactEmails(),
    ]);

    // Build WhatsApp message (server-side, all values sanitized)
    const text = `*New message from Balad Alkheir*\n\n*Name:* ${safeName}\n*Phone:* ${safePhone}\n*Email:* ${safeEmail}\n*Social:* ${safeSocial}\n*Subject:* ${safeSubject}\n\n*Message:*\n${safeMessage}`;
    const whatsappUrl = `https://wa.me/${orgWhatsapp}?text=${encodeURIComponent(text)}`;

    // Persist the message so admins can review it in the dashboard.
    const contactMessage = await db.contactMessage.create({
      data: {
        name: safeName,
        phone: safePhone,
        email: email ? email.trim().toLowerCase() : null,
        social: social ? safeSocial : null,
        subject: safeSubject,
        message: safeMessage,
      },
    });

    // Create a SINGLE broadcast notification that all admins will see
    // in the dashboard. (Previously the code created one row per
    // contact email — which produced duplicates. The contact_emails
    // setting is the list of recipients we'd email out-of-band, not
    // a list of notifications to create.)
    await notifyAdmins({
      type: "NEW_MESSAGE",
      title: "رسالة تواصل جديدة",
      message: `رسالة جديدة من ${safeName} — ${safeSubject}`,
      link: "/admin/contact",
    });

    // Log activity (with which emails were notified in metadata).
    await db.activityLog
      .create({
        data: {
          action: "CREATE",
          entity: "ContactMessage",
          entityId: contactMessage.id,
          summary: `رسالة تواصل جديدة من ${safeName}`,
          ipAddress: ip,
          metadata: JSON.stringify({
            notifiedEmails: contactEmails,
            whatsapp: orgWhatsapp,
          }),
        },
      })
      .catch(() => {
        /* non-critical */
      });

    return NextResponse.json(
      {
        success: true,
        whatsappUrl,
        remaining,
        // SECURITY FIX (info disclosure): internal notification
        // recipient addresses were previously echoed back to every
        // anonymous caller (network-tab visible) — usable for
        // targeted phishing/spam. They are logged for admins in the
        // ActivityLog entry above instead.
      },
      {
        status: 200,
        headers: {
          "X-RateLimit-Remaining": String(remaining),
        },
      }
    );
  } catch {
    // Never expose internal errors to client
    return serverError();
  }
}

// Reject all other methods explicitly
export async function GET() {
  return methodNotAllowed("POST");
}

export async function PUT() {
  return methodNotAllowed("POST");
}

export async function DELETE() {
  return methodNotAllowed("POST");
}

export async function PATCH() {
  return methodNotAllowed("POST");
}
