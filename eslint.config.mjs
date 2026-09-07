import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // Electron-builder loads its hooks with `require`, and the packaging
    // scripts run on plain Node before any bundler sees them - CommonJS is
    // correct here, not a lapse.
    files: ["scripts/*.js", "electron/**/*.js"],
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // electron-builder's output tree: a packaged copy of the app plus bundled
    // vendor code. Linting it drowned the report in thousands of findings
    // about files nobody edits.
    "release/**",
    // Local SQLite data directory used when TRADEJOURNAL_DATA_DIR is unset.
    ".data/**",
  ]),
]);

export default eslintConfig;
