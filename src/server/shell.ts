/**
 * Application shell rendering.
 *
 * `index.html` is produced by Vite exactly once at build time and cached in
 * memory. At boot we splice in the engine `<script>` tags (their paths are
 * build-time configurable, see docs/DEPLOYMENT.md) together with Subresource
 * Integrity attributes from the build manifest. Because the shell is static we
 * never build HTML from request data — no templating, no injection surface.
 */

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { BuildMeta } from "./integrity";

export interface Shell {
  html: string;
  /** ETag for conditional GETs. */
  etag: string;
}

const ENGINE_SCRIPTS_MARKER = "<!--SCRAMOFF_ENGINE_SCRIPTS-->";

export async function loadShell(clientDir: string, meta: BuildMeta): Promise<Shell> {
  const raw = await readFile(join(clientDir, "index.html"), "utf8");

  const scriptTags = meta.indexScripts
    .map(
      (script) =>
        `<script src="${escapeAttribute(script.src)}" integrity="${escapeAttribute(
          script.integrity
        )}" crossorigin="anonymous"></script>`
    )
    .join("\n    ");

  let withScripts = raw.includes(ENGINE_SCRIPTS_MARKER)
    ? raw.replace(ENGINE_SCRIPTS_MARKER, scriptTags)
    : raw.replace("</head>", `    ${scriptTags}\n  </head>`);

  // Subresource Integrity for the application bundle. Engine scripts are also
  // integrity-checked (above) and re-verified by the server at boot.
  if (meta.environment === "production" && meta.appScript?.integrity) {
    withScripts = withIntegrity(withScripts, meta.appScript.src, meta.appScript.integrity);
  }
  if (meta.environment === "production" && meta.appStyle?.integrity) {
    withScripts = withIntegrity(withScripts, meta.appStyle.href, meta.appStyle.integrity);
  }

  return {
    html: withScripts,
    etag: `"shell-${hashString(withScripts)}"`,
  };
}

function hashString(value: string): string {
  // Cheap, non-cryptographic; the shell contents only change at build time.
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

/** Add `integrity`/`crossorigin` to the tag referencing `src`, if present. */
function withIntegrity(html: string, src: string, integrity: string): string {
  const escaped = escapeAttribute(src);
  const pattern = new RegExp(`(<(?:script|link)[^>]*(?:src|href)="${escapeRegex(escaped)}")`);
  return html.replace(
    pattern,
    `$1 integrity="${escapeAttribute(integrity)}" crossorigin="anonymous"`
  );
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function escapeAttribute(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}
