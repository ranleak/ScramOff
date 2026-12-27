// @vitest-environment happy-dom
/**
 * Boot smoke test.
 *
 * Loads the real application entrypoint in a DOM (no engine, no network) and
 * asserts the shell renders, that routing works, and that a missing /api/* (the
 * degraded case) does not break the page.
 */

import { beforeAll, describe, expect, it, vi } from "vitest";
import { installScramjetStub } from "../helpers/scramjet-stub";

beforeAll(async () => {
  installScramjetStub();
  vi.resetModules();
  document.body.innerHTML = '<div id="app"></div>';
  // Fail every API call: the UI must degrade, not crash.
  globalThis.fetch = (async () => {
    throw new Error("no network in tests");
  }) as unknown as typeof fetch;
  await import("../../src/client/main");
  // Let the router settle.
  await new Promise((resolve) => setTimeout(resolve, 30));
});

describe("application shell", () => {
  it("renders the chrome", () => {
    expect(document.querySelector(".topbar")).not.toBeNull();
    expect(document.querySelector(".brand")?.textContent).toContain("ScramOff");
    expect(document.querySelectorAll(".topnav__link").length).toBeGreaterThanOrEqual(4);
    expect(document.querySelector(".status-chip")).not.toBeNull();
  });

  it("renders the home page with a single, focused address field", () => {
    const form = document.querySelector("form.address-form");
    expect(form).not.toBeNull();
    const input = document.querySelector<HTMLInputElement>("form.address-form input");
    expect(input).not.toBeNull();
    expect(input!.getAttribute("autocomplete")).toBe("off");
    expect(document.querySelector("form.address-form button[type=submit]")).not.toBeNull();
  });

  it("navigates between routes without a reload", async () => {
    const aboutLink = document.querySelector<HTMLAnchorElement>('.topnav__link[href="/about"]');
    expect(aboutLink).toBeTruthy();
    aboutLink!.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(location.pathname).toBe("/about");
    expect(document.body.textContent).toContain("protest");
    expect(document.body.textContent).toContain("Privacy is not inherently suspicious");
  });

  it("shows the verbatim protest statement on the About page", async () => {
    const expected =
      "This project was created in protest of invasive student surveillance, opaque EdTech monitoring practices, and unreliable blocking technologies imposed on students without meaningful transparency or control. Privacy is not inherently suspicious, and access to information should not be unnecessarily restricted.";
    const text = document.body.textContent?.replace(/\s+/g, " ").trim() ?? "";
    expect(text).toContain(expected);
  });

  it("states what the project is against, specifically", async () => {
    const text = document.body.textContent?.replace(/\s+/g, " ") ?? "";
    // Filtering accuracy, the students it falls on, and the surveillance itself.
    expect(text).toMatch(/crisis line/i);
    expect(text).toMatch(/mental-health/i);
    expect(text).toMatch(/queer/i);
    expect(text).toMatch(/Black or brown/i);
    expect(text).toMatch(/surveillance/i);
    expect(text).toMatch(/privacy rights/i);
  });

  it("carries the required disclaimers", async () => {
    const text = document.body.textContent?.replace(/\s+/g, " ") ?? "";
    // Intellectual property of the vendors named.
    expect(text).toMatch(/not intended to harm the intellectual property of Lightspeed/i);
    expect(text).toMatch(/no proprietary functionality is reproduced/i);
    expect(text).toMatch(/not affiliated with, endorsed by/i);
    // Legality.
    expect(text).toMatch(/not meant to facilitate illegal activity/i);
    // Scope and lifespan.
    expect(text).toMatch(/not a full browser/i);
    expect(text).toMatch(/temporary fix, not a permanent solution/i);
    expect(text).toMatch(/educational purposes only/i);
  });

  it("renders a privacy page that is honest about limits", async () => {
    history.pushState({}, "", "/privacy");
    window.dispatchEvent(new window.PopStateEvent("popstate"));
    await new Promise((resolve) => setTimeout(resolve, 20));
    const text = document.body.textContent ?? "";
    expect(text).toContain("not");
    expect(document.querySelectorAll("table").length).toBeGreaterThan(0);
  });

  it("puts the protest framing and disclaimers on the home page", async () => {
    history.pushState({}, "", "/");
    window.dispatchEvent(new window.PopStateEvent("popstate"));
    await new Promise((resolve) => setTimeout(resolve, 20));
    const text = document.body.textContent?.replace(/\s+/g, " ") ?? "";
    expect(text).toMatch(/protest site about EdTech filtering and student surveillance/i);
    expect(text).toMatch(/Educational use only/i);
    expect(text).toMatch(/not a full browser/i);
    expect(text).toMatch(/not a permanent fix/i);
    expect(text).toMatch(/would not want your school to see/i);
    expect(text).toMatch(/do not use it to hide wrongdoing/i);
  });

  it("survives an unreachable API", () => {
    // The health/config requests rejected above; the app must still be usable.
    expect(document.querySelector("form.address-form")).not.toBeNull();
    expect(document.body.textContent).not.toContain("undefined");
  });
});
