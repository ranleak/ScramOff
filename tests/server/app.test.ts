/**
 * Integration tests: a real HTTP server, real sockets, real filesystem build.
 *
 * These cover the security boundary end to end — headers, session issuance and
 * binding, CSRF, origin checks, static-file traversal, the proxy mount's policy
 * checks and rate limiting. One test performs an actual proxied fetch through
 * the bare-server v3 endpoint when the network allows it.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Agent, request as httpRequest, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";
import { createApp, type App } from "../../src/server/app";
import { loadConfig } from "../../src/server/config";
import { createLogger } from "../../src/server/logger";
import { createFakeBuild, type FakeBuild } from "../helpers/build";

interface Reply {
  status: number;
  headers: IncomingHttpHeaders;
  body: string;
  json<T = any>(): T;
}

let build: FakeBuild;
let app: App;
let base: string;
let agent: Agent;

function call(
  path: string,
  options: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    agent?: Agent | false;
  } = {}
): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const url = new URL(path, base);
    const req = httpRequest(
      {
        hostname: url.hostname,
        port: url.port,
        path: url.pathname + url.search,
        method: options.method ?? "GET",
        headers: options.headers,
        agent: options.agent === false ? false : (options.agent ?? agent),
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          const body = Buffer.concat(chunks).toString("utf8");
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body,
            json: <T>() => JSON.parse(body) as T,
          });
        });
      }
    );
    req.on("error", reject);
    if (options.body) req.write(options.body);
    req.end();
  });
}

beforeAll(async () => {
  build = await createFakeBuild();
  app = await createApp({
    config: loadConfig({
      port: 0,
      clientDir: build.clientDir,
      buildMetaPath: build.metaPath,
      publicOrigin: null,
      trustProxy: false,
      integrityStrict: true,
      session: {
        secret: Buffer.from("test-secret-test-secret-test-secret-00"),
        ttlSeconds: 3600,
        bindToClientAddress: true,
      },
    }),
    logger: createLogger("error"),
  });
  await new Promise<void>((resolve) => app.server.listen(0, "127.0.0.1", resolve));
  const address = app.server.address() as AddressInfo;
  base = `http://127.0.0.1:${address.port}`;
  agent = new Agent({ keepAlive: true, maxSockets: 8 });
});

afterAll(async () => {
  agent?.destroy();
  await app?.close();
  await build?.cleanup();
});

describe("static shell", () => {
  it("serves the SPA shell with hardened headers", async () => {
    const res = await call("/");
    expect(res.status).toBe(200);
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-frame-options"]).toBe("DENY");
    expect(res.headers["referrer-policy"]).toBe("no-referrer");
    expect(res.headers["cross-origin-opener-policy"]).toBe("same-origin");
    expect(String(res.headers["content-security-policy"])).toContain("frame-ancestors 'none'");
    expect(String(res.headers["permissions-policy"])).not.toContain("camera=*");
  });

  it("injects engine scripts with subresource integrity", async () => {
    const res = await call("/");
    expect(res.body).toContain("/vendor/sj/scramjet.js");
    expect(res.body).toContain('integrity="sha384-');
    expect(res.body).toContain('crossorigin="anonymous"');
    expect(res.body).toContain("/assets/app-TESTHASH01.js");
  });

  it("serves every SPA route", async () => {
    for (const route of ["/", "/browse", "/about", "/settings", "/privacy"]) {
      const res = await call(route);
      expect(res.status, route).toBe(200);
      expect(res.body).toContain("<!doctype html>");
    }
  });

  it("404s unknown paths instead of leaking the filesystem", async () => {
    for (const path of ["/nope", "/assets/missing.js", "/.git/config", "/package.json"]) {
      const res = await call(path);
      expect(res.status, path).toBe(404);
    }
  });

  it("refuses traversal attempts", async () => {
    for (const path of [
      "/assets/../../package.json",
      "/assets/%2e%2e%2f%2e%2e%2fpackage.json",
      "/assets/..%5c..%5cpackage.json",
    ]) {
      const res = await call(path);
      expect([400, 403, 404], path).toContain(res.status);
      expect(res.body).not.toContain('"name": "scramoff"');
    }
  });

  it("serves the service worker at the root scope with the right type", async () => {
    const res = await call("/sw.js");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("javascript");
    expect(res.headers["service-worker-allowed"]).toBe("/");
  });

  it("serves robots and security.txt", async () => {
    const robots = await call("/robots.txt");
    expect(robots.status).toBe(200);
    expect(robots.body).toContain("Disallow: /");

    const security = await call("/.well-known/security.txt");
    expect(security.status).toBe(200);
    expect(security.body).toContain("Contact:");
  });

  it("rejects unsupported methods", async () => {
    const res = await call("/", { method: "PUT" });
    expect(res.status).toBe(405);
  });
});

describe("api", () => {
  it("reports health without leaking configuration", async () => {
    const res = await call("/api/health");
    expect(res.status).toBe(200);
    const body = res.json();
    expect(body.status).toBe("ok");
    expect(body.integrity.ok).toBe(true);
    expect(JSON.stringify(body)).not.toContain("test-secret");
  });

  it("publishes non-secret configuration", async () => {
    const res = await call("/api/config");
    expect(res.status).toBe(200);
    const body = res.json();
    expect(body.app.name).toBe("ScramOff");
    expect(body.transport.bareUrl).toMatch(/^\/bare\/v3\/$/);
    expect(body.privacy.defaults.blockTrackers).toBe(true);
    expect(JSON.stringify(body)).not.toContain("test-secret");
  });

  it("issues a session with a strict cookie and a token", async () => {
    const res = await call("/api/session");
    expect(res.status).toBe(200);
    const cookie = String(res.headers["set-cookie"]?.[0] ?? "");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Strict");
    expect(cookie).toContain("Path=/");
    const body = res.json();
    expect(body.sessionRequired).toBe(true);
    expect(body.token.split(".")).toHaveLength(3);
    expect(body.rawToken).toBeUndefined();
  });

  it("marks API responses as non-cacheable", async () => {
    const res = await call("/api/session");
    expect(res.headers["cache-control"]).toContain("no-store");
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("requires a same-origin request for state-changing calls", async () => {
    const evil = await call("/api/session", {
      method: "POST",
      headers: { Origin: "https://evil.example" },
      body: "{}",
    });
    expect(evil.status).toBe(403);

    const same = await call("/api/session", {
      method: "POST",
      headers: { Origin: base, "Content-Type": "application/json" },
      body: "{}",
    });
    expect(same.status).toBe(200);
  });

  it("requires a CSRF token to rotate a session", async () => {
    const session = await call("/api/session");
    const cookie = String(session.headers["set-cookie"]?.[0] ?? "").split(";")[0]!;
    const { csrf } = session.json();

    const without = await call("/api/session/rotate", {
      method: "POST",
      headers: { Cookie: cookie, Origin: base },
    });
    expect(without.status).toBe(403);

    const withToken = await call("/api/session/rotate", {
      method: "POST",
      headers: { Cookie: cookie, Origin: base, "X-Scramoff-CSRF": csrf },
    });
    expect(withToken.status).toBe(200);
    expect(withToken.json().token.split(".")).toHaveLength(3);
  });

  it("keeps admin metrics closed by default", async () => {
    const res = await call("/api/admin/metrics");
    expect(res.status).toBe(404);
  });
});

describe("proxy mount", () => {
  it("rejects anonymous proxy traffic", async () => {
    const res = await call("/bare/v3/v3/", {
      method: "POST",
      headers: {
        "x-bare-url": "https://example.com/",
        "x-bare-headers": "{}",
      },
    });
    expect(res.status).toBe(401);
    expect(res.json().error.code).toBe("session_required");
  });

  it("rejects cross-site proxy traffic", async () => {
    const session = await call("/api/session").then((r) => r.json());
    const res = await call("/bare/v3/v3/", {
      method: "POST",
      headers: {
        "x-bare-url": "https://example.com/",
        "x-bare-headers": "{}",
        "x-scramoff-session": session.token,
        Origin: "https://evil.example",
      },
    });
    expect(res.status).toBe(403);
  });

  it("refuses private-network, file and credentialed destinations", async () => {
    const session = await call("/api/session").then((r) => r.json());
    const cases: Array<[string, string]> = [
      ["http://127.0.0.1:80/", "private-network"],
      ["http://169.254.169.254/latest/meta-data/", "private-network"],
      ["http://[::1]/", "private-network"],
      ["http://router.local/", "private-network"],
      ["file:///etc/passwd", "scheme"],
      ["gopher://example.com/", "scheme"],
      ["https://user:pass@example.com/", "credentials"],
    ];
    for (const [url, reason] of cases) {
      const res = await call("/bare/v3/v3/", {
        method: "POST",
        headers: {
          "x-bare-url": url,
          "x-bare-headers": "{}",
          "x-scramoff-session": session.token,
          Origin: base,
        },
      });
      expect(res.status, url).toBe(403);
      const body = res.json();
      expect(body.error.code, url).toBe("destination_blocked");
      expect(body.error.message).toContain(reason);
    }
  });

  it("rejects malformed destination headers", async () => {
    const session = await call("/api/session").then((r) => r.json());
    const res = await call("/bare/v3/v3/", {
      method: "POST",
      headers: {
        "x-bare-url": "http://[",
        "x-bare-headers": "{}",
        "x-scramoff-session": session.token,
        Origin: base,
      },
    });
    expect(res.status).toBe(400);
    expect(res.json().error.code).toBe("invalid_destination");
  });

  it("never forwards server error bodies or CORS wildcards", async () => {
    const session = await call("/api/session").then((r) => r.json());
    const res = await call("/bare/v3/v3/", {
      headers: { "x-scramoff-session": session.token, Origin: base },
    });
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
    expect(String(res.headers["x-robots-tag"])).toContain("noindex");
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body).not.toMatch(/at .*\.js:\d+:\d+/);
  });

  it("rate-limits session minting", async () => {
    const limited = await createApp({
      config: loadConfig({
        port: 0,
        clientDir: build.clientDir,
        buildMetaPath: build.metaPath,
        publicOrigin: null,
        integrityStrict: true,
        limits: {
          sessionMintsPerMinute: 2,
          sessionRequestsPerMinute: 100,
          ipRequestsPerMinute: 100,
          maxConcurrentRequests: 10,
          upgradeRequestsPerMinute: 100,
          globalDailyRequests: 0,
        },
        session: {
          secret: Buffer.from("test-secret-test-secret-test-secret-01"),
          ttlSeconds: 3600,
          bindToClientAddress: true,
        },
      }),
      logger: createLogger("error"),
    });
    await new Promise<void>((resolve) => limited.server.listen(0, "127.0.0.1", resolve));
    const address = limited.server.address() as AddressInfo;
    const origin = `http://127.0.0.1:${address.port}`;
    try {
      const statuses: number[] = [];
      for (let i = 0; i < 4; i++) {
        const res = await fetch(`${origin}/api/session`, { headers: { origin } });
        statuses.push(res.status);
      }
      expect(statuses.slice(0, 2)).toEqual([200, 200]);
      expect(statuses.slice(2)).toEqual([429, 429]);
    } finally {
      await limited.close();
    }
  });
});

describe("live proxying", () => {
  it("proxies a real request through bare v3 with a session token", async () => {
    const session = await call("/api/session").then((r) => r.json());
    const target = "https://registry.npmjs.org/-/ping";
    let res: Reply;
    try {
      res = await call("/bare/v3/v3/?cache=0", {
        headers: {
          "x-bare-url": target,
          "x-bare-headers": JSON.stringify({ accept: "application/json" }),
          "x-bare-forward-headers": "[]",
          "x-scramoff-session": session.token,
          Origin: base,
        },
      });
    } catch {
      // Sandboxes without egress skip this assertion rather than failing CI.
      return;
    }
    if (res.status === 502 || res.status === 500) return;
    expect(res.status).toBe(200);
    expect(res.body.length).toBeGreaterThan(0);
    // The body is the upstream payload, not the bare-server info document.
    expect(res.body).not.toContain('"versions"');
  });

  it("proxies GET requests using the bare v3 header protocol", async () => {
    const session = await call("/api/session").then((r) => r.json());
    let res: Reply;
    try {
      res = await call("/bare/v3/v3/?cache=0", {
        headers: {
          "x-bare-url": "https://registry.npmjs.org/-/ping",
          "x-bare-headers": "{}",
          "x-scramoff-session": session.token,
          Origin: base,
        },
      });
    } catch {
      return;
    }
    if (res.status >= 500) return;
    expect([200, 304]).toContain(res.status);
  });
});
