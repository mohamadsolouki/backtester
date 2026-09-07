"use strict";

const { app, BrowserWindow, shell, dialog } = require("electron");
const { fork } = require("node:child_process");
const { mkdirSync, existsSync, appendFileSync } = require("node:fs");
const { join } = require("node:path");
const net = require("node:net");
const http = require("node:http");

const { runMigrations } = require("./migrate");

const isDev = !app.isPackaged;

/**
 * A packaged Windows app has no console, so anything that goes wrong at boot
 * is invisible without this. The log lives next to the user's data so it can
 * be attached to a support request.
 */
let logFile = null;

function log(...parts) {
  const line = `[${new Date().toISOString()}] ${parts.join(" ")}`;
  if (isDev) console.log(line);
  if (!logFile) return;
  try {
    appendFileSync(logFile, `${line}
`);
  } catch {
    // logging must never be the reason the app fails to start
  }
}

function initLogging(dataDir) {
  const dir = join(dataDir, "logs");
  mkdirSync(dir, { recursive: true });
  logFile = join(dir, "main.log");
  log("---- Trade Journal starting ----");
  log("packaged:", String(app.isPackaged), "electron:", process.versions.electron);
  log("dataDir:", dataDir);
  log("resourcesPath:", process.resourcesPath || "(none)");
}

let serverProcess = null;
let mainWindow = null;
let syncTimer = null;

// The app owns the schedule; the server owns the database. Polling the local
// route keeps both concerns where they belong, and a failed pass never takes
// the window down with it.
const SYNC_INTERVAL_MS = 60_000;

function startSyncLoop(port) {
  const runOnce = () => {
    const req = http.request(
      {
        host: "127.0.0.1",
        port,
        path: "/api/sync/mt",
        method: "POST",
        timeout: 120_000,
      },
      (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          body += chunk;
        });
        res.on("end", () => {
          try {
            const result = JSON.parse(body);
            if (result.skipped) return;
            if (result.ok) {
              if (result.imported || result.updated) {
                log(
                  "sync:",
                  `${result.imported} new,`,
                  `${result.updated} updated`,
                  result.accountName ? `(${result.accountName})` : "",
                );
              }
            } else if (result.error && result.error !== "Sync is turned off.") {
              log("sync failed:", result.error);
            }
          } catch {
            log("sync: unreadable response");
          }
        });
      },
    );
    req.on("error", (error) => log("sync request failed:", error.message));
    req.on("timeout", () => req.destroy());
    req.end();
  };

  // A first pass right away so a freshly opened app is current, then steady.
  runOnce();
  syncTimer = setInterval(runOnce, SYNC_INTERVAL_MS);
}

/** Resource paths differ between `npm run dev` and the packaged asar. */
function resolvePaths() {
  const root = isDev
    ? join(__dirname, "..")
    : process.resourcesPath;

  return {
    server: isDev
      ? join(root, ".next", "standalone", "server.js")
      : join(root, "standalone", "server.js"),
    migrations: isDev
      ? join(root, "prisma", "migrations")
      : join(root, "migrations"),
  };
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

function waitForServer(port, timeoutMs = 45000) {
  const deadline = Date.now() + timeoutMs;

  return new Promise((resolve, reject) => {
    const attempt = () => {
      const req = http.get(
        { host: "127.0.0.1", port, path: "/", timeout: 2000 },
        (res) => {
          res.resume();
          resolve();
        },
      );
      req.on("error", retry);
      req.on("timeout", () => {
        req.destroy();
        retry();
      });
    };

    const retry = () => {
      if (Date.now() > deadline) {
        reject(new Error("The app server did not start in time."));
        return;
      }
      setTimeout(attempt, 250);
    };

    attempt();
  });
}

async function startServer(dataDir) {
  const paths = resolvePaths();
  log("server bundle:", paths.server, existsSync(paths.server) ? "(found)" : "(MISSING)");
  if (!existsSync(paths.server)) {
    throw new Error(
      `Server bundle missing at ${paths.server}. Run "npm run build" first.`,
    );
  }

  const port = await freePort();

  serverProcess = fork(paths.server, [], {
    // fork() from Electron runs the child as plain Node (ELECTRON_RUN_AS_NODE),
    // so native modules must be built against Electron's ABI - electron-builder
    // handles that rebuild at package time.
    env: {
      ...process.env,
      NODE_ENV: "production",
      PORT: String(port),
      HOSTNAME: "127.0.0.1",
      TRADEJOURNAL_DATA_DIR: dataDir,
    },
    stdio: ["ignore", "pipe", "pipe", "ipc"],
  });

  serverProcess.stdout?.on("data", (d) => log("[server]", String(d).trimEnd()));
  serverProcess.stderr?.on("data", (d) => log("[server:err]", String(d).trimEnd()));
  serverProcess.on("exit", (code) => {
    log("server process exited with code", String(code));
    serverProcess = null;
    if (code !== 0 && !app.isQuiting) {
      dialog.showErrorBox(
        "Trade Journal stopped",
        `The app server exited unexpectedly (code ${code}). Restart Trade Journal to continue.`,
      );
      app.quit();
    }
  });

  log("waiting for server on port", String(port));
  await waitForServer(port);
  log("server ready on port", String(port));
  return port;
}

function createWindow(port) {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    show: false,
    backgroundColor: "#f3f1ea",
    title: "Trade Journal",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.once("ready-to-show", () => mainWindow.show());
  mainWindow.loadURL(`http://127.0.0.1:${port}`);

  // Anything not served by the local app opens in the real browser.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

async function boot() {
  const dataDir = app.getPath("userData");

  try {
    const Database = require("better-sqlite3");
    const paths = resolvePaths();
    const applied = runMigrations(
      Database,
      join(dataDir, "tradejournal.db"),
      paths.migrations,
    );
    if (applied.length) {
      console.log(`Applied ${applied.length} migration(s):`, applied.join(", "));
    }
  } catch (error) {
    dialog.showErrorBox(
      "Database could not be prepared",
      `Trade Journal could not set up its database.\n\n${error.message}`,
    );
    app.quit();
    return;
  }

  try {
    const port = await startServer(dataDir);
    createWindow(port);
    startSyncLoop(port);
  } catch (error) {
    log("STARTUP FAILED:", error.stack || error.message);
    dialog.showErrorBox(
      "Trade Journal could not start",
      `${error.message}

Details: ${join(dataDir, "logs", "main.log")}`,
    );
    app.quit();
  }
}

process.on("uncaughtException", (error) => {
  log("UNCAUGHT:", error.stack || error.message);
  try {
    dialog.showErrorBox("Trade Journal crashed", error.message);
  } catch {}
  app.exit(1);
});

initLogging(app.getPath("userData"));

// One window, one server, one database file.
const gotLock = app.requestSingleInstanceLock();
log("single instance lock:", gotLock ? "acquired" : "DENIED - another instance owns it");

if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(boot);
}

app.on("window-all-closed", () => {
  app.quit();
});

app.on("before-quit", () => {
  app.isQuiting = true;
  if (syncTimer) clearInterval(syncTimer);
  serverProcess?.kill();
});
