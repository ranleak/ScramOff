/**
 * Test helper: craft a minimal, integrity-checked build directory so server
 * tests exercise the real boot path (manifest loading, hashing, shell
 * injection) without running a full Vite build.
 *
 * The file layout is derived from the supplied `paths` (defaults match a plain
 * production build), so a test can pass the neutral paths produced by the
 * low-observability profile and get a consistent manifest.
 */

import { createHash } from "node:crypto";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { BuildMeta, EnginePaths } from "../../src/server/integrity";

export interface FakeBuild {
  root: string;
  clientDir: string;
  metaPath: string;
  meta: BuildMeta;
  cleanup(): Promise<void>;
}

const DEFAULT_PATHS: EnginePaths = {
  stealth: false,
  engineBase: "/vendor",
  controllerBase: "/vendor",
  framePrefix: "/~/sj/",
  scramjetJs: "/vendor/sj/scramjet.js",
  scramjetWasm: "/vendor/sj/scramjet.wasm",
  controllerApi: "/vendor/ctl/controller.api.js",
  controllerInject: "/vendor/ctl/controller.inject.js",
  controllerSw: "/vendor/ctl/controller.sw.js",
  virtualWasm: "scramjet.wasm.js",
  directories: { scramjet: "vendor/sj", controller: "vendor/ctl" },
  serviceWorker: "/sw.js",
  barePath: "/bare/v3/",
  apiPrefix: "/api/",
  sessionHeader: "x-scramoff-session",
  csrfHeader: "x-scramoff-csrf",
  cookieName: "scramoff_session",
};

const INDEX_HTML = `<!doctype html>
<html lang="en"><head><title>ScramOff test</title>
<!--SCRAMOFF_ENGINE_SCRIPTS-->
<script type="module" src="/assets/app-TESTHASH01.js"></script>
</head><body><div id="app"></div></body></html>`;

function relative(urlPath: string): string {
  return urlPath.replace(/^\//, "");
}

export async function createFakeBuild(
  overrides: Partial<BuildMeta> & { paths?: Partial<EnginePaths> } = {}
): Promise<FakeBuild> {
  const { paths: pathsOverride, ...metaOverrides } = overrides;
  const root = await mkdtemp(join(tmpdir(), "scramoff-test-"));
  const clientDir = join(root, "client");
  await mkdir(join(clientDir, "assets"), { recursive: true });

  const paths: EnginePaths = { ...DEFAULT_PATHS, ...pathsOverride };
  const { directories } = paths;
  await mkdir(join(clientDir, directories.scramjet), { recursive: true });
  await mkdir(join(clientDir, directories.controller), { recursive: true });

  const files = new Map<string, string>([
    ["index.html", INDEX_HTML],
    ["assets/app-TESTHASH01.js", "console.log('app');\n"],
    ["assets/style-TESTHASH01.css", "body{color:#fff}\n"],
    [relative(paths.serviceWorker), "// test service worker\n"],
    ["favicon.svg", "<svg xmlns='http://www.w3.org/2000/svg'></svg>\n"],
    ["manifest.webmanifest", JSON.stringify({ name: "ScramOff" })],
    [relative(paths.scramjetJs), "globalThis.$scramjet = {};\n"],
    [relative(paths.scramjetWasm), "\0asm"],
    [relative(paths.controllerApi), "globalThis.$scramjetController = {};\n"],
    [relative(paths.controllerInject), "// inject\n"],
    [relative(paths.controllerSw), "// sw\n"],
  ]);

  const manifest: BuildMeta["files"] = {};
  for (const [relativePath, contents] of files) {
    await mkdir(join(clientDir, dirname(relativePath)), { recursive: true });
    await writeFile(join(clientDir, relativePath), contents);
    const buffer = Buffer.from(contents);
    manifest[relativePath] = {
      size: buffer.length,
      sha256: createHash("sha256").update(buffer).digest("hex"),
      integrity: `sha384-${createHash("sha384").update(buffer).digest("base64")}`,
    };
  }

  const meta: BuildMeta = {
    version: "1.2.3-test",
    builtAt: new Date("2026-01-01T00:00:00.000Z").toISOString(),
    environment: "production",
    engine: { name: "scramjet", version: "2.1.0", build: "abc1234" },
    paths,
    files: manifest,
    indexScripts: [
      { src: paths.scramjetJs, integrity: manifest[relative(paths.scramjetJs)]!.integrity },
      { src: paths.controllerApi, integrity: manifest[relative(paths.controllerApi)]!.integrity },
    ],
    appScript: {
      src: "/assets/app-TESTHASH01.js",
      integrity: manifest["assets/app-TESTHASH01.js"]!.integrity,
    },
    appStyle: {
      href: "/assets/style-TESTHASH01.css",
      integrity: manifest["assets/style-TESTHASH01.css"]!.integrity,
    },
    ...metaOverrides,
  };

  const metaPath = join(root, "build-meta.json");
  await writeFile(metaPath, JSON.stringify(meta, null, 2));

  return {
    root,
    clientDir,
    metaPath,
    meta,
    async cleanup() {
      await rm(root, { recursive: true, force: true });
    },
  };
}
