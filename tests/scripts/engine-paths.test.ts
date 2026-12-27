/**
 * Path derivation, including the experimental low-observability profile.
 *
 * The profile's whole value is that the emitted identifiers are neutral and
 * deterministic, so these tests are strict about both.
 */

import { describe, expect, it } from "vitest";
import { resolveEnginePaths } from "../../scripts/engine-paths.mjs";

const SECRET = "0123456789abcdef0123456789abcdef";

describe("resolveEnginePaths — default build", () => {
  it("keeps the documented default identifiers", () => {
    const paths = resolveEnginePaths({});
    expect(paths.stealth).toBe(false);
    expect(paths.engineBase).toBe("/vendor");
    expect(paths.controllerBase).toBe("/vendor");
    expect(paths.framePrefix).toBe("/~/sj/");
    expect(paths.scramjetJs).toBe("/vendor/sj/scramjet.js");
    expect(paths.scramjetWasm).toBe("/vendor/sj/scramjet.wasm");
    expect(paths.controllerApi).toBe("/vendor/ctl/controller.api.js");
    expect(paths.controllerInject).toBe("/vendor/ctl/controller.inject.js");
    expect(paths.controllerSw).toBe("/vendor/ctl/controller.sw.js");
    expect(paths.virtualWasm).toBe("scramjet.wasm.js");
    expect(paths.serviceWorker).toBe("/sw.js");
    expect(paths.barePath).toBe("/bare/v3/");
    expect(paths.apiPrefix).toBe("/api/");
    expect(paths.sessionHeader).toBe("x-scramoff-session");
    expect(paths.csrfHeader).toBe("x-scramoff-csrf");
    expect(paths.cookieName).toBe("scramoff_session");
  });

  it("honours explicit operator overrides", () => {
    const paths = resolveEnginePaths({
      ENGINE_BASE: "/assets/v",
      FRAME_PREFIX: "/p/",
      BARE_PATH: "/t/",
      API_PREFIX: "/json",
      SERVICE_WORKER: "/worker.js",
      SESSION_HEADER: "X-Custom-Session",
      SESSION_COOKIE_NAME: "MySession",
    });
    expect(paths.engineBase).toBe("/assets/v");
    expect(paths.framePrefix).toBe("/p/");
    expect(paths.barePath).toBe("/t/");
    expect(paths.apiPrefix).toBe("/json/");
    expect(paths.serviceWorker).toBe("/worker.js");
    expect(paths.sessionHeader).toBe("x-custom-session");
    expect(paths.cookieName).toBe("MySession");
  });

  it("rejects traversal and malformed paths", () => {
    expect(() => resolveEnginePaths({ ENGINE_BASE: "/../etc" })).toThrow();
    expect(() => resolveEnginePaths({ FRAME_PREFIX: "/no-trailing-slash" })).toThrow();
    expect(() => resolveEnginePaths({ BARE_PATH: "bare" })).toThrow();
    expect(() => resolveEnginePaths({ SESSION_HEADER: "bad header" })).toThrow();
    expect(() => resolveEnginePaths({ CSRF_HEADER: "bad;header" })).toThrow();
    expect(() => resolveEnginePaths({ SESSION_COOKIE_NAME: "bad;cookie" })).toThrow();
  });
});

describe("resolveEnginePaths — low-observability profile", () => {
  it("requires a usable secret", () => {
    expect(() => resolveEnginePaths({ STEALTH_MODE: "true" })).toThrow(/STEALTH_SECRET/);
    expect(() => resolveEnginePaths({ STEALTH_MODE: "true", STEALTH_SECRET: "too-short" })).toThrow(
      /STEALTH_SECRET/
    );
  });

  it("rejects an unrecognised flag", () => {
    expect(() => resolveEnginePaths({ STEALTH_MODE: "maybe" })).toThrow(/STEALTH_MODE/);
  });

  it("derives neutral, deterministic identifiers", () => {
    const first = resolveEnginePaths({ STEALTH_MODE: "true", STEALTH_SECRET: SECRET });
    const second = resolveEnginePaths({ STEALTH_MODE: "true", STEALTH_SECRET: SECRET });
    expect(first).toEqual(second);
    expect(first.stealth).toBe(true);

    // Check the emitted *values*, not the object's own keys.
    const values = Object.values(first).filter((value) => typeof value === "string");
    for (const value of values) {
      const lowered = value.toLowerCase();
      for (const token of [
        "vendor",
        "scramjet",
        "controller",
        "bare",
        "api",
        "sw.js",
        "scramoff",
        "~/sj",
      ]) {
        expect(lowered, `${token} in ${value}`).not.toContain(token);
      }
    }
  });

  it("emits well-formed paths", () => {
    const paths = resolveEnginePaths({ STEALTH_MODE: "true", STEALTH_SECRET: SECRET });
    for (const path of [paths.framePrefix, paths.barePath, paths.apiPrefix]) {
      expect(path.startsWith("/"), path).toBe(true);
      expect(path.endsWith("/"), path).toBe(true);
      expect(path).not.toContain("..");
      expect(path).not.toContain("\\");
      expect(path).not.toContain("?");
    }
    expect(paths.serviceWorker.startsWith("/")).toBe(true);
    expect(paths.scramjetJs.startsWith("/")).toBe(true);
    expect(paths.scramjetWasm.endsWith(".wasm")).toBe(true);
    expect(paths.sessionHeader).toMatch(/^x-[0-9a-f]+-[0-9a-f]+$/);
    expect(paths.cookieName).toMatch(/^[0-9a-f]+$/);
  });

  it("uses a distinct token per role", () => {
    const paths = resolveEnginePaths({ STEALTH_MODE: "true", STEALTH_SECRET: SECRET });
    const identities = [
      paths.engineBase,
      paths.framePrefix,
      paths.barePath,
      paths.apiPrefix,
      paths.serviceWorker,
      paths.scramjetJs,
      paths.scramjetWasm,
      paths.controllerApi,
      paths.controllerInject,
      paths.controllerSw,
      paths.virtualWasm,
    ];
    expect(new Set(identities).size).toBe(identities.length);
  });

  it("rotates every identifier when the secret rotates", () => {
    const before = resolveEnginePaths({ STEALTH_MODE: "true", STEALTH_SECRET: SECRET });
    const after = resolveEnginePaths({
      STEALTH_MODE: "true",
      STEALTH_SECRET: `${SECRET}rotated`,
    });
    for (const key of Object.keys(before) as Array<keyof typeof before>) {
      if (key === "stealth") continue;
      expect(after[key], key).not.toBe(before[key]);
    }
  });
});
