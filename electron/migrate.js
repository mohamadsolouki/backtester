"use strict";

const { readdirSync, readFileSync, existsSync } = require("node:fs");
const { join } = require("node:path");

/**
 * Applies Prisma-generated migration SQL without shipping the Prisma CLI.
 *
 * The packaged app has no `prisma migrate deploy` available, so we replay the
 * same migration.sql files the CLI produced and track them in our own table.
 * Prisma Client does not inspect migration state at runtime, so this is
 * equivalent for our purposes and keeps ~80MB of CLI out of the installer.
 */
function runMigrations(Database, dbFile, migrationsDir) {
  if (!existsSync(migrationsDir)) {
    throw new Error(`Migrations folder missing at ${migrationsDir}`);
  }

  const db = new Database(dbFile);
  try {
    db.pragma("journal_mode = WAL");
    db.pragma("foreign_keys = ON");
    db.exec(
      `CREATE TABLE IF NOT EXISTS _tradeos_migrations (
         name       TEXT PRIMARY KEY,
         applied_at TEXT NOT NULL
       )`,
    );

    const applied = new Set(
      db.prepare("SELECT name FROM _tradeos_migrations").all().map((r) => r.name),
    );

    const pending = readdirSync(migrationsDir, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort()
      .filter((name) => !applied.has(name));

    const record = db.prepare(
      "INSERT INTO _tradeos_migrations (name, applied_at) VALUES (?, ?)",
    );

    for (const name of pending) {
      const sqlPath = join(migrationsDir, name, "migration.sql");
      if (!existsSync(sqlPath)) continue;

      // Each migration is one transaction: a half-applied schema on a user's
      // machine is unrecoverable without a support channel.
      const apply = db.transaction(() => {
        db.exec(readFileSync(sqlPath, "utf8"));
        record.run(name, new Date().toISOString());
      });
      apply();
    }

    return pending;
  } finally {
    db.close();
  }
}

module.exports = { runMigrations };
