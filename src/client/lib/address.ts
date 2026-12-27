/**
 * Omnibox semantics.
 *
 * One function decides what the user meant, shared by the home page, the
 * browsing toolbar and the tests: an explicit scheme, a bare host, or a search.
 */

import { SEARCH_ENGINES, type AppSettings } from "../../shared/types";
import {
  buildSearchUrl,
  inspectProxyUrl,
  parseAddressInput,
  sanitizeInput,
} from "../../shared/url";

export type AddressResolution =
  | { kind: "navigate"; url: string; host: string }
  | { kind: "invalid"; message: string; reason: string };

export function resolveAddress(
  input: string,
  settings: Pick<AppSettings, "searchEngine">
): AddressResolution {
  const trimmed = sanitizeInput(input);
  if (!trimmed) {
    return { kind: "invalid", message: "Enter an address or a search term.", reason: "empty" };
  }

  const engine = SEARCH_ENGINES.find((candidate) => candidate.id === settings.searchEngine);
  const parsed = parseAddressInput(trimmed, engine?.template ?? null);

  if (parsed.kind === "empty") {
    return {
      kind: "invalid",
      message: "That address uses a scheme ScramOff will not proxy.",
      reason: "scheme",
    };
  }

  const url =
    parsed.kind === "url"
      ? parsed.url
      : engine
        ? buildSearchUrl(engine.template, parsed.query)
        : null;

  if (!url) {
    return {
      kind: "invalid",
      message: "Search is disabled. Enter a full address instead.",
      reason: "search-disabled",
    };
  }

  const problem = inspectProxyUrl(url);
  if (problem) {
    return { kind: "invalid", message: problem.message, reason: problem.reason };
  }

  return { kind: "navigate", url, host: new URL(url).hostname };
}

/** Short label used in the omnibox chip ("example.com"). */
export function addressLabel(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
