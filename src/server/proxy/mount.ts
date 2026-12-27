/**
 * Proxy mount.
 *
 * ScramOff does not implement its own tunnelling protocol: it mounts the
 * Bare Server v3 implementation (`@tomphttp/bare-server-node`) behind a guard
 * layer and hands the request off. The separation is intentional —
 *
 *   browser (Scramjet + bare transport)
 *     → /bare/v3/  ← guard: session, origin, rate limit, concurrency, policy
 *       → bare server ← SSRF filtering, DNS policy, connection limits
 *         → internet
 *
 * — so that the wire protocol can be replaced (for example by a Wisp/Epoxy
 * transport) without touching ScramOff's security controls.
 */

import type { IncomingMessage, ServerResponse } from "node:http";
import type { Duplex } from "node:stream";
import { createRequire } from "node:module";
import { isLocalHostname } from "../../shared/url";
import type { ServerConfig } from "../config";
import type { Logger } from "../logger";
import { sendError } from "../http/respond";
import { checkOrigin } from "../security/origin";

const require = createRequire(import.meta.url);

interface BareServerInstance {
  shouldRoute(request: IncomingMessage): boolean;
  routeRequest(request: IncomingMessage, response: ServerResponse): void;
  routeUpgrade(request: IncomingMessage, socket: Duplex, head: Buffer): void;
  close(): void;
  instanceInfo: unknown;
}

interface BareModule {
  createBareServer(
    directory: string,
    init: {
      logErrors?: boolean;
      blockLocal?: boolean;
      legacySupport?: boolean;
      filterRemote?: (remote: Readonly<URL>) => Promise<void> | void;
      connectionLimiter?: {
        maxConnectionsPerIP?: number;
        windowDuration?: number;
        blockDuration?: number;
      };
    }
  ): BareServerInstance;
}

const bareModule = require("@tomphttp/bare-server-node") as BareModule;

export interface ProxyPolicy {
  allowedHosts: string[];
  blockedHosts: string[];
  allowedPorts: number[];
  blockPrivateNetworks: boolean;
}

export type RemoteVerdict = { allowed: true } | { allowed: false; reason: string };

/**
 * Destination policy. Runs for every proxied request *before* the bare server
 * resolves DNS, and again for redirects because the bare server re-invokes it.
 */
export function inspectRemote(remote: Readonly<URL>, policy: ProxyPolicy): RemoteVerdict {
  if (remote.protocol !== "http:" && remote.protocol !== "https:") {
    return { allowed: false, reason: "scheme" };
  }
  if (remote.username || remote.password) {
    return { allowed: false, reason: "credentials" };
  }
  const host = remote.hostname.toLowerCase().replace(/\.$/, "");
  if (!host) return { allowed: false, reason: "host" };

  if (policy.blockPrivateNetworks && isLocalHostname(host)) {
    return { allowed: false, reason: "private-network" };
  }

  if (policy.blockedHosts.some((suffix) => host === suffix || host.endsWith(`.${suffix}`))) {
    return { allowed: false, reason: "blocked-host" };
  }

  if (policy.allowedHosts.length > 0) {
    const allowed = policy.allowedHosts.some(
      (suffix) => host === suffix || host.endsWith(`.${suffix}`)
    );
    if (!allowed) return { allowed: false, reason: "host-not-allowed" };
  }

  if (policy.allowedPorts.length > 0) {
    const port = remote.port ? Number(remote.port) : remote.protocol === "https:" ? 443 : 80;
    if (!policy.allowedPorts.includes(port)) {
      return { allowed: false, reason: "port" };
    }
  }

  return { allowed: true };
}

export interface ProxyMountOptions {
  config: ServerConfig;
  logger: Logger;
  /** Called after a proxied request is admitted (for metrics). */
  onRequest?: (info: { admitted: boolean; reason?: string }) => void;
}

export interface ProxyMount {
  bare: BareServerInstance;
  /** True when the request belongs to the proxy mount. */
  shouldRoute(request: IncomingMessage): boolean;
  routeHttp(request: IncomingMessage, response: ServerResponse): Promise<void>;
  routeUpgrade(request: IncomingMessage, socket: Duplex, head: Buffer): Promise<void>;
  close(): void;
}

export function createProxyMount(options: ProxyMountOptions): ProxyMount {
  const { config, logger } = options;
  const policy: ProxyPolicy = {
    allowedHosts: config.proxy.allowedHosts,
    blockedHosts: config.proxy.blockedHosts,
    allowedPorts: config.proxy.allowedPorts,
    blockPrivateNetworks: config.proxy.blockPrivateNetworks,
  };

  const blockedReasons = new Map<string, number>();

  const bare = bareModule.createBareServer(config.proxy.barePath, {
    logErrors: false,
    blockLocal: config.proxy.blockPrivateNetworks,
    legacySupport: false,
    connectionLimiter: {
      maxConnectionsPerIP: 24,
      windowDuration: 60,
      blockDuration: 30,
    },
    filterRemote: (remote) => {
      const verdict = inspectRemote(remote, policy);
      if (!verdict.allowed) {
        blockedReasons.set(verdict.reason, (blockedReasons.get(verdict.reason) ?? 0) + 1);
        const error = new Error(`Destination refused by policy: ${verdict.reason}`);
        (error as Error & { status?: number }).status = 403;
        throw error;
      }
    },
  });

  /**
   * The upstream implementation always answers with `access-control-allow-origin: *`
   * and echoes stack traces in 5xx bodies. Neither is needed by a same-origin
   * Scramjet client, so we tighten both at the response boundary.
   */
  function hardenResponse(response: ServerResponse, origin: string): void {
    const originalWriteHead = response.writeHead.bind(response) as (
      ...args: unknown[]
    ) => ServerResponse;
    let rewriteBody = false;

    response.writeHead = function patchedWriteHead(...args: unknown[]) {
      const headersArg = args.find(
        (arg) => typeof arg === "object" && arg !== null && !Array.isArray(arg)
      ) as Record<string, string | number | string[]> | undefined;
      if (headersArg) {
        for (const key of Object.keys(headersArg)) {
          const lower = key.toLowerCase();
          if (lower.startsWith("access-control-")) delete headersArg[key];
        }
        // Proxy responses are never indexable and never cacheable by shared
        // caches: both would leak one user's pages to another.
        headersArg["X-Robots-Tag"] = "noindex, nofollow, noarchive";
        headersArg["Cache-Control"] = "no-store";
        const status = typeof args[0] === "number" ? args[0] : 0;
        if (status >= 500) {
          delete headersArg["Content-Length"];
          delete headersArg["content-length"];
          headersArg["Content-Type"] = "application/json; charset=utf-8";
          rewriteBody = true;
        }
      }
      return originalWriteHead(...args) as ServerResponse;
    } as typeof response.writeHead;

    const originalWrite = response.write.bind(response);
    const originalEnd = response.end.bind(response);
    let replaced = false;

    const replacement = () =>
      JSON.stringify({
        error: {
          code: "proxy_failure",
          message: "The proxy could not complete this request.",
        },
      });

    response.write = ((chunk: unknown, ...rest: unknown[]) => {
      if (rewriteBody) {
        if (!replaced) {
          replaced = true;
          originalWrite(replacement());
        }
        const callback = rest.find((value) => typeof value === "function");
        if (typeof callback === "function") (callback as () => void)();
        return true;
      }
      return originalWrite(chunk as never, ...(rest as never[]));
    }) as typeof response.write;

    response.end = ((chunk?: unknown, ...rest: unknown[]) => {
      if (rewriteBody) {
        if (!replaced) {
          replaced = true;
          return originalEnd(replacement());
        }
        return originalEnd();
      }
      return originalEnd(chunk as never, ...(rest as never[]));
    }) as typeof response.end;

    void origin;
  }

  async function guard(
    request: IncomingMessage,
    response: ServerResponse | null,
    origin: string
  ): Promise<{ ok: true } | { ok: false; status: number; code: string; message: string }> {
    if (config.proxy.enforceOrigin) {
      const result = checkOrigin(
        {
          origin: headerValue(request, "origin"),
          secFetchSite: headerValue(request, "sec-fetch-site"),
          referer: headerValue(request, "referer"),
        },
        origin,
        { strict: false }
      );
      if (!result.ok) {
        return {
          ok: false,
          status: 403,
          code: "cross_site_blocked",
          message: "Proxy requests must originate from the ScramOff app.",
        };
      }
    }
    if (config.session.requireSession) {
      const token =
        bearerFromHeaders(request, config.session.headerName) ??
        cookieToken(request, config.session.cookieName);
      if (!token) {
        return {
          ok: false,
          status: 401,
          code: "session_required",
          message: "A ScramOff session is required. Reload the app to obtain one.",
        };
      }
    }
    void response;
    return { ok: true };
  }

  return {
    bare,
    shouldRoute: (request) => bare.shouldRoute(request),
    async routeHttp(request, response) {
      // Applies to refusals and proxied responses alike: nothing on this mount
      // is indexable, and nothing may be stored by a shared cache.
      response.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive");
      response.setHeader("Cache-Control", "no-store");

      const origin = resolveOrigin(request, config);
      const decision = await guard(request, response, origin);
      if (!decision.ok) {
        options.onRequest?.({ admitted: false, reason: decision.code });
        sendError(response, decision.status, decision.code, decision.message);
        return;
      }

      // Validate the destination ourselves before the bare server resolves it,
      // so policy refusals are a clean 403 instead of an opaque upstream error.
      const requested = headerValue(request, "x-bare-url");
      if (requested) {
        let remote: URL | null = null;
        try {
          remote = new URL(decodeURIComponent(requested));
        } catch {
          try {
            remote = new URL(requested);
          } catch {
            remote = null;
          }
        }
        if (!remote) {
          options.onRequest?.({ admitted: false, reason: "invalid-destination" });
          sendError(response, 400, "invalid_destination", "The destination URL is malformed.");
          return;
        }
        const verdict = inspectRemote(remote, policy);
        if (!verdict.allowed) {
          options.onRequest?.({ admitted: false, reason: `policy.${verdict.reason}` });
          sendError(
            response,
            403,
            "destination_blocked",
            `This deployment refuses to fetch that destination (${verdict.reason}).`
          );
          return;
        }
      }

      options.onRequest?.({ admitted: true });
      hardenResponse(response, origin);
      try {
        await bare.routeRequest(request, response);
      } catch (error) {
        logger.error("proxy request failed", { error });
        if (!response.headersSent) {
          sendError(response, 502, "proxy_failure", "Upstream request failed.");
        } else {
          response.destroy();
        }
      }
    },
    async routeUpgrade(request, socket, head) {
      const origin = resolveOrigin(request, config);
      const decision = await guard(request, null, origin);
      if (!decision.ok) {
        options.onRequest?.({ admitted: false, reason: decision.code });
        writeUpgradeRejection(socket, decision.status, decision.code);
        return;
      }
      options.onRequest?.({ admitted: true });
      try {
        await bare.routeUpgrade(request, socket, head);
      } catch (error) {
        logger.error("proxy upgrade failed", { error });
        socket.destroy();
      }
    },
    close() {
      bare.close();
    },
  };
}

function writeUpgradeRejection(socket: Duplex, status: number, code: string): void {
  const body = JSON.stringify({ error: { code, message: "Upgrade refused." } });
  const reason =
    status === 401 ? "Unauthorized" : status === 403 ? "Forbidden" : "Too Many Requests";
  socket.write(
    `HTTP/1.1 ${status} ${reason}\r\n` +
      "Content-Type: application/json; charset=utf-8\r\n" +
      `Content-Length: ${Buffer.byteLength(body)}\r\n` +
      "Connection: close\r\n\r\n" +
      body
  );
  socket.end();
}

function headerValue(request: IncomingMessage, name: string): string | undefined {
  const value = request.headers[name];
  if (Array.isArray(value)) return value[0];
  return value;
}

export function bearerFromHeaders(
  request: IncomingMessage,
  headerName = "x-scramoff-session"
): string | null {
  const header = headerValue(request, headerName);
  if (header && header.length > 0 && header.length < 4096) return header;
  const authorization = headerValue(request, "authorization");
  if (authorization?.startsWith("Bearer ")) {
    const token = authorization.slice("Bearer ".length).trim();
    if (token.length > 0 && token.length < 4096) return token;
  }
  return null;
}

function cookieToken(request: IncomingMessage, cookieName: string): string | null {
  const header = headerValue(request, "cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index <= 0) continue;
    if (part.slice(0, index).trim() !== cookieName) continue;
    const value = part.slice(index + 1).trim();
    return value.length > 0 ? value : null;
  }
  return null;
}

/** Determine the public origin for a request without trusting arbitrary input. */
export function resolveOrigin(request: IncomingMessage, config: ServerConfig): string {
  if (config.publicOrigin) return config.publicOrigin;
  const forwardedProto = config.trustProxy
    ? headerValue(request, "x-forwarded-proto")?.split(",")[0]?.trim()
    : undefined;
  const secure = forwardedProto
    ? forwardedProto === "https"
    : Boolean((request.socket as { encrypted?: boolean }).encrypted);
  const host = headerValue(request, "host") ?? "localhost";
  const safeHost = /^[a-zA-Z0-9.\-:[\]]{1,255}$/.test(host) ? host : "localhost";
  return `${secure ? "https" : "http"}://${safeHost}`;
}
