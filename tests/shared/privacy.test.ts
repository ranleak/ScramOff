import { describe, expect, it } from "vitest";
import { Blocklist, BUILTIN_BLOCKLIST } from "../../src/shared/privacy/blocklist";
import {
  decideRequest,
  filterRequestHeaders,
  referrerValue,
  shouldSendCookies,
  shouldStoreCookies,
} from "../../src/shared/privacy/policies";
import { DEFAULT_PRIVACY_SETTINGS, type PrivacySettings } from "../../src/shared/types";

const settings: PrivacySettings = { ...DEFAULT_PRIVACY_SETTINGS };
const blocklist = new Blocklist();

describe("Blocklist", () => {
  it("matches listed hosts and their subdomains", () => {
    expect(blocklist.match("doubleclick.net")).toBe("advertising");
    expect(blocklist.match("stats.g.doubleclick.net")).not.toBeNull();
    expect(blocklist.match("www.google-analytics.com")).not.toBeNull();
  });

  it("does not match look-alike domains", () => {
    expect(blocklist.match("notdoubleclick.net")).toBeNull();
    expect(blocklist.match("example.com")).toBeNull();
    expect(blocklist.match("doubleclick.net.evil.test")).toBeNull();
  });

  it("honours the allowlist", () => {
    expect(blocklist.match("js.stripe.com")).toBeNull();
  });

  it("is case and trailing-dot insensitive", () => {
    expect(blocklist.match("DoubleClick.NET.")).toBe("advertising");
  });

  it("accepts operator extensions and normalises them", () => {
    const extended = new Blocklist([], []);
    extended.extend(["*.evil-ads.test", "  tracker.test ", "", "#comment", "bad host"]);
    expect(extended.match("cdn.evil-ads.test")).toBe("advertising");
    expect(extended.match("tracker.test")).toBe("advertising");
    expect(extended.size).toBe(2);
  });

  it("ships a meaningful list without duplicates dominating", () => {
    expect(BUILTIN_BLOCKLIST.length).toBeGreaterThan(200);
    expect(new Set(BUILTIN_BLOCKLIST.map((entry) => entry.domain)).size).toBeGreaterThan(150);
  });
});

describe("decideRequest", () => {
  const decide = (url: string, destination = "script", overrides: Partial<PrivacySettings> = {}) =>
    decideRequest(
      {
        url: new URL(url),
        documentUrl: "https://example.com/",
        destination,
        settings: { ...settings, ...overrides },
      },
      (host) => blocklist.match(host)
    );

  it("blocks tracker sub-resources", () => {
    const decision = decide("https://www.google-analytics.com/collect?v=1");
    expect(decision.action).toBe("block");
    expect(decision.reason).toBe("tracker");
    expect(["analytics", "telemetry"]).toContain(decision.category);
  });

  it("never blocks top-level navigations", () => {
    const decision = decide("https://www.google-analytics.com/", "document");
    expect(decision.action).toBe("allow");
  });

  it("can be disabled", () => {
    const decision = decide("https://www.google-analytics.com/collect", "script", {
      blockTrackers: false,
    });
    expect(decision.action).toBe("allow");
  });

  it("upgrades insecure sub-resources to https", () => {
    const decision = decide("http://example.com/app.js");
    expect(decision.action).toBe("allow");
    expect(decision.rewrittenUrl).toBe("https://example.com/app.js");
  });

  it("strips tracking parameters from outgoing URLs", () => {
    const decision = decide("https://example.com/a?utm_source=x&id=3", "image");
    expect(decision.rewrittenUrl).toBe("https://example.com/a?id=3");
  });

  it("leaves clean URLs alone", () => {
    const decision = decide("https://example.com/a?id=3", "image");
    expect(decision.rewrittenUrl).toBeUndefined();
  });

  it("respects disabled parameter stripping", () => {
    const decision = decide("https://example.com/a?utm_source=x", "image", {
      stripTrackingParams: false,
    });
    expect(decision.rewrittenUrl).toBeUndefined();
  });
});

describe("referrerValue", () => {
  it("returns the origin for cross-site requests in origin mode", () => {
    expect(
      referrerValue("origin", "https://news.example.com/article", new URL("https://cdn.test/x.js"))
    ).toBe("https://news.example.com/");
  });

  it("withholds referrers for cross-site requests in strict mode", () => {
    expect(
      referrerValue("strict", "https://news.example.com/article", new URL("https://cdn.test/x.js"))
    ).toBeNull();
    expect(
      referrerValue("strict", "https://news.example.com/a", new URL("https://www.example.com/b"))
    ).toBe("https://news.example.com/");
  });

  it("never sends a referrer in none mode", () => {
    expect(
      referrerValue("none", "https://example.com/", new URL("https://example.com/"))
    ).toBeNull();
  });

  it("handles missing or invalid document URLs", () => {
    expect(referrerValue("origin", null, new URL("https://example.com/"))).toBeNull();
    expect(referrerValue("origin", "nonsense", new URL("https://example.com/"))).toBeNull();
  });
});

describe("cookie policy", () => {
  it("drops third-party cookies when enabled", () => {
    expect(
      shouldSendCookies(settings, "https://example.com/", new URL("https://tracker.test/pixel"))
    ).toBe(false);
    expect(
      shouldSendCookies(settings, "https://example.com/", new URL("https://cdn.example.com/x"))
    ).toBe(true);
  });

  it("keeps third-party cookies when the control is off", () => {
    expect(
      shouldSendCookies(
        { ...settings, blockThirdPartyCookies: false },
        "https://example.com/",
        new URL("https://tracker.test/pixel")
      )
    ).toBe(true);
  });

  it("applies the same rule to Set-Cookie", () => {
    expect(
      shouldStoreCookies(settings, "https://example.com/", new URL("https://tracker.test/pixel"))
    ).toBe(false);
    expect(
      shouldStoreCookies(settings, "https://example.com/", new URL("https://example.com/api"))
    ).toBe(true);
  });
});

describe("filterRequestHeaders", () => {
  const headers: Array<[string, string]> = [
    ["Accept", "*/*"],
    ["Referer", "https://example.com/secret?token=1"],
    ["Cookie", "session=abc"],
    ["X-Requested-With", "XMLHttpRequest"],
  ];

  it("rewrites the referrer and adds opt-out signals", () => {
    const filtered = filterRequestHeaders(
      headers,
      settings,
      "https://example.com/page",
      new URL("https://example.com/app.js")
    );
    const map = new Map(filtered.map(([name, value]) => [name.toLowerCase(), value]));
    expect(map.get("referer")).toBe("https://example.com/");
    expect(map.get("dnt")).toBe("1");
    expect(map.get("sec-gpc")).toBe("1");
    expect(map.has("x-requested-with")).toBe(false);
  });

  it("drops cookies for cross-site targets", () => {
    const filtered = filterRequestHeaders(
      headers,
      settings,
      "https://example.com/page",
      new URL("https://tracker.test/pixel")
    );
    expect(filtered.some(([name]) => name.toLowerCase() === "cookie")).toBe(false);
  });

  it("omits the referrer entirely in none mode", () => {
    const filtered = filterRequestHeaders(
      headers,
      { ...settings, referrerPolicy: "none", sendDoNotTrack: false },
      "https://example.com/page",
      new URL("https://example.com/app.js")
    );
    expect(filtered.some(([name]) => name.toLowerCase() === "referer")).toBe(false);
    expect(filtered.some(([name]) => name.toLowerCase() === "dnt")).toBe(false);
  });
});
