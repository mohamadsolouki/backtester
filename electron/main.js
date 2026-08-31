"use strict";

const { app, BrowserWindow, shell, dialog } = require("electron");
const { fork } = require("node:child_process");
const { randomBytes } = require("node:crypto");
const { mkdirSync, existsSync, readFileSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const net = require("node:net");
const http = require("node:http");

const { runMigrations } = require("./migrate");

const isDev = !app.isPackaged;

let serverProcess = null;
let mainWindow = null;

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

/**
 * NextAuth needs a stable secret. Generating one per launch would invalidate
 * the session cookie on every restart, so it is persisted alongside the data.
 */
function authSecret(dataDir) {
  const file = join(dataDir, "auth.secret");
  if (existsSync(file)) return readFileSync(file, "utf8").trim();
  const secret = randomBytes(32).toString("hex");
  writeFileSync(file, secret, { mode: 0o600 });
  return secret;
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
      TRADEOS_DATA_DIR: dataDir,
      NEXTAUTH_URL: `http://127.0.0.1:${port}`,
      NEXTAUTH_SECRET: authSecret(dataDir),
    },
    stdio: ["ignore", "pipe", "pipe", "ipc"],
  });

  serverProcess.stdout?.on("data", (d) => process.stdout.write(`[server] ${d}`));
  serverProcess.stderr?.on("data", (d) => process.stderr.write(`[server] ${d}`));
  serverProcess.on("exit", (code) => {
    serverProcess = null;
    if (code !== 0 && !app.isQuiting) {
      dialog.showErrorBox(
        "Trade OS stopped",
        `The app server exited unexpectedly (code ${code}). Restart Trade OS to continue.`,
      );
      app.quit();
    }
  });

  await waitForServer(port);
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
    title: "Trade OS",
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
  mkdirSync(dataDir, { recursive: true });

  try {
    const Database = require("better-sqlite3");
    const paths = resolvePaths();
    const applied = runMigrations(
      Database,
      join(dataDir, "tradeos.db"),
      paths.migrations,
    );
    if (applied.length) {
      console.log(`Applied ${applied.length} migration(s):`, applied.join(", "));
    }
  } catch (error) {
    dialog.showErrorBox(
      "Database could not be prepared",
      `Trade OS could not set up its database.\n\n${error.message}`,
    );
    app.quit();
    return;
  }

  try {
    const port = await startServer(dataDir);
    createWindow(port);
  } catch (error) {
    dialog.showErrorBox("Trade OS could not start", error.message);
    app.quit();
  }
}

// One window, one server, one database file.
if (!app.requestSingleInstanceLock()) {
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
  serverProcess?.kill();
});
