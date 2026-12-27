/**
 * Pure privacy policy functions.
 *
 * These are the *decisions*; `src/client/core/privacy-engine.ts` wires them
 * into Scramjet's fetch hooks. Keeping them pure makes the behaviour testable
 * without a browser, a service worker or a network.
 */

import type { PrivacySettings, ReferrerMode, BlockReason } from "../types";
import { sameSite, stripTrackingParams } from "../url";
import type { TrackerCategory } from "./blocklist";

export interface RequestContext {
  /** The URL that is about to be fetched. */
  url: URL;
  /** URL of the document that initiated the request (may be undefined). */
  documentUrl: string | null;
  /** Request destination (`script`, `image`, `document`, ...). */
  destination: string;
  settings: PrivacySettings;
}

export interface Decision {
  action: "allow" | "block";
  reason?: BlockReason;
  category?: TrackerCategory;
  /** Present when the URL was rewritten (tracker params removed). */
  rewrittenUrl?: string;
}

/**
 * First-party navigations are never blocked by the tracker list: if the user
 * explicitly asked for a site we let the top-level document load, then let the
 * rule set handle its sub-resources. This keeps the proxy usable and avoids
 * "blocked by privacy shield" dead ends on sites that are themselves listed.
 */
export function isNavigation(destination: string): boolean {
  return destination === "document" || destination === "iframe" || destination === "frame";
}

export function decideRequest(
  ctx: RequestContext,
  matchTracker: (hostname: string) => TrackerCategory | null
): Decision {
  const { url, settings, documentUrl, destination } = ctx;

  if (settings.blockTrackers && !isNavigation(destination)) {
    const category = matchTracker(url.hostname);
    if (category) return { action: "block", reason: "tracker", category };
  }

  if (settings.upgradeInsecure && url.protocol === "http:" && !isLocalAddress(url.hostname)) {
    const upgraded = new URL(url.href);
    upgraded.protocol = "https:";
    return { action: "allow", rewrittenUrl: maybeStrip(upgraded, settings) };
  }

  const rewritten = maybeStrip(url, settings);
  if (rewritten !== url.href) return { action: "allow", rewrittenUrl: rewritten };

  // Referencing documentUrl keeps the signature honest for future rules.
  void documentUrl;
  return { action: "allow" };
}

function maybeStrip(url: URL, settings: PrivacySettings): string {
  if (!settings.stripTrackingParams) return url.href;
  const stripped = stripTrackingParams(url.href);
  return stripped;
}

function isLocalAddress(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "::1" ||
    hostname.endsWith(".local")
  );
}

/**
 * Referrer policy for outgoing requests.
 *
 * - `strict`: only send a referrer for same-site requests, and only the origin.
 * - `origin`: send the bare origin (cross-origin) — the browser default
 *   posture of modern browsers, but applied to every proxied request.
 * - `none`: never send a referrer.
 */
export function referrerValue(
  mode: ReferrerMode,
  documentUrl: string | null,
  target: URL
): string | null {
  if (mode === "none" || !documentUrl) return null;
  let doc: URL;
  try {
    doc = new URL(documentUrl);
  } catch {
    return null;
  }
  if (mode === "strict" && !sameSite(doc, target)) return null;
  return `${doc.origin}/`;
}

/** Decide whether a cookie should be attached to an outgoing request. */
export function shouldSendCookies(
  settings: PrivacySettings,
  documentUrl: string | null,
  target: URL
): boolean {
  if (!settings.blockThirdPartyCookies) return true;
  if (!documentUrl) return true;
  try {
    return sameSite(new URL(documentUrl), target);
  } catch {
    return true;
  }
}

/** Decide whether a `Set-Cookie` header from a response should be kept. */
export function shouldStoreCookies(
  settings: PrivacySettings,
  documentUrl: string | null,
  responseUrl: URL
): boolean {
  if (!settings.blockThirdPartyCookies) return true;
  if (!documentUrl) return true;
  try {
    return sameSite(new URL(documentUrl), responseUrl);
  } catch {
    return true;
  }
}

export const DO_NOT_TRACK_HEADERS: ReadonlyArray<[string, string]> = [
  ["DNT", "1"],
  ["Sec-GPC", "1"],
];

/** Headers that are dropped from outgoing requests for privacy or hygiene. */
export const DROPPED_REQUEST_HEADERS: readonly string[] = [
  "x-client-data",
  "x-requested-with",
  "x-http-method-override",
  "x-att-deviceid",
  "device-memory",
];

/** Strip hop-by-hop and identity-leaking headers from an outgoing request. */
export function filterRequestHeaders(
  headers: ReadonlyArray<[string, string]>,
  settings: PrivacySettings,
  documentUrl: string | null,
  target: URL
): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  const seen = new Set<string>();
  for (const [rawName, value] of headers) {
    const name = rawName.toLowerCase();
    if (DROPPED_REQUEST_HEADERS.includes(name)) continue;
    if (seen.has(name) && name !== "cookie") continue;
    if (name === "referer" || name === "referrer") continue;
    if (name === "cookie" && !shouldSendCookies(settings, documentUrl, target)) continue;
    seen.add(name);
    out.push([rawName, value]);
  }

  const referrer = referrerValue(settings.referrerPolicy, documentUrl, target);
  if (referrer) out.push(["Referer", referrer]);

  if (settings.sendDoNotTrack) {
    for (const [name, value] of DO_NOT_TRACK_HEADERS) {
      if (!seen.has(name.toLowerCase())) out.push([name, value]);
    }
  }

  return out;
}
