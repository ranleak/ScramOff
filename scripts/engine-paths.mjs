/**
 * Engine asset path resolution.
 *
 * Scramjet ships pre-built IIFE bundles. We copy them verbatim and mount them
 * under a configurable prefix so that deployments can choose neutral-looking
 * paths (`ENGINE_BASE`, `FRAME_PREFIX`). Everything else derives from these two
 * values, which keeps the client, the service worker, the server and the
 * Scramjet controller config in sync.
 *
 * Experimental low-observability profile
 * -------------------------------------
 * `STEALTH_MODE=true` derives *every* internal identifier — engine base, frame
 * prefix, service worker, bare mount, API prefix, engine file names, session
 * header/cookie names — from `STEALTH_SECRET` with HMAC-SHA256. The result is
 * deterministic, so a rebuild with the same secret produces the same paths and
 * rotating the secret rotates the whole fingerprint. Nothing here inspects or
 * reproduces any third-party product; it only stops *this* deployment from
 * wearing the default ScramOff/Scramjet path names.
 *
 * The derivation is deliberately boring: hexadecimal tokens, no dictionary
 * words, no vendor names. See docs/LOW-OBSERVABILITY.md for what this does and
 * does not achieve.
 */

import { createHmac } from "node:crypto";

const DEFAULT_ENGINE_BASE = "/vendor";
const DEFAULT_FRAME_PREFIX = "/~/sj/";
const DEFAULT_SERVICE_WORKER = "/sw.js";
const DEFAULT_BARE_PATH = "/bare/v3/";
const DEFAULT_API_PREFIX = "/api/";
const DEFAULT_SESSION_HEADER = "x-scramoff-session";
const DEFAULT_CSRF_HEADER = "x-scramoff-csrf";
const DEFAULT_COOKIE_NAME = "scramoff_session";

const TRUE = new Set(["1", "true", "yes", "on"]);
const FALSE = new Set(["0", "false", "no", "off"]);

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

/** Path that must start and end with "/" (bare mount, API prefix). */
function normaliseTrailingPath(value, fallback, label) {
  const candidate = (value ?? "").trim() || fallback;
  if (!candidate.startsWith("/")) {
    throw new Error(`${label} must start with "/": ${candidate}`);
  }
  if (candidate.includes("..") || candidate.includes("\\") || candidate.includes("?")) {
    throw new Error(`${label} contains illegal characters: ${candidate}`);
  }
  return candidate.endsWith("/") ? candidate : `${candidate}/`;
}

/** Absolute URL path (service worker) that must start with "/". */
function normaliseUrlPath(value, fallback, label) {
  const candidate = (value ?? "").trim() || fallback;
  if (!candidate.startsWith("/")) {
    throw new Error(`${label} must start with "/": ${candidate}`);
  }
  if (candidate.includes("..") || candidate.includes("\\") || candidate.includes("?")) {
    throw new Error(`${label} contains illegal characters: ${candidate}`);
  }
  return candidate;
}

function normaliseFileName(value, fallback, label) {
  const candidate = (value ?? "").trim() || fallback;
  if (!/^[A-Za-z0-9._-]+$/.test(candidate)) {
    throw new Error(`${label} is not a plain file name: ${candidate}`);
  }
  if (candidate.startsWith(".")) {
    throw new Error(`${label} may not start with ".": ${candidate}`);
  }
  return candidate;
}

/** HTTP header and cookie names are tokens, not free-form strings. */
function normaliseToken(value, fallback, label, lowercase = true) {
  const candidate = (value ?? "").trim() || fallback;
  if (!/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(candidate)) {
    throw new Error(`${label} must be a valid token: ${candidate}`);
  }
  return lowercase ? candidate.toLowerCase() : candidate;
}

function isEnabled(value) {
  const raw = (value ?? "").trim().toLowerCase();
  if (!raw) return false;
  if (TRUE.has(raw)) return true;
  if (FALSE.has(raw)) return false;
  throw new Error(`STEALTH_MODE must be a boolean (true/false): ${value}`);
}

/** Deterministic, secret-derived hexadecimal token. */
function digest(secret, label, length) {
  return createHmac("sha256", secret)
    .update(`scramoff:stealth:${label}`)
    .digest("hex")
    .slice(0, length);
}

/**
 * @param {{
 *   ENGINE_BASE?: string,
 *   FRAME_PREFIX?: string,
 *   BARE_PATH?: string,
 *   API_PREFIX?: string,
 *   SERVICE_WORKER?: string,
 *   VIRTUAL_WASM?: string,
 *   SESSION_HEADER?: string,
 *   CSRF_HEADER?: string,
 *   SESSION_COOKIE_NAME?: string,
 *   STEALTH_MODE?: string,
 *   STEALTH_SECRET?: string,
 * }} [env]
 */
export function resolveEnginePaths(env = process.env) {
  const stealth = isEnabled(env.STEALTH_MODE);
  const secret = (env.STEALTH_SECRET ?? "").trim();
  if (stealth && secret.length < 16) {
    throw new Error(
      "STEALTH_MODE is enabled but STEALTH_SECRET is missing or too short " +
        "(generate one with: openssl rand -hex 32)."
    );
  }

  const engineBase = stealth
    ? `/${digest(secret, "root", 10)}`
    : normaliseBase(env.ENGINE_BASE, DEFAULT_ENGINE_BASE);
  const framePrefix = stealth
    ? `/${digest(secret, "frame", 10)}/`
    : normalisePrefix(env.FRAME_PREFIX, DEFAULT_FRAME_PREFIX);

  const scramjetDir = stealth ? `${engineBase}/${digest(secret, "sjd", 6)}` : `${engineBase}/sj`;
  const controllerDir = stealth
    ? `${engineBase}/${digest(secret, "ctld", 6)}`
    : `${engineBase}/ctl`;

  const scramjetJs = stealth
    ? `${scramjetDir}/${digest(secret, "js", 10)}.js`
    : `${scramjetDir}/scramjet.js`;
  const scramjetWasm = stealth
    ? `${scramjetDir}/${digest(secret, "wasm", 10)}.wasm`
    : `${scramjetDir}/scramjet.wasm`;
  const controllerApi = stealth
    ? `${controllerDir}/${digest(secret, "ctlapi", 10)}.js`
    : `${controllerDir}/controller.api.js`;
  const controllerInject = stealth
    ? `${controllerDir}/${digest(secret, "ctlinj", 10)}.js`
    : `${controllerDir}/controller.inject.js`;
  const controllerSw = stealth
    ? `${controllerDir}/${digest(secret, "ctlsw", 10)}.js`
    : `${controllerDir}/controller.sw.js`;

  const virtualWasm = stealth
    ? `${digest(secret, "vwasm", 10)}.js`
    : normaliseFileName(env.VIRTUAL_WASM, "scramjet.wasm.js", "VIRTUAL_WASM");

  const serviceWorker = stealth
    ? `/${digest(secret, "sw", 10)}/${digest(secret, "swfile", 10)}.js`
    : normaliseUrlPath(env.SERVICE_WORKER, DEFAULT_SERVICE_WORKER, "SERVICE_WORKER");

  const barePath = stealth
    ? `/${digest(secret, "bare", 10)}/`
    : normaliseTrailingPath(env.BARE_PATH, DEFAULT_BARE_PATH, "BARE_PATH");
  const apiPrefix = stealth
    ? `/${digest(secret, "api", 10)}/`
    : normaliseTrailingPath(env.API_PREFIX, DEFAULT_API_PREFIX, "API_PREFIX");

  const sessionHeader = stealth
    ? `x-${digest(secret, "hdr", 6)}-${digest(secret, "hdr2", 4)}`
    : normaliseToken(env.SESSION_HEADER, DEFAULT_SESSION_HEADER, "SESSION_HEADER");
  const csrfHeader = stealth
    ? `x-${digest(secret, "csrf", 6)}-${digest(secret, "csrf2", 4)}`
    : normaliseToken(env.CSRF_HEADER, DEFAULT_CSRF_HEADER, "CSRF_HEADER");
  const cookieName = stealth
    ? digest(secret, "cookie", 12)
    : normaliseToken(env.SESSION_COOKIE_NAME, DEFAULT_COOKIE_NAME, "SESSION_COOKIE_NAME", false);

  return {
    stealth,
    engineBase,
    controllerBase: engineBase,
    framePrefix,
    scramjetJs,
    scramjetWasm,
    controllerApi,
    controllerInject,
    controllerSw,
    virtualWasm,
    /** Directories (relative to the client build root) holding engine assets. */
    directories: {
      scramjet: scramjetDir.replace(/^\//, ""),
      controller: controllerDir.replace(/^\//, ""),
    },
    /** Absolute URL of the service worker scope. */
    serviceWorker,
    /** Bare-server v3 mount path. */
    barePath,
    /** JSON API prefix. */
    apiPrefix,
    /** Session token header (neutral under stealth). */
    sessionHeader,
    /** CSRF header (neutral under stealth). */
    csrfHeader,
    /** Session cookie name (neutral under stealth). */
    cookieName,
  };
}
