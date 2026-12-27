/**
 * JSON API.
 *
 * Everything here is same-origin only:
 *  - no CORS headers are ever emitted, so cross-origin scripts cannot read
 *    responses;
 *  - `Origin` / `Sec-Fetch-Site` are validated on every state-changing call;
 *  - state-changing calls also require the CSRF token derived from the session.
 */

import type { ServerResponse } from "node:http";
import type { PublicConfig } from "../../shared/types";
import type { RequestContext } from "../http/context";
import { sendError, sendJson } from "../http/respond";
import { serializeCookie } from "../security/session";
import { checkOrigin, safeCompare } from "../security/origin";

export interface ApiDeps {
  buildMeta: {
    version: string;
    builtAt: string;
    engine: { name: string; version: string; build: string };
  };
  config: PublicConfig;
  session: import("../security/session").SessionService;
  limits: {
    sessionMints: import("../security/rate-limit").SlidingWindowLimiter;
  };
  metrics: import("../metrics").Metrics;
  adminToken: string | null;
  integrity: { ok: boolean; checked: number };
  bareUrl: string;
  apiPrefix: string;
  sessionTtlSeconds: number;
  cookieName: string;
  csrfHeaderName: string;
  requireSession: boolean;
}

export async function handleApi(ctx: RequestContext, deps: ApiDeps): Promise<boolean> {
  const { pathname } = ctx.url;
  const prefix = deps.apiPrefix;
  if (!pathname.startsWith(prefix)) return false;
  const route = pathname.slice(prefix.length);

  const origin = checkOrigin(
    {
      origin: ctx.headers.origin,
      secFetchSite: ctx.headers["sec-fetch-site"],
      referer: ctx.headers.referer,
    },
    ctx.origin,
    { strict: false }
  );

  if (!origin.ok) {
    deps.metrics.increment("api.cross_site_blocked");
    sendError(ctx.res, 403, "cross_site_blocked", "Cross-site API requests are not allowed.");
    return true;
  }

  switch (route) {
    case "health":
      return health(ctx, deps);
    case "config":
      return publicConfig(ctx, deps);
    case "session":
      return mintSession(ctx, deps);
    case "session/rotate":
      return rotateSession(ctx, deps);
    case "metrics":
      return adminMetrics(ctx, deps);
    default:
      sendError(ctx.res, 404, "not_found", "Unknown API endpoint.");
      return true;
  }
}

function health(ctx: RequestContext, deps: ApiDeps): boolean {
  sendJson(ctx.res, deps.integrity.ok ? 200 : 503, {
    status: deps.integrity.ok ? "ok" : "degraded",
    version: deps.buildMeta.version,
    builtAt: deps.buildMeta.builtAt,
    engine: deps.buildMeta.engine,
    integrity: { ok: deps.integrity.ok, files: deps.integrity.checked },
  });
  return true;
}

function publicConfig(ctx: RequestContext, deps: ApiDeps): boolean {
  sendJson(ctx.res, 200, deps.config);
  return true;
}

async function mintSession(ctx: RequestContext, deps: ApiDeps): Promise<boolean> {
  const limit = deps.limits.sessionMints.consume(`ip:${ctx.ip}`);
  if (!limit.allowed) {
    deps.metrics.increment("session.rate_limited");
    sendError(ctx.res, 429, "rate_limited", "Too many session requests. Try again shortly.", {
      retryAfterMs: limit.retryAfterMs,
    });
    return true;
  }

  const session = deps.session.issue({
    clientAddress: ctx.ip,
    userAgent: ctx.userAgent,
  });
  deps.metrics.increment("session.minted");

  ctx.res.setHeader(
    "Set-Cookie",
    serializeCookie({
      name: deps.cookieName,
      value: session.token,
      maxAgeSeconds: deps.sessionTtlSeconds,
      secure: ctx.secure,
      httpOnly: true,
      sameSite: "Strict",
    })
  );

  sendJson(ctx.res, 200, {
    token: session.token,
    csrf: session.csrf,
    expiresAt: new Date(session.claims.exp * 1000).toISOString(),
    bareUrl: deps.bareUrl,
    sessionRequired: deps.requireSession,
    limits: deps.config.limits,
  });
  return true;
}

async function rotateSession(ctx: RequestContext, deps: ApiDeps): Promise<boolean> {
  if (!requireSameOrigin(ctx, deps)) return true;

  const csrfHeader = ctx.headers[deps.csrfHeaderName];
  if (!deps.session.verifyCsrf(ctx.session, csrfHeader)) {
    deps.metrics.increment("session.csrf_rejected");
    sendError(ctx.res, 403, "csrf_failed", "Missing or invalid CSRF token.");
    return true;
  }

  const limit = deps.limits.sessionMints.consume(`ip:${ctx.ip}`);
  if (!limit.allowed) {
    sendError(ctx.res, 429, "rate_limited", "Too many session requests.", {
      retryAfterMs: limit.retryAfterMs,
    });
    return true;
  }

  const session = deps.session.issue({
    clientAddress: ctx.ip,
    userAgent: ctx.userAgent,
  });
  deps.metrics.increment("session.rotated");

  ctx.res.setHeader(
    "Set-Cookie",
    serializeCookie({
      name: deps.cookieName,
      value: session.token,
      maxAgeSeconds: deps.sessionTtlSeconds,
      secure: ctx.secure,
      httpOnly: true,
      sameSite: "Strict",
    })
  );
  sendJson(ctx.res, 200, {
    token: session.token,
    csrf: session.csrf,
    expiresAt: new Date(session.claims.exp * 1000).toISOString(),
  });
  return true;
}

function requireSameOrigin(ctx: RequestContext, deps: ApiDeps): boolean {
  const result = checkOrigin(
    {
      origin: ctx.headers.origin,
      secFetchSite: ctx.headers["sec-fetch-site"],
      referer: ctx.headers.referer,
    },
    ctx.origin,
    { strict: true }
  );
  if (result.ok) return true;
  deps.metrics.increment("api.origin_rejected");
  sendError(ctx.res, 403, "cross_site_blocked", "Cross-site requests are not allowed.");
  return false;
}

function adminMetrics(ctx: RequestContext, deps: ApiDeps): boolean {
  if (!deps.adminToken) {
    // Do not reveal that an admin surface exists at all.
    sendError(ctx.res, 404, "not_found", "Unknown API endpoint.");
    return true;
  }
  const header = ctx.headers.authorization ?? "";
  const provided = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!provided || !safeCompare(provided, deps.adminToken)) {
    deps.metrics.increment("admin.unauthorized");
    sendError(ctx.res, 401, "unauthorized", "Valid administrator credentials required.");
    return true;
  }
  sendJson(ctx.res, 200, {
    ...deps.metrics.snapshot(),
    integrity: deps.integrity,
  });
  return true;
}

/** Serve the static security.txt document. */
export function sendSecurityTxt(
  res: ServerResponse,
  options: { contact: string; repository: string; expiresInDays?: number }
): void {
  const expires = new Date(
    Date.now() + (options.expiresInDays ?? 365) * 24 * 60 * 60 * 1000
  ).toISOString();
  const body = [
    `Contact: ${options.contact}`,
    `Expires: ${expires}`,
    `Preferred-Languages: en`,
    `Canonical: /.well-known/security.txt`,
    `Policy: ${options.repository}/blob/main/docs/SECURITY.md`,
    "",
  ].join("\n");
  res.writeHead(200, {
    "Content-Type": "text/plain; charset=utf-8",
    "Content-Length": Buffer.byteLength(body).toString(),
    "Cache-Control": "public, max-age=86400",
  });
  res.end(body);
}

export function sendRobots(res: ServerResponse): void {
  const body = [
    "# ScramOff is a user-driven proxy; it must not be crawled or indexed.",
    "User-agent: *",
    "Disallow: /",
    "",
  ].join("\n");
  res.writeHead(200, {
    "Content-Type": "text/plain; charset=utf-8",
    "Content-Length": Buffer.byteLength(body).toString(),
    "Cache-Control": "public, max-age=3600",
  });
  res.end(body);
}
