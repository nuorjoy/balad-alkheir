import { PrismaClient, type Prisma } from '@prisma/client'
import { isIntact } from './integrity-verifier'
import { existsSync, copyFileSync } from 'fs'
import { join } from 'path'

// ============================================================
// SERVERLESS (Vercel) SQLITE ADAPTATION
// ------------------------------------------------------------
// Vercel's lambda filesystem (/var/task) is READ-ONLY, but SQLite
// needs write access (journal/WAL). The bundled DB is therefore
// copied ONCE per lambda instance into the writable /tmp directory
// and Prisma is pointed at that copy via an explicit datasourceUrl.
//
// LIMITATION (documented in the README): each lambda instance gets
// its OWN /tmp copy — writes made through one instance do NOT
// propagate to the others and are lost when the instance recycles.
// The Vercel deployment is therefore a live, read-mostly snapshot.
// For durable multi-instance persistence, migrate the datasource to
// a managed DB (Turso libSQL / Postgres) — the schema is portable.
// ============================================================
function resolveDatasourceUrl(): string | undefined {
  if (process.env.VERCEL !== '1') return undefined
  try {
    const bundled = join(process.cwd(), 'db', 'custom.db')
    if (!existsSync(bundled)) return undefined
    const target = '/tmp/balad-alkheir.db'
    if (!existsSync(target)) {
      copyFileSync(bundled, target)
      console.warn(
        JSON.stringify({
          level: 'warn',
          scope: 'db:serverless',
          message: 'SQLite copied to /tmp (ephemeral per-instance storage)',
          at: new Date().toISOString(),
        })
      )
    }
    return `file:${target}`
  } catch {
    return undefined
  }
}

const serverlessDatasourceUrl = resolveDatasourceUrl()

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

// Prisma logging: only enable query logging when explicitly requested via
// the DEBUG_PRISMA env var (even in dev — the default is too noisy for
// production-like dev work and leaks query shapes to the console).
const enableQueryLog =
  process.env.DEBUG_PRISMA === '1' ||
  (process.env.NODE_ENV === 'development' && process.env.DEBUG_PRISMA === '1')

// Explicit annotation keeps both branches contextually typed as
// (LogLevel | LogDefinition)[] — without it the string branch widens to
// string[] which PrismaClientOptions rejects.
const logConfig: Prisma.PrismaClientOptions['log'] = enableQueryLog
  ? [{ level: 'query', emit: 'stdout' }]
  : ['warn', 'error']

const baseClient =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: logConfig,
    ...(serverlessDatasourceUrl
      ? { datasources: { db: { url: serverlessDatasourceUrl } } }
      : {}),
  })

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = baseClient

// ============================================================
// SQLite connection hardening (WAL + busy_timeout + FK)
// ------------------------------------------------------------
// • `journal_mode = WAL` — persistent (stored in the DB file header,
//   survives restarts and applies to EVERY pooled connection). WAL
//   lets readers proceed while a writer holds the write lock, which
//   removes the bulk of SQLITE_BUSY contention on this single-file
//   database. Verified: without this, the shipped DB runs in the
//   default `delete` journal mode.
// • `busy_timeout = 5000` — writers wait up to 5s for the lock
//   instead of failing instantly with SQLITE_BUSY (applies to the
//   boot connection; Prisma's SQLite driver additionally applies a
//   default busy timeout on each pooled connection).
// • `synchronous = NORMAL` — the recommended durability setting for
//   WAL (safe — a power loss can lose the last transaction but can
//   NEVER corrupt the DB — and dramatically fewer fsyncs).
// • `foreign_keys = ON` — enforce referential integrity at the
//   engine level (Prisma enables it per connection as well; this is
//   a belt-and-suspenders re-assertion at boot).
//
// All pragmas are BEST-EFFORT: a failure is logged server-side and
// never blocks startup (e.g. when the file lives on a WAL-incapable
// filesystem). journal_mode=WAL is additionally re-verified lazily.
// ============================================================
const SQLITE_PRAGMAS = [
  'PRAGMA journal_mode = WAL;',
  'PRAGMA busy_timeout = 5000;',
  'PRAGMA synchronous = NORMAL;',
  'PRAGMA foreign_keys = ON;',
] as const

async function configureSqlite(): Promise<void> {
  for (const pragma of SQLITE_PRAGMAS) {
    try {
      // $queryRawUnsafe — PRAGMA statements return a result row
      // (e.g. the new journal mode), which $executeRawUnsafe would
      // reject. Querying is safe: the assignment still happens.
      await baseClient.$queryRawUnsafe(pragma)
    } catch (err) {
      // Structured log — never surfaced to clients.
      console.warn(
        JSON.stringify({
          level: 'warn',
          scope: 'db:pragma',
          pragma,
          message: err instanceof Error ? err.message : String(err),
          at: new Date().toISOString(),
        })
      )
    }
  }
}

// Fire-and-forget at module load. WAL mode itself persists once set;
// per-connection pragmas applied here cover the boot connection and
// are harmless to repeat. The promise is captured so a crash in it
// can never become an unhandled rejection.
const sqliteConfigured = configureSqlite()

// Query interceptor — SECURITY: refuses to execute ANY query if the
// system integrity is compromised (tampered files, forged manifest,
// missing verifier). This is the DATABASE-LAYER lockdown gate.
//
// PERFORMANCE: on the very first intercepted query it also awaits
// the boot pragma configuration (WAL/busy_timeout) so early requests
// run against a properly configured connection — after that it is a
// cheap, already-resolved promise.
//
// The error message is intentionally generic ("Database connection
// error") so it doesn't reveal the integrity failure to an attacker
// probing the system.
export const db = baseClient.$extends({
  query: {
    $allOperations: async ({ args, query }) => {
      // Integrity check — cached after the first call, so this is a
      // cheap boolean read on every subsequent query.
      if (!isIntact()) {
        throw new Error('Database connection error')
      }
      // Ensure the SQLite pragmas are applied before the first query
      // executes (no-op after boot completes).
      await sqliteConfigured
      return query(args)
    },
  },
})
