// ============================================================
// Next.js server boot hook (instrumentation.ts)
// ------------------------------------------------------------
// `register()` runs ONCE when the Next.js server instance boots —
// the official place for startup-side effects.
//
// NODE-ONLY CODE LIVES IN ./instrumentation-node.ts, imported
// conditionally below. This split is the officially documented
// Next.js pattern: instrumentation.ts is ALSO compiled for the
// Edge runtime, and any Node-API reference at its top level
// (process.once, fs, …) produces "A Node.js API is used which is
// not supported in the Edge Runtime" warnings on every boot.
// The dynamic import inside the runtime guard is pruned from the
// Edge build, so the warning disappears while the Node server
// keeps the full behavior.
//
// What instrumentation-node.ts starts:
//   • Data-lifecycle scheduler (ActivityLog retention, maintenance
//     sweeps — globalThis-guarded, dev hot-reload safe)
//   • Graceful shutdown hooks (SIGTERM/SIGINT → stop scheduler,
//     disconnect Prisma, bounded drain)
//
// Skip explicitly with MAINTENANCE_SCHEDULER=off.
// ============================================================

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.MAINTENANCE_SCHEDULER === "off") return;

  try {
    await import("./instrumentation-node");
  } catch {
    // Never block server boot on instrumentation setup — the
    // maintenance endpoints remain manually invokable via the
    // admin panel.
  }
}
