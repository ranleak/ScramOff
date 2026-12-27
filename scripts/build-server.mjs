#!/usr/bin/env node
/**
 * Bundles the Node.js server into `dist/server/index.js`.
 *
 * Dependencies stay external: they are audited, licensed packages installed by
 * `npm ci`, and bundling CJS interop (the Bare Server) buys nothing but risk.
 */

import * as esbuild from "esbuild";
import { resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const DEV = process.argv.includes("--dev");

await esbuild.build({
  entryPoints: [resolve(ROOT, "src/server/index.ts")],
  outfile: resolve(ROOT, "dist/server/index.js"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  packages: "external",
  sourcemap: DEV ? "inline" : false,
  minify: false,
  legalComments: "none",
  define: {
    "process.env.NODE_ENV": JSON.stringify(DEV ? "development" : "production"),
  },
  banner: {
    js: "// ScramOff server bundle — see LICENSE (AGPL-3.0-only) and LICENSING.md.",
  },
  logLevel: "warning",
});

process.stdout.write("[build] server bundled → dist/server/index.js\n");
