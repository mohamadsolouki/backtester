import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Electron ships the app as a self-contained Node server: `standalone`
  // emits .next/standalone/server.js, which runs without node_modules and
  // honours PORT/HOSTNAME. See node_modules/next/dist/docs .../output.md
  output: "standalone",

  // better-sqlite3 is a native module; it must stay external rather than be
  // traced and bundled into the server output.
  serverExternalPackages: ["better-sqlite3", "@prisma/adapter-better-sqlite3"],
};

export default nextConfig;
