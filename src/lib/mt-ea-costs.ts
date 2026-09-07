import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Reads what the TradeJournalRecorder Expert Advisor recorded.
 *
 * Two facts about a trade exist only inside the running terminal and cannot be
 * recovered from closed history afterwards:
 *
 *  - exact costs: commission, swap and fee live on deals, and the MCP history
 *    tools do not expose any of them, so a synced trade otherwise carries the
 *    broker's gross profit;
 *  - MAE / MFE: maximum excursion only exists while a position is open.
 *
 * The EA appends one JSON object per closed position to a file in the
 * terminal's common folder. A file rather than an HTTP call, because the app
 * binds to a random port each launch and MQL5's WebRequest would additionally
 * need its URL whitelisted by hand on every machine.
 *
 * This is strictly an enrichment. If the EA was never installed the file does
 * not exist, the map is empty, and sync proceeds on gross figures.
 */

export type EaCostRecord = {
  positionId: string;
  commission: number;
  swap: number;
  fee: number;
  adversePrice: number;
  favourablePrice: number;
  excursionTracked: boolean;
};

/** Default location of the terminal's shared Files folder on Windows. */
export function defaultCostsFile(): string {
  const override = process.env.TRADEJOURNAL_EA_COSTS_FILE;
  if (override) return override;

  const appData = process.env.APPDATA;
  if (!appData) return "";

  return join(
    appData,
    "MetaQuotes",
    "Terminal",
    "Common",
    "Files",
    "TradeJournal",
    "costs.jsonl",
  );
}

/**
 * Indexes the file by position id. The EA appends, so a position that somehow
 * appears twice keeps its most recent record.
 */
export function readEaCosts(file = defaultCostsFile()): Map<string, EaCostRecord> {
  const index = new Map<string, EaCostRecord>();
  if (!file || !existsSync(file)) return index;

  let raw: string;
  try {
    raw = readFileSync(file, "utf8");
  } catch {
    return index;
  }

  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      const positionId = parsed.positionId;
      if (positionId === undefined || positionId === null) continue;

      index.set(String(positionId), {
        positionId: String(positionId),
        commission: Number(parsed.commission ?? 0),
        swap: Number(parsed.swap ?? 0),
        fee: Number(parsed.fee ?? 0),
        adversePrice: Number(parsed.adversePrice ?? 0),
        favourablePrice: Number(parsed.favourablePrice ?? 0),
        excursionTracked: parsed.excursionTracked === true,
      });
    } catch {
      // A torn final line is expected if the terminal is mid-write; skip it
      // rather than discarding every record in the file.
      continue;
    }
  }

  return index;
}

/**
 * Converts a price excursion into R against the risk actually taken.
 *
 * Returns null when there is no stop to measure against - reporting 0 would
 * read as "never went against me", which is a different claim from "unknown".
 */
export function excursionToR(
  priceDistance: number,
  entryPrice: number,
  initialStop: number | null,
): number | null {
  if (initialStop === null) return null;
  const risk = Math.abs(entryPrice - initialStop);
  if (risk === 0) return null;
  return Math.round((priceDistance / risk) * 100) / 100;
}
