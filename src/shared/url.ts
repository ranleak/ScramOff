/**
 * Address-bar parsing and URL safety.
 *
 * This module is intentionally dependency-free and isomorphic: the same rules
 * are used by the browser UI (to normalise what a user typed) and by the Node
 * server (to validate hostile input). Anything that reaches the proxy engine
 * has already been through `parseAddressInput` + `assertProxyableUrl`.
 */

export type AddressParse =
  | { kind: "url"; url: string; explicitScheme: boolean }
  | { kind: "search"; query: string }
  | { kind: "empty" };

export const MAX_URL_LENGTH = 8192;

/** Schemes the proxy is willing to fetch. Everything else is rejected. */
export const ALLOWED_SCHEMES = new Set(["http:", "https:"]);

const SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;

/** Hostnames that must never be proxied (client-side hint, server enforces). */
const LOCAL_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "broadcasthost",
]);

const INTERNAL_SUFFIXES = [
  ".localhost",
  ".local",
  ".localdomain",
  ".internal",
  ".intranet",
  ".corp",
  ".home",
  ".lan",
  ".test",
  ".invalid",
  ".example",
  ".onion",
];

/** Strip C0/C1 control characters, whitespace and direction overrides. */
export function sanitizeInput(raw: string): string {
  return raw
    .normalize("NFKC")
    .replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "")
    .replace(/[\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]/g, " ")
    .trim();
}

function looksLikeHost(candidate: string): boolean {
  if (!candidate) return false;
  if (candidate.includes(" ")) return false;
  // `example.com`, `example.com:8080`, `192.168.1.1`, `[::1]`
  if (/^\[[0-9a-fA-F:.]+\](:\d{1,5})?$/.test(candidate)) return true;
  const host = candidate.split("/")[0] ?? "";
  const bare = host.split(":")[0] ?? "";
  if (!bare) return false;
  if (bare === "localhost") return true;
  return (
    /^([a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}\.?$/.test(bare) ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(bare)
  );
}

/**
 * Turn whatever the user typed into a navigation target or a search query.
 * Mirrors the behaviour of mainstream address bars: explicit schemes win,
 * bare hosts get `https://`, everything else becomes a search.
 */
export function parseAddressInput(raw: string, searchTemplate?: string | null): AddressParse {
  const input = sanitizeInput(raw);
  if (!input) return { kind: "empty" };

  const explicitScheme = SCHEME_RE.test(input);

  if (explicitScheme) {
    let url: URL;
    try {
      url = new URL(input);
    } catch {
      return toSearch(input, searchTemplate);
    }
    if (!ALLOWED_SCHEMES.has(url.protocol)) {
      // `example.com:8080/path` parses as scheme "example.com" — retry it as a
      // host:port before refusing, but still refuse real foreign schemes.
      if (/^[^\s/?#:]+:\d+([/?#]|$)/.test(input)) {
        try {
          return { kind: "url", url: new URL("https://" + input).href, explicitScheme: false };
        } catch {
          /* fall through */
        }
      }
      // A typed scheme we refuse to proxy (`file:`, `javascript:`, ...).
      return { kind: "empty" };
    }
    if (!url.hostname) return toSearch(input, searchTemplate);
    return { kind: "url", url: url.href, explicitScheme: true };
  }

  // Protocol-relative input (`//example.com`).
  if (input.startsWith("//")) {
    const candidate = "https:" + input;
    try {
      const url = new URL(candidate);
      return { kind: "url", url: url.href, explicitScheme: false };
    } catch {
      return toSearch(input, searchTemplate);
    }
  }

  if (looksLikeHost(input.split(" ")[0] ?? "")) {
    try {
      const url = new URL("https://" + input);
      return { kind: "url", url: url.href, explicitScheme: false };
    } catch {
      /* fall through to search */
    }
  }

  return toSearch(input, searchTemplate);
}

/**
 * Bare words become a search. The engine template is applied by the caller via
 * `buildSearchUrl`, so this function never has to guess at encoding.
 */
function toSearch(query: string, _template?: string | null): AddressParse {
  return { kind: "search", query };
}

/** Expand a search query using the engine template. */
export function buildSearchUrl(template: string, query: string): string {
  return template.replace("%s", encodeURIComponent(query));
}

export interface UrlProblem {
  reason: "unparseable" | "scheme" | "credentials" | "local-host" | "invalid-host" | "too-long";
  message: string;
}

/** Validate a URL that is about to be handed to the proxy engine. */
export function inspectProxyUrl(input: string | URL): UrlProblem | null {
  const raw = typeof input === "string" ? input : input.href;
  if (raw.length > MAX_URL_LENGTH) {
    return { reason: "too-long", message: "URL exceeds the maximum length." };
  }
  let url: URL;
  try {
    url = typeof input === "string" ? new URL(input) : input;
  } catch {
    return { reason: "unparseable", message: "That address is not a valid URL." };
  }
  if (!ALLOWED_SCHEMES.has(url.protocol)) {
    return {
      reason: "scheme",
      message: "Only http:// and https:// addresses can be proxied.",
    };
  }
  if (url.username || url.password) {
    return {
      reason: "credentials",
      message: "URLs containing embedded credentials are rejected.",
    };
  }
  if (!url.hostname) {
    return { reason: "invalid-host", message: "That address has no host." };
  }
  if (isLocalHostname(url.hostname)) {
    return {
      reason: "local-host",
      message: "Private, loopback and link-local hosts cannot be proxied.",
    };
  }
  return null;
}

export function isLocalHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  if (!host) return true;
  if (LOCAL_HOSTNAMES.has(host)) return true;
  if (host === "0.0.0.0" || host === "[::]" || host === "[::1]") return true;
  if (INTERNAL_SUFFIXES.some((suffix) => host.endsWith(suffix))) return true;

  // IPv4 literal in the private / reserved space.
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (v4) {
    const octets = v4.slice(1).map(Number);
    if (octets.some((o) => !Number.isInteger(o) || o > 255)) return true;
    const [a = 0, b = 0] = octets;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // link-local + cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast / reserved
    return false;
  }

  // IPv6 literal.
  if (host.startsWith("[") || host.includes(":")) {
    const bare = host.replace(/^\[|\]$/g, "").toLowerCase();
    if (bare === "::" || bare === "::1") return true;
    if (bare.startsWith("fc") || bare.startsWith("fd")) return true; // ULA
    if (bare.startsWith("fe80")) return true; // link-local
    if (bare.startsWith("::ffff:")) {
      const mapped = bare.slice("::ffff:".length);
      return isLocalHostname(mapped);
    }
    return false;
  }

  return false;
}

/** Campaign / click-id parameters that carry no navigational meaning. */
export const TRACKING_PARAMS: readonly string[] = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "utm_id",
  "utm_name",
  "utm_cid",
  "utm_reader",
  "utm_referrer",
  "utm_social",
  "utm_social-type",
  "utm_brand",
  "utm_pubreferrer",
  "gclid",
  "gclsrc",
  "dclid",
  "fbclid",
  "msclkid",
  "twclid",
  "yclid",
  "ttclid",
  "igshid",
  "igsh",
  "mc_eid",
  "mc_cid",
  "mkt_tok",
  "_hsenc",
  "_hsmi",
  "hsctatracking",
  "vero_conv",
  "vero_id",
  "oly_anon_id",
  "oly_enc_id",
  "sc_cid",
  "wickedid",
  "rb_clickid",
  "s_cid",
  "elqTrackId",
  "elqTrack",
  "assetType",
  "assetId",
  "campID",
  "spm",
  "scm",
  "pk_campaign",
  "pk_kwd",
  "piwik_campaign",
  "piwik_kwd",
  "mtm_campaign",
  "mtm_source",
  "mtm_medium",
  "matomo_campaign",
  "at_medium",
  "at_campaign",
  "ref_src",
  "ref_url",
  "__twitter_impression",
  "guccounter",
  "guce_referrer",
  "guce_referrer_sig",
  "share_id",
  "trk",
  "trkCampaign",
  "trackingId",
  "cmpid",
  "ncid",
  "sr_share",
  "smid",
  "partner_id",
];

const TRACKING_SET = new Set(TRACKING_PARAMS.map((p) => p.toLowerCase()));

/** Remove known tracking parameters. Returns the input unchanged when clean. */
export function stripTrackingParams(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return raw;
  }
  if (!url.search) return raw;

  let removed = false;
  const params = url.searchParams;
  for (const key of [...params.keys()]) {
    if (TRACKING_SET.has(key.toLowerCase())) {
      params.delete(key);
      removed = true;
    }
  }
  return removed ? url.href : raw;
}

/** True when two URLs share a registrable-ish host (approximation). */
export function sameSite(a: URL | string, b: URL | string): boolean {
  const left = typeof a === "string" ? safeUrl(a) : a;
  const right = typeof b === "string" ? safeUrl(b) : b;
  if (!left || !right) return false;
  return registrableHost(left.hostname) === registrableHost(right.hostname);
}

function safeUrl(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

const SECOND_LEVEL = new Set([
  "co",
  "com",
  "net",
  "org",
  "gov",
  "edu",
  "ac",
  "or",
  "ne",
  "go",
  "gob",
  "mil",
  "sch",
]);

/**
 * Best-effort eTLD+1. We deliberately avoid a public-suffix dependency in the
 * client bundle; this heuristic only decides whether a cookie is third-party,
 * it is not used for security boundaries.
 */
export function registrableHost(hostname: string): string {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  const parts = host.split(".");
  if (parts.length <= 2) return host;
  const tld = parts[parts.length - 1] ?? "";
  const sld = parts[parts.length - 2] ?? "";
  if (tld.length === 2 && SECOND_LEVEL.has(sld) && parts.length >= 3) {
    return parts.slice(-3).join(".");
  }
  return parts.slice(-2).join(".");
}

/** Human-friendly host label for the omnibox. */
export function displayHost(raw: string): string {
  const url = safeUrl(raw);
  if (!url) return raw;
  return url.hostname.replace(/^www\./, "");
}
