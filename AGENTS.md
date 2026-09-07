# Working in this repo

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all
differ from your training data. Read the relevant guide in
`node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.

## What this app is

Trade Journal is a single-user Windows desktop app: an Electron shell around a Next.js
standalone server talking to a local SQLite file. No auth, no network, no
tenancy. See [ARCHITECTURE.md](ARCHITECTURE.md) before changing packaging,
migrations, or the MetaTrader sync loop — each has a failure mode that stays
silent until it reaches a user's machine.

## Before you finish

```bash
npm run lint         # must be clean
npm run check-i18n   # must be clean
npx tsc --noEmit
npm run build
```

## Rules that are not obvious

- **Every user-visible string is `t("a literal")`.** Never `t(someVariable)` —
  `scripts/check-i18n.mjs` only sees literals, and a variable silently skips the
  check. Adding a string means adding it to all seven non-English dictionaries in
  `src/lib/i18n.ts`.
- **Sync must never write journal fields.** The upsert allowlist in
  `src/lib/mt-sync.ts` is broker-owned columns only. It runs every 60 seconds
  over rows a human is editing.
- **Migrations that redefine a table can delete everything.** Read the
  [migrations section](ARCHITECTURE.md#migrations) in full. Author against a
  scratch `TRADEJOURNAL_DATA_DIR`, never your real database, and verify against a
  *copy* of a real one by comparing row counts before and after.
- **Server → client data goes through `serializable()`** (`src/lib/serialize.ts`).
  Prisma `Decimal` and `Date` do not cross the boundary.
- **Navigation lives in `src/lib/nav.ts`.** Sidebar and header both read it; do
  not add a second label map.
- **`.env` must never reach the packaged bundle.** See ARCHITECTURE.md.

## Style

Match the surrounding code: comment density, naming, idiom. Comments explain
*why*, not what — the existing ones are load-bearing and describe constraints
discovered the hard way. Don't add ceremony (barrel files, wrapper layers,
defensive try/catch) that the codebase doesn't already use.
