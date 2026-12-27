import { defineConfig } from "vite";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";
import { resolveEnginePaths } from "./scripts/engine-paths.mjs";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf-8"));

const DEV = process.env.NODE_ENV !== "production";

/**
 * Client (SPA shell) build.
 *
 * The proxy engine itself (Scramjet + the reference controller) is *not*
 * bundled here: it ships as pre-built, version-locked static assets copied by
 * `scripts/build.mjs` into `/scramjet` and `/controller`, exactly as upstream
 * distributes it. That keeps engine upgrades a matter of bumping a dependency
 * instead of re-integrating a fork.
 */
export default defineConfig({
  root: resolve(import.meta.dirname, "src/client"),
  publicDir: resolve(import.meta.dirname, "public"),
  base: "/",
  envPrefix: ["VITE_PUBLIC_"],
  define: {
    __ENGINE_PATHS__: JSON.stringify(resolveEnginePaths()),
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
    __DEV__: JSON.stringify(DEV),
  },
  build: {
    outDir: resolve(import.meta.dirname, "dist/client"),
    emptyOutDir: true,
    target: "es2022",
    cssCodeSplit: false,
    assetsInlineLimit: 2048,
    sourcemap: process.env.SCRAMOFF_SOURCEMAP === "true" ? "hidden" : false,
    reportCompressedSize: true,
    rollupOptions: {
      output: {
        entryFileNames: "assets/app-[hash].js",
        chunkFileNames: "assets/[name]-[hash].js",
        assetFileNames: "assets/[name]-[hash][extname]",
      },
    },
    minify: "esbuild",
  },
  esbuild: DEV
    ? {}
    : {
        drop: ["debugger"],
        legalComments: "none",
        pure: ["console.debug", "console.info", "console.log"],
      },
  server: {
    host: "0.0.0.0",
    port: 5173,
  },
});
