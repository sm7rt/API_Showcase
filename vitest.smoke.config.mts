import { defineConfig } from "vitest/config";

// Opt-in tests against real provider sandboxes. See specs/providers/*/requirements.md.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    name: "smoke",
    environment: "node",
    include: ["tests/smoke/**/*.test.ts"],
    passWithNoTests: true,
    testTimeout: 60_000,
  },
});
