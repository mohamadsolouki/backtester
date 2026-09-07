import { mkdirSync } from "node:fs";
import { join } from "node:path";

/**
 * Where the desktop app keeps user data.
 *
 * Electron passes TRADEJOURNAL_DATA_DIR when it spawns the server. Outside Electron
 * (dev, tests) we fall back to a folder in the repo. It must never live inside
 * the install directory: the updater replaces that wholesale.
 */
export function dataDir(): string {
  const explicit = process.env.TRADEJOURNAL_DATA_DIR;
  if (explicit) return explicit;

  if (process.platform === "win32" && process.env.APPDATA) {
    return join(process.env.APPDATA, "Trade Journal");
  }
  return join(process.cwd(), ".data");
}

export function databaseFile(): string {
  const dir = dataDir();
  mkdirSync(dir, { recursive: true });
  return join(dir, "tradejournal.db");
}

/** `file:` URL form that Prisma and better-sqlite3 both accept. */
export function databaseUrl(): string {
  return `file:${databaseFile()}`;
}
