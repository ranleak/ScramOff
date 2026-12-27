// @vitest-environment happy-dom
/**
 * Production bundle smoke test.
 *
 * Imports the *built* application bundle (not the sources) into a DOM and checks
 * that it boots, renders the chrome and leaves no development leftovers behind.
 * Skipped automatically when `dist/client` has not been built, so `npm test` on a
 * fresh checkout still passes.
 */

import { beforeAll, describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { installScramjetStub } from "../helpers/scramjet-stub";

const ASSETS = join(process.cwd(), "dist/client/assets");
const built = existsSync(ASSETS);
const appFile = built ? readdirSync(ASSETS).find((file) => /^app-.*\.js$/.test(file)) : undefined;

describe.skipIf(!built || !appFile)("production bundle", () => {
  beforeAll(async () => {
    installScramjetStub();
    vi.resetModules();
    document.body.innerHTML = '<div id="app"></div>';
    globalThis.fetch = (async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    await import(/* @vite-ignore */ pathToFileURL(join(ASSETS, appFile!)).href);
    await new Promise((resolve) => setTimeout(resolve, 50));
  });

  it("boots and renders the application chrome", () => {
    expect(document.querySelector(".topbar")).not.toBeNull();
    expect(document.querySelector(".brand")?.textContent).toContain("ScramOff");
    expect(document.querySelector("form.address-form")).not.toBeNull();
    expect(document.querySelectorAll(".topnav__link").length).toBeGreaterThanOrEqual(4);
  });

  it("ships no development leftovers", () => {
    const code = readFileSync(join(ASSETS, appFile!), "utf8");
    expect(code).not.toContain("console.log(");
    expect(code).not.toContain("debugger");
    expect(code).not.toContain("sourceMappingURL");
    expect(code).not.toContain("__ENGINE_PATHS__");
    expect(code).not.toContain("__DEV__");
  });

  it("is minified", () => {
    const code = readFileSync(join(ASSETS, appFile!), "utf8");
    const lines = code.split("\n");
    expect(lines.length).toBeLessThan(40);
    expect(code.length).toBeGreaterThan(10_000);
  });
});
