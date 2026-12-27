/**
 * Origin / CSRF helpers.
 *
 * Threat model summary (see docs/SECURITY.md):
 *  - The proxy endpoints are reached by same-origin JavaScript only. A browser
 *    will always send `Origin` or `Sec-Fetch-Site` on fetch/XHR/WebSocket
 *    requests, so a cross-site attacker cannot silently drive a visitor's
 *    session (this is CSRF defence for the proxy itself).
 *  - State-changing API endpoints additionally require a synchroniser token
 *    derived from the session (double protection, and it keeps working for
 *    clients that do not send `Sec-Fetch-Site`).
 */

export type SiteRelation = "same-origin" | "same-site" | "cross-site" | "unknown";

export function siteRelation(
  headers: {
    origin?: string | undefined;
    secFetchSite?: string | undefined;
    referer?: string | undefined;
  },
  expectedOrigin: string
): SiteRelation {
  if (headers.secFetchSite) {
    const value = headers.secFetchSite.toLowerCase();
    if (value === "same-origin") return "same-origin";
    if (value === "same-site") return "same-site";
    if (value === "cross-site" || value === "none")
      return value === "none" ? "same-origin" : "cross-site";
  }
  const origin = headers.origin;
  if (origin && origin !== "null") {
    return origin === expectedOrigin ? "same-origin" : "cross-site";
  }
  if (headers.referer) {
    try {
      return new URL(headers.referer).origin === expectedOrigin ? "same-origin" : "cross-site";
    } catch {
      return "unknown";
    }
  }
  return "unknown";
}

export interface OriginCheckResult {
  ok: boolean;
  reason?: "cross-site" | "unknown-origin" | "invalid-origin";
}

/**
 * Require a same-origin signal. `strict` refuses requests that carry no origin
 * information at all; non-strict allows `unknown` (used for same-origin
 * navigations that some browsers strip headers from).
 */
export function checkOrigin(
  headers: {
    origin?: string | undefined;
    secFetchSite?: string | undefined;
    referer?: string | undefined;
  },
  expectedOrigin: string,
  options: { strict?: boolean } = {}
): OriginCheckResult {
  const relation = siteRelation(headers, expectedOrigin);
  if (relation === "same-origin") return { ok: true };
  if (relation === "same-site") {
    // Same site but different origin (e.g. a sibling subdomain). Do not allow:
    // a compromised sibling host would otherwise get proxy access.
    return { ok: false, reason: "cross-site" };
  }
  if (relation === "cross-site") return { ok: false, reason: "cross-site" };
  return options.strict ? { ok: false, reason: "unknown-origin" } : { ok: true };
}

/** Constant-time-ish comparison for bearer style tokens. */
export function safeCompare(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}
