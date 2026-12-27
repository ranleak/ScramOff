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

  it("renders a privacy page that is honest about limits", async () => {
    history.pushState({}, "", "/privacy");
    window.dispatchEvent(new window.PopStateEvent("popstate"));
    await new Promise((resolve) => setTimeout(resolve, 20));
    const text = document.body.textContent ?? "";
    expect(text).toContain("not");
    expect(document.querySelectorAll("table").length).toBeGreaterThan(0);
  });

  it("survives an unreachable API", () => {
    // The health/config requests rejected above; the app must still be usable.
    expect(document.querySelector("form.address-form")).not.toBeNull();
    expect(document.body.textContent).not.toContain("undefined");
  });
});
