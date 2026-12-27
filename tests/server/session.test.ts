import { describe, expect, it } from "vitest";
import { createHmac, randomBytes } from "node:crypto";
import {
  SessionService,
  fingerprint,
  networkKey,
  parseCookies,
  serializeCookie,
} from "../../src/server/security/session";

const secret = randomBytes(32);
const service = new SessionService({ secret, ttlSeconds: 3600, bindToClientAddress: true });
const params = { clientAddress: "203.0.113.9", userAgent: "Mozilla/5.0 Test" };

describe("SessionService", () => {
  it("issues verifiable tokens", () => {
    const issued = service.issue(params);
    expect(issued.token.split(".")).toHaveLength(3);
    const verified = service.verify(issued.token, params);
    expect(verified?.claims.sid).toBe(issued.claims.sid);
    expect(verified?.csrf).toBe(issued.csrf);
  });

  it("rejects tampered payloads", () => {
    const issued = service.issue(params);
    const [version, payload, mac] = issued.token.split(".");
    const claims = JSON.parse(Buffer.from(payload!, "base64url").toString("utf8"));
    claims.sid = "attacker";
    const forgedPayload = Buffer.from(JSON.stringify(claims)).toString("base64url");
    expect(service.verify(`${version}.${forgedPayload}.${mac}`, params)).toBeNull();
  });

  it("rejects macs signed with another secret", () => {
    const other = new SessionService({
      secret: randomBytes(32),
      ttlSeconds: 60,
      bindToClientAddress: false,
    });
    const foreign = other.issue(params);
    expect(service.verify(foreign.token, params)).toBeNull();
  });

  it("rejects malformed and oversized tokens", () => {
    for (const token of ["", "v1", "v1.abc", "v2.abc.def", "a.b.c.d", "x".repeat(5000)]) {
      expect(service.verify(token, params), token.slice(0, 12)).toBeNull();
    }
    expect(service.verify(null, params)).toBeNull();
    expect(service.verify(undefined, params)).toBeNull();
  });

  it("expires tokens", () => {
    const now = Date.now();
    const issued = service.issue({ ...params, now });
    expect(service.verify(issued.token, { ...params, now: now + 3599_000 })).not.toBeNull();
    expect(service.verify(issued.token, { ...params, now: now + 3600_000 })).toBeNull();
  });

  it("binds tokens to the client network and user-agent", () => {
    const issued = service.issue(params);
    expect(service.verify(issued.token, { ...params, clientAddress: "198.51.100.4" })).toBeNull();
    expect(service.verify(issued.token, { ...params, userAgent: "curl/8" })).toBeNull();
  });

  it("does not embed the raw client address", () => {
    const issued = service.issue({ clientAddress: "203.0.113.9", userAgent: "UA" });
    const payload = Buffer.from(issued.token.split(".")[1]!, "base64url").toString("utf8");
    expect(payload).not.toContain("203.0.113.9");
    expect(payload).not.toContain('UA"');
  });

  it("verifies CSRF tokens timing-safely and rejects mismatches", () => {
    const issued = service.issue(params);
    expect(service.verifyCsrf(issued, issued.csrf)).toBe(true);
    expect(service.verifyCsrf(issued, `${issued.csrf}x`)).toBe(false);
    expect(service.verifyCsrf(issued, undefined)).toBe(false);
    expect(service.verifyCsrf(null, issued.csrf)).toBe(false);
  });

  it("does not bind when configured not to", () => {
    const loose = new SessionService({
      secret,
      ttlSeconds: 60,
      bindToClientAddress: false,
    });
    const issued = loose.issue(params);
    expect(
      loose.verify(issued.token, { clientAddress: "198.51.100.4", userAgent: "other" })
    ).not.toBeNull();
  });

  it("refuses short secrets", () => {
    expect(
      () =>
        new SessionService({ secret: Buffer.alloc(8), ttlSeconds: 60, bindToClientAddress: false })
    ).toThrow();
  });
});

describe("fingerprint / networkKey", () => {
  it("is deterministic and truncated", () => {
    expect(fingerprint("203.0.113.9", 2)).toBe(fingerprint("203.0.113.9", 2));
    expect(fingerprint("203.0.113.9", 2).length).toBeLessThanOrEqual(24);
    expect(fingerprint("a", 2)).not.toBe(fingerprint("b", 2));
  });

  it("groups IPv4 by /24 and IPv6 by /64", () => {
    expect(networkKey("203.0.113.9")).toBe("203.0.113.0/24");
    expect(networkKey("2001:db8:1:2:3:4:5:6")).toBe("2001:db8:1:2::/64");
    expect(networkKey("unix-socket")).toBe("unix-socket");
  });
});

describe("cookies", () => {
  it("parses cookie headers defensively", () => {
    const cookies = parseCookies("a=1; b=two=2; =bad; c");
    expect(cookies.get("a")).toBe("1");
    expect(cookies.get("b")).toBe("two=2");
    expect(cookies.size).toBe(2);
  });

  it("handles missing headers and quoted values", () => {
    expect(parseCookies(undefined).size).toBe(0);
    expect(parseCookies('token="abc"').get("token")).toBe("abc");
  });

  it("serialises hardened cookies", () => {
    const cookie = serializeCookie({
      name: "scramoff_session",
      value: "v1.x.y",
      maxAgeSeconds: 60.9,
      secure: true,
    });
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Strict");
    expect(cookie).toContain("Secure");
    expect(cookie).toContain("Max-Age=60");
    expect(cookie).toContain("Path=/");
  });

  it("can issue a JS-readable cookie explicitly", () => {
    const cookie = serializeCookie({
      name: "csrf",
      value: "t",
      maxAgeSeconds: 1,
      secure: false,
      httpOnly: false,
      sameSite: "Lax",
    });
    expect(cookie).not.toContain("HttpOnly");
    expect(cookie).not.toContain("Secure");
    expect(cookie).toContain("SameSite=Lax");
  });

  it("matches the HMAC construction documented in the header comment", () => {
    const ctx = service.issue(params);
    const [, payload] = ctx.token.split(".");
    const expected = createHmac("sha256", secret).update(`v1.${payload}`).digest("base64url");
    expect(ctx.token.endsWith(expected)).toBe(true);
  });
});
