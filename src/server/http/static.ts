/**
 * Static file serving.
 *
 * Security notes:
 *  - the request path is decoded, normalised and *re-joined* against a fixed
 *    root; the resolved path must remain inside that root (path traversal);
 *  - dotfiles are refused;
 *  - symlinks are resolved by the OS, but the containment check runs on the
 *    real path so a symlink cannot escape the root;
 *  - only a fixed content-type allowlist is served, always with `nosniff`.
 */

import { createReadStream } from "node:fs";
import { stat, realpath } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { extname, resolve, sep } from "node:path";

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
};

const COMPRESSIBLE = new Set([
  ".html",
  ".js",
  ".mjs",
  ".css",
  ".json",
  ".webmanifest",
  ".map",
  ".svg",
  ".txt",
  ".md",
  ".xml",
  ".wasm",
]);

export function contentTypeFor(path: string): string | null {
  const ext = extname(path).toLowerCase();
  return MIME_TYPES[ext] ?? null;
}

export interface StaticFile {
  absolutePath: string;
  /** Path relative to the serving root, using POSIX separators. */
  relativePath: string;
  size: number;
  mtimeMs: number;
  etag: string;
  contentType: string;
  encoding?: "gzip";
}

export interface ResolveOptions {
  root: string;
  /** ETag lookup (strong hashes from the build manifest). */
  etags?: Map<string, string>;
  /** Honour pre-compressed `.gz` siblings. */
  precompressed?: boolean;
  acceptEncoding?: string | undefined;
}

/** Resolve a URL path to a servable file, or null when it must not be served. */
export async function resolveStaticFile(
  urlPath: string,
  options: ResolveOptions
): Promise<StaticFile | null> {
  let decoded: string;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (decoded.includes("\0") || decoded.includes("\\")) return null;

  const segments = decoded.split("/").filter((segment) => segment.length > 0);
  if (segments.some((segment) => segment === "." || segment === "..")) return null;
  if (segments.some((segment) => segment.startsWith("."))) return null;

  const relativePath = segments.join("/");
  if (!relativePath) return null;

  const root = options.root.endsWith(sep) ? options.root : options.root + sep;
  const candidate = resolve(root, relativePath);
  if (!candidate.startsWith(root)) return null;

  const contentType = contentTypeFor(candidate);
  if (!contentType) return null;

  let info;
  try {
    info = await stat(candidate);
  } catch {
    return null;
  }
  if (!info.isFile()) return null;

  // Guard against symlink escapes.
  try {
    const real = await realpath(candidate);
    const realRoot = await realpath(options.root);
    if (!real.startsWith(realRoot.endsWith(sep) ? realRoot : realRoot + sep)) return null;
  } catch {
    return null;
  }

  let encoding: "gzip" | undefined;
  let absolutePath = candidate;
  let size = info.size;
  let mtimeMs = info.mtimeMs;

  const acceptsGzip = (options.acceptEncoding ?? "").includes("gzip");
  if (
    options.precompressed !== false &&
    acceptsGzip &&
    COMPRESSIBLE.has(extname(candidate).toLowerCase())
  ) {
    const gzipPath = `${candidate}.gz`;
    try {
      const gzipInfo = await stat(gzipPath);
      if (gzipInfo.isFile()) {
        absolutePath = gzipPath;
        size = gzipInfo.size;
        encoding = "gzip";
        mtimeMs = Math.max(mtimeMs, gzipInfo.mtimeMs);
      }
    } catch {
      /* no precompressed sibling */
    }
  }

  const hash = options.etags?.get(relativePath);
  const etag = hash ? `"${hash}"` : `W/"${size.toString(16)}-${Math.floor(mtimeMs).toString(16)}"`;

  return {
    absolutePath,
    relativePath,
    size,
    mtimeMs,
    etag,
    contentType,
    ...(encoding ? { encoding } : {}),
  };
}

export function notModified(req: IncomingMessage, etag: string, mtimeMs: number): boolean {
  const inm = req.headers["if-none-match"];
  if (typeof inm === "string" && inm.split(",").some((value) => value.trim() === etag)) {
    return true;
  }
  const ims = req.headers["if-modified-since"];
  if (!inm && typeof ims === "string") {
    const since = Date.parse(ims);
    if (!Number.isNaN(since) && Math.floor(mtimeMs / 1000) * 1000 <= since) return true;
  }
  return false;
}

export interface SendFileOptions {
  cacheControl: string;
  extraHeaders?: Record<string, string>;
  /** HEAD requests only get headers. */
  headOnly?: boolean;
}

export function sendFile(
  req: IncomingMessage,
  res: ServerResponse,
  file: StaticFile,
  options: SendFileOptions
): void {
  const headers: Record<string, string> = {
    "Content-Type": file.contentType,
    "Content-Length": String(file.size),
    "Cache-Control": options.cacheControl,
    ETag: file.etag,
    "Last-Modified": new Date(file.mtimeMs).toUTCString(),
    "X-Content-Type-Options": "nosniff",
    Vary: "Accept-Encoding",
    ...(file.encoding ? { "Content-Encoding": file.encoding } : {}),
    ...(options.extraHeaders ?? {}),
  };

  if (options.headOnly) {
    res.writeHead(200, headers);
    res.end();
    return;
  }

  // Files (not streams) are announced with an exact length, so we can safely
  // abort on read errors after headers are flushed.
  res.writeHead(200, headers);
  const stream = createReadStream(file.absolutePath);
  stream.on("error", () => {
    res.destroy();
  });
  req.on("close", () => {
    stream.destroy();
  });
  stream.pipe(res);
}
