/**
 * Test helper: craft a minimal, integrity-checked build directory so server
 * tests exercise the real boot path (manifest loading, hashing, shell
 * injection) without running a full Vite build.
 */

import { createHash } from "node:crypto";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { BuildMeta } from "../../src/server/integrity";

export interface FakeBuild {
  root: string;
  clientDir: string;
  metaPath: string;
  meta: BuildMeta;
  cleanup(): Promise<void>;
}

const INDEX_HTML = `<!doctype html>
<html lang="en"><head><title>ScramOff test</title>
<!--SCRAMOFF_ENGINE_SCRIPTS-->
<script type="module" src="/assets/app-TESTHASH01.js"></script>
</head><body><div id="app"></div></body></html>`;

export async function createFakeBuild(overrides: Partial<BuildMeta> = {}): Promise<FakeBuild> {
  const root = await mkdtemp(join(tmpdir(), "scramoff-test-"));
  const clientDir = join(root, "client");
  await mkdir(join(clientDir, "assets"), { recursive: true });
  await mkdir(join(clientDir, "vendor/sj"), { recursive: true });
  await mkdir(join(clientDir, "vendor/ctl"), { recursive: true });

  const files = new Map<string, string>([
    ["index.html", INDEX_HTML],
    ["assets/app-TESTHASH01.js", "console.log('app');\n"],
    ["assets/style-TESTHASH01.css", "body{color:#fff}\n"],
    ["sw.js", "// test service worker\n"],
    ["favicon.svg", "<svg xmlns='http://www.w3.org/2000/svg'></svg>\n"],
    ["manifest.webmanifest", JSON.stringify({ name: "ScramOff" })],
    ["vendor/sj/scramjet.js", "globalThis.$scramjet = {};\n"],
    ["vendor/sj/scramjet.wasm", "\0asm"],
    ["vendor/ctl/controller.api.js", "globalThis.$scramjetController = {};\n"],
    ["vendor/ctl/controller.inject.js", "// inject\n"],
    ["vendor/ctl/controller.sw.js", "// sw\n"],
  ]);

  const manifest: BuildMeta["files"] = {};
  for (const [relative, contents] of files) {
    await writeFile(join(clientDir, relative), contents);
    const buffer = Buffer.from(contents);
    manifest[relative] = {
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
    paths: {
      engineBase: "/vendor",
      controllerBase: "/vendor",
      framePrefix: "/~/sj/",
      scramjetJs: "/vendor/sj/scramjet.js",
      scramjetWasm: "/vendor/sj/scramjet.wasm",
      controllerApi: "/vendor/ctl/controller.api.js",
      controllerInject: "/vendor/ctl/controller.inject.js",
      controllerSw: "/vendor/ctl/controller.sw.js",
      virtualWasm: "scramjet.wasm.js",
    },
    files: manifest,
    indexScripts: [
      { src: "/vendor/sj/scramjet.js", integrity: manifest["vendor/sj/scramjet.js"]!.integrity },
      {
        src: "/vendor/ctl/controller.api.js",
        integrity: manifest["vendor/ctl/controller.api.js"]!.integrity,
      },
    ],
    appScript: {
      src: "/assets/app-TESTHASH01.js",
      integrity: manifest["assets/app-TESTHASH01.js"]!.integrity,
    },
    appStyle: {
      href: "/assets/style-TESTHASH01.css",
      integrity: manifest["assets/style-TESTHASH01.css"]!.integrity,
    },
    ...overrides,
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
