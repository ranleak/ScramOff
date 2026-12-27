import { describe, expect, it } from "vitest";
import { addressLabel, resolveAddress } from "../../src/client/lib/address";
import { inspectProxyUrl, parseAddressInput } from "../../src/shared/url";

const ddg = { searchEngine: "duckduckgo" } as const;

describe("resolveAddress", () => {
  it("navigates to explicit URLs", () => {
    const result = resolveAddress("https://example.com/a?b=1", ddg);
    expect(result).toEqual({
      kind: "navigate",
      url: "https://example.com/a?b=1",
      host: "example.com",
    });
  });

  it("assumes https for bare hosts", () => {
    const result = resolveAddress("example.com", ddg);
    expect(result.kind).toBe("navigate");
    if (result.kind === "navigate") expect(result.url).toBe("https://example.com/");
  });

  it("turns plain words into a search", () => {
    const result = resolveAddress("privacy proxies", ddg);
    expect(result.kind).toBe("navigate");
    if (result.kind === "navigate") {
      expect(result.url).toContain("duckduckgo.com");
      expect(result.url).toContain("privacy%20proxies");
    }
  });

  it("reports an error when search is disabled but the input is not a URL", () => {
    const result = resolveAddress("how do i do this", { searchEngine: "none" });
    expect(result).toMatchObject({ kind: "invalid", reason: "search-disabled" });
  });

  it("refuses empty input", () => {
    expect(resolveAddress("   ", ddg)).toMatchObject({ kind: "invalid", reason: "empty" });
  });

  it("refuses unsupported schemes", () => {
    expect(resolveAddress("javascript:alert(1)", ddg)).toMatchObject({
      kind: "invalid",
      reason: "scheme",
    });
    expect(resolveAddress("file:///etc/passwd", ddg).kind).toBe("invalid");
  });

  it("refuses private hosts that a search engine would otherwise swallow", () => {
    const result = resolveAddress("http://192.168.1.1/", ddg);
    expect(result).toMatchObject({ kind: "invalid", reason: "local-host" });
  });

  it("refuses credentialed URLs", () => {
    expect(resolveAddress("https://user:pw@example.com/", ddg)).toMatchObject({
      kind: "invalid",
      reason: "credentials",
    });
  });

  it("accepts host:port input", () => {
    const result = resolveAddress("example.com:8443/app", ddg);
    expect(result).toMatchObject({ kind: "navigate", url: "https://example.com:8443/app" });
  });
});

describe("addressLabel", () => {
  it("drops www and shows the bare host", () => {
    expect(addressLabel("https://www.example.com/docs/page?x=1")).toBe("example.com");
    expect(addressLabel("https://example.com/")).toBe("example.com");
    expect(addressLabel("https://sub.example.co.uk:8443/")).toBe("sub.example.co.uk");
  });

  it("falls back to the raw string", () => {
    expect(addressLabel("nonsense")).toBe("nonsense");
  });
});

describe("parity with the server-side validator", () => {
  it("never resolves to a URL the engine would refuse", () => {
    const inputs = [
      "https://example.com",
      "example.com/path",
      "http://93.184.216.34/",
      "https://sub.example.co.uk/a/b?c=d#e",
      "example.com:8443",
    ];
    for (const input of inputs) {
      const parsed = parseAddressInput(input);
      expect(parsed.kind, input).toBe("url");
      if (parsed.kind === "url") {
        expect(inspectProxyUrl(parsed.url), input).toBeNull();
      }
    }
  });
});
