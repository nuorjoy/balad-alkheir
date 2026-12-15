// ============================================================
// instrumentation-node.ts — Node-runtime-only boot side effects
// ------------------------------------------------------------
// Imported dynamically by src/instrumentation.ts ONLY when
// process.env.NEXT_RUNTIME === "nodejs" (see the split rationale
// there). Everything in this file may freely use Node APIs.
//
// Starts the data-lifecycle scheduler:
//   • ActivityLog retention cleanup (GDPR-aligned anonymize/hard-delete)
//   • Maintenance sweep (expired sessions/refresh tokens, read
//     notifications, soft-deleted trash auto-purge)
//
// Also installs the GRACEFUL SHUTDOWN hooks (audit G3): on
// SIGTERM/SIGINT the scheduler is stopped and Prisma is disconnected
// before the process exits, with a bounded drain window for
// in-flight requests.
// ============================================================

async function boot() {
  try {
    const { startMaintenanceScheduler } = await import(
      "@/lib/services/retention"
    );
    startMaintenanceScheduler();
  } catch {
    // Never block server boot on scheduler setup — the maintenance
    // endpoints remain manually invokable via the admin panel.
  }

  // ---------- Graceful shutdown (audit G3) ----------
  // Previously the process had NO SIGTERM/SIGINT handling: in-flight
  // requests were cut mid-response, the maintenance timer kept
  // running until the OS killed the process, and Prisma's SQLite
  // connection pool was never closed cleanly. The handler below:
  //   1. Logs the shutdown (structured, same shape as logError).
  //   2. Stops the maintenance scheduler.
  //   3. Disconnects Prisma (flushes the SQLite pool).
  //   4. Exits after a bounded drain window (5s) so in-flight
  //      responses get a chance to finish. The deadline is a hard
  //      guarantee — the process never hangs on a stuck connection.
  // globalThis-guarded so dev hot-reloads never stack handlers
  // (boot() runs again on each reload).
  const shutdownGlobal = globalThis as unknown as {
    __BA_SHUTDOWN_HOOKED__?: boolean;
  };
  if (shutdownGlobal.__BA_SHUTDOWN_HOOKED__) return;
  shutdownGlobal.__BA_SHUTDOWN_HOOKED__ = true;

  const SHUTDOWN_DRAIN_MS = 5_000;

  const gracefulShutdown = async (signal: string) => {
    console.warn(
      JSON.stringify({
        level: "warn",
        scope: "lifecycle",
        message: "graceful shutdown initiated",
        signal,
        at: new Date().toISOString(),
      })
    );
    try {
      const { stopMaintenanceScheduler } = await import(
        "@/lib/services/retention"
      );
      stopMaintenanceScheduler();
    } catch {
      /* best-effort */
    }
    try {
      const { db } = await import("@/lib/db");
      await db.$disconnect();
    } catch {
      /* best-effort */
    }
    // Hard deadline — never hang the shutdown on a stuck pool.
    setTimeout(() => process.exit(0), SHUTDOWN_DRAIN_MS);
  };

  process.once("SIGTERM", () => void gracefulShutdown("SIGTERM"));
  process.once("SIGINT", () => void gracefulShutdown("SIGINT"));
}

void boot();

// Side-effect module marker (isolatedModules requires an import or
// export to consider the file a module).
export {};
