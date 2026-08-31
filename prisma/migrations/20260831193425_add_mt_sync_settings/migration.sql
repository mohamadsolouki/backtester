-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_UserSettings" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "riskPerTrade" DECIMAL NOT NULL DEFAULT 0.75,
    "maxDailyLoss" DECIMAL NOT NULL DEFAULT 1500,
    "maxOpenRisk" DECIMAL NOT NULL DEFAULT 1.5,
    "maxTrades" INTEGER NOT NULL DEFAULT 4,
    "minR" DECIMAL NOT NULL DEFAULT 1.5,
    "theme" TEXT NOT NULL DEFAULT 'light',
    "onboardingSeen" BOOLEAN NOT NULL DEFAULT false,
    "webhookToken" TEXT,
    "mtMcpUrl" TEXT NOT NULL DEFAULT 'http://127.0.0.1:22346/mcp',
    "mtMcpToken" TEXT,
    "mtSyncEnabled" BOOLEAN NOT NULL DEFAULT false,
    "mtSyncIntervalSec" INTEGER NOT NULL DEFAULT 60,
    "mtBackfillDays" INTEGER NOT NULL DEFAULT 365,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "UserSettings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_UserSettings" ("createdAt", "id", "maxDailyLoss", "maxOpenRisk", "maxTrades", "minR", "onboardingSeen", "riskPerTrade", "theme", "updatedAt", "userId", "webhookToken") SELECT "createdAt", "id", "maxDailyLoss", "maxOpenRisk", "maxTrades", "minR", "onboardingSeen", "riskPerTrade", "theme", "updatedAt", "userId", "webhookToken" FROM "UserSettings";
DROP TABLE "UserSettings";
ALTER TABLE "new_UserSettings" RENAME TO "UserSettings";
CREATE UNIQUE INDEX "UserSettings_userId_key" ON "UserSettings"("userId");
CREATE UNIQUE INDEX "UserSettings_webhookToken_key" ON "UserSettings"("webhookToken");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
