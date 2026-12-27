/**
 * Runtime configuration.
 *
 * Every value comes from the environment with a safe default. Invalid values
 * fail fast at boot instead of silently degrading security posture — a proxy
 * that starts with an unexpected configuration is more dangerous than one that
 * refuses to start.
 */

import { randomBytes } from "node:crypto";
import { isAbsolute, resolve } from "node:path";

export interface ServerConfig {
  environment: "production" | "development";
  host: string;
  port: number;
  /** Absolute public origin, e.g. `https://proxy.example.com`. Optional. */
  publicOrigin: string | null;
  trustProxy: boolean;
  logLevel: "debug" | "info" | "warn" | "error" | "silent";
  /** Directory containing the built client (static assets + index.html). */
  clientDir: string;
  /** Build metadata written by `scripts/build.mjs`. */
  buildMetaPath: string;
  session: {
    secret: Buffer;
    secretIsEphemeral: boolean;
    ttlSeconds: number;
    bindToClientAddress: boolean;
    cookieName: string;
    /** Header that carries the session token on proxy requests. */
    headerName: string;
    /** Header that carries the CSRF token on state-changing API calls. */
    csrfHeaderName: string;
    cookieSecure: "auto" | true | false;
    requireSession: boolean;
  };
  /**
   * Experimental low-observability profile. The concrete identifiers come from
   * the build manifest (`meta.paths`); this flag only records that the
   * operator asked for the profile and drives the UI disclosure.
   */
  stealth: {
    enabled: boolean;
  };
  /**
   * JSON API prefix. The build manifest supplies it for the experimental
   * profile; normal builds retain explicit runtime overrides.
   */
  apiPrefix: string;
  limits: {
    sessionRequestsPerMinute: number;
    ipRequestsPerMinute: number;
    sessionMintsPerMinute: number;
    maxConcurrentRequests: number;
    maxRequestBodyBytes: number;
    upgradeRequestsPerMinute: number;
    /** 0 disables the global daily budget. */
    globalDailyRequests: number;
  };
  proxy: {
    /** Path the bare-server v3 protocol is mounted on. */
    barePath: string;
    blockPrivateNetworks: boolean;
    allowedHosts: string[];
    blockedHosts: string[];
    /** Allow operator-defined destination ports; empty means any port. */
    allowedPorts: number[];
    /** Require an `Origin`/`Sec-Fetch-Site` header check for proxy traffic. */
    enforceOrigin: boolean;
  };
  adminToken: string | null;
  /**
   * Allow the app shell to be framed by another origin. Off by default: a framed
   * proxy can be click-jacked into spending a visitor's session. Intended only
   * for local demos and hosted preview panes.
   */
  allowEmbedding: boolean;
  integrityStrict: boolean;
  blocklistFilePath: string | null;
  repositoryUrl: string;
}

const TRUE = new Set(["1", "true", "yes", "on"]);
const FALSE = new Set(["0", "false", "no", "off"]);

function bool(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const value = raw.trim().toLowerCase();
  if (TRUE.has(value)) return true;
  if (FALSE.has(value)) return false;
  throw new Error(`Invalid boolean for ${name}: ${raw}`);
}

function int(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || !Number.isInteger(value)) {
    throw new Error(`Invalid integer for ${name}: ${raw}`);
  }
  if (value < min || value > max) {
    throw new Error(`${name} must be between ${min} and ${max} (got ${value})`);
  }
  return value;
}

function list(name: string): string[] {
  const raw = process.env[name];
  if (!raw) return [];
  return raw
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
}

function oneOf<T extends string>(name: string, allowed: readonly T[], fallback: T): T {
  const raw = process.env[name]?.trim().toLowerCase();
  if (!raw) return fallback;
  if (!(allowed as readonly string[]).includes(raw)) {
    throw new Error(`${name} must be one of: ${allowed.join(", ")}`);
  }
  return raw as T;
}

/** HTTP header names are tokens; reject anything that could smuggle a header. */
function normaliseHeaderName(value: string, name: string): string {
  const candidate = value.trim();
  if (!candidate || !/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(candidate)) {
    throw new Error(`${name} must be a valid HTTP header name: ${value}`);
  }
  return candidate.toLowerCase();
}

function normalisePath(value: string, fallback: string): string {
  const candidate = value.trim() || fallback;
  if (!candidate.startsWith("/")) {
    throw new Error(`Paths must start with "/": ${candidate}`);
  }
  if (candidate.includes("..") || candidate.includes("\\")) {
    throw new Error(`Paths may not contain traversal sequences: ${candidate}`);
  }
  return candidate.endsWith("/") ? candidate : `${candidate}/`;
}

/** Overrides allow partial nested objects (handy for tests and embedding). */
export type ConfigOverrides = {
  [K in keyof ServerConfig]?: ServerConfig[K] extends object
    ? Partial<ServerConfig[K]>
    : ServerConfig[K];
};

export function loadConfig(overrides: ConfigOverrides = {}): ServerConfig {
  const environment = process.env.NODE_ENV === "development" ? "development" : "production";

  const rawSecret = process.env.SESSION_SECRET?.trim();
  const overrideSecret = overrides.session?.secret;
  let secret: Buffer;
  let secretIsEphemeral = false;
  if (overrideSecret) {
    if (overrideSecret.length < 32) {
      throw new Error("SESSION_SECRET must be at least 32 characters.");
    }
    secret = overrideSecret;
  } else if (rawSecret && rawSecret.length >= 32) {
    secret = Buffer.from(rawSecret, "utf8");
  } else if (rawSecret) {
    throw new Error(
      "SESSION_SECRET must be at least 32 characters. Generate one with: openssl rand -hex 32"
    );
  } else {
    if (environment === "production" && process.env.SCRAMOFF_ALLOW_EPHEMERAL_SECRET !== "true") {
      throw new Error(
        "SESSION_SECRET is required in production. Generate one with: openssl rand -hex 32"
      );
    }
    secret = randomBytes(32);
    secretIsEphemeral = true;
  }

  const publicOrigin = process.env.PUBLIC_ORIGIN?.trim() || null;
  if (publicOrigin) {
    const parsed = new URL(publicOrigin);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      throw new Error("PUBLIC_ORIGIN must be an http(s) URL");
    }
    if (parsed.pathname !== "/" || parsed.search || parsed.hash) {
      throw new Error("PUBLIC_ORIGIN must be an origin only (no path)");
    }
  }

  const cookieSecureEnv = process.env.SESSION_COOKIE_SECURE?.trim().toLowerCase() ?? "auto";
  const cookieSecure: "auto" | boolean =
    cookieSecureEnv === "auto"
      ? "auto"
      : cookieSecureEnv === "true"
        ? true
        : cookieSecureEnv === "false"
          ? false
          : (() => {
              throw new Error("SESSION_COOKIE_SECURE must be auto, true or false");
            })();

  const blocklistFile = process.env.BLOCKLIST_FILE?.trim();

  const config: ServerConfig = {
    environment,
    host: process.env.HOST?.trim() || "0.0.0.0",
    port: int("PORT", 8787, 1, 65535),
    publicOrigin,
    trustProxy: bool("TRUST_PROXY", false),
    logLevel: oneOf("LOG_LEVEL", ["debug", "info", "warn", "error", "silent"] as const, "info"),
    clientDir: resolve(process.env.CLIENT_DIR?.trim() || "dist/client"),
    buildMetaPath: resolve(process.env.BUILD_META?.trim() || "dist/build-meta.json"),
    session: {
      secret,
      secretIsEphemeral,
      ttlSeconds: int("SESSION_TTL_SECONDS", 12 * 60 * 60, 60, 7 * 24 * 60 * 60),
      bindToClientAddress: bool("SESSION_BIND_ADDRESS", true),
      cookieName: process.env.SESSION_COOKIE_NAME?.trim() || "scramoff_session",
      headerName: normaliseHeaderName(
        process.env.SESSION_HEADER?.trim() || "x-scramoff-session",
        "SESSION_HEADER"
      ),
      csrfHeaderName: normaliseHeaderName(
        process.env.CSRF_HEADER?.trim() || "x-scramoff-csrf",
        "CSRF_HEADER"
      ),
      cookieSecure,
      requireSession: bool("PROXY_REQUIRE_SESSION", true),
    },
    stealth: {
      enabled: bool("STEALTH_MODE", false),
    },
    apiPrefix: normalisePath(process.env.API_PREFIX ?? "/api/", "/api/"),
    limits: {
      sessionRequestsPerMinute: int("RATE_LIMIT_SESSION_RPM", 900, 10, 100_000),
      ipRequestsPerMinute: int("RATE_LIMIT_IP_RPM", 1800, 10, 200_000),
      sessionMintsPerMinute: int("RATE_LIMIT_SESSION_MINTS", 30, 1, 1000),
      maxConcurrentRequests: int("MAX_CONCURRENT_REQUESTS", 64, 1, 4096),
      maxRequestBodyBytes: int("MAX_REQUEST_BODY_BYTES", 16 * 1024 * 1024, 1024, 512 * 1024 * 1024),
      upgradeRequestsPerMinute: int("RATE_LIMIT_UPGRADE_RPM", 120, 1, 10_000),
      globalDailyRequests: int("GLOBAL_DAILY_REQUESTS", 0, 0, 1_000_000_000),
    },
    proxy: {
      barePath: normalisePath(process.env.BARE_PATH ?? "/bare/v3/", "/bare/v3/"),
      blockPrivateNetworks: bool("PROXY_BLOCK_PRIVATE_NETWORKS", true),
      allowedHosts: list("PROXY_ALLOWED_HOSTS"),
      blockedHosts: list("PROXY_BLOCKED_HOSTS"),
      allowedPorts: list("PROXY_ALLOWED_PORTS")
        .map((value) => Number(value))
        .filter((value) => Number.isInteger(value) && value > 0 && value <= 65535),
      enforceOrigin: bool("PROXY_ENFORCE_ORIGIN", true),
    },
    adminToken: process.env.ADMIN_TOKEN?.trim() || null,
    allowEmbedding: bool("ALLOW_EMBEDDING", false),
    integrityStrict: bool("INTEGRITY_STRICT", environment === "production"),
    blocklistFilePath: blocklistFile
      ? isAbsolute(blocklistFile)
        ? blocklistFile
        : resolve(blocklistFile)
      : null,
    repositoryUrl: process.env.REPOSITORY_URL?.trim() || "https://github.com/ranleak/ScramOff",
  };

  if (config.adminToken && config.adminToken.length < 24) {
    throw new Error("ADMIN_TOKEN must be at least 24 characters.");
  }

  return {
    ...config,
    ...overrides,
    session: { ...config.session, ...overrides.session },
    limits: { ...config.limits, ...overrides.limits },
    proxy: { ...config.proxy, ...overrides.proxy },
    stealth: { ...config.stealth, ...overrides.stealth },
    apiPrefix: overrides.apiPrefix ?? config.apiPrefix,
  };
}
