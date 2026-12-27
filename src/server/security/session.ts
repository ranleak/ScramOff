/**
 * Stateless, signed proxy sessions.
 *
 * A session is a compact HMAC-SHA256 token:
 *
 *   v1.<base64url(payload)>.<base64url(mac)>
 *
 * Payload fields are deliberately minimal (id, issued-at, expiry, client
 * address fingerprint, user-agent fingerprint). Nothing about what the user
 * browsed is ever placed in the token, and the server keeps no per-session
 * record beyond transient rate-limit counters, so a stolen server disk spills
 * no browsing history.
 *
 * The token is delivered twice:
 *   - as an HttpOnly, SameSite=Strict cookie (used by WebSocket upgrades, which
 *     cannot set custom headers from a browser);
 *   - in the /api/session JSON body (used as an `x-scramoff-session` header on
 *     bare-server requests, because the bare transport fetches with
 *     `credentials: "omit"`).
 */

import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export interface SessionClaims {
  /** Random session id (not tied to any user identity). */
  sid: string;
  /** Issued at, seconds since epoch. */
  iat: number;
  /** Expiry, seconds since epoch. */
  exp: number;
  /** Truncated hash of the client address (stable per /24 or /48 block). */
  addr?: string;
  /** Truncated hash of the User-Agent. */
  ua?: string;
}

export interface SessionContext {
  claims: SessionClaims;
  /** The signed token itself. */
  token: string;
  /** Rate-limit / accounting key. */
  key: string;
  /** CSRF token derived from the session, safe to expose to same-origin JS. */
  csrf: string;
}

const VERSION = "v1";

export interface SessionOptions {
  secret: Buffer;
  ttlSeconds: number;
  bindToClientAddress: boolean;
}

export class SessionService {
  constructor(private readonly options: SessionOptions) {
    if (options.secret.length < 32) {
      throw new Error("session secret must be at least 32 bytes");
    }
  }

  get ttlSeconds(): number {
    return this.options.ttlSeconds;
  }

  private mac(payload: string): Buffer {
    return createHmac("sha256", this.options.secret).update(payload).digest();
  }

  /** Create a fresh token for a client. */
  issue(params: { clientAddress: string; userAgent: string; now?: number }): SessionContext {
    const now = Math.floor((params.now ?? Date.now()) / 1000);
    const claims: SessionClaims = {
      sid: randomBytes(12).toString("base64url"),
      iat: now,
      exp: now + this.options.ttlSeconds,
    };
    if (this.options.bindToClientAddress) {
      claims.addr = fingerprint(params.clientAddress, 2);
      claims.ua = fingerprint(params.userAgent ?? "", 1);
    }
    const payload = Buffer.from(JSON.stringify(claims), "utf8").toString("base64url");
    const token = `${VERSION}.${payload}.${this.mac(`${VERSION}.${payload}`).toString("base64url")}`;
    return {
      claims,
      token,
      key: `sid:${claims.sid}`,
      csrf: this.csrfFor(claims.sid),
    };
  }

  /** Verify a token; returns null for anything malformed, expired or forged. */
  verify(
    token: string | undefined | null,
    params: { clientAddress: string; userAgent: string; now?: number }
  ): SessionContext | null {
    if (!token || token.length > 4096) return null;
    const parts = token.split(".");
    if (parts.length !== 3 || parts[0] !== VERSION) return null;
    const [, payload, mac] = parts as [string, string, string];
    const expected = this.mac(`${VERSION}.${payload}`);
    let provided: Buffer;
    try {
      provided = Buffer.from(mac, "base64url");
    } catch {
      return null;
    }
    if (provided.length !== expected.length) return null;
    if (!timingSafeEqual(provided, expected)) return null;

    let claims: SessionClaims;
    try {
      claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    } catch {
      return null;
    }
    if (
      typeof claims?.sid !== "string" ||
      typeof claims.iat !== "number" ||
      typeof claims.exp !== "number"
    ) {
      return null;
    }
    const now = Math.floor((params.now ?? Date.now()) / 1000);
    if (claims.exp <= now || claims.iat > now + 60) return null;

    if (this.options.bindToClientAddress) {
      if (claims.addr !== fingerprint(params.clientAddress, 2)) return null;
      if (claims.ua !== fingerprint(params.userAgent ?? "", 1)) return null;
    }

    return {
      claims,
      token,
      key: `sid:${claims.sid}`,
      csrf: this.csrfFor(claims.sid),
    };
  }

  /**
   * CSRF token bound to the session id. Because it is derived from the secret,
   * a cross-site attacker cannot forge it and cannot read it (no CORS).
   */
  csrfFor(sid: string): string {
    return createHmac("sha256", this.options.secret)
      .update(`csrf:${sid}`)
      .digest("base64url")
      .slice(0, 43);
  }

  verifyCsrf(context: SessionContext | null, provided: string | undefined): boolean {
    if (!context || typeof provided !== "string" || provided.length === 0) return false;
    const expected = Buffer.from(this.csrfFor(context.claims.sid));
    const actual = Buffer.from(provided);
    if (expected.length !== actual.length) return false;
    return timingSafeEqual(expected, actual);
  }
}

/** Truncated, salted-enough hash used for coarse client binding. */
export function fingerprint(value: string, blockBytes: number): string {
  const hash = createHash("sha256").update(value).digest();
  return hash.subarray(0, Math.max(1, Math.min(16, blockBytes + 2))).toString("base64url");
}

/** Coarse network key so that IPv6 privacy addresses map to one bucket. */
export function networkKey(address: string): string {
  if (address.includes(":")) {
    const groups = address.split(":");
    return `${groups.slice(0, 4).join(":")}::/64`;
  }
  const octets = address.split(".");
  if (octets.length === 4) return `${octets[0]}.${octets[1]}.${octets[2]}.0/24`;
  return address;
}

/** Parse a Cookie header into a name→value map (last value wins). */
export function parseCookies(header: string | undefined): Map<string, string> {
  const map = new Map<string, string>();
  if (!header) return map;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index <= 0) continue;
    const name = part.slice(0, index).trim();
    if (!name || map.has(name)) continue;
    const value = part.slice(index + 1).trim();
    map.set(name, value.replace(/^"(.*)"$/, "$1"));
  }
  return map;
}

export function serializeCookie(options: {
  name: string;
  value: string;
  maxAgeSeconds: number;
  secure: boolean;
  httpOnly?: boolean;
  sameSite?: "Strict" | "Lax" | "None";
  path?: string;
}): string {
  const parts = [
    `${options.name}=${options.value}`,
    `Path=${options.path ?? "/"}`,
    `Max-Age=${Math.max(0, Math.floor(options.maxAgeSeconds))}`,
    `SameSite=${options.sameSite ?? "Strict"}`,
  ];
  if (options.httpOnly !== false) parts.push("HttpOnly");
  if (options.secure) parts.push("Secure");
  return parts.join("; ");
}
