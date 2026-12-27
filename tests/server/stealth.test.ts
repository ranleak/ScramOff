/**
 * End-to-end test of the experimental low-observability profile.
 *
 * Boots a real server against a build whose manifest carries secret-derived
 * neutral paths, then asserts that the default ScramOff/Scramjet identifiers
 * are gone and the neutral routes behave exactly like the defaults.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Agent, request as httpRequest, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";
import { createApp, type App } from "../../src/server/app";
import { loadConfig } from "../../src/server/config";
import { createLogger } from "../../src/server/logger";
import { createFakeBuild, type FakeBuild } from "../helpers/build";
import { resolveEnginePaths } from "../../scripts/engine-paths.mjs";

const SECRET = "0123456789abcdef0123456789abcdef";
const paths = resolveEnginePaths({ STEALTH_MODE: "true", STEALTH_SECRET: SECRET });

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
  build = await createFakeBuild({ paths });
  app = await createApp({
    config: loadConfig({
      port: 0,
      clientDir: build.clientDir,
      buildMetaPath: build.metaPath,
      publicOrigin: null,
      trustProxy: false,
      integrityStrict: true,
      stealth: { enabled: true },
      // Runtime values must not mix with the client's compiled fingerprint.
      apiPrefix: "/runtime-api/",
      proxy: { barePath: "/runtime-bare/" },
      session: {
        secret: Buffer.from("test-secret-test-secret-test-secret-00"),
        ttlSeconds: 3600,
        bindToClientAddress: true,
        cookieName: "runtime_cookie",
        headerName: "x-runtime-session",
        csrfHeaderName: "x-runtime-csrf",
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

describe("low-observability routing", () => {
  it("no longer serves the default identifiers", async () => {
    for (const path of ["/api/config", "/api/session", "/sw.js", "/bare/v3/v3/"]) {
      const res = await call(path);
      expect(res.status, path).toBe(404);
    }
  });

  it("serves the shell with neutral engine script paths", async () => {
    const res = await call("/");
    expect(res.status).toBe(200);
    expect(res.body).toContain(paths.scramjetJs);
    expect(res.body).toContain(paths.controllerApi);
    expect(res.body).not.toContain("/vendor/sj/scramjet.js");
    expect(res.body).not.toContain("sourceMappingURL");
  });

  it("serves the service worker at the neutral path", async () => {
    const res = await call(paths.serviceWorker);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("javascript");
    expect(res.headers["service-worker-allowed"]).toBe("/");
  });

  it("publishes the neutral transport configuration", async () => {
    const res = await call(`${paths.apiPrefix}config`);
    expect(res.status).toBe(200);
    const body = res.json();
    expect(body.transport.bareUrl).toBe(paths.barePath);
    expect(body.transport.apiPrefix).toBe(paths.apiPrefix);
    expect(body.transport.framePrefix).toBe(paths.framePrefix);
    expect(body.stealth.enabled).toBe(true);
  });

  it("issues a session under the neutral cookie name", async () => {
    const res = await call(`${paths.apiPrefix}session`);
    expect(res.status).toBe(200);
    const cookie = String(res.headers["set-cookie"]?.[0] ?? "");
    expect(cookie).toContain(`${paths.cookieName}=`);
    expect(cookie).not.toContain("scramoff_session");
  });

  it("accepts the neutral session header on the proxy mount", async () => {
    const session = await call(`${paths.apiPrefix}session`).then((r) => r.json());
    const res = await call(`${paths.barePath}v3/`, {
      method: "POST",
      headers: {
        "x-bare-url": "http://127.0.0.1:80/",
        "x-bare-headers": "{}",
        [paths.sessionHeader]: session.token,
        Origin: base,
      },
    });
    expect(res.status).toBe(403);
    expect(res.json().error.code).toBe("destination_blocked");
  });

  it("rejects the default session header", async () => {
    const session = await call(`${paths.apiPrefix}session`).then((r) => r.json());
    const res = await call(`${paths.barePath}v3/`, {
      method: "POST",
      headers: {
        "x-bare-url": "http://127.0.0.1:80/",
        "x-bare-headers": "{}",
        "x-scramoff-session": session.token,
        Origin: base,
      },
    });
    expect(res.status).toBe(401);
    expect(res.json().error.code).toBe("session_required");
  });

  it("rotates a session with the neutral CSRF header", async () => {
    const session = await call(`${paths.apiPrefix}session`);
    const cookie = String(session.headers["set-cookie"]?.[0] ?? "").split(";")[0]!;
    const { csrf } = session.json();

    const rotated = await call(`${paths.apiPrefix}session/rotate`, {
      method: "POST",
      headers: { Cookie: cookie, Origin: base, [paths.csrfHeader]: csrf },
    });
    expect(rotated.status).toBe(200);

    const legacy = await call(`${paths.apiPrefix}session/rotate`, {
      method: "POST",
      headers: { Cookie: cookie, Origin: base, "X-Scramoff-CSRF": csrf },
    });
    expect(legacy.status).toBe(403);
  });
});
