/**
 * Prepares .next/standalone for packaging.
 *
 * Three things Next's standalone output does not do for us:
 *  1. `public` and `.next/static` are left behind (the docs assume a CDN).
 *  2. better-sqlite3 resolves its native binding from `prebuilds/`. Those are
 *     N-API binaries, ABI-stable across Node and Electron, so no rebuild is
 *     needed - but the folder must actually be present in the traced output.
 */

import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const standalone = join(root, ".next", "standalone");

function fail(message) {
  console.error(`package-prep: ${message}`);
  process.exit(1);
}

if (!existsSync(standalone)) {
  fail('no .next/standalone - run "npm run build" first');
}

// 1. static assets the minimal server expects to serve itself
for (const [from, to] of [
  [join(root, "public"), join(standalone, "public")],
  [join(root, ".next", "static"), join(standalone, ".next", "static")],
]) {
  if (existsSync(from)) {
    mkdirSync(dirname(to), { recursive: true });
    cpSync(from, to, { recursive: true });
    console.log(`package-prep: copied ${from.replace(root, ".")}`);
  }
}

// 2. native binding for the current platform
const prebuild = `${process.platform}-${process.arch}.node`;
const source = join(root, "node_modules", "better-sqlite3", "prebuilds", prebuild);
const target = join(
  standalone,
  "node_modules",
  "better-sqlite3",
  "prebuilds",
  prebuild,
);

if (!existsSync(source)) {
  fail(`no better-sqlite3 prebuild for ${process.platform}-${process.arch}`);
}
mkdirSync(dirname(target), { recursive: true });
cpSync(source, target);
console.log(`package-prep: ensured better-sqlite3 prebuild ${prebuild}`);

// 3. build-time env files. `next build` copies .env into the standalone
// output; shipping it would hand every user whatever credentials the build
// machine happened to have.
for (const name of [".env", ".env.local", ".env.production"]) {
  const stray = join(standalone, name);
  if (existsSync(stray)) {
    rmSync(stray);
    console.log(`package-prep: removed ${name} from the bundle`);
  }
}

// 4. the server cannot start without its traced dependencies
if (!existsSync(join(standalone, "node_modules", "next"))) {
  fail(
    "standalone/node_modules/next is missing - once installed the server " +
      "would fail to resolve `next` and the app would exit on launch",
  );
}

console.log("package-prep: standalone bundle ready");
