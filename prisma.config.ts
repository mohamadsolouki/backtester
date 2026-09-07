import { defineConfig } from "prisma/config";
import { join } from "node:path";

// The CLI (migrate/studio) needs a concrete file path. Runtime queries go
// through the driver adapter in src/lib/prisma.ts, which resolves the same
// location via lib/data-dir.ts.
function cliDatabaseUrl() {
  if (process.env.TRADEJOURNAL_DATA_DIR) {
    return `file:${join(process.env.TRADEJOURNAL_DATA_DIR, "tradejournal.db")}`;
  }
  if (process.platform === "win32" && process.env.APPDATA) {
    return `file:${join(process.env.APPDATA, "Trade Journal", "tradejournal.db")}`;
  }
  return `file:${join(process.cwd(), ".data", "tradejournal.db")}`;
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: cliDatabaseUrl(),
  },
});
