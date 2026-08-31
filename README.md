# Trade OS

Desktop trading journal for discretionary traders: opportunity tracking, context
grading, E1/E2/E3 entry planning, trade journaling, routine/playbook discipline,
edge analytics, reports, and CSV/XLSX import-export.

Closed positions import themselves from the MetaTrader 5 terminal running on the
same machine, so the journal fills without manual entry. Your notes, grades,
reasons, tags and reviews are never overwritten by a sync.

## Stack

- Electron shell wrapping a Next.js 16 App Router server (`output: "standalone"`)
- React 19 + TypeScript, Tailwind CSS 4, Recharts
- Prisma 7 + SQLite via `@prisma/adapter-better-sqlite3`
- MetaTrader 5 integration over the terminal's built-in MCP server
- CSV/XLSX import-export with Papa Parse and SheetJS

There is no server, no account and no network dependency. The database is a
single SQLite file in the user's own profile.

## Installing

Run `Trade OS-Setup-<version>.exe`. It installs per-user and needs no
administrator rights.

Windows SmartScreen will warn that the publisher is unknown, because the
installer is not code-signed. Choose **More info → Run anyway**. Signing
requires an EV certificate; until one is bought, every machine sees this
warning once.

| What | Where |
| --- | --- |
| Database, screenshots | `%APPDATA%\Trade OS\` |
| Logs (start here when something is wrong) | `%APPDATA%\Trade OS\logs\` |

User data lives outside the install directory and survives uninstall and
upgrade.

## Connecting MetaTrader 5

The terminal ships its own MCP servers. Trade OS talks to the **Terminal**
server, which is read-only for our purposes.

1. Open MetaTrader 5 and log into the account you want journalled.
2. Find the terminal's MCP address and access token in MetaTrader's settings.
   The default address is `http://127.0.0.1:22346/mcp`.
3. In Trade OS open **Settings → MetaTrader**, paste the token, press
   **Test connection**. It reports the account, server, and the measured broker
   clock offset.
4. Tick **Import closed trades automatically**, then press **Sync now** for the
   first backfill.

Trade OS polls every 60 seconds while it is open. The terminal must be running
and logged in; nothing is imported while it is closed, and the next sync catches
up from where it left off.

### Symbols and time

Broker symbols carry decoration (`XAUUSD@`, `US30.U26`). Trade OS unifies them
for statistics while preserving the raw symbol, and lists each derived mapping
as **unconfirmed** under Settings → MetaTrader until you approve it. Check
these: silently merging two instruments corrupts statistics in a way that is
hard to notice later.

Timestamps are shown in broker time, matching what MetaTrader displays. The
offset from UTC is measured from the terminal rather than assumed, because the
terminal's own timezone labelling is unreliable.

## Optional: exact costs and MAE/MFE

Commission, swap and fee live on deals and are not exposed by the terminal's
history tools, so imported trades carry the broker's **gross** profit. Maximum
adverse and favourable excursion exist only while a position is open and cannot
be reconstructed afterwards at all.

`mql5/TradeOSJournal.mq5` records both. It places no orders and modifies
nothing.

1. Copy `mql5/TradeOSJournal.mq5` into
   `<terminal data folder>\MQL5\Experts\TradeOS\`.
2. In MetaEditor, open it and press **Compile** (F7).
3. In MetaTrader, drag **TradeOSJournal** from the Navigator onto any one chart.
   One chart is enough - it watches every position on the account.
4. Ensure **Algo Trading** is enabled in the toolbar.

It appends records to `<Common>\Files\TradeOS\costs.jsonl`, which Trade OS reads
on its next sync. No URL whitelisting is needed.

Excursions are only recorded for positions opened *after* the EA is attached.
Trades that predate it keep whatever MAE/MFE they already had rather than being
zeroed.

## Development

```bash
npm install
npm run dev          # browser at http://localhost:3000
npm run electron     # the desktop shell against a production build
```

A build is required before the Electron shell will start:

```bash
npm run build
npm run package:prep
```

### Database

```bash
npm run prisma:generate
npm run prisma:migrate    # create and apply a migration
```

The packaged app has no Prisma CLI. `electron/migrate.js` replays the same
migration SQL on launch and records it in Prisma's own `_prisma_migrations`
table, so both paths share one ledger.

### Building the installer

```bash
npm run dist         # release/Trade OS-Setup-<version>.exe
npm run icon         # regenerate build/icon.png after editing the mark
```

Two packaging constraints worth knowing before changing
`electron-builder.yml`:

- The Next standalone bundle is copied by `scripts/after-pack.js`, not through
  `extraResources`. electron-builder will not carry a directory named
  `node_modules` as a plain resource under any filter, and the resulting
  installer fails with `Cannot find module 'next'` only once installed.
- `.env` must never reach the bundle. `next build` copies it into the
  standalone output, which would distribute whatever credentials the build
  machine holds. Both the after-pack copy and `package:prep` strip it.

### Debugging a packaged build

`electron/main.js` is a crash-first entry point: it writes
`%APPDATA%\Trade OS\logs\boot.log` before loading anything else, then loads
`electron/app-main.js` inside a try/catch. A packaged Windows app has no
console, so without this a failure while the main module loads is completely
silent.

If you are testing from a shell, make sure `ELECTRON_RUN_AS_NODE` is not set.
With it set, the executable runs as plain Node: no window appears, and the app
exits silently with status 0.
