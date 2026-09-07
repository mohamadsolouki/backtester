"use strict";

/**
 * Crash-first entry point.
 *
 * A packaged Windows app has no console and no stderr anyone will ever see, so
 * a failure while the main module is still loading - a missing dependency, a
 * bad path, a native module that will not bind - is completely silent: the
 * process exits and the user sees a window that never appears.
 *
 * This file therefore does the minimum possible work before it can write to
 * disk, then loads the real main process inside a try/catch. It must stay
 * dependency-free and boring; anything clever here is invisible when it fails.
 */

const { appendFileSync, mkdirSync } = require("node:fs");
const { join } = require("node:path");
const os = require("node:os");

function bootLogPath() {
  const base = process.env.APPDATA || os.tmpdir();
  const dir = join(base, "Trade Journal", "logs");
  mkdirSync(dir, { recursive: true });
  return join(dir, "boot.log");
}

function record(message) {
  try {
    appendFileSync(
      bootLogPath(),
      `[${new Date().toISOString()}] ${message}${os.EOL}`,
    );
  } catch {
    // Logging must never be the reason the app fails to start.
  }
}

record(
  `main entered - electron ${process.versions.electron} node ${process.versions.node} resources ${process.resourcesPath || "(none)"}`,
);

try {
  require("./app-main.js");
  record("app-main loaded");
} catch (error) {
  record(`FATAL while loading app-main: ${(error && error.stack) || error}`);
  // Rethrow so Electron still surfaces its own dialog; the log is for us.
  throw error;
}
