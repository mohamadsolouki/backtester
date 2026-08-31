"use strict";

const { cpSync, existsSync, rmSync } = require("node:fs");
const { basename, join } = require("node:path");

/**
 * Copies the Next standalone server into the packaged app.
 *
 * This cannot go through `extraResources`. electron-builder special-cases any
 * directory named `node_modules` and refuses to copy one as a plain resource -
 * no filter overrides it, including an explicit "node_modules/**\/*". The
 * result is an installer whose server.js cannot resolve `next` and exits
 * immediately on launch, which is invisible until you install it.
 *
 * Copying after the pack step sidesteps the matcher completely.
 */
module.exports = async function afterPack(context) {
  const projectRoot = context.packager.info.projectDir;
  const source = join(projectRoot, ".next", "standalone");
  const target = join(context.appOutDir, "resources", "standalone");

  if (!existsSync(source)) {
    throw new Error(
      `after-pack: ${source} is missing. Run "npm run build" before packaging.`,
    );
  }

  rmSync(target, { recursive: true, force: true });
  cpSync(source, target, {
    recursive: true,
    // Build-time env files must never reach an installed copy: they hold
    // whatever credentials the build machine happened to have.
    filter: (src) => !basename(src).startsWith(".env"),
  });

  if (!existsSync(join(target, "node_modules", "next"))) {
    throw new Error(
      "after-pack: standalone/node_modules/next did not copy - the packaged " +
        "app would exit on launch.",
    );
  }

  console.log("  • after-pack  copied Next standalone server with dependencies");
};
