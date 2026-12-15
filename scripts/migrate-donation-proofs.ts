// ============================================================
// Migrate legacy donation proofs → DonationProof model
// ------------------------------------------------------------
// One-time migration: proof submissions used to be persisted as
// ContactMessage rows (subject "إثبات تبرع" + a formatted message
// body). They now live in the structured DonationProof table with
// a full review workflow.
//
// This script:
//   1) Finds every ContactMessage with subject "إثبات تبرع"
//   2) Parses the structured lines back into fields
//      (الاسم / الهاتف / وسيلة التبرع / المبلغ / رقم العملية /
//       ملاحظات / صورة الإثبات)
//   3) Creates the matching DonationProof row (PENDING — even if
//      the message was read; the review workflow starts fresh)
//   4) ARCHIVES the original ContactMessage (isArchived=true) so
//      the contact inbox no longer shows it, but the source row
//      is preserved for audit (non-destructive).
//
// Idempotent: re-running skips messages already migrated (tracked
// by the exact donor+phone+createdAt match against existing
// DonationProof rows).
// Run: bun scripts/migrate-donation-proofs.ts
// ============================================================

import { PrismaClient } from "@prisma/client";
import { randomBytes } from "crypto";

// 8-char alnum tracking code generator (matches the proof API).
function genTrackingCode(): string {
  const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(8);
  let code = "";
  for (let i = 0; i < 8; i++) {
    code += ALPHABET[bytes[i] % ALPHABET.length];
  }
  return code;
}

const prisma = new PrismaClient();

const PROOF_SUBJECT = "إثبات تبرع";

function parseLine(message: string, label: string): string | null {
  // Lines look like "الاسم: أحمد محمد". Find the label anywhere on
  // its own line and take the remainder.
  const pattern = new RegExp(`^\\s*${label}\\s*:\\s*(.*)$`, "m");
  const match = pattern.exec(message);
  if (!match) return null;
  const value = match[1].trim();
  return value || null;
}

async function main(): Promise<void> {
  const legacy = await prisma.contactMessage.findMany({
    where: { subject: PROOF_SUBJECT },
    orderBy: { createdAt: "asc" },
  });
  console.log(`Found ${legacy.length} legacy proof message(s).`);

  if (legacy.length === 0) {
    console.log("Nothing to migrate — done.");
    return;
  }

  // Existing proofs (for idempotency matching)
  const existing = await prisma.donationProof.findMany({
    select: { donorName: true, phone: true, createdAt: true },
  });
  const existingKeys = new Set(
    existing.map((p) => `${p.donorName}|${p.phone}|${p.createdAt.toISOString()}`)
  );

  let migrated = 0;
  let skipped = 0;

  for (const msg of legacy) {
    const key = `${msg.name}|${msg.phone}|${msg.createdAt.toISOString()}`;
    if (existingKeys.has(key)) {
      skipped++;
      // Still archive if it somehow isn't yet.
      if (!msg.isArchived) {
        await prisma.contactMessage.update({
          where: { id: msg.id },
          data: { isArchived: true },
        });
      }
      continue;
    }

    const donorName = parseLine(msg.message, "الاسم") ?? msg.name;
    const phone = parseLine(msg.message, "الهاتف") ?? msg.phone;
    const method = parseLine(msg.message, "وسيلة التبرع") ?? "غير محدد";
    const amount = parseLine(msg.message, "المبلغ");
    const reference = parseLine(msg.message, "رقم العملية");
    const note = parseLine(msg.message, "ملاحظات");
    const imageUrl = parseLine(msg.message, "صورة الإثبات");

    await prisma.donationProof.create({
      data: {
        trackingCode: genTrackingCode(),
        donorName,
        phone,
        method,
        amount,
        reference,
        note,
        imageUrl,
        status: "PENDING",
        createdAt: msg.createdAt,
      },
    });
    await prisma.contactMessage.update({
      where: { id: msg.id },
      data: { isArchived: true },
    });
    existingKeys.add(key);
    migrated++;
    console.log(`  ✓ migrated: ${donorName} (${method})`);
  }

  console.log(
    `Done — migrated ${migrated}, skipped ${skipped} (already present).`
  );
  console.log("Legacy messages are archived in the contact inbox (kept for audit).");
}

main()
  .catch((err) => {
    console.error("Migration failed:", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
