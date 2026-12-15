/**
 * repair-admin-role-permissions.ts
 * ==================================
 * ROUND 28 — the `admin` (مشرف عام) system role ended up with ZERO
 * RolePermission rows in the live DB (every other seeded role has
 * its intended set). The seed intends:
 *
 *   admin = ALL permissions EXCEPT roles.* + permissions.*
 *           (management of roles/permissions is reserved for
 *            system_admin / executive_director)
 *
 * This script is IDEMPOTENT: it upserts exactly the intended set
 * (never deletes anything) and reports the diff. Used:
 *   1. ad-hoc on the live DB (bun run scripts/repair-admin-role-permissions.ts)
 *   2. automatically inside build-zip's deep-clean so every shipped
 *      ZIP carries the complete Admin permission set.
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  // 1) Locate the admin system role.
  const role = await prisma.role.findUnique({ where: { name: "admin" } });
  if (!role) {
    console.error("✗ Role 'admin' (مشرف عام) not found — run the seed first.");
    process.exit(1);
  }

  // 2) The intended set: every permission EXCEPT roles.* / permissions.*
  const allPerms = await prisma.permission.findMany({
    select: { id: true, name: true },
  });
  const intended = allPerms.filter(
    (p) => !p.name.startsWith("roles.") && !p.name.startsWith("permissions.")
  );

  // 3) Current set (diff report only).
  const current = await prisma.rolePermission.findMany({
    where: { roleId: role.id },
    select: { permissionId: true },
  });
  const currentIds = new Set(current.map((rp) => rp.permissionId));

  let added = 0;
  for (const perm of intended) {
    if (currentIds.has(perm.id)) continue;
    await prisma.rolePermission.upsert({
      where: {
        roleId_permissionId: { roleId: role.id, permissionId: perm.id },
      },
      create: {
        roleId: role.id,
        permissionId: perm.id,
        assignedBy: "repair-admin-role-permissions",
      },
      update: {},
    });
    added += 1;
  }

  // 4) Any EXTRANEOUS assignments on the admin role (should be none)?
  const intendedIds = new Set(intended.map((p) => p.id));
  const extras = await prisma.rolePermission.count({
    where: {
      roleId: role.id,
      permissionId: { notIn: Array.from(intendedIds) },
    },
  });

  console.log(
    `✓ Role "admin" (مشرف عام): added ${added} permission(s); ` +
      `total now ${intended.length}${extras ? ` (WARNING: ${extras} extraneous rows found — inspect manually)` : ""}`
  );
  if (added === 0 && extras === 0) {
    console.log("  (already correct — nothing to do)");
  }
}

main()
  .catch((e) => {
    console.error("Repair failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
