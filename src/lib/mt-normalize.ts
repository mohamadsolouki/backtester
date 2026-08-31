import type { SessionName, TradeDirection } from "@prisma/client";
import type { McpHistoryPosition, McpTimeInfo } from "@/lib/mt-mcp";

/**
 * Turning MetaTrader's view of a position into a journal row.
 *
 * Two things make this less mechanical than it looks:
 *
 *  - Every timestamp the terminal reports is *broker server time*, and the
 *    terminal's own labelling of it cannot be trusted (get_time_information
 *    returns server time with a "Z" suffix it does not mean, and a local UTC
 *    offset that is simply wrong). The offset therefore has to be measured,
 *    not read.
 *  - The SL/TP on a closed position are the values it *finished* with. If the
 *    stop was trailed, they are not what was risked at entry, so R has to come
 *    from the opening deal's stop instead.
 */

const BROKER_TIME = /^(\d{4})\.(\d{2})\.(\d{2})\s+(\d{2}):(\d{2}):(\d{2})$/;

/** Parses "2026.08.31 16:19:48" as wall-clock parts, with no timezone applied. */
export function parseBrokerWallClock(raw: string): number[] | null {
  const m = raw.trim().match(BROKER_TIME);
  if (!m) return null;
  return m.slice(1).map(Number);
}

/**
 * Measures how far ahead of UTC the broker's clock runs.
 *
 * Both fields are read as naive wall-clock values and differenced, because the
 * terminal's timezone annotations are unreliable. Rounded to a quarter hour:
 * real broker offsets are whole or half hours, and the two readings are taken
 * moments apart.
 */
export function brokerOffsetMinutes(info: McpTimeInfo): number {
  const utc = Date.parse(info.utc_time.replace(/Z$/, "") + "Z");
  const server = Date.parse(
    info.trade_server_last_known_time.replace(/Z$/, "") + "Z",
  );
  if (Number.isNaN(utc) || Number.isNaN(server)) return 0;
  const raw = (server - utc) / 60000;
  return Math.round(raw / 15) * 15;
}

/** Converts a broker wall-clock string to the true UTC instant. */
export function brokerTimeToUtc(raw: string, offsetMinutes: number): Date | null {
  const parts = parseBrokerWallClock(raw);
  if (!parts) return null;
  const [y, mo, d, h, mi, s] = parts;
  return new Date(Date.UTC(y, mo - 1, d, h, mi, s) - offsetMinutes * 60000);
}

/**
 * Session buckets describe market activity, which is fixed in UTC - so they
 * are derived from the true instant, never from the broker's wall clock.
 */
export function sessionFromUtc(date: Date): SessionName {
  const hour = date.getUTCHours();
  if (hour < 7) return "PRE_MARKET";
  if (hour < 10) return "OPEN";
  if (hour < 14) return "MIDDAY";
  if (hour < 17) return "CLOSE";
  return "POST_MARKET";
}

/**
 * Strips broker decoration to a comparable ticker.
 *
 * Observed live: "XAUUSD@" (suffix) and "US30.U26" (contract month, which must
 * roll up so a year of statistics is not split across quarterly contracts).
 * Deliberately conservative - anything it cannot reduce is kept as-is and
 * flagged for confirmation rather than guessed at, because silently merging
 * two instruments corrupts statistics in a way that is hard to notice.
 */
export function deriveTicker(brokerSymbol: string): string {
  const cut = brokerSymbol.match(/^[A-Za-z0-9]+/)?.[0] ?? brokerSymbol;
  return cut.replace(/[a-z]+$/, "").toUpperCase() || brokerSymbol.toUpperCase();
}

/**
 * Formats a UTC instant as broker wall-clock ISO, which is what the history
 * tools expect for their datetime_from/datetime_to arguments - they speak the
 * same server time they report back.
 */
export function utcToBrokerIso(date: Date, offsetMinutes: number): string {
  return new Date(date.getTime() + offsetMinutes * 60000)
    .toISOString()
    .replace(/\.\d{3}Z$/, "");
}

export type NormalizedPosition = {
  externalId: string;
  brokerSymbol: string;
  ticker: string;
  direction: TradeDirection;
  quantity: number;
  entryPrice: number;
  exitPrice: number | null;
  stopPrice: number | null;
  takeProfit: number | null;
  closeReason: string | null;
  openedAt: Date;
  closedAt: Date | null;
  openedAtRaw: string;
  closedAtRaw: string | null;
  brokerOffsetMin: number;
  sessionName: SessionName;
  grossProfit: number;
};

export function normalizePosition(
  position: McpHistoryPosition,
  offsetMinutes: number,
): NormalizedPosition | null {
  const openedAt = brokerTimeToUtc(position.open_time, offsetMinutes);
  if (!openedAt) return null;

  const closedAt = position.close_time
    ? brokerTimeToUtc(position.close_time, offsetMinutes)
    : null;

  return {
    externalId: String(position.position_id),
    brokerSymbol: position.symbol,
    ticker: deriveTicker(position.symbol),
    direction: position.type === "sell" ? "SHORT" : "LONG",
    quantity: position.open_volume,
    entryPrice: position.open_price,
    exitPrice: position.close_price ?? null,
    stopPrice: position.stop_loss || null,
    takeProfit: position.take_profit || null,
    closeReason: position.close_reason ?? null,
    openedAt,
    closedAt,
    openedAtRaw: position.open_time,
    closedAtRaw: position.close_time ?? null,
    brokerOffsetMin: offsetMinutes,
    sessionName: sessionFromUtc(openedAt),
    grossProfit: position.profit,
  };
}

/**
 * R is measured against the stop that was actually in force at entry. Without
 * one there is no risk denominator, and reporting 0 is more honest than
 * inventing a number from the trailed stop.
 */
export function rMultiple(
  entryPrice: number,
  exitPrice: number | null,
  initialStop: number | null,
  direction: TradeDirection,
): number {
  if (exitPrice === null || initialStop === null) return 0;
  const risk = Math.abs(entryPrice - initialStop);
  if (risk === 0) return 0;
  const sign = direction === "LONG" ? 1 : -1;
  return Math.round((((exitPrice - entryPrice) * sign) / risk) * 100) / 100;
}
