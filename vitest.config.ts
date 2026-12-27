// vitest.config.ts
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: {
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test-setup.ts"],
    // Several property-style tests generate hundreds of boards and
    // take ~4s alone; under parallel workers + coverage they blew
    // the 5s default and flaked. 15s keeps a real hang failing
    // reasonably fast without the false timeouts.
    testTimeout: 15_000,
    coverage: {
      provider: "v8",
      // Report (and check thresholds) even when tests fail: the
      // suite has known pre-existing stale failures (docs/TESTING.md),
      // and coverage should still be measurable while they exist.
      reportOnFailure: true,
      reporter: ["text", "json", "json-summary", "html"],
      include: ["src/**/*.ts", "src/**/*.tsx"],
      exclude: ["src/**/*.test.ts", "src/**/*.test.tsx", "src/mocks/**"],
      // Floor set just below the measured baseline (2026-12-26,
      // docs/TESTING.md) so coverage regressions fail the run
      // without the thresholds being aspirational. Raise these in
      // the same PR that raises coverage.
      thresholds: {
        lines: 55,
        functions: 50,
        branches: 49,
        statements: 54,
      },
    },
  },
});
