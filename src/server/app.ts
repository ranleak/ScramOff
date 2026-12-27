/**
 * HTTP application.
 *
 * A single Node.js `http.Server` serves four things:
 *
 *   1. the ScramOff shell (SPA routes) and its hashed assets;
 *   2. the proxy engine assets (Scramjet + reference controller), integrity
 *      checked against the build manifest;
 *   3. the JSON API (`/api/*`);
 *   4. the guarded proxy transport mount (`/bare/v3/` by default).
 *
 * Routes are matched explicitly; there is no filesystem lookup based on raw
 * request paths, so there is no path traversal or open-redirect surface in the
 * router itself.
 */

import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { Duplex } from "node:stream";
import { readFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";

import type { PublicConfig } from "../shared/types";
import { DEFAULT_PRIVACY_SETTINGS } from "../shared/types";
import type { ServerConfig } from "./config";
import { createLogger, type Logger } from "./logger";
import { Metrics } from "./metrics";
import { loadBuildMeta, verifyIntegrity, type BuildMeta, type EnginePaths } from "./integrity";
import { loadShell, type Shell } from "./shell";
import { securityHeaders } from "./security/headers";
import { PeriodBudget, Semaphore, SlidingWindowLimiter } from "./security/rate-limit";
import { SessionService, parseCookies } from "./security/session";
import { sendError, sendErrorPage } from "./http/respond";
import { notModified, resolveStaticFile, sendFile } from "./http/static";
import type { RequestContext } from "./http/context";
import { createProxyMount, resolveOrigin, type ProxyMount } from "./proxy/mount";
import { handleApi, sendRobots, sendSecurityTxt, type ApiDeps } from "./routes/api";

const SPA_ROUTES = new Set(["/", "/browse", "/about", "/settings", "/privacy"]);

export interface App {
  server: Server;
  config: ServerConfig;
  logger: Logger;
  meta: BuildMeta;
  proxy: ProxyMount;
  /** Resolved once the server is listening. */
  close(): Promise<void>;
}

export interface CreateAppOptions {
  config: ServerConfig;
  logger?: Logger;
  /** Skip listening; used by tests. */
  metrics?: Metrics;
}

export async function createApp(options: CreateAppOptions): Promise<App> {
  const logger = options.logger ?? createLogger(options.config.logLevel);
  const metrics = options.metrics ?? new Metrics();

  const meta = await loadBuildMeta(options.config.buildMetaPath);
  const config = applyManifestPaths(options.config, meta.paths);
  if (options.config.stealth.enabled !== config.stealth.enabled) {
    logger.warn("STEALTH_MODE does not match the build manifest; the manifest is authoritative", {
      configured: options.config.stealth.enabled,
      built: config.stealth.enabled,
    });
  }

  const integrity = await verifyIntegrity(config.clientDir, meta);
  const integrityOk = integrity.missing.length === 0 && integrity.mismatched.length === 0;
  if (!integrityOk) {
    const detail = {
      missing: integrity.missing.slice(0, 5),
      mismatched: integrity.mismatched.slice(0, 5).map((entry) => entry.file),
    };
    if (config.integrityStrict) {
      throw new Error(
        `Asset integrity check failed (${integrity.missing.length} missing, ${integrity.mismatched.length} modified): ${JSON.stringify(detail)}`
      );
    }
    logger.warn("asset integrity check failed (strict mode disabled)", detail);
  } else {
    logger.info("asset integrity verified", { files: integrity.checked });
  }

  /**
   * In development the client is rebuilt underneath a running server, so the
   * shell is re-read for every request. Production reads it once at boot: the
   * build manifest is verified at that point and the assets cannot change
   * without a restart (see docs/DEPLOYMENT.md).
   */
  let shell = await loadShell(config.clientDir, meta);
  async function currentShell() {
    if (config.environment !== "development") return shell;
    shell = await loadShell(config.clientDir, meta);
    return shell;
  }
  const extraBlocklist = await loadExtraBlocklist(config.blocklistFilePath, logger);

  const sessionService = new SessionService({
    secret: config.session.secret,
    ttlSeconds: config.session.ttlSeconds,
    bindToClientAddress: config.session.bindToClientAddress,
  });

  const sessionMints = new SlidingWindowLimiter({
    limit: config.limits.sessionMintsPerMinute,
    windowMs: 60_000,
  });
  const sessionRequests = new SlidingWindowLimiter({
    limit: config.limits.sessionRequestsPerMinute,
    windowMs: 60_000,
  });
  const ipRequests = new SlidingWindowLimiter({
    limit: config.limits.ipRequestsPerMinute,
    windowMs: 60_000,
  });
  const upgradeRequests = new SlidingWindowLimiter({
    limit: config.limits.upgradeRequestsPerMinute,
    windowMs: 60_000,
  });
  const dailyBudget = new PeriodBudget(config.limits.globalDailyRequests);
  const concurrency = new Semaphore(config.limits.maxConcurrentRequests);

  const publicConfig: PublicConfig = {
    app: {
      name: "ScramOff",
      version: meta.version,
      buildTime: meta.builtAt,
      environment: config.environment,
    },
    engine: meta.engine,
    transport: {
      bareUrl: config.proxy.barePath,
      framePrefix: meta.paths.framePrefix,
      apiPrefix: config.apiPrefix,
    },
    stealth: {
      enabled: config.stealth.enabled,
    },
    privacy: {
      defaults: DEFAULT_PRIVACY_SETTINGS,
      blocklist: extraBlocklist,
      sessionRequired: config.session.requireSession,
    },
    limits: {
      requestsPerMinute: config.limits.sessionRequestsPerMinute,
      ipRequestsPerMinute: config.limits.ipRequestsPerMinute,
      concurrentRequests: config.limits.maxConcurrentRequests,
    },
    session: { ttlSeconds: config.session.ttlSeconds },
    links: { repository: config.repositoryUrl },
  };

  const proxy = createProxyMount({
    config,
    logger,
    onRequest: ({ admitted, reason }) => {
      metrics.increment(admitted ? "proxy.admitted" : `proxy.rejected.${reason ?? "unknown"}`);
    },
  });

  const apiDeps: ApiDeps = {
    buildMeta: {
      version: meta.version,
      builtAt: meta.builtAt,
      engine: meta.engine,
    },
    config: publicConfig,
    session: sessionService,
    limits: { sessionMints },
    metrics,
    adminToken: config.adminToken,
    integrity: { ok: integrityOk, checked: integrity.checked },
    bareUrl: config.proxy.barePath,
    apiPrefix: config.apiPrefix,
    sessionTtlSeconds: config.session.ttlSeconds,
    cookieName: config.session.cookieName,
    csrfHeaderName: config.session.csrfHeaderName,
    requireSession: config.session.requireSession,
  };

  /** Sparkline-style ETag lookup for static responses. */
  const etags = new Map<string, string>();
  for (const [relativePath, info] of Object.entries(meta.files)) {
    etags.set(relativePath, info.sha256.slice(0, 32));
  }

  const enginePrefixes = unique([
    withSlash(meta.paths.engineBase),
    withSlash(meta.paths.controllerBase),
  ]);

  const server = createServer((req, res) => {
    void handleRequest(req, res).catch((error) => {
      logger.error("unhandled request error", { error });
      if (!res.headersSent) {
        sendError(res, 500, "internal_error", "An unexpected error occurred.");
      } else {
        res.destroy();
      }
    });
  });

  server.on("upgrade", (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    handleUpgrade(req, socket, head);
  });

  // Slow-loris protection: drop sockets that never finish their headers.
  server.headersTimeout = 20_000;
  server.requestTimeout = 120_000;
  server.keepAliveTimeout = 30_000;
  server.maxHeadersCount = 128;

  async function handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): Promise<void> {
    socket.on("error", () => socket.destroy());
    try {
      const origin = resolveOrigin(req, config);
      if (!proxy.shouldRoute(req)) {
        socket.destroy();
        return;
      }
      if (config.session.requireSession) {
        const token = proxyToken(req, config.session.headerName);
        if (!token) {
          rejectUpgrade(socket, 401, "session_required");
          return;
        }
      }
      const perIp = upgradeRequests.consume(`ip:${clientAddress(req, config)}`);
      if (!perIp.allowed) {
        metrics.increment("proxy.upgrade_rate_limited");
        rejectUpgrade(socket, 429, "rate_limited");
        return;
      }
      if (!concurrency.tryAcquire()) {
        metrics.increment("proxy.concurrency_rejected");
        rejectUpgrade(socket, 503, "overloaded");
        return;
      }
      socket.once("close", () => concurrency.release());
      void origin;
      await proxy.routeUpgrade(req, socket, head);
    } catch (error) {
      logger.error("upgrade failed", { error });
      socket.destroy();
    }
  }

  async function handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const ctx = buildContext(req, res);

    // Security headers that must apply to *every* response. Route handlers may
    // override individual values (the shell adds a CSP, engine assets relax
    // CORP for the service worker).
    const baseHeaders = securityHeaders("static", {
      secure: ctx.secure,
      development: config.environment === "development",
      allowEmbedding: config.allowEmbedding,
    });
    for (const [name, value] of Object.entries(baseHeaders)) {
      res.setHeader(name, value);
    }
    res.setHeader("X-Request-Id", ctx.requestId);

    const pathname = ctx.url.pathname;

    if (proxy.shouldRoute(req)) {
      return handleProxyRequest(ctx);
    }

    if (pathname.startsWith(config.apiPrefix)) {
      const handled = await handleApi(ctx, apiDeps);
      if (!handled) sendError(res, 404, "not_found", "Unknown API endpoint.");
      return;
    }

    if (pathname === meta.paths.serviceWorker) {
      return serveFile(ctx, meta.paths.serviceWorker.slice(1), "no-cache", undefined, {
        "Service-Worker-Allowed": "/",
        "Content-Type": "text/javascript; charset=utf-8",
      });
    }

    if (pathname === "/.well-known/security.txt") {
      attachHeaders(res, "static", ctx);
      sendSecurityTxt(res, {
        contact: "mailto:security@example.invalid",
        repository: config.repositoryUrl,
      });
      return;
    }

    if (pathname === "/robots.txt") {
      attachHeaders(res, "static", ctx);
      sendRobots(res);
      return;
    }

    if (SPA_ROUTES.has(pathname) || pathname === "/index.html") {
      if (ctx.method !== "GET" && ctx.method !== "HEAD") {
        sendError(res, 405, "method_not_allowed", "This endpoint only accepts GET.", {
          headers: { Allow: "GET, HEAD" },
        });
        return;
      }
      return serveShell(ctx);
    }

    if (enginePrefixes.some((prefix) => pathname.startsWith(prefix))) {
      return serveEngineAsset(ctx);
    }

    if (
      pathname.startsWith("/assets/") ||
      pathname === "/favicon.svg" ||
      pathname === "/manifest.webmanifest"
    ) {
      const cache =
        pathname.startsWith("/assets/") && /-[A-Za-z0-9_-]{8,}\./.test(pathname)
          ? "public, max-age=31536000, immutable"
          : "public, max-age=3600, must-revalidate";
      return serveFile(ctx, pathname.slice(1), cache);
    }

    // Unknown path: HTML for documents, JSON for everything else.
    if (ctx.wantsHtml) {
      sendErrorPage(
        res,
        404,
        "Page not found",
        "That page does not exist in ScramOff. Proxied sites live inside the browser view.",
        ctx.requestId
      );
    } else {
      sendError(res, 404, "not_found", "Not found.");
    }
  }

  async function handleProxyRequest(ctx: RequestContext): Promise<void> {
    if (config.session.requireSession) {
      const token = ctx.session?.token ?? proxyToken(ctx.req, config.session.headerName);
      if (!token) {
        metrics.increment("proxy.rejected.no_session");
        sendError(ctx.res, 401, "session_required", "A ScramOff session is required.");
        return;
      }
    }

    const perIp = ipRequests.consume(`ip:${ctx.ip}`);
    if (!perIp.allowed) {
      metrics.increment("proxy.rejected.ip_rate_limited");
      sendError(ctx.res, 429, "rate_limited", "Too many proxy requests from this network.", {
        retryAfterMs: perIp.retryAfterMs,
      });
      return;
    }
    const perSession = sessionRequests.consume(ctx.session?.key ?? `ip:${ctx.ip}`);
    if (!perSession.allowed) {
      metrics.increment("proxy.rejected.session_rate_limited");
      sendError(ctx.res, 429, "rate_limited", "Too many proxy requests for this session.", {
        retryAfterMs: perSession.retryAfterMs,
      });
      return;
    }
    const budget = dailyBudget.consume(1);
    if (!budget.allowed) {
      metrics.increment("proxy.rejected.daily_budget");
      sendError(ctx.res, 429, "budget_exhausted", "This proxy instance reached its daily budget.");
      return;
    }
    if (!concurrency.tryAcquire()) {
      metrics.increment("proxy.rejected.overloaded");
      ipRequests.refund(`ip:${ctx.ip}`);
      sendError(
        ctx.res,
        503,
        "overloaded",
        "The proxy is handling too many requests. Retry shortly.",
        {
          headers: { "Retry-After": "1" },
        }
      );
      return;
    }
    ctx.res.once("close", () => concurrency.release());

    await proxy.routeHttp(ctx.req, ctx.res);
  }

  async function serveShell(ctx: RequestContext): Promise<void> {
    const current = await currentShell();
    attachHeaders(ctx.res, "app", ctx);
    ctx.res.setHeader("Cache-Control", "no-cache");
    ctx.res.setHeader("ETag", current.etag);
    if (ctx.req.headers["if-none-match"] === current.etag) {
      ctx.res.writeHead(304);
      ctx.res.end();
      return;
    }
    ctx.res.setHeader("Content-Type", "text/html; charset=utf-8");
    ctx.res.setHeader("Content-Length", String(Buffer.byteLength(current.html)));
    ctx.res.writeHead(200);
    if (ctx.req.method === "HEAD") ctx.res.end();
    else ctx.res.end(current.html);
  }

  async function serveEngineAsset(ctx: RequestContext): Promise<void> {
    attachHeaders(ctx.res, "engine", ctx);
    await serveFile(ctx, ctx.url.pathname.slice(1), "public, max-age=0, must-revalidate");
  }

  async function serveFile(
    ctx: RequestContext,
    relativePath: string,
    cacheControl: string,
    extra?: Record<string, string>,
    extraHeaders?: Record<string, string | undefined>
  ): Promise<void> {
    const file = await resolveStaticFile(`/${relativePath}`, {
      root: config.clientDir,
      etags,
      acceptEncoding: ctx.req.headers["accept-encoding"],
    });
    if (!file) {
      if (ctx.wantsHtml) {
        sendErrorPage(ctx.res, 404, "Asset not found", "That file is not part of this build.");
      } else {
        sendError(ctx.res, 404, "not_found", "Not found.");
      }
      return;
    }

    if (extraHeaders) {
      for (const [name, value] of Object.entries(extraHeaders)) {
        if (value !== undefined) ctx.res.setHeader(name, value);
      }
    }
    if (notModified(ctx.req, file.etag, file.mtimeMs)) {
      ctx.res.writeHead(304, {
        ETag: file.etag,
        "Cache-Control": cacheControl,
      });
      ctx.res.end();
      return;
    }
    sendFile(ctx.req, ctx.res, file, {
      cacheControl,
      headOnly: ctx.req.method === "HEAD",
      ...(extra ? { extraHeaders: extra } : {}),
    });
  }

  function attachHeaders(
    res: ServerResponse,
    profile: "app" | "engine" | "static",
    ctx: RequestContext
  ): void {
    const headers = securityHeaders(profile, {
      secure: ctx.secure,
      development: config.environment === "development",
      allowEmbedding: config.allowEmbedding,
    });
    for (const [name, value] of Object.entries(headers)) {
      res.setHeader(name, value);
    }
  }

  function buildContext(req: IncomingMessage, res: ServerResponse): RequestContext {
    const origin = resolveOrigin(req, config);
    const secure = origin.startsWith("https:");
    const headers: Record<string, string | undefined> = {};
    for (const [name, value] of Object.entries(req.headers)) {
      headers[name.toLowerCase()] = Array.isArray(value) ? value[0] : value;
    }
    const userAgent = headers["user-agent"] ?? "";
    const ip = clientAddress(req, config);
    const cookies = parseCookies(headers.cookie);
    const token = cookies.get(config.session.cookieName);
    const session = token ? sessionService.verify(token, { clientAddress: ip, userAgent }) : null;

    let url: URL;
    try {
      url = new URL(req.url ?? "/", origin);
    } catch {
      url = new URL("/", origin);
    }

    const accept = headers.accept ?? "";
    const wantsHtml =
      req.method === "GET" && (accept.includes("text/html") || accept === "*/*" || accept === "");
    const requestId = randomBytes(6).toString("hex");

    return {
      req,
      res,
      method: req.method ?? "GET",
      url,
      headers,
      readJson: async <T>(limitBytes = 16 * 1024) => readJsonBody<T>(req, limitBytes),
      ip,
      origin,
      userAgent,
      session,
      requestId,
      logger: logger.child({ requestId }),
      secure,
      wantsHtml,
    };
  }

  const close = async (): Promise<void> => {
    proxy.close();
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections?.();
    });
  };

  return { server, config, logger, meta, proxy, close };
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

function withSlash(value: string): string {
  return value.endsWith("/") ? value : `${value}/`;
}

/**
 * Resolve the identifiers shared by the client and server.
 *
 * A low-observability manifest is authoritative: mixing a runtime path or
 * header with the client's compiled fingerprint would break the app. For a
 * normal build, preserve an explicitly different runtime value for backwards
 * compatibility. A value equal to the standard default is treated as
 * unspecified, which lets a custom build-time value in the manifest take
 * effect. Older manifests simply fall back to the configured values.
 */
function applyManifestPaths(config: ServerConfig, paths: EnginePaths): ServerConfig {
  const stealth = paths.stealth ?? config.stealth.enabled;
  const resolveIdentifier = (
    manifestValue: string | undefined,
    runtimeValue: string,
    defaultValue: string
  ): string =>
    !stealth && runtimeValue !== defaultValue ? runtimeValue : manifestValue || runtimeValue;

  return {
    ...config,
    session: {
      ...config.session,
      cookieName: resolveIdentifier(
        paths.cookieName,
        config.session.cookieName,
        "scramoff_session"
      ),
      headerName: resolveIdentifier(
        paths.sessionHeader,
        config.session.headerName,
        "x-scramoff-session"
      ),
      csrfHeaderName: resolveIdentifier(
        paths.csrfHeader,
        config.session.csrfHeaderName,
        "x-scramoff-csrf"
      ),
    },
    proxy: {
      ...config.proxy,
      barePath: resolveIdentifier(paths.barePath, config.proxy.barePath, "/bare/v3/"),
    },
    apiPrefix: resolveIdentifier(paths.apiPrefix, config.apiPrefix, "/api/"),
    stealth: { enabled: stealth },
  };
}

/** Client address resolution that cannot be spoofed unless explicitly trusted. */
export function clientAddress(req: IncomingMessage, config: ServerConfig): string {
  if (config.trustProxy) {
    const forwarded = req.headers["cf-connecting-ip"] ?? req.headers["x-real-ip"];
    const chain = req.headers["x-forwarded-for"];
    const candidate =
      typeof forwarded === "string"
        ? forwarded.trim()
        : typeof chain === "string"
          ? chain.split(",").at(-1)?.trim()
          : undefined;
    if (candidate && candidate.length > 0 && candidate.length < 64) return candidate;
  }
  return req.socket.remoteAddress ?? "unknown";
}

/** Session token presented as a header (bare transport) or cookie (WS upgrade). */
export function proxyToken(req: IncomingMessage, headerName = "x-scramoff-session"): string | null {
  const header = req.headers[headerName.toLowerCase()];
  if (typeof header === "string" && header.length > 0 && header.length < 4096) {
    return header;
  }
  const authorization = req.headers.authorization;
  if (typeof authorization === "string" && authorization.startsWith("Bearer ")) {
    const token = authorization.slice(7).trim();
    if (token.length > 0) return token;
  }
  return null;
}

function rejectUpgrade(socket: Duplex, status: number, code: string): void {
  const body = JSON.stringify({ error: { code } });
  const reason =
    status === 401
      ? "Unauthorized"
      : status === 403
        ? "Forbidden"
        : status === 429
          ? "Too Many Requests"
          : "Service Unavailable";
  socket.write(
    `HTTP/1.1 ${status} ${reason}\r\n` +
      "Content-Type: application/json; charset=utf-8\r\n" +
      `Content-Length: ${Buffer.byteLength(body)}\r\n` +
      "Connection: close\r\n\r\n" +
      body
  );
  socket.end();
}

async function readJsonBody<T>(req: IncomingMessage, limitBytes: number): Promise<T | null> {
  const contentType = req.headers["content-type"] ?? "";
  if (!contentType.includes("application/json")) return null;
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buffer = chunk as Buffer;
    total += buffer.length;
    if (total > limitBytes) {
      throw Object.assign(new Error("Request body too large"), { status: 413 });
    }
    chunks.push(buffer);
  }
  if (total === 0) return null;
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as T;
  } catch {
    return null;
  }
}

async function loadExtraBlocklist(path: string | null, logger: Logger): Promise<string[]> {
  if (!path) return [];
  try {
    const raw = await readFile(path, "utf8");
    return raw
      .split(/\r?\n/)
      .map((line) => line.trim().toLowerCase())
      .filter((line) => line.length > 0 && !line.startsWith("#"))
      .filter((line) => /^[a-z0-9.*-]+$/.test(line))
      .slice(0, 5000);
  } catch (error) {
    logger.warn("could not read BLOCKLIST_FILE; continuing without it", {
      path,
      error,
    });
    return [];
  }
}
