import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // NFR-5: server code logs through src/server/logger.ts only, so nothing
  // (parameters, bodies, credentials) reaches the logs by accident.
  {
    files: ["src/server/**/*.{ts,tsx}"],
    ignores: ["src/server/**/*.test.{ts,tsx}"],
    rules: { "no-console": "error" },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Test output:
    "test-results/**",
    "playwright-report/**",
  ]),
]);

export default eslintConfig;
