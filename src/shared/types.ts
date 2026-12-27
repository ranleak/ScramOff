/**
 * ScramOff shared types & defaults.
 *
 * Everything in `src/shared` is isomorphic: it is imported by the Node.js
 * server, the browser application and the unit tests. Keep it free of side
 * effects and of platform-specific APIs.
 */

/** How much referrer information is forwarded to proxied destinations. */
export type ReferrerMode = "strict" | "origin" | "none";

export type SearchEngineId = "duckduckgo" | "startpage" | "wikipedia" | "none";

export interface SearchEngine {
  id: SearchEngineId;
  label: string;
  /** Destination used for lookups. `%s` is replaced with the encoded query. */
  template: string;
}

export const SEARCH_ENGINES: readonly SearchEngine[] = [
  {
    id: "duckduckgo",
    label: "DuckDuckGo",
    template: "https://duckduckgo.com/?q=%s",
  },
  {
    id: "startpage",
    label: "Startpage",
    template: "https://www.startpage.com/sp/search?query=%s",
  },
  {
    id: "wikipedia",
    label: "Wikipedia",
    template: "https://en.wikipedia.org/w/index.php?search=%s",
  },
];

/**
 * Privacy controls surfaced in the UI. These map 1:1 onto behaviour in the
 * request pipeline (see `src/client/core/privacy-engine.ts`), so the UI never
 * claims something the engine does not actually do.
 */
export interface PrivacySettings {
  /** Block requests to known advertising, analytics and fingerprinting hosts. */
  blockTrackers: boolean;
  /** Drop cookies for cross-site (third-party) requests in both directions. */
  blockThirdPartyCookies: boolean;
  /** Referrer forwarding policy for proxied requests. */
  referrerPolicy: ReferrerMode;
  /** Remove known campaign/tracking parameters from outgoing URLs. */
  stripTrackingParams: boolean;
  /** Upgrade `http://` navigations to `https://`. */
  upgradeInsecure: boolean;
  /** Send `DNT`/`Sec-GPC` opt-out signals. */
  sendDoNotTrack: boolean;
  /** Best-effort removal of WebRTC APIs inside proxied documents. */
  blockWebRTC: boolean;
  /** Serve proxied sub-resources from the local HTTP cache. */
  cacheEnabled: boolean;
}

export const DEFAULT_PRIVACY_SETTINGS: PrivacySettings = {
  blockTrackers: true,
  blockThirdPartyCookies: true,
  referrerPolicy: "origin",
  stripTrackingParams: true,
  upgradeInsecure: true,
  sendDoNotTrack: true,
  blockWebRTC: false,
  cacheEnabled: true,
};

export interface AppSettings extends PrivacySettings {
  homeUrl: string;
  searchEngine: SearchEngineId;
  /** Show a small request log for the current tab. Never persisted to disk. */
  showRequestLog: boolean;
}

export const DEFAULT_HOME_URL = "https://duckduckgo.com/";

export const DEFAULT_SETTINGS: AppSettings = {
  ...DEFAULT_PRIVACY_SETTINGS,
  homeUrl: DEFAULT_HOME_URL,
  searchEngine: "duckduckgo",
  showRequestLog: false,
};

/** Session/engine limits published to the client by `GET /api/session`. */
export interface SessionLimits {
  /** Maximum proxied requests per minute for one session. */
  requestsPerMinute: number;
  /** Maximum proxied requests per minute for one client address. */
  ipRequestsPerMinute: number;
  /** Maximum concurrent outbound connections per session. */
  concurrentRequests: number;
}

export interface PublicEngineInfo {
  name: string;
  version: string;
  build: string;
}

/** Non-secret configuration returned by `GET /api/config`. */
export interface PublicConfig {
  app: {
    name: string;
    version: string;
    buildTime: string;
    environment: "production" | "development";
  };
  engine: PublicEngineInfo;
  transport: {
    /** Absolute or relative URL of the bare-server v3 endpoint. */
    bareUrl: string;
    /** Path prefix reserved for proxied documents (Scramjet frame prefix). */
    framePrefix: string;
    /** Prefix every JSON API route lives under. */
    apiPrefix: string;
  };
  /**
   * Experimental low-observability profile. Reported so the UI can disclose
   * that the deployment is running neutral paths; it is not a promise of
   * anonymity (see docs/LOW-OBSERVABILITY.md).
   */
  stealth: {
    enabled: boolean;
  };
  privacy: {
    defaults: PrivacySettings;
    /**
     * Extra blocked hosts configured by the operator, merged with the
     * built-in list on the client.
     */
    blocklist: string[];
    /** True when proxy traffic must carry a session token. */
    sessionRequired: boolean;
  };
  limits: SessionLimits;
  session: {
    ttlSeconds: number;
  };
  links: {
    repository: string;
  };
}

/** Reasons a proxied request may be refused by the privacy engine or server. */
export type BlockReason =
  | "tracker"
  | "third-party-cookie"
  | "insecure-transport"
  | "blocked-host"
  | "policy";

export interface ProxyStats {
  allowed: number;
  blocked: number;
  bytesOut: number;
}
