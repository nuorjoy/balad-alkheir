// Build the clean deliverable ZIP (v19 — Round 34: React-19-safe
// admin base-path publication, replacing the raw <script> tag that
// React 19 swaps for a placeholder <div> on client renders).
//
// SECURITY MODEL (v12+ — audit round 17, C1/C2/P0 fixes):
//   1. NO copy of the ZIP is placed in public/ (the web root) — the
//      v10/v11 script copied the full project — including the .env
//      with the live HMAC/encryption secrets AND the DB with default
//      credentials — into a statically-served, unauthenticated path.
//      Any deployment built with that script served its own session
//      keys at /balad-alkheir-complete-v10.zip. This script writes the
//      archive ONLY to the operator-facing download/ + upload/ folders.
//   2. The DB is DEEP-CLEANED before packing: demo/test rows removed,
//      the primary admin reset to the documented default credentials —
//      which the NEW server-side PASSWORD_MUST_CHANGE / PIN_MUST_CHANGE
//      gates force the operator to rotate on first login.
//   3. Fresh strong random secrets are generated per build so the
//      deliverable boots immediately (regenerate before production —
//      documented in Arabic inside the .env).
//   4. The DB is WAL-checkpointed so the shipped file is self-contained.
//   5. The locked production Caddyfile ships INSTEAD of the sandbox one
//      (the sandbox gateway's ?XTransformPort handler is an open
//      localhost proxy that must never reach production).
import { PrismaClient } from "@prisma/client";
import { hashSync } from "bcryptjs";
import { execSync } from "child_process";
import { randomBytes } from "crypto";
import { writeFileSync, mkdirSync, copyFileSync, existsSync, rmSync } from "fs";
import { resolve } from "path";

const p = new PrismaClient();

// ============================================================
// PRODUCTION Caddyfile — shipped INSTEAD of the sandbox one.
// ============================================================
const PRODUCTION_CADDYFILE = `# Balad Alkheir — production reverse proxy
# Forwards all traffic to the Next.js app (port 3000) and passes the
# REAL client IP through (single-entry X-Forwarded-For — the app's
# getClientIP() trusts exactly this form).
:80 {
\treverse_proxy localhost:3000 {
\t\theader_up Host {host}
\t\theader_up X-Forwarded-For {remote_host}
\t\theader_up X-Forwarded-Proto {scheme}
\t\theader_up X-Real-IP {remote_host}
\t}
}
`;

// ============================================================
// Strong random secrets — 32 bytes (256-bit) hex, fresh per build.
// ============================================================
const PIN_TOKEN_SECRET = randomBytes(32).toString("hex");
const TWO_FACTOR_ENCRYPTION_KEY = randomBytes(32).toString("hex");
const SESSION_TOKEN_KEY = randomBytes(32).toString("hex");

const DELIVERABLE_ADMIN_SECRET = `/panel-${randomBytes(6).toString("hex")}`;

const ENV_CONTENT = `# ============================================================
# Balad Alkheir — جاهز للتشغيل (نسخة v19)
# SQLite: المسار نسبي إلى مجلد prisma/ (file:../db/custom.db)
# ============================================================
DATABASE_URL=file:../db/custom.db

# ============================================================
# أسرار التشفير — تم توليدها بقوة عشوائية (32 بايت / 256-بت)
# ------------------------------------------------------------
# هذه القيم مطلوبة لتشغيل النظام بأمان، وهي جاهزة للاستخدام فوراً.
# قبل النشر الإنتاجي أعد توليدها عبر:  openssl rand -hex 32
# واحتفظ بها سراً — لا تشاركها ولا ترفعها لمستودع git.
# ============================================================
PIN_TOKEN_SECRET=${PIN_TOKEN_SECRET}
TWO_FACTOR_ENCRYPTION_KEY=${TWO_FACTOR_ENCRYPTION_KEY}
SESSION_TOKEN_KEY=${SESSION_TOKEN_KEY}

# ============================================================
# المسار السري للوحة التحكم (حماية من الاكتشاف/التخمين)
# ------------------------------------------------------------
# لوحة التحكم تعمل على هذا العنوان غير القابل للتخمين.
# أي شخص يفتح /admin المتوقع يرى صفحة 404 — فلا يمكن اكتشاف مكان
# اللوحة ولا حتى واجهات برمجياتها. احتفظ بهذا العنوان لنفسك،
# ويمكنك تغييره في أي وقت (عدّل القيمة ثم أعد تشغيل الخادم).
# ============================================================
ADMIN_SECRET_PATH=${DELIVERABLE_ADMIN_SECRET}

# ============================================================
# (اختياري) ضبط دورة صيانة البيانات التلقائية
# ------------------------------------------------------------
# MAINTENANCE_INTERVAL_HOURS=6      # فترة تشغيل التنظيف التلقائي
# TRASH_RETENTION_DAYS=30           # حذف المحذوف نهائياً بعد N يوماً
# READ_NOTIFICATION_RETENTION_DAYS=90
# MAINTENANCE_SCHEDULER=off         # لإيقاف المجدول تماماً
# ============================================================

# ============================================================
# (اختياري — للنشر خلف Vercel أو بروكسي متعدد الطبقات)
# ------------------------------------------------------------
# TRUST_XFF_DEPTH=1                 # يجعل النظام يقرأ IP الحقيقي
#                                   # من آخر طبقة بروكسي موثوقة
#                                   # (اتركه 0 خلف بوابة Caddy)
# ============================================================

# ============================================================
# أول تسجيل دخول (مهم!)
# ------------------------------------------------------------
# بيانات الدخول المبدئية:  admin / admin123
# النظام يرفض أي عمل إداري حتى تغيير كلمة المرور — سيُوجَّه
# تلقائياً إلى نموذج التغيير في صفحة الإعدادات. كذلك الرمز
# السري (PIN) الافتراضي 123456 يجب تغييره قبل العمليات الحساسة.
# ============================================================
`;

const ZIP_NAME = "balad-alkheir-complete-v19.zip";
const DOWNLOAD_DIR = "/home/z/my-project/download";
const UPLOAD_DIR = "/home/z/my-project/upload";
const DOWNLOAD_PATH = resolve(`${DOWNLOAD_DIR}/${ZIP_NAME}`);
const UPLOAD_PATH = resolve(`${UPLOAD_DIR}/${ZIP_NAME}`);

// ============================================================
// Deep-clean the shipped DB — the deliverable must contain ONLY
// real organizational content. Demo/E2E/test rows are removed and
// the primary admin is reset to the DOCUMENTED default credentials
// (the server-side PASSWORD_MUST_CHANGE + PIN_MUST_CHANGE gates
// then force rotation on first login — secure by default).
// ============================================================
async function deepCleanDb(): Promise<string[]> {
  const actions: string[] = [];

  // 1) Team/demo admins other than the primary admin.
  const demoAdmins = await p.admin.findMany({
    where: { username: { not: "admin" } },
    select: { id: true, username: true },
  });
  for (const a of demoAdmins) {
    // Cascades: sessions, refresh tokens, role assignments.
    // SetNull: notifications, activity-log adminId.
    await p.admin.delete({ where: { id: a.id } });
    actions.push(`removed demo admin ${a.username}`);
  }

  // 2) Fake newsletter subscribers.
  const subs = await p.newsletterSubscriber.deleteMany({
    where: {
      email: {
        in: [
          "subscriber1@example.com",
          "subscriber2@example.com",
          "subscriber3@example.com",
          "audit-test@example.com",
        ],
      },
    },
  });
  if (subs.count > 0) actions.push(`removed ${subs.count} fake subscribers`);

  // 3) Test-video media items (Big Buck Bunny placeholder URLs).
  const videos = await p.mediaItem.deleteMany({
    where: { src: { contains: "test-videos.co.uk" } },
  });
  if (videos.count > 0) actions.push(`removed ${videos.count} test-video media items`);

  // 4) E2E/test donation proofs + their uploaded receipt images.
  const proofs = await p.donationProof.findMany({
    select: { id: true, imageUrl: true },
  });
  for (const proof of proofs) {
    if (proof.imageUrl?.startsWith("/uploads/")) {
      const onDisk = resolve("/home/z/my-project/public", proof.imageUrl.slice(1));
      if (existsSync(onDisk)) {
        try {
          rmSync(onDisk);
        } catch {
          /* non-critical */
        }
      }
    }
    await p.donationProof.delete({ where: { id: proof.id } });
  }
  if (proofs.length > 0) actions.push(`removed ${proofs.length} test donation proofs`);

  // 5) The Stripe sandbox donation link (embarrassing on a live site).
  const stripe = await p.donationAccount.deleteMany({
    where: { onlineUrl: { contains: "donate.stripe.com/test" } },
  });
  if (stripe.count > 0) actions.push("removed Stripe sandbox link");

  // 6) Session/auth noise — fresh handover state.
  await p.adminSession.deleteMany({});
  await p.refreshToken.deleteMany({});

  // 7) E2E notification + activity-log noise.
  const notifs = await p.notification.deleteMany({});
  if (notifs.count > 0) actions.push(`cleared ${notifs.count} notifications`);
  const logs = await p.activityLog.deleteMany({});
  if (logs.count > 0) actions.push(`cleared ${logs.count} activity logs`);

  // 8) Reset the primary admin to the documented default state — the
  //    forced-rotation gates take over from there (audit C2: the
  //    previous ZIPs relied on a client-side prompt only).
  const admin = await p.admin.findUnique({ where: { username: "admin" } });
  if (admin) {
    // bcrypt cost 12 — matches src/lib/auth's BCRYPT_COST so logins
    // verify identically (and trigger the transparent rehash path).
    const BCRYPT_COST = 12;
    await p.admin.update({
      where: { id: admin.id },
      data: {
        passwordHash: hashSync("admin123", BCRYPT_COST),
        pin: hashSync("123456", BCRYPT_COST),
        pinChangedAt: null,
        twoFactorEnabled: false,
        twoFactorSecret: null,
        twoFactorBackupCodes: null,
        lastLoginAt: null,
        isActive: true,
      },
    });
    actions.push("reset primary admin to default credentials (rotation enforced on first login)");
  }

  // 9) ROUND 28 — ensure the `admin` (مشرف عام) system role carries
  //    its intended permission set: ALL permissions EXCEPT roles.* +
  //    permissions.* (40 of 48). The live DB had drifted to ZERO —
  //    the roles page showed an empty Admin role. Idempotent upserts,
  //    nothing is ever deleted (see
  //    scripts/repair-admin-role-permissions.ts for the standalone
  //    variant).
  {
    const role = await p.role.findUnique({ where: { name: "admin" } });
    if (role) {
      const allPerms = await p.permission.findMany({
        select: { id: true, name: true },
      });
      const intended = allPerms.filter(
        (perm) =>
          !perm.name.startsWith("roles.") &&
          !perm.name.startsWith("permissions.")
      );
      const existing = await p.rolePermission.findMany({
        where: { roleId: role.id },
        select: { permissionId: true },
      });
      const existingIds = new Set(existing.map((rp) => rp.permissionId));
      let added = 0;
      for (const perm of intended) {
        if (existingIds.has(perm.id)) continue;
        await p.rolePermission.upsert({
          where: {
            roleId_permissionId: { roleId: role.id, permissionId: perm.id },
          },
          create: {
            roleId: role.id,
            permissionId: perm.id,
            assignedBy: "build-zip-deep-clean",
          },
          update: {},
        });
        added += 1;
      }
      if (added > 0) {
        actions.push(
          `restored ${added} permissions to the "admin" (مشرف عام) role — now ${intended.length} total`
        );
      }
    }
  }

  return actions;
}

async function main() {
  const actions = await deepCleanDb();
  for (const a of actions) console.log("  •", a);
  await p.$disconnect();

  // WAL checkpoint so the DB file in the ZIP is self-contained.
  execSync(
    'bun -e \'const{PrismaClient}=require("@prisma/client");const q=new PrismaClient();q.$queryRawUnsafe("PRAGMA wal_checkpoint(TRUNCATE);").then(()=>q.$disconnect());\'',
    { stdio: "inherit" }
  );

  mkdirSync(DOWNLOAD_DIR, { recursive: true });
  mkdirSync(UPLOAD_DIR, { recursive: true });

  execSync(
    "rm -rf /tmp/zip-balad && mkdir -p /tmp/zip-balad && cd /tmp/zip-balad && " +
      "mkdir balad-alkheir && " +
      "rsync -a --exclude node_modules --exclude .next --exclude dev.log --exclude server.log " +
      // NOTE: /upload is ANCHORED to the package root — an unanchored
      // "upload" also matched src/app/api/admin/upload/ and silently
      // dropped the upload ROUTE from every earlier ZIP.
      "--exclude .integrity-key --exclude .env --exclude .git --exclude download " +
      "--exclude /upload --exclude examples --exclude skills --exclude tests " +
      "--exclude mini-services --exclude .zscripts --exclude screenshots " +
      '--exclude tool-results --exclude "*.log" ' +
      "--exclude agent-ctx --exclude worklog.md " +
      // SECURITY (v12): a ZIP copy in public/ would serve the project's
      // secrets unauthenticated — the archive NEVER goes there anymore.
      '--exclude "/public/*.zip" ' +
      '/home/z/my-project/ balad-alkheir/ && ' +
      "cd balad-alkheir && " +
      "printf '%s' > .env.example && " +
      "rm -f .env && cd /tmp/zip-balad && " +
      `rm -f ${DOWNLOAD_PATH} ${UPLOAD_PATH} && ` +
      `zip -r -q ${DOWNLOAD_PATH} balad-alkheir && ` +
      "echo 'ZIP created'",
    { stdio: "inherit" }
  );

  // Write the ready-to-run .env + production Caddyfile INTO the package.
  writeFileSync(resolve("/tmp/zip-balad/balad-alkheir/.env"), ENV_CONTENT, "utf-8");
  writeFileSync(
    resolve("/tmp/zip-balad/balad-alkheir/Caddyfile"),
    PRODUCTION_CADDYFILE,
    "utf-8"
  );
  execSync(
    `cd /tmp/zip-balad && zip -q -u ${DOWNLOAD_PATH} balad-alkheir/.env balad-alkheir/Caddyfile`,
    { stdio: "inherit" }
  );
  // Include the audit report + deployment guide (user-facing evidence).
  execSync(
    "cp /home/z/my-project/SECURITY-AUDIT-REPORT.md /tmp/zip-balad/balad-alkheir/SECURITY-AUDIT-REPORT.md && " +
      "cp /home/z/my-project/DEPLOYMENT-GUIDE.md /tmp/zip-balad/balad-alkheir/DEPLOYMENT-GUIDE.md && " +
      `cd /tmp/zip-balad && zip -q -u ${DOWNLOAD_PATH} balad-alkheir/SECURITY-AUDIT-REPORT.md balad-alkheir/DEPLOYMENT-GUIDE.md`,
    { stdio: "inherit" }
  );

  // Mirror the ZIP to the upload directory (user-facing download location).
  copyFileSync(DOWNLOAD_PATH, UPLOAD_PATH);

  // ============================================================
  // KEY-FILES VERIFICATION — the build FAILS if any critical file
  // is missing from the shipped archive. This is the structural
  // prevention for the recurring "upload 404" class of bug: the
  // admin upload route once vanished from the tree (and early
  // packaging exclusions silently dropped it from ZIPs), while the
  // client kept posting to it — every upload failed with 404 and
  // the missing file was only discovered in production. Now the
  // packager itself asserts the presence of every load-bearing
  // file BEFORE the archive is handed over.
  // ============================================================
  const KEY_FILES = [
    "balad-alkheir/src/app/api/admin/upload/route.ts",
    "balad-alkheir/src/lib/admin/upload-store.ts",
    "balad-alkheir/src/lib/upload-validation.ts",
    "balad-alkheir/src/app/api/admin/sessions/route.ts",
    "balad-alkheir/src/app/api/admin/settings/route.ts",
    "balad-alkheir/src/app/api/admin/verify-pin/route.ts",
    "balad-alkheir/src/app/api/admin/auth/me/route.ts",
    "balad-alkheir/src/components/admin/pin-dialog.tsx",
    "balad-alkheir/src/components/admin/upload-manager.tsx",
    "balad-alkheir/src/lib/admin/use-fetch.ts",
    "balad-alkheir/src/lib/admin/i18n.ts",
    "balad-alkheir/src/app/admin/settings/page.tsx",
    "balad-alkheir/src/app/admin/security/page.tsx",
    "balad-alkheir/src/instrumentation.ts",
    "balad-alkheir/src/instrumentation-node.ts",
    "balad-alkheir/src/lib/security.ts",
    "balad-alkheir/src/lib/auth.ts",
    "balad-alkheir/src/lib/integrity-verifier.ts",
    "balad-alkheir/src/lib/brand-colors.ts",
    "balad-alkheir/src/components/site/brand-theme-applier.tsx",
    "balad-alkheir/src/app/layout.tsx",
    "balad-alkheir/src/app/globals.css",
    // ROUND 34 — the React-19-safe publisher of the stealth admin
    // base path (window.__ADMIN_BASE_PATH__). Losing it would make
    // every soft navigation entering /admin fall back to the
    // guessable /admin prefix (proxy-masked 404s under stealth).
    "balad-alkheir/src/components/admin/admin-base-path-global.tsx",
    "balad-alkheir/src/app/admin/layout.tsx",
    "balad-alkheir/scripts/generate-integrity-manifest.ts",
    "balad-alkheir/prisma/schema.prisma",
    "balad-alkheir/package.json",
    "balad-alkheir/.env",
    "balad-alkheir/Caddyfile",
  ];
  const listing = execSync(`unzip -l ${DOWNLOAD_PATH}`).toString();
  const missingFiles = KEY_FILES.filter(
    (f) => !new RegExp(`\\s${f.replace(/[.*+?^${}()|[\\]\\]/g, "\\$&")}$`, "m").test(listing)
  );
  if (missingFiles.length > 0) {
    console.error(
      "\n❌ KEY-FILES VERIFICATION FAILED — the ZIP is INCOMPLETE and was NOT delivered:",
      missingFiles
    );
    rmSync(DOWNLOAD_PATH, { force: true });
    rmSync(UPLOAD_PATH, { force: true });
    process.exit(1);
  }
  console.log(
    `✅ Key-files verification passed — ${KEY_FILES.length} critical files present in the archive.`
  );

  // Print the handover secret so the operator can note it down.
  console.log("========================================================");
  console.log("STEALTH ADMIN URL (relative):", DELIVERABLE_ADMIN_SECRET);
  console.log("Full URL in dev:    http://localhost:3000" + DELIVERABLE_ADMIN_SECRET + "/login");
  console.log("First login:        admin / admin123 (change FORCED server-side)");
  console.log("========================================================");
  const size = execSync(`stat -c%s ${DOWNLOAD_PATH}`).toString();
  const files = execSync(`unzip -l ${DOWNLOAD_PATH} | tail -1`).toString();
  console.log("ZIP size:", (Number(size) / 1024 / 1024).toFixed(2), "MB");
  console.log("Contents:", files.trim());
  console.log("ZIP locations:");
  console.log("  - " + DOWNLOAD_PATH);
  console.log("  - " + UPLOAD_PATH);
}

main();
