/**
 * Privacy plugin wiring tests.
 *
 * The plugin is installed against fake Scramjet hook nodes that mirror the
 * engine's real `Tap` shape (`{ tap: { callbacks }, key }`), so we can assert
 * exactly what the engine would do with a blocked request — without a browser,
 * a service worker or a network.
 *
 * The scramjet runtime is replaced by a small stub because the real bundle
 * expects to run inside a proxied document.
 */

import { beforeAll, describe, expect, it, vi } from "vitest";
import { DEFAULT_PRIVACY_SETTINGS, type PrivacySettings } from "../../src/shared/types";
import { Blocklist } from "../../src/shared/privacy/blocklist";

import {
  callbacksOf,
  fakeHook,
  installScramjetStub,
  type FakeHook,
} from "../helpers/scramjet-stub";

interface Harness {
  hooks: {
    fetch: { request: FakeHook; preresponse: FakeHook };
    init: { post: FakeHook };
  };
}

function makeFrame(): Harness {
  return {
    hooks: {
      fetch: { request: fakeHook("request"), preresponse: fakeHook("preresponse") },
      init: { post: fakeHook("init.post") },
    },
  };
}

let PrivacyPlugin: any;

beforeAll(async () => {
  installScramjetStub();
  vi.resetModules();
  const mod = await import("../../src/client/core/privacy-engine");
  PrivacyPlugin = mod.PrivacyPlugin;
});

function install(overrides: Partial<PrivacySettings> = {}) {
  const settings: PrivacySettings = { ...DEFAULT_PRIVACY_SETTINGS, ...overrides };
  const events: any[] = [];
  const frame = makeFrame();
  const plugin = new PrivacyPlugin({
    getSettings: () => settings,
    blocklist: new Blocklist(),
    onEvent: (event: any) => events.push(event),
  });
  plugin.install(frame);
  return { plugin, events, settings, frame };
}

function fire(
  framework: Harness,
  which: "request" | "preresponse",
  props: any,
  context: any = {
    request: { referrer: "https://example.com/page", rawDestination: "script" },
    parsed: {
      url: props.url ?? new URL("https://example.com/"),
      clientUrl: new URL("https://example.com/page"),
    },
  }
): any {
  const node = framework.hooks.fetch[which] as FakeHook;
  for (const { callback } of callbacksOf(node)) callback(context, props);
  return props;
}

describe("PrivacyPlugin", () => {
  it("blocks tracker requests with an empty 204 and records the event", () => {
    const { plugin, events, frame } = install();
    const props = fire(frame, "request", {
      url: new URL("https://www.google-analytics.com/collect?v=1"),
      init: { headers: [["Accept", "*/*"]] },
    });
    expect(props.earlyResponse?.status).toBe(204);
    expect(props.earlyResponse.headers.get("x-scramoff-blocked")).toBe("tracker");
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ kind: "blocked", reason: "tracker" });
    expect(plugin.totals().blocked).toBe(1);
  });

  it("allows sub-resources it does not recognise", () => {
    const { plugin, events, frame } = install();
    const props = fire(frame, "request", {
      url: new URL("https://cdn.example.com/app.js"),
      init: { headers: [["Accept", "*/*"]] },
    });
    expect(props.earlyResponse).toBeUndefined();
    expect(events).toHaveLength(0);
    expect(plugin.totals().blocked).toBe(0);
  });

  it("applies referrer and opt-out header policy to outgoing requests", () => {
    const { frame } = install();
    const props = fire(frame, "request", {
      url: new URL("https://cdn.example.com/app.js"),
      init: {
        headers: [
          ["Referer", "https://example.com/private?q=1"],
          ["Cookie", "a=1"],
          ["X-Requested-With", "XMLHttpRequest"],
        ],
      },
    });
    const map = new Map<string, string>(
      (props.init.headers as Array<[string, string]>).map(([name, value]) => [
        name.toLowerCase(),
        value,
      ])
    );
    expect(map.get("referer")).toBe("https://example.com/");
    expect(map.has("x-requested-with")).toBe(false);
    expect(map.get("dnt")).toBe("1");
    expect(map.get("sec-gpc")).toBe("1");
  });

  it("does not touch headers when the user disables the protections", () => {
    const { frame } = install({
      referrerPolicy: "none",
      sendDoNotTrack: false,
      blockThirdPartyCookies: false,
    });
    const props = fire(frame, "request", {
      url: new URL("https://cdn.example.com/app.js"),
      init: { headers: [["Referer", "https://example.com/x"]] },
    });
    const headers = props.init.headers as Array<[string, string]>;
    expect(headers.some(([name]) => name.toLowerCase() === "referer")).toBe(false);
    expect(headers.some(([name]) => name.toLowerCase() === "dnt")).toBe(false);
  });

  it("rewrites insecure sub-resources to https and records it", () => {
    const { events, frame } = install();
    const props = fire(frame, "request", {
      url: new URL("http://example.com/a.js"),
      init: { headers: [] },
    });
    expect(props.url.href).toBe("https://example.com/a.js");
    expect(events.some((event) => event.kind === "rewritten")).toBe(true);
  });

  it("strips tracking parameters", () => {
    const { frame } = install();
    const props = fire(frame, "request", {
      url: new URL("https://example.com/a?utm_source=x&id=2"),
      init: { headers: [] },
    });
    expect(props.url.href).toBe("https://example.com/a?id=2");
  });

  it("adds no-store when caching is disabled", () => {
    const { frame } = install({ cacheEnabled: false });
    const props = fire(frame, "request", {
      url: new URL("https://cdn.example.com/a.js"),
      init: { headers: [] },
    });
    const headers = props.init.headers as Array<[string, string]>;
    expect(headers.some(([name, value]) => name === "Cache-Control" && value === "no-store")).toBe(
      true
    );
  });

  it("strips third-party Set-Cookie headers and keeps first-party ones", () => {
    const { events, frame } = install();
    const thirdParty = {
      rawHeaders: [
        ["content-type", "image/gif"],
        ["set-cookie", "tracker=1; Path=/"],
      ] as Array<[string, string]>,
    };
    fire(
      frame,
      "preresponse",
      { response: thirdParty },
      {
        request: { referrer: "https://example.com/page" },
        parsed: {
          url: new URL("https://tracker.test/pixel"),
          clientUrl: new URL("https://example.com/page"),
        },
      }
    );
    expect(thirdParty.rawHeaders.map(([name]) => name)).toEqual(["content-type"]);
    expect(events.at(-1)).toMatchObject({ reason: "third-party-cookie" });

    const firstParty = { rawHeaders: [["set-cookie", "sid=1"]] as Array<[string, string]> };
    fire(
      frame,
      "preresponse",
      { response: firstParty },
      {
        request: { referrer: "https://example.com/page" },
        parsed: {
          url: new URL("https://example.com/api"),
          clientUrl: new URL("https://example.com/page"),
        },
      }
    );
    expect(firstParty.rawHeaders).toHaveLength(1);
  });

  it("keeps a bounded log while totals keep counting", () => {
    const { plugin, frame } = install();
    for (let i = 0; i < 260; i++) {
      fire(frame, "request", {
        url: new URL(`https://www.google-analytics.com/collect?v=${i}`),
        init: { headers: [] },
      });
    }
    expect(plugin.totals().blocked).toBe(260);
    expect(plugin.recent(1000)).toHaveLength(200);
  });
});
