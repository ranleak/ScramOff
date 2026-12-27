/**
 * Engine asset path resolution.
 *
 * Scramjet ships pre-built IIFE bundles. We copy them verbatim and mount them
 * under a configurable prefix so that deployments can choose neutral-looking
 * paths (`ENGINE_BASE`, `FRAME_PREFIX`). Everything else derives from these two
 * values, which keeps the client, the service worker, the server and the
 * Scramjet controller config in sync.
 */

const DEFAULT_ENGINE_BASE = "/vendor";
const DEFAULT_FRAME_PREFIX = "/~/sj/";

function normaliseBase(value, fallback) {
  const candidate = (value ?? "").trim() || fallback;
  if (!candidate.startsWith("/")) {
    throw new Error(`ENGINE_BASE must start with "/": ${candidate}`);
  }
  if (candidate.includes("..") || candidate.includes("\\") || candidate.includes("?")) {
    throw new Error(`ENGINE_BASE contains illegal characters: ${candidate}`);
  }
  return candidate.replace(/\/+$/, "");
}

function normalisePrefix(value, fallback) {
  const candidate = (value ?? "").trim() || fallback;
  if (!candidate.startsWith("/")) {
    throw new Error(`FRAME_PREFIX must start with "/": ${candidate}`);
  }
  if (!candidate.endsWith("/")) {
    throw new Error(`FRAME_PREFIX must end with "/": ${candidate}`);
  }
  if (candidate.includes("..") || candidate.includes("\\") || candidate.includes("?")) {
    throw new Error(`FRAME_PREFIX contains illegal characters: ${candidate}`);
  }
  return candidate;
}

/**
 * @param {{ ENGINE_BASE?: string, FRAME_PREFIX?: string }} [env]
 */
export function resolveEnginePaths(env = process.env) {
  const engineBase = normaliseBase(env.ENGINE_BASE, DEFAULT_ENGINE_BASE);
  const framePrefix = normalisePrefix(env.FRAME_PREFIX, DEFAULT_FRAME_PREFIX);
  return {
    engineBase,
    controllerBase: engineBase,
    framePrefix,
    scramjetJs: `${engineBase}/sj/scramjet.js`,
    scramjetWasm: `${engineBase}/sj/scramjet.wasm`,
    controllerApi: `${engineBase}/ctl/controller.api.js`,
    controllerInject: `${engineBase}/ctl/controller.inject.js`,
    controllerSw: `${engineBase}/ctl/controller.sw.js`,
    virtualWasm: "scramjet.wasm.js",
    /** Directories (relative to the client build root) holding engine assets. */
    directories: {
      scramjet: `${engineBase.replace(/^\//, "")}/sj`,
      controller: `${engineBase.replace(/^\//, "")}/ctl`,
    },
    /** Absolute URL of the service worker scope. */
    serviceWorker: "/sw.js",
  };
}
