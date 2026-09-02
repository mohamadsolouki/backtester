import { prisma } from "@/lib/prisma";
import {
  MetaTraderMcp,
  McpError,
  type McpAccountInfo,
  type McpDeal,
  type McpHistoryPosition,
  type McpTimeInfo,
} from "@/lib/mt-mcp";
import { readEaCosts, excursionToR } from "@/lib/mt-ea-costs";
import {
  brokerOffsetMinutes,
  deriveTicker,
  normalizePosition,
  rMultiple,
  utcToBrokerIso,
} from "@/lib/mt-normalize";

/**
 * Pulls closed positions out of the running MetaTrader 5 terminal.
 *
 * Design constraints that shape all of this:
 *
 *  - Only *closed* positions become journal rows. A position that never
 *    resolved is not a trade yet, and the live screen reads the terminal
 *    directly rather than persisting anything.
 *  - The upsert writes a fixed allowlist of broker-owned columns. Journal
 *    fields - notes, grade, reasons, tags, reviews - are never in the update
 *    clause, because this loop runs every minute over rows a human is editing.
 *  - Sync is cursor-driven and idempotent. Replays are free thanks to the
 *    unique (accountId, externalId) index, so a missed window or a crashed
 *    terminal costs nothing but a re-read.
 */

export type SyncResult = {
  ok: boolean;
  imported: number;
  updated: number;
  skipped: number;
  accountName?: string;
  brokerOffsetMin?: number;
  error?: string;
  detail?: string;
};

/** Positions closing while we read could straddle the window edge. */
const OVERLAP_MINUTES = 120;

/**
 * @param force Run even with automatic sync switched off. The toggle governs
 *   the background interval, not the user: pressing "Sync now" is an explicit
 *   request, and refusing it would leave no way to pull trades on demand.
 */
export async function syncMetaTrader(
  userId: string,
  { force = false }: { force?: boolean } = {},
): Promise<SyncResult> {
  const settings = await prisma.userSettings.findUnique({ where: { userId } });
  if (!settings) {
    return {
      ok: false,
      imported: 0,
      updated: 0,
      skipped: 0,
      error: "MetaTrader is not set up yet.",
    };
  }
  if (!settings.mtSyncEnabled && !force) {
    return {
      ok: false,
      imported: 0,
      updated: 0,
      skipped: 0,
      error: "Sync is turned off.",
    };
  }

  const client = new MetaTraderMcp(settings.mtMcpUrl, settings.mtMcpToken);

  try {
    const [account, time] = await Promise.all([
      client.call<McpAccountInfo>("get_trading_account_info"),
      client.call<McpTimeInfo>("get_time_information"),
    ]);

    const offsetMin = brokerOffsetMinutes(time);
    const { account: tradingAccount, created } = await resolveAccount(
      userId,
      account,
      offsetMin,
    );

    const now = new Date();
    const from = tradingAccount.syncCursor
      ? new Date(tradingAccount.syncCursor.getTime() - OVERLAP_MINUTES * 60000)
      : new Date(now.getTime() - settings.mtBackfillDays * 86400000);
    // The terminal's clock runs ahead of ours; pad the upper bound so a trade
    // closed "in the future" relative to us is not missed.
    const to = new Date(now.getTime() + 86400000);

    const { positions } = await client.call<{ positions: McpHistoryPosition[] }>(
      "get_trading_history_positions",
      {
        datetime_from: utcToBrokerIso(from, offsetMin),
        datetime_to: utcToBrokerIso(to, offsetMin),
      },
    );

    const entryDeals = await loadEntryDeals(client, from, to, offsetMin);
    const symbolMap = await loadSymbolMap(tradingAccount.id);
    // Optional enrichment from the companion EA; empty when it is not installed.
    const eaCosts = readEaCosts();

    let imported = 0;
    let updated = 0;
    let skipped = 0;
    let latestClose = tradingAccount.syncCursor ?? null;

    for (const position of positions ?? []) {
      // Open positions are not journal rows.
      if (!position.close_time) {
        skipped += 1;
        continue;
      }

      const normalized = normalizePosition(position, offsetMin);
      if (!normalized || !normalized.closedAt) {
        skipped += 1;
        continue;
      }

      const ticker = await resolveTicker(
        tradingAccount.id,
        normalized.brokerSymbol,
        symbolMap,
      );

      const deal = entryDeals.get(position.position_id);
      // The position's own stop is its *final* value; the opening deal carries
      // what was actually risked.
      const initialStop = deal?.stop_loss || normalized.stopPrice;

      // The MCP history tools expose no commission or swap at all, so without
      // the EA these stay 0 and pnl is the broker's gross figure.
      const ea = eaCosts.get(normalized.externalId);
      const commission = ea ? ea.commission : (deal?.commission ?? 0);
      const swap = ea ? ea.swap + ea.fee : (deal?.swap ?? 0);

      // MAE/MFE are only written when the EA actually watched the position.
      // Writing 0 for an untracked trade would claim it never moved against
      // the entry, and would overwrite anything measured by hand.
      const excursions =
        ea && ea.excursionTracked
          ? {
              mae: excursionToR(ea.adversePrice, normalized.entryPrice, initialStop),
              mfe: excursionToR(
                ea.favourablePrice,
                normalized.entryPrice,
                initialStop,
              ),
            }
          : null;

      // Broker-owned columns only. Adding a journal field here would let sync
      // overwrite the user's own work on the next pass.
      const brokerFields = {
        source: "MT_SYNC" as const,
        brokerSymbol: normalized.brokerSymbol,
        ticker,
        direction: normalized.direction,
        status: "CLOSED" as const,
        sessionName: normalized.sessionName,
        quantity: normalized.quantity,
        entryPrice: normalized.entryPrice,
        exitPrice: normalized.exitPrice,
        stopPrice: normalized.stopPrice,
        takeProfit: normalized.takeProfit,
        initialStop,
        closeReason: normalized.closeReason,
        commission,
        swap,
        fees: commission + swap,
        pnl: normalized.grossProfit + commission + swap,
        rMultiple: rMultiple(
          normalized.entryPrice,
          normalized.exitPrice,
          initialStop,
          normalized.direction,
        ),
        ...(excursions && excursions.mae !== null ? { mae: excursions.mae } : {}),
        ...(excursions && excursions.mfe !== null ? { mfe: excursions.mfe } : {}),
        openedAt: normalized.openedAt,
        closedAt: normalized.closedAt,
        openedAtRaw: normalized.openedAtRaw,
        closedAtRaw: normalized.closedAtRaw,
        brokerOffsetMin: normalized.brokerOffsetMin,
        syncedAt: new Date(),
      };

      const existing = await prisma.trade.findUnique({
        where: {
          accountId_externalId: {
            accountId: tradingAccount.id,
            externalId: normalized.externalId,
          },
        },
        select: { id: true },
      });

      await prisma.trade.upsert({
        where: {
          accountId_externalId: {
            accountId: tradingAccount.id,
            externalId: normalized.externalId,
          },
        },
        create: {
          userId,
          accountId: tradingAccount.id,
          externalId: normalized.externalId,
          ...brokerFields,
        },
        update: brokerFields,
      });

      if (existing) updated += 1;
      else imported += 1;

      if (!latestClose || normalized.closedAt > latestClose) {
        latestClose = normalized.closedAt;
      }
    }

    // A brand new account would otherwise show an equity curve that counts the
    // imported history twice: the broker's balance already includes it. Work
    // backwards from the balance to the balance before the first synced trade.
    let startingBalance: number | undefined;
    if (created && typeof account.account?.balance === "number") {
      const totals = await prisma.trade.aggregate({
        where: { accountId: tradingAccount.id },
        _sum: { pnl: true },
      });
      startingBalance =
        account.account.balance - Number(totals._sum.pnl ?? 0);
    }

    await prisma.tradingAccount.update({
      where: { id: tradingAccount.id },
      data: {
        brokerOffsetMin: offsetMin,
        syncCursor: latestClose,
        lastSyncedAt: new Date(),
        lastSyncError: null,
        ...(startingBalance !== undefined ? { startingBalance } : {}),
      },
    });

    return {
      ok: true,
      imported,
      updated,
      skipped,
      accountName: tradingAccount.name,
      brokerOffsetMin: offsetMin,
    };
  } catch (error) {
    const message =
      error instanceof McpError ? error.message : "MetaTrader sync failed.";
    const detail =
      error instanceof McpError
        ? error.detail
        : error instanceof Error
          ? error.message
          : String(error);

    await prisma.tradingAccount
      .updateMany({
        where: { userId, syncEnabled: true },
        data: { lastSyncError: message },
      })
      .catch(() => undefined);

    return {
      ok: false,
      imported: 0,
      updated: 0,
      skipped: 0,
      error: message,
      detail,
    };
  }
}

/**
 * Matches the terminal's account to a TradingAccount, creating one if needed.
 *
 * The login is the stable identity - a prop-firm trader will connect several
 * accounts on the same terminal over time, and matching on a display name
 * would merge two of them the first time a label repeats.
 */
async function resolveAccount(
  userId: string,
  info: McpAccountInfo,
  offsetMin: number,
) {
  const details = info.account ?? {};
  const login = details.login ?? null;
  const server = details.server ?? null;

  if (login !== null) {
    const byLogin = await prisma.tradingAccount.findFirst({
      where: { userId, mtLogin: login },
    });
    if (byLogin) return { account: byLogin, created: false };
  }

  // The `name` field is the account holder's personal name, not a label for
  // the account, so it makes a poor title in a list of accounts.
  const label = [server, login].filter(Boolean).join(" ").trim();
  const name = label || details.broker?.trim() || "MetaTrader 5";

  const existingByName = await prisma.tradingAccount.findFirst({
    where: { userId, name },
  });
  if (existingByName) {
    const account = await prisma.tradingAccount.update({
      where: { id: existingByName.id },
      data: {
        mtLogin: login ?? existingByName.mtLogin,
        mtServer: server ?? existingByName.mtServer,
        brokerOffsetMin: offsetMin,
        syncEnabled: true,
      },
    });
    return { account, created: false };
  }

  const account = await prisma.tradingAccount.create({
    data: {
      userId,
      name,
      platform: "MT5",
      currency: details.currency ?? "USD",
      startingBalance: details.balance ?? 0,
      mtLogin: login,
      mtServer: server,
      brokerOffsetMin: offsetMin,
      syncEnabled: true,
    },
  });
  return { account, created: true };
}

/** Opening deals, indexed by position, for entry stops and costs. */
async function loadEntryDeals(
  client: MetaTraderMcp,
  from: Date,
  to: Date,
  offsetMin: number,
): Promise<Map<number, McpDeal>> {
  const index = new Map<number, McpDeal>();
  try {
    const { deals } = await client.call<{ deals: McpDeal[] }>(
      "get_trading_history_orders",
      {
        datetime_from: utcToBrokerIso(from, offsetMin),
        datetime_to: utcToBrokerIso(to, offsetMin),
        include_orders: false,
        include_deals: true,
      },
    );
    for (const deal of deals ?? []) {
      if (deal.entry === "in" && !index.has(deal.position_id)) {
        index.set(deal.position_id, deal);
      }
    }
  } catch {
    // Entry stops and costs are an enrichment: losing them degrades R to 0
    // rather than failing the whole sync.
  }
  return index;
}

async function loadSymbolMap(accountId: string): Promise<Map<string, string>> {
  const rows = await prisma.symbolMap.findMany({ where: { accountId } });
  return new Map(rows.map((r) => [r.brokerSymbol, r.ticker]));
}

/**
 * Unmapped symbols get a derived mapping recorded as unconfirmed, so the user
 * can review it in Settings instead of discovering a silent mis-merge later.
 */
async function resolveTicker(
  accountId: string,
  brokerSymbol: string,
  cache: Map<string, string>,
): Promise<string> {
  const known = cache.get(brokerSymbol);
  if (known) return known;

  const derived = deriveTicker(brokerSymbol);
  cache.set(brokerSymbol, derived);

  await prisma.symbolMap
    .create({ data: { accountId, brokerSymbol, ticker: derived } })
    .catch(() => undefined);

  return derived;
}

/** Live positions for the read-only screen. Nothing here is persisted. */
export async function fetchOpenPositions(userId: string) {
  const settings = await prisma.userSettings.findUnique({ where: { userId } });
  if (!settings?.mtMcpUrl) {
    return { ok: false as const, positions: [], error: "Not configured." };
  }

  const client = new MetaTraderMcp(settings.mtMcpUrl, settings.mtMcpToken);
  try {
    const data = await client.call<{ positions: unknown[] }>(
      "get_trading_open_positions",
      { include_orders: false },
    );
    return { ok: true as const, positions: data.positions ?? [] };
  } catch (error) {
    return {
      ok: false as const,
      positions: [],
      error:
        error instanceof McpError
          ? error.message
          : "Could not reach the terminal.",
    };
  }
}
