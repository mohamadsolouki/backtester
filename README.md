# Trade Journal

A trading journal that runs on your own PC.

Trade Journal pulls closed positions straight out of the MetaTrader 5 terminal on the
same machine, so the journal fills itself. Around that it gives you the parts a
discretionary trader actually works in: a watchlist with context grading, E1/E2/E3
entry planning, a routine and playbook to hold yourself to, edge analytics,
reports, and a strategy backtester.

**There is no account, no server and no network dependency.** No sign-up, no
sign-in, nothing to cancel. Your database is a single SQLite file inside your own
Windows profile, and the only thing the app ever talks to is the MetaTrader
terminal running beside it on `127.0.0.1`.

---

## Install

Run `Trade Journal-Setup-1.0.0.exe`. It installs into your user profile and needs no
administrator rights.

Windows SmartScreen will warn that the publisher is unknown, because the
installer is not code-signed. Choose **More info → Run anyway**. Signing needs a
paid certificate; until one is bought, every machine shows this warning once.

| What | Where |
| --- | --- |
| Database and user data | `%APPDATA%\Trade Journal\` |
| Logs — start here when something is wrong | `%APPDATA%\Trade Journal\logs\` |

User data lives outside the install directory and survives both uninstall and
upgrade. To move to another machine, copy `%APPDATA%\Trade Journal\tradejournal.db`.

---

## What's in it

| Screen | What it's for |
| --- | --- |
| **Overview** | The day at a glance: open risk, recent trades, what's on the watchlist |
| **Watchlist** | Plan setups before they're trades — context tags, confirmation count, E1/E2/E3 entries |
| **Playbook** | Your setups written down: valid/invalid conditions, entry and exit logic |
| **Risk** | Position sizing (pip/lot math per instrument) and session clock |
| **Routine** | The checklist you run before and after the session |
| **Journal** | Every trade, with notes, rule breaks, tags and reviews |
| **Analytics** | Equity curve, drawdown, per-symbol and per-session edge |
| **Edge Lab** | Which context combinations actually paid, computed from your own trades |
| **Backtest Lab** | Run a strategy over imported OHLC price series |
| **Reports** | Daily/weekly/monthly summaries you can save |
| **Import** | MT4/MT5 statements, TradingView, Binance, Bybit — CSV, XLSX, HTML, XML |
| **Settings** | MetaTrader connection, symbol mapping, tags, rule breaks, accounts |

Eight languages with full right-to-left support (English, Persian, Arabic,
Spanish, French, German, Turkish, Portuguese), and a light and dark theme.

---

## Connect MetaTrader 5

The terminal ships its own MCP servers. Trade Journal talks to the **Terminal**
server, and only ever reads from it.

1. Open MetaTrader 5 and log into the account you want journalled.
2. Find the terminal's MCP address and access token in MetaTrader's settings.
   The default address is `http://127.0.0.1:22346/mcp`.
3. In Trade Journal open **Settings → MetaTrader**, paste the token, and press
   **Test connection**. It reports the account, server and the measured broker
   clock offset.
4. Tick **Import closed trades automatically**, then press **Sync now** for the
   first backfill.

Once connected, the top bar carries an **MT5** indicator showing how long ago
the last sync landed, with a one-click sync beside it. Trade Journal polls every 60
seconds while it is open.

**The terminal must be running and logged in.** Nothing imports while it is
closed — the indicator turns red and tells you so, and the next successful sync
catches up from where it left off. Sync is cursor-driven and idempotent, so a
missed window costs nothing.

Your notes, grades, rule breaks, tags and reviews are never overwritten by a
sync. It writes broker-owned columns only.

### Symbols and time

Broker symbols carry decoration (`XAUUSD@`, `US30.U26`). Trade Journal unifies them
for statistics while preserving the raw symbol, and lists each derived mapping
as **unconfirmed** under Settings → MetaTrader until you approve it. Check these:
silently merging two instruments corrupts statistics in a way that is hard to
notice later.

Timestamps are shown in broker time, matching what MetaTrader displays. The
offset from UTC is measured from the terminal rather than assumed, because the
terminal's own timezone labelling is unreliable.

---

## Optional: exact costs and MAE/MFE

Commission, swap and fees live on deals and are not exposed by the terminal's
history tools, so imported trades otherwise carry the broker's **gross** profit.
Maximum adverse and favourable excursion exist only while a position is open and
cannot be reconstructed afterwards at all.

`mql5/TradeJournalRecorder.mq5` records both. It places no orders and modifies nothing.

1. Copy `mql5/TradeJournalRecorder.mq5` into
   `<terminal data folder>\MQL5\Experts\TradeJournal\`.
2. In MetaEditor, open it and press **Compile** (F7).
3. In MetaTrader, drag **TradeJournalRecorder** from the Navigator onto any one chart.
   One chart is enough — it watches every position on the account.
4. Ensure **Algo Trading** is enabled in the toolbar.

It appends to `<Common>\Files\TradeJournal\costs.jsonl`, which Trade Journal reads on its
next sync. No URL whitelisting is needed.

Excursions are only recorded for positions opened *after* the EA is attached.
Earlier trades keep whatever MAE/MFE they already had rather than being zeroed.

---

## TradingView alerts (optional)

Trade Journal accepts TradingView webhook alerts on
`POST /api/webhooks/tradingview?token=…`, which open and close trades
automatically. The token is generated in Settings. This only works while the app
is open, since the server runs inside it.

---

## Development

```bash
npm install
npm run dev          # browser at http://localhost:3000
```

The Electron shell runs against a production build, so build first:

```bash
npm run build
npm run package:prep
npm run electron
```

### Checks

```bash
npm run lint         # eslint, must be clean
npm run check-i18n   # every UI string translated in all 8 locales
npx tsc --noEmit     # types
```

`check-i18n` is not optional — it fails the moment a `t("…")` string is added
without translations, which is the only thing keeping eight locales honest.

### Database

```bash
npm run prisma:generate
npm run prisma:migrate    # create and apply a migration
```

`prisma.config.ts` points the CLI at your **real** database in
`%APPDATA%\Trade Journal`. When authoring a migration, point it somewhere disposable
first:

```bash
TRADEJOURNAL_DATA_DIR=/tmp/scratch npx prisma migrate dev --name your_change
```

Then verify the migration against a *copy* of a real database before shipping
it. See [ARCHITECTURE.md](ARCHITECTURE.md#migrations) for why this matters more
than it sounds.

### Building the installer

```bash
npm run dist         # release/Trade Journal-Setup-<version>.exe
npm run icon         # regenerate build/icon.png after editing the mark
```

Architecture notes, packaging constraints and the reasoning behind the
non-obvious parts live in [ARCHITECTURE.md](ARCHITECTURE.md). Planned work is in
[ROADMAP.md](ROADMAP.md).
