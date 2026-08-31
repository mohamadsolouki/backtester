import { PrismaClient } from "@prisma/client";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { databaseFile } from "@/lib/data-dir";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

// Single-user desktop app: one process, one local database file, no pool to
// size. WAL keeps the sync worker's writes from blocking page reads.
const adapter = new PrismaBetterSqlite3({
  url: `file:${databaseFile()}`,
});

export const prisma = globalForPrisma.prisma ?? new PrismaClient({ adapter });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
