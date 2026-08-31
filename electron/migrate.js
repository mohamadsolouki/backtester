"use strict";

const { createHash, randomUUID } = require("node:crypto");
const { readdirSync, readFileSync, existsSync } = require("node:fs");
const { join } = require("node:path");

/**
 * Applies Prisma-generated migration SQL without shipping the Prisma CLI.
 *
 * The packaged app has no `prisma migrate deploy` available (the CLI plus its
 * schema engine would add ~80MB to the installer), so we replay the same
 * migration.sql files the CLI produced.
 *
 * Crucially this records them in Prisma's own `_prisma_migrations` table using
 * the same row shape and checksum the CLI writes. A second bookkeeping table
 * would fork the ledger: the CLI would see an unknown table as schema drift
 * and demand a database reset on the next `prisma migrate dev`.
 */

function checksum(sql) {
  return createHash("sha256").update(sql, "utf8").digest("hex");
}

function ensureLedger(db) {
  db.exec(
    `CREATE TABLE IF NOT EXISTS _prisma_migrations (
       id                  TEXT PRIMARY KEY NOT NULL,
       checksum            TEXT NOT NULL,
       finished_at         DATETIME,
       migration_name      TEXT NOT NULL,
       logs                TEXT,
       rolled_back_at      DATETIME,
       started_at          DATETIME NOT NULL DEFAULT current_timestamp,
       applied_steps_count INTEGER UNSIGNED NOT NULL DEFAULT 0
     )`,
  );
}

function runMigrations(Database, dbFile, migrationsDir) {
  if (!existsSync(migrationsDir)) {
    throw new Error(`Migrations folder missing at ${migrationsDir}`);
  }

  const db = new Database(dbFile);
  try {
    db.pragma("journal_mode = WAL");
    db.pragma("foreign_keys = ON");
    ensureLedger(db);

    const applied = new Set(
      db
        .prepare(
          "SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL",
        )
        .all()
        .map((r) => r.migration_name),
    );

    const pending = readdirSync(migrationsDir, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort()
      .filter((name) => !applied.has(name));

    const record = db.prepare(
      `INSERT INTO _prisma_migrations
         (id, checksum, finished_at, migration_name, logs, rolled_back_at,
          started_at, applied_steps_count)
       VALUES (?, ?, ?, ?, NULL, NULL, ?, 1)`,
    );

    const done = [];
    for (const name of pending) {
      const sqlPath = join(migrationsDir, name, "migration.sql");
      if (!existsSync(sqlPath)) continue;

      const sql = readFileSync(sqlPath, "utf8");
      const startedAt = new Date().toISOString();

      // One transaction per migration: a half-applied schema on a user's
      // machine is unrecoverable without a support channel.
      const apply = db.transaction(() => {
        db.exec(sql);
        record.run(
          randomUUID(),
          checksum(sql),
          new Date().toISOString(),
          name,
          startedAt,
        );
      });
      apply();
      done.push(name);
    }

    return done;
  } finally {
    db.close();
  }
}

module.exports = { runMigrations };
