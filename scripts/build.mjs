#!/usr/bin/env node
/**
 * Production build.
 *
 *  1. copy the pre-built Scramjet engine + reference controller into the client
 *     output under the configured engine prefix;
 *  2. build the application shell (Vite: minify, tree-shake, no source maps by
 *     default, no console/debugger statements);
 *  3. build the service worker as a classic script (esbuild — `importScripts`
 *     is not available in module workers);
 *  4. hash every shipped file and emit `dist/build-meta.json`, which the server
 *     uses for Subresource Integrity attributes and boot-time verification;
 *  5. pre-compress text assets for the static file server.
 *
 * Usage: node scripts/build.mjs [--dev] [--watch]
 */

import { build as viteBuild } from "vite";
import * as esbuild from "esbuild";
import { createHash } from "node:crypto";
import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { gzipSync } from "node:zlib";
import { resolveEnginePaths } from "./engine-paths.mjs";

const ROOT = resolve(import.meta.dirname, "..");
const DIST = join(ROOT, "dist");
const CLIENT_DIST = join(DIST, "client");
const args = new Set(process.argv.slice(2));
const DEV = args.has("--dev") || process.env.NODE_ENV === "development";
const WATCH = args.has("--watch");
const COMPRESSIBLE = /\.(html|js|mjs|css|json|webmanifest|svg|txt|xml|wasm)$/;

const paths = resolveEnginePaths();
if (paths.stealth) {
  log("low-observability profile: paths derived from STEALTH_SECRET");
}

const SCRAMJET_PKG = join(ROOT, "node_modules/@mercuryworkshop/scramjet/dist");
const CONTROLLER_PKG = join(ROOT, "node_modules/@mercuryworkshop/scramjet-controller/dist");

/**
 * Files each engine package contributes to the build, mapped to their emitted
 * paths. Under the low-observability profile the emitted names are neutral
 * tokens derived from `STEALTH_SECRET`; otherwise the upstream names are kept.
 */
const ENGINE_FILES = [
  {
    from: SCRAMJET_PKG,
    dir: paths.directories.scramjet,
    source: "scramjet.js",
    dest: paths.scramjetJs,
  },
  {
    from: SCRAMJET_PKG,
    dir: paths.directories.scramjet,
    source: "scramjet.wasm",
    dest: paths.scramjetWasm,
  },
  {
    from: CONTROLLER_PKG,
    dir: paths.directories.controller,
    source: "controller.api.js",
    dest: paths.controllerApi,
  },
  {
    from: CONTROLLER_PKG,
    dir: paths.directories.controller,
    source: "controller.inject.js",
    dest: paths.controllerInject,
  },
  {
    from: CONTROLLER_PKG,
    dir: paths.directories.controller,
    source: "controller.sw.js",
    dest: paths.controllerSw,
  },
];

function log(message) {
  process.stdout.write(`[build] ${message}\n`);
}

async function copyEngine() {
  for (const file of ENGINE_FILES) {
    const directory = join(CLIENT_DIST, file.dir);
    await mkdir(directory, { recursive: true });
    const destination = join(CLIENT_DIST, file.dest.replace(/^\//, ""));
    await cp(join(file.from, file.source), destination);
    if (destination.endsWith(".js")) await stripSourceMapComment(destination);
  }
  log(
    `engine assets → ${paths.engineBase} (${paths.stealth ? "neutral names" : "upstream names"})`
  );
}

/**
 * Engine bundles carry a `//# sourceMappingURL=…` comment that names the
 * upstream file. No source map is shipped, so the comment is dead weight and a
 * free fingerprint; drop it.
 */
async function stripSourceMapComment(file) {
  const source = await readFile(file, "utf8");
  const scrubbed = source.replace(/\n?\/\/#\s*sourceMappingURL=[^\n]*/g, "\n");
  if (scrubbed !== source) await writeFile(file, scrubbed);
}

async function buildClient() {
  await viteBuild({
    configFile: join(ROOT, "vite.config.ts"),
    mode: DEV ? "development" : "production",
    logLevel: "warn",
  });
  log("application bundle built");
}

async function buildServiceWorker() {
  const outfile = join(CLIENT_DIST, paths.serviceWorker.replace(/^\//, ""));
  await esbuild.build({
    entryPoints: [join(ROOT, "src/client/sw.ts")],
    outfile,
    bundle: true,
    format: "iife",
    target: "es2022",
    minify: !DEV,
    sourcemap: DEV ? "inline" : false,
    legalComments: "none",
    define: {
      __ENGINE_PATHS__: JSON.stringify(paths),
      __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
      __DEV__: JSON.stringify(DEV),
    },
    logLevel: "warning",
  });
  log("service worker built");
}

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const absolute = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(absolute)));
    else if (entry.isFile()) files.push(absolute);
  }
  return files;
}

function sha256File(path) {
  return new Promise((resolvePromise, reject) => {
    const hash = createHash("sha256");
    const stream = createReadStream(path);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("error", reject);
    stream.on("end", () => resolvePromise(hash.digest("hex")));
  });
}

function integrityFor(buffer) {
  return `sha384-${createHash("sha384").update(buffer).digest("base64")}`;
}

async function findViteEntryAssets() {
  try {
    const html = await readFile(join(CLIENT_DIST, "index.html"), "utf8");
    const script = /<script[^>]+src="(\/assets\/[^"]+\.js)"/.exec(html)?.[1] ?? null;
    const style = /<link[^>]+href="(\/assets\/[^"]+\.css)"/.exec(html)?.[1] ?? null;
    return { script, style };
  } catch {
    return { script: null, style: null };
  }
}

async function writeBuildMeta() {
  const files = await walk(CLIENT_DIST);
  const manifest = {};
  for (const absolute of files) {
    if (absolute.endsWith(".gz")) continue;
    if (absolute.endsWith(".map") && !DEV) continue;
    const rel = relative(CLIENT_DIST, absolute).split(sep).join("/");
    if (rel === "build-meta.json") continue;
    const info = await stat(absolute);
    const buffer = await readFile(absolute);
    manifest[rel] = {
      size: info.size,
      sha256: createHash("sha256").update(buffer).digest("hex"),
      integrity: integrityFor(buffer),
    };
  }

  const engineInfo = await readEngineInfo();
  const { script, style } = await findViteEntryAssets();

  const indexScripts = [{ src: paths.scramjetJs }, { src: paths.controllerApi }].map((entry) => {
    const rel = entry.src.replace(/^\//, "");
    const file = manifest[rel];
    if (!file) throw new Error(`engine asset missing from build: ${rel}`);
    return { src: entry.src, integrity: file.integrity };
  });

  const meta = {
    version: (await readPackage()).version,
    builtAt: new Date().toISOString(),
    environment: DEV ? "development" : "production",
    engine: engineInfo,
    paths,
    files: manifest,
    indexScripts,
    appScript: script
      ? { src: script, integrity: manifest[script.replace(/^\//, "")]?.integrity ?? "" }
      : null,
    appStyle: style
      ? { href: style, integrity: manifest[style.replace(/^\//, "")]?.integrity ?? "" }
      : null,
  };
  await writeFile(join(DIST, "build-meta.json"), JSON.stringify(meta, null, 2));
  log(`build manifest written (${Object.keys(manifest).length} files)`);
  return meta;
}

let cachedPackage = null;
async function readPackage() {
  cachedPackage ??= JSON.parse(await readFile(join(ROOT, "package.json"), "utf8"));
  return cachedPackage;
}

async function readEngineInfo() {
  // The scramjet bundle exposes `$scramjet.versionInfo`; read the version from
  // the package metadata instead of executing third-party code at build time.
  const pkg = JSON.parse(await readFile(join(SCRAMJET_PKG, "..", "package.json"), "utf8"));
  let build = "unknown";
  let date = "";
  try {
    const source = await readFile(join(SCRAMJET_PKG, "scramjet.js"), "utf8");
    const buildMatch = /version:"[^"]*",build:"([^"]+)"/.exec(source);
    const dateMatch = /build:"[^"]*",date:"([^"]+)"/.exec(source);
    if (buildMatch) build = buildMatch[1];
    if (dateMatch) date = dateMatch[1];
  } catch {
    /* defaults are fine */
  }
  return { name: "scramjet", version: pkg.version, build, date };
}

async function precompress() {
  const files = await walk(CLIENT_DIST);
  let compressed = 0;
  let savedBytes = 0;
  for (const absolute of files) {
    if (absolute.endsWith(".gz")) continue;
    if (!COMPRESSIBLE.test(absolute)) continue;
    const info = await stat(absolute);
    if (info.size < 1024) continue;
    const source = await readFile(absolute);
    const gz = gzipSync(source, { level: 9 });
    if (gz.length >= source.length) continue;
    await writeFile(`${absolute}.gz`, gz);
    compressed += 1;
    savedBytes += source.length - gz.length;
  }
  log(`pre-compressed ${compressed} assets (saved ${(savedBytes / 1024).toFixed(0)} KiB)`);
}

async function clean() {
  await rm(CLIENT_DIST, { recursive: true, force: true });
  await mkdir(CLIENT_DIST, { recursive: true });
}

async function main() {
  const started = Date.now();
  if (!WATCH) await clean();
  await mkdir(CLIENT_DIST, { recursive: true });
  await buildClient();
  // Vite empties the output directory, so engine assets are copied afterwards.
  await copyEngine();
  await buildServiceWorker();
  const meta = await writeBuildMeta();
  await precompress();
  log(
    `done in ${Date.now() - started}ms — scramjet ${meta.engine.version} (${meta.engine.build.slice(0, 7)})`
  );

  if (WATCH) {
    const { watch } = await import("node:fs");
    let timer = null;
    let running = false;
    let pending = false;

    const rebuild = async () => {
      if (running) {
        pending = true;
        return;
      }
      running = true;
      const at = Date.now();
      try {
        await rm(CLIENT_DIST, { recursive: true, force: true });
        await mkdir(CLIENT_DIST, { recursive: true });
        await buildClient();
        await copyEngine();
        await buildServiceWorker();
        await writeBuildMeta();
        await precompress();
        log(`rebuilt in ${Date.now() - at}ms — refresh the browser`);
      } catch (error) {
        process.stderr.write(`[build] rebuild failed: ${error?.message ?? error}\n`);
      }
      running = false;
      if (pending) {
        pending = false;
        await rebuild();
      }
    };

    for (const dir of ["src/client", "src/shared", "public"].map((name) => join(ROOT, name))) {
      watch(dir, { recursive: true }, (_event, file) => {
        if (file && /\.(map|gz)$/.test(String(file))) return;
        clearTimeout(timer);
        timer = setTimeout(rebuild, 140);
      });
    }
    log("watching src/client, src/shared, public — no HMR, reload the page after a rebuild");
  }
}

main().catch((error) => {
  process.stderr.write(`[build] failed: ${error?.stack ?? error}\n`);
  process.exit(1);
});
