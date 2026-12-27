import { describe, expect, it } from "vitest";
import {
  buildSearchUrl,
  inspectProxyUrl,
  isLocalHostname,
  parseAddressInput,
  registrableHost,
  sameSite,
  sanitizeInput,
  stripTrackingParams,
} from "../../src/shared/url";

describe("sanitizeInput", () => {
  it("strips control characters and direction overrides", () => {
    expect(sanitizeInput("  exa\u202emple.com\u0000 ")).toBe("example.com");
  });

  it("normalises unicode spaces", () => {
    expect(sanitizeInput("example\u00a0.com")).toBe("example .com");
  });
});

describe("parseAddressInput", () => {
  const template = "https://duckduckgo.com/?q=%s";

  it("keeps explicit http(s) URLs", () => {
    expect(parseAddressInput("https://example.com/a?b=1")).toEqual({
      kind: "url",
      url: "https://example.com/a?b=1",
      explicitScheme: true,
    });
  });

  it("adds https:// to bare hosts", () => {
    expect(parseAddressInput("example.com")).toEqual({
      kind: "url",
      url: "https://example.com/",
      explicitScheme: false,
    });
  });

  it("accepts hosts with ports and paths", () => {
    const parsed = parseAddressInput("localhost:3000/path");
    expect(parsed.kind).toBe("url");
    if (parsed.kind === "url") expect(parsed.url).toBe("https://localhost:3000/path");
  });

  it("treats plain words as searches", () => {
    expect(parseAddressInput("how do proxies work", template)).toEqual({
      kind: "search",
      query: "how do proxies work",
    });
  });

  it("refuses dangerous schemes", () => {
    expect(parseAddressInput("javascript:alert(1)")).toEqual({ kind: "empty" });
    expect(parseAddressInput("file:///etc/passwd")).toEqual({ kind: "empty" });
    expect(parseAddressInput("data:text/html,<script>")).toEqual({ kind: "empty" });
  });

  it("refuses empty input", () => {
    expect(parseAddressInput("   ")).toEqual({ kind: "empty" });
  });

  it("handles protocol-relative input", () => {
    const parsed = parseAddressInput("//example.com/x");
    expect(parsed.kind).toBe("url");
    if (parsed.kind === "url") expect(parsed.url).toBe("https://example.com/x");
  });
});

describe("buildSearchUrl", () => {
  it("encodes the query", () => {
    expect(buildSearchUrl("https://duckduckgo.com/?q=%s", "a b&c")).toBe(
      "https://duckduckgo.com/?q=a%20b%26c"
    );
  });
});

describe("inspectProxyUrl", () => {
  it("accepts public https URLs", () => {
    expect(inspectProxyUrl("https://example.com/")).toBeNull();
  });

  it("rejects unsupported schemes", () => {
    expect(inspectProxyUrl("ftp://example.com/")?.reason).toBe("scheme");
  });

  it("rejects embedded credentials", () => {
    expect(inspectProxyUrl("https://user:pass@example.com/")?.reason).toBe("credentials");
  });

  it("rejects private and loopback hosts", () => {
    for (const url of [
      "http://127.0.0.1/",
      "http://10.1.2.3/",
      "http://192.168.0.1/",
      "http://169.254.169.254/latest/meta-data",
      "http://172.16.5.5/",
      "http://localhost/",
      "http://service.internal/",
      "http://printer.local/",
      "http://[::1]/",
      "http://[fd00::1]/",
    ]) {
      expect(inspectProxyUrl(url)?.reason, url).toBe("local-host");
    }
  });

  it("allows public IPs", () => {
    expect(inspectProxyUrl("http://93.184.216.34/")).toBeNull();
    expect(inspectProxyUrl("http://8.8.8.8/")).toBeNull();
  });

  it("rejects unparseable input", () => {
    expect(inspectProxyUrl("https://")?.reason).toBe("unparseable");
  });

  it("rejects absurdly long URLs", () => {
    expect(inspectProxyUrl(`https://example.com/${"a".repeat(9000)}`)?.reason).toBe("too-long");
  });
});

describe("isLocalHostname", () => {
  it("flags metadata and CGNAT ranges", () => {
    expect(isLocalHostname("169.254.169.254")).toBe(true);
    expect(isLocalHostname("100.64.0.1")).toBe(true);
    expect(isLocalHostname("224.0.0.1")).toBe(true);
  });

  it("does not flag public names", () => {
    expect(isLocalHostname("example.com")).toBe(false);
    expect(isLocalHostname("cdn.example.org")).toBe(false);
  });
});

describe("stripTrackingParams", () => {
  it("removes campaign parameters", () => {
    const result = stripTrackingParams(
      "https://example.com/article?id=7&utm_source=news&utm_campaign=x&fbclid=abc&gclid=1"
    );
    expect(result).toBe("https://example.com/article?id=7");
  });

  it("leaves clean URLs untouched (identity)", () => {
    const url = "https://example.com/article?id=7";
    expect(stripTrackingParams(url)).toBe(url);
  });

  it("is case insensitive and removes duplicates", () => {
    expect(stripTrackingParams("https://example.com/?UTM_Source=a&UTM_Medium=b")).toBe(
      "https://example.com/"
    );
  });

  it("returns the input when it cannot parse", () => {
    expect(stripTrackingParams("not a url")).toBe("not a url");
  });
});

describe("registrableHost / sameSite", () => {
  it("approximates eTLD+1", () => {
    expect(registrableHost("a.b.example.co.uk")).toBe("example.co.uk");
    expect(registrableHost("news.example.com")).toBe("example.com");
    expect(registrableHost("example.com")).toBe("example.com");
  });

  it("compares sites", () => {
    expect(sameSite("https://a.example.com/x", "https://b.example.com/y")).toBe(true);
    expect(sameSite("https://example.com", "https://tracker.test")).toBe(false);
    expect(sameSite("not-a-url", "https://example.com")).toBe(false);
  });
});
