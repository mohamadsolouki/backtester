# Roadmap

Planned work, ordered by what it would cost the user to keep living without it.
Everything here is a known gap in the 1.0.0 baseline, not a wish list — the
first section came out of a full audit of the codebase.

Replaces the old MASTERPLAN.md, whose "current state" described a Postgres app
on Vercel with NextAuth and listed gaps (multi-account, TradingView/Binance
importers, webhooks, risk tooling, backtest lab) that have all since shipped.

---

## 1. Decisions to make

These are blocked on a product call, not on effort.

### Opportunity grade does nothing

`Opportunity.grade` is rendered prominently in Watchlist and is **never written
by any code path** — every opportunity shows the schema default `C` forever.
Two coherent resolutions, and the code currently half-implies both:

- **Manual.** What `help-content.ts` already tells the user ("grade is set
  manually once you've weighed the full picture"). Needs a grade control in the
  Watchlist detail panel and an action to persist it. Smaller.
- **Automatic.** What the Watchlist description implies ("auto-grade
  opportunities"). A `computeGrade(confirmations, entries)` existed for exactly
  this and was deleted in the 1.0.0 cleanup as dead code — it is recoverable
  from git history. Recompute on tag toggle and entry change.

Whichever wins, the other's copy needs correcting. Until then the badge is
decoration.

### Screenshots have a schema and no UI

The `Screenshot` model (with `ScreenshotKind`: context/entry/exit/review/
playbook) has existed since the initial migration and nothing reads or writes
it. Either build attachment — a chart image per opportunity or trade is the most
requested thing in a discretionary journal — or drop the table.

---

## 2. Engineering foundations

### Tests

There is no test framework, no test, and no CI. For an app that silently rewrites
a trader's records on a 60-second timer, that is the largest single risk in the
repo. Priority order, because these are the places where a bug is invisible and
expensive:

1. **Migration safety.** Apply every migration to a fixture database and assert
   no row loss. The `DROP TABLE` cascade bug found during the 1.0.0 cleanup would
   have wiped every trade on launch and was caught only by manual row counting.
2. **`mt-sync` upsert allowlist.** Assert that a sync pass never modifies
   `notes`, `grade`, tags, rule breaks or reviews.
3. **Importer parsers.** `metatrader.ts` and `importers.ts` are ~1,000 lines of
   format guessing across six broker exports, all exercised by hand today.
4. **`mt-normalize`.** Broker clock offset and symbol derivation — both silently
   corrupt statistics when wrong.

Vitest fits the stack. Then a GitHub Actions workflow running
`lint` + `check-i18n` + `tsc` + tests.

### Code signing

The installer is unsigned, so every user meets a SmartScreen warning and has to
click through it. This is the single biggest credibility cost at install time.
Needs a paid certificate (an OV cert plus reputation build-up, or an EV cert for
immediate trust).

### Auto-update

No `publish` configuration and no `electron-updater`, so every upgrade is a
manual re-download. Worth doing after signing — an unsigned auto-updater trains
users to accept unsigned binaries.

### Backup

The database is one SQLite file with no in-app export. A one-click backup (and
restore) of `tradejournal.db` is cheap and removes the "I reinstalled Windows"
failure mode. Copying the file is the documented workaround today.

---

## 3. Product

### Live positions

Open positions are visible only in MetaTrader. The terminal exposes them
(`get_trading_open_positions`) and a `fetchOpenPositions` helper existed before
being removed as dead code — nothing consumed it. A read-only "what's open right
now, and what is it risking" panel on Overview would close the loop between the
Risk screen's planned size and reality.

### Multi-account

The schema models `TradingAccount` properly and sync links one per terminal
login, but the UI has no account switcher — analytics and journal pool
everything. Prop-firm traders run several accounts at once and need per-account
equity, drawdown and rule tracking.

### Prop-firm rule tracking

`UserSettings` already stores `maxDailyLoss`, `maxOpenRisk`, `maxTrades` and
`minR`. Nothing enforces or visualises them against live P&L. Daily loss limit,
max drawdown and profit target with a clear "you are 40% through today's
allowance" readout.

### Analytics depth

Present: equity curve, drawdown, per-symbol and per-session breakdown. Missing
and asked for by most journals: day/hour edge heatmap, streak analysis,
calendar P&L, and MAE/MFE distributions now that the companion EA records them.

### Broader instrument support

`lib/forex.ts` handles pip and contract maths for forex and common CFDs.
Crypto and index futures fall back to defaults that are approximately right and
occasionally wrong.

---

## 4. Housekeeping

- **Locale depth.** `check-i18n` guarantees every UI string exists in all eight
  locales, but Spanish, French, German, Turkish and Portuguese have only "core"
  coverage against the fuller Persian/Arabic dictionaries. Native review would
  help.
- **`src/lib/i18n.ts` is 5,300 lines.** One file holding eight dictionaries.
  Splitting per locale under `src/lib/i18n/` would make diffs readable;
  `check-i18n.mjs` parses the current single-file shape and would need updating
  with it.
- **macOS and Linux builds.** `npm run dist` is `--win` only. The stack is
  portable; the MetaTrader terminal, in practice, is not — so this only matters
  if non-MT5 sources become first-class.
