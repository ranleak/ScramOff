import { defineConfig } from "vitest/config";
import { resolveEnginePaths } from "./scripts/engine-paths.mjs";

/**
 * Test configuration.
 *
 * Default environment is `node`; browser-ish suites opt in with a
 * `// @vitest-environment happy-dom` docblock. Build-time constants are defined
 * here so client modules can be imported directly from source.
 */
export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify("0.0.0-test"),
    __BUILD_TIME__: JSON.stringify("2026-01-01T00:00:00.000Z"),
    __DEV__: JSON.stringify(false),
    __ENGINE_PATHS__: JSON.stringify(resolveEnginePaths()),
  },
  test: {
    include: ["tests/**/*.test.ts"],
    testTimeout: 30_000,
    hookTimeout: 30_000,
    pool: "forks",
    reporters: process.env.CI ? "default" : ["default"],
    coverage: {
      provider: "v8",
      reporter: ["text", "lcov"],
      include: ["src/**/*.ts"],
      exclude: ["src/client/styles/**"],
    },
  },
});
