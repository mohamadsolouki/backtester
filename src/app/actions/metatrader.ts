"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/current-user";
import { syncMetaTrader, fetchOpenPositions } from "@/lib/mt-sync";
import { MetaTraderMcp, McpError, type McpAccountInfo } from "@/lib/mt-mcp";
import { brokerOffsetMinutes } from "@/lib/mt-normalize";
import type { McpTimeInfo } from "@/lib/mt-mcp";

/** Connection settings plus the sync health the Settings screen shows. */
export async function getMetaTraderSettings() {
  const userId = await requireUser();
  const settings =
    (await prisma.userSettings.findUnique({ where: { userId } })) ??
    (await prisma.userSettings.create({ data: { userId } }));

  const accounts = await prisma.tradingAccount.findMany({
    where: { userId, mtLogin: { not: null } },
    select: {
      id: true,
      name: true,
      mtLogin: true,
      mtServer: true,
      brokerOffsetMin: true,
      lastSyncedAt: true,
      lastSyncError: true,
      syncCursor: true,
      _count: { select: { trades: true } },
    },
  });

  return {
    mtMcpUrl: settings.mtMcpUrl,
    // Never send the token back to the client; report only whether one is set.
    hasToken: Boolean(settings.mtMcpToken),
    mtSyncEnabled: settings.mtSyncEnabled,
    mtSyncIntervalSec: settings.mtSyncIntervalSec,
    mtBackfillDays: settings.mtBackfillDays,
    accounts: accounts.map((a) => ({
      ...a,
      lastSyncedAt: a.lastSyncedAt?.toISOString() ?? null,
      syncCursor: a.syncCursor?.toISOString() ?? null,
      tradeCount: a._count.trades,
    })),
  };
}

const settingsSchema = z.object({
  mtMcpUrl: z.string().url().optional(),
  // Empty string clears the token; undefined leaves it untouched.
  mtMcpToken: z.string().optional(),
  mtSyncEnabled: z.boolean().optional(),
  mtSyncIntervalSec: z.number().int().min(15).max(3600).optional(),
  mtBackfillDays: z.number().int().min(1).max(3650).optional(),
});

export async function updateMetaTraderSettings(
  input: z.input<typeof settingsSchema>,
) {
  const userId = await requireUser();
  const parsed = settingsSchema.parse(input);

  const data: Record<string, unknown> = { ...parsed };
  if (parsed.mtMcpToken !== undefined) {
    data.mtMcpToken = parsed.mtMcpToken.trim() || null;
  }

  await prisma.userSettings.upsert({
    where: { userId },
    update: data,
    create: { userId, ...data },
  });

  revalidatePath("/settings");
  return getMetaTraderSettings();
}

/**
 * Confirms the terminal is reachable before the user turns sync on, and
 * reports the measured broker offset so the clock difference is visible
 * rather than implied.
 */
export async function testMetaTraderConnection() {
  const userId = await requireUser();
  const settings = await prisma.userSettings.findUnique({ where: { userId } });
  if (!settings) return { ok: false as const, error: "No settings saved yet." };

  const client = new MetaTraderMcp(settings.mtMcpUrl, settings.mtMcpToken);
  try {
    const [account, time] = await Promise.all([
      client.call<McpAccountInfo>("get_trading_account_info"),
      client.call<McpTimeInfo>("get_time_information"),
    ]);
    const offset = brokerOffsetMinutes(time);
    return {
      ok: true as const,
      login: account.account?.login ?? null,
      server: account.account?.server ?? null,
      broker: account.account?.broker ?? null,
      accountType: account.account?.type ?? null,
      currency: account.account?.currency ?? null,
      terminalConnected: account.terminal?.server_connected ?? null,
      brokerOffsetMin: offset,
      brokerOffsetLabel: `UTC${offset >= 0 ? "+" : ""}${offset / 60}`,
    };
  } catch (error) {
    return {
      ok: false as const,
      error:
        error instanceof McpError
          ? error.message
          : "Could not reach the MetaTrader terminal.",
      detail: error instanceof McpError ? error.detail : undefined,
    };
  }
}

/**
 * Manual "Sync now". The interval keeps running either way, and this runs even
 * with automatic import switched off - the user asked for it directly.
 */
export async function syncMetaTraderNow() {
  const userId = await requireUser();
  const result = await syncMetaTrader(userId, { force: true });
  revalidatePath("/settings");
  revalidatePath("/journal");
  return result;
}

export async function getLivePositions() {
  const userId = await requireUser();
  return fetchOpenPositions(userId);
}

/** Symbol mappings awaiting confirmation, so a bad guess is visible. */
export async function getSymbolMaps() {
  const userId = await requireUser();
  const rows = await prisma.symbolMap.findMany({
    where: { account: { userId } },
    orderBy: [{ confirmed: "asc" }, { brokerSymbol: "asc" }],
    select: {
      id: true,
      brokerSymbol: true,
      ticker: true,
      confirmed: true,
    },
  });
  return rows;
}

export async function updateSymbolMap(id: string, ticker: string) {
  const userId = await requireUser();
  const normalized = ticker.trim().toUpperCase();
  if (!normalized) throw new Error("Ticker is required");

  const row = await prisma.symbolMap.findFirst({
    where: { id, account: { userId } },
    select: { id: true },
  });
  if (!row) throw new Error("Not found");

  await prisma.symbolMap.update({
    where: { id },
    data: { ticker: normalized, confirmed: true },
  });
  revalidatePath("/settings");
}

/** What the top bar needs to show a connection at a glance. */
export type MetaTraderStatus = {
  /** An account in this profile is linked to a terminal login. */
  linked: boolean;
  syncEnabled: boolean;
  accountName: string | null;
  login: number | null;
  server: string | null;
  tradeCount: number;
  lastSyncedAt: string | null;
  lastSyncError: string | null;
};

/**
 * Compact connection summary for the header.
 *
 * Deliberately separate from getMetaTraderSettings: this runs on every page
 * render, so it carries no settings-screen weight and nothing token-shaped.
 * The account shown is the one that synced most recently - with a single
 * terminal there is only ever one, and if a profile grew a second link the
 * live one is the interesting one.
 */
export async function getMetaTraderStatus(): Promise<MetaTraderStatus> {
  const userId = await requireUser();

  const [settings, account] = await Promise.all([
    prisma.userSettings.findUnique({
      where: { userId },
      select: { mtSyncEnabled: true },
    }),
    prisma.tradingAccount.findFirst({
      where: { userId, mtLogin: { not: null } },
      orderBy: [{ lastSyncedAt: "desc" }, { createdAt: "asc" }],
      select: {
        name: true,
        mtLogin: true,
        mtServer: true,
        lastSyncedAt: true,
        lastSyncError: true,
        _count: { select: { trades: true } },
      },
    }),
  ]);

  return {
    linked: Boolean(account),
    syncEnabled: settings?.mtSyncEnabled ?? false,
    accountName: account?.name ?? null,
    login: account?.mtLogin ?? null,
    server: account?.mtServer ?? null,
    tradeCount: account?._count.trades ?? 0,
    lastSyncedAt: account?.lastSyncedAt?.toISOString() ?? null,
    lastSyncError: account?.lastSyncError ?? null,
  };
}
