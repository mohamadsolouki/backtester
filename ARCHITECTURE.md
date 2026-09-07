# Architecture

How Trade Journal is put together, and why the non-obvious parts are the way they
are. Read this before changing packaging, migrations, or the sync loop — each
has a failure mode that is silent until it reaches a user's machine.

## Shape

```
Electron main process  (electron/main.js -> app-main.js)
  │  owns the window, the app lifecycle, and the sync schedule
  │  runs migrations on launch, then forks the server
  ▼
Next.js standalone server  (.next/standalone/server.js, 127.0.0.1)
  │  App Router, React Server Components, server actions
  ▼
SQLite  (%APPDATA%\Trade Journal\tradejournal.db)
     via Prisma 7 + @prisma/adapter-better-sqlite3
```

One process tree, one machine, one user. The server binds to loopback and the
app is single-user, so there is no caller to authenticate: `requireUser()`
resolves — and on first launch creates — the one local profile that owns every
row.

**There is no auth, and no auth is coming.** The schema carried NextAuth's
`Account`, `Session` and `VerificationToken` tables plus `passwordHash`/`role`
columns long after sign-in was removed; they were dropped in
`20260902202804_drop_nextauth_tables`. Don't reintroduce a `User` credential
column to solve a problem that a local file permission already solves.

## Layout

| Path | What lives there |
| --- | --- |
| `src/app/(app)/` | Route segments. Server Components: query, then hand plain JSON to a view |
| `src/app/actions/` | Server actions — every write goes through one |
| `src/app/api/` | The two things that must be real HTTP: the sync trigger and the TradingView webhook |
| `src/components/modules/` | One screen-sized client view per feature |
| `src/components/layout/` | Shell: sidebar, header, MT5 status, i18n and theme providers |
| `src/components/ui.tsx` | Shared primitives (`Surface`, `ModuleShell`, `Kpi`, …) |
| `src/lib/` | Domain logic, importers, MetaTrader client, i18n dictionaries |
| `electron/` | Shell, crash-first entry point, migration runner |
| `scripts/` | Build-time tooling — packaging, icon, i18n check |

### Conventions

- **Pages query, views render.** A page is a Server Component that hits Prisma
  and passes the result through `serializable()` from `src/lib/serialize.ts`.
  Prisma's `Decimal` and `Date` do not survive the server/client boundary; each
  view declares its own `Serialized*` prop type describing what actually lands.
- **Navigation has one source of truth**, `src/lib/nav.ts`. The sidebar renders
  it and the header derives the page title from it. They were once two
  hand-maintained maps and had already drifted.
- **Every user-visible string goes through `t("…")`** as a literal, never a
  variable — `scripts/check-i18n.mjs` scans for literals and fails the build if
  any locale is missing one.
- **Sync never touches journal fields.** The upsert in `src/lib/mt-sync.ts`
  writes a fixed allowlist of broker-owned columns. Adding `notes` or `grade` to
  it would let a background pass overwrite what the user is typing.

## MetaTrader sync

`src/lib/mt-mcp.ts` is a minimal MCP client for the terminal's built-in server —
plain HTTP with a bearer token, answering as either JSON or a single SSE frame.
Every call opens its own session: sync runs on an interval, sessions are cheap,
and a long-lived one would have to survive the terminal restarting underneath
it.

The schedule lives in the Electron main process and the work lives in the
server: the app owns the lifecycle, the server owns the database connection. The
main process POSTs `/api/sync/mt` every 60 seconds; that route guards against
overlapping passes with an in-flight flag, because a backfill can outlast the
interval.

Sync is cursor-driven and idempotent. Replays are free thanks to the unique
`(accountId, externalId)` index, so a missed window or a crashed terminal costs
nothing but a re-read. Only *closed* positions become journal rows.

`syncMetaTrader(userId, { force })` — the `force` flag exists because the
"import automatically" toggle governs the background interval, not the user.
Pressing **Sync now** is an explicit request and runs either way.

## Migrations

The packaged app has no Prisma CLI — the CLI plus its schema engine would add
~80MB to the installer — so `electron/migrate.js` replays the same
`migration.sql` files the CLI produced, recording them in Prisma's own
`_prisma_migrations` table with the same row shape and checksum. A second
bookkeeping table would fork the ledger, and the CLI would read an unknown table
as drift and demand a reset.

**Foreign keys must be disabled from outside the transaction.** This is the
sharpest edge in the codebase. When a table changes, Prisma emits a rewrite:
create `new_Foo`, copy rows across, `DROP TABLE "Foo"`, rename. That DROP fires
every `ON DELETE CASCADE` pointing at the table, so the generated SQL opens with
`PRAGMA foreign_keys=OFF` — and SQLite makes that pragma **a silent no-op inside
a transaction**. The runner wraps each migration in one, so the pragma has to be
set around it:

```js
db.pragma("foreign_keys = OFF");
try { apply(); } finally { db.pragma("foreign_keys = ON"); }
db.pragma("foreign_key_check");   // re-assert, don't trust the SQL
```

Without this, the first migration that redefines `User` deletes every trade,
account and setting in the database, silently, on launch. It was caught by
running the real runner against a copy of a real database and comparing row
counts — do that for any migration that touches a table other rows point at.
`defer_foreign_keys` is not a substitute: it delays constraint *checks*, it does
not stop cascade *actions*.

## Packaging

Two constraints, both of which fail only after install:

- **The Next standalone bundle is copied by `scripts/after-pack.js`**, not
  through `extraResources`. electron-builder will not carry a directory named
  `node_modules` as a plain resource under any filter, and the resulting
  installer fails with `Cannot find module 'next'` once installed.
- **`.env` must never reach the bundle.** `next build` copies it into the
  standalone output, which would distribute whatever credentials the build
  machine holds. Both the after-pack copy and `package:prep` strip it.

`files:` in `electron-builder.yml` is deliberately restrictive. Without it
electron-builder packs the whole production dependency tree into the asar,
duplicating what already ships inside `.next/standalone` — 472MB asar against
1MB, and a 263MB installer against 135MB.

better-sqlite3 ships N-API prebuilds, ABI-stable across Node and Electron, so
`npmRebuild: false` and nothing is rebuilt at package time. The binding cannot
load from inside an asar, hence `asarUnpack`.

## Debugging a packaged build

`electron/main.js` is a crash-first entry point: it writes
`%APPDATA%\Trade Journal\logs\boot.log` before loading anything else, then loads
`electron/app-main.js` inside a try/catch. A packaged Windows app has no
console, so without this a failure while the main module loads is completely
silent.

If you are testing from a shell, make sure `ELECTRON_RUN_AS_NODE` is not set.
With it set, the executable runs as plain Node: no window appears, and the app
exits silently with status 0.
