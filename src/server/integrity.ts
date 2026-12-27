/**
 * Build metadata produced by `scripts/build.mjs` and consumed by the server.
 *
 * The manifest is what makes "integrity checks for distributed assets"
 * concrete: the server hashes every engine file it is about to serve and
 * refuses to start (in strict mode) when a file does not match the hash that
 * was recorded at build time. Tampering with on-disk assets — the classic way
 * to inject code into a proxied page — is therefore caught at boot instead of
 * being served to users.
 */

import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import type { PublicEngineInfo } from "../shared/types";

export interface BuildFileInfo {
  size: number;
  sha256: string;
  /** Subresource-Integrity string (`sha384-...`) for `<script>` tags. */
  integrity: string;
}

export interface EnginePaths {
  /** True when the experimental low-observability profile is active. */
  stealth: boolean;
  engineBase: string;
  controllerBase: string;
  framePrefix: string;
  scramjetJs: string;
  scramjetWasm: string;
  controllerApi: string;
  controllerInject: string;
  controllerSw: string;
  virtualWasm: string;
  /** Directories (relative to the client build root) holding engine assets. */
  directories: { scramjet: string; controller: string };
  /** Service worker URL. */
  serviceWorker: string;
  /** Bare-server v3 mount path. */
  barePath: string;
  /** JSON API prefix (ends with "/"). */
  apiPrefix: string;
  /** Session token header name. */
  sessionHeader: string;
  /** CSRF token header name. */
  csrfHeader: string;
  /** Session cookie name. */
  cookieName: string;
}

export interface BuildMeta {
  version: string;
  builtAt: string;
  environment: "production" | "development";
  engine: PublicEngineInfo;
  paths: EnginePaths;
  files: Record<string, BuildFileInfo>;
  /** Ordered engine <script> tags for the application shell. */
  indexScripts: Array<{ src: string; integrity: string }>;
  /** Hashed application entry script (for SRI in the shell). */
  appScript: { src: string; integrity: string } | null;
  appStyle: { href: string; integrity: string } | null;
}

export class BuildMetaError extends Error {}

export async function loadBuildMeta(path: string): Promise<BuildMeta> {
  let raw: string;
  try {
    raw = await readFile(path, "utf8");
  } catch {
    throw new BuildMetaError(
      `Build manifest not found at ${path}. Run "npm run build" before starting the server.`
    );
  }
  let meta: BuildMeta;
  try {
    meta = JSON.parse(raw) as BuildMeta;
  } catch (error) {
    throw new BuildMetaError(`Build manifest is not valid JSON: ${(error as Error).message}`);
  }
  if (!meta.files || typeof meta.files !== "object" || !meta.paths) {
    throw new BuildMetaError("Build manifest is missing required fields.");
  }
  return meta;
}

export function hashFile(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    const stream = createReadStream(path);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("error", reject);
    stream.on("end", () => resolve(hash.digest("hex")));
  });
}

export interface IntegrityReport {
  checked: number;
  missing: string[];
  mismatched: Array<{ file: string; expected: string; actual: string }>;
}

/** Verify every manifest entry against the files on disk. */
export async function verifyIntegrity(
  clientDir: string,
  meta: BuildMeta
): Promise<IntegrityReport> {
  const report: IntegrityReport = { checked: 0, missing: [], mismatched: [] };
  for (const [relativePath, info] of Object.entries(meta.files)) {
    const absolute = join(clientDir, relativePath);
    try {
      const stats = await stat(absolute);
      if (!stats.isFile()) {
        report.missing.push(relativePath);
        continue;
      }
      const actual = await hashFile(absolute);
      report.checked += 1;
      if (actual !== info.sha256) {
        report.mismatched.push({ file: relativePath, expected: info.sha256, actual });
      }
    } catch {
      report.missing.push(relativePath);
    }
  }
  return report;
}

/** `sha384-…` SRI string for a digest. */
export function toSri(base64Sha384: string): string {
  return `sha384-${base64Sha384}`;
}
