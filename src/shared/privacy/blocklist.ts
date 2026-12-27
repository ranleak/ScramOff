/**
 * Built-in tracker blocklist.
 *
 * Scope: this is a small, curated list of hosts that exist purely to measure,
 * profile or advertise. It is not a general-purpose ad blocker and it is not a
 * replacement for a content-blocking browser extension. Entries are grouped by
 * category so the UI and the privacy report can explain *why* a request was
 * refused, and operators can extend the list without forking the code (see
 * `blocklistFilePath` in the server configuration).
 *
 * Matching is by host suffix on label boundaries: `ads.example.com` matches
 * `example.com`, `notexample.com` does not.
 */

export type TrackerCategory =
  | "advertising"
  | "analytics"
  | "fingerprinting"
  | "session-replay"
  | "telemetry"
  | "social";

export interface BlocklistEntry {
  domain: string;
  category: TrackerCategory;
}

const ADVERTISING = [
  "doubleclick.net",
  "googleadservices.com",
  "googlesyndication.com",
  "google-analytics.com",
  "adservice.google.com",
  "pagead2.googlesyndication.com",
  "partner.googleadservices.com",
  "2mdn.net",
  "adnxs.com",
  "adsrvr.org",
  "adform.net",
  "adroll.com",
  "ads-twitter.com",
  "ads.linkedin.com",
  "ads.yahoo.com",
  "advertising.com",
  "amazon-adsystem.com",
  "criteo.com",
  "criteo.net",
  "casalemedia.com",
  "contextweb.com",
  "conversantmedia.com",
  "demdex.net",
  "everesttech.net",
  "exelator.com",
  "eyeota.net",
  "gumgum.com",
  "ib.adnxs.com",
  "indexww.com",
  "inmobi.com",
  "innity.com",
  "lijit.com",
  "mathtag.com",
  "media.net",
  "moatads.com",
  "mookie1.com",
  "openx.net",
  "outbrain.com",
  "pubmatic.com",
  "quantcast.com",
  "quantserve.com",
  "rubiconproject.com",
  "sharethrough.com",
  "sitescout.com",
  "smartadserver.com",
  "spotxchange.com",
  "taboola.com",
  "teads.tv",
  "tremorhub.com",
  "triplelift.com",
  "turn.com",
  "undertone.com",
  "vungle.com",
  "xandr.com",
  "yieldmo.com",
  "zemanta.com",
  "zeotap.com",
  "bidswitch.net",
  "bluekai.com",
  "crwdcntrl.net",
  "dotomi.com",
  "lijit.com",
  "narrative.io",
  "owneriq.net",
  "rlcdn.com",
  "semasio.net",
  "simpli.fi",
  "socdm.com",
  "tapad.com",
  "thetradedesk.com",
  "tidaltv.com",
  "adentifi.com",
  "3lift.com",
  "33across.com",
  "agkn.com",
  "a-mo.net",
  "yieldlab.net",
  "1rx.io",
  "adition.com",
  "adscale.de",
  "adsafety.net",
  "aduptech.com",
  "gumgum.com",
  "krxd.net",
  "ml314.com",
  "pro-market.net",
];

const ANALYTICS = [
  "scorecardresearch.com",
  "comscore.com",
  "chartbeat.com",
  "chartbeat.net",
  "parsely.com",
  "newrelic.com",
  "nr-data.net",
  "segment.io",
  "segment.com",
  "mixpanel.com",
  "amplitude.com",
  "kissmetrics.com",
  "heap.io",
  "heapanalytics.com",
  "statcounter.com",
  "clicky.com",
  "matomo.cloud",
  "piwik.pro",
  "plausible.io",
  "fathom-analytics.com",
  "simpleanalyticscdn.com",
  "moengage.com",
  "clevertap.com",
  "optimizely.com",
  "vwo.com",
  "abtasty.com",
  "kameleoon.eu",
  "browser-intake-datadoghq.com",
  "datadoghq-browser-agent.com",
  "nr-data.net",
  "bugsnag.com",
  "rollbar.com",
  "logrocket.com",
  "logrocket.io",
  "lr-ingest.io",
  "sentry.io",
  "getsentry.com",
  "branch.io",
  "appsflyer.com",
  "adjust.com",
  "kochava.com",
  "singular.net",
  "mparticle.com",
  "tvsquared.com",
];

const FINGERPRINTING = [
  "fingerprintjs.com",
  "fpjs.io",
  "fpapi.io",
  "fpjs.b-cdn.net",
  "threatmetrix.com",
  "online-metrix.net",
  "iovation.com",
  "maxmind.com",
  "seon.io",
  "sift.com",
  "siftscience.com",
  "perimeterx.net",
  "px-cdn.net",
  "px-client.net",
  "forter.com",
  "riskified.com",
  "signifyd.com",
  "blueconic.net",
  "krxd.net",
  "agkn.com",
  "adsymptotic.com",
  "rlcdn.com",
  "tapad.com",
  "zeotap.com",
  "id5-sync.com",
  "adsrvr.org",
  "pubmatic.com",
  "crwdcntrl.net",
  "moatads.com",
  "narrative.io",
  "deepintent.com",
  "liadm.com",
  "pippio.com",
  "exelator.com",
  "mathtag.com",
  "ml314.com",
  "carambo.la",
  "sirdata.fr",
  "mediarithmics.com",
  "criteo.com",
  "w55c.net",
  "adsrvr.org",
  "bidr.io",
  "sovrn.com",
  "lijit.com",
  "tremorhub.com",
  "33across.com",
  "adentifi.com",
  "amazon-adsystem.com",
  "demdex.net",
  "everesttech.net",
  "omappapi.com",
  "optinmonster.com",
  "statically.io",
  "usercentrics.eu",
  "onetrust.com",
  "cookielaw.org",
  "cookiebot.com",
  "iubenda.com",
  "quantcast.mgr.consensu.org",
  "sourcepoint.com",
  "sp-prod.net",
  "privacy-mgmt.com",
  "didomi.io",
  "consensu.org",
  "trustarc.com",
  "truste.com",
  "evidon.com",
  "crownpeak.com",
  "osano.com",
  "termly.io",
  "cookieyes.com",
  "iubenda.com",
  "cdn.cookielaw.org",
  "geolocation.onetrust.com",
  "cmp.inmobi.com",
  "sdk.privacy-center.org",
  "cdn.privacy-mgmt.com",
];

const SESSION_REPLAY = [
  "hotjar.com",
  "hotjar.io",
  "fullstory.com",
  "inspectlet.com",
  "smartlook.com",
  "mouseflow.com",
  "clarity.ms",
  "luckyorange.com",
  "quantummetric.com",
  "sessioncam.com",
  "crazyegg.com",
  "clicktale.net",
  "decibelinsight.com",
  "glassboxdigital.io",
  "contentSquare.com",
  "contentsquare.net",
  "uxcam.com",
  "userzoom.com",
  "walkme.com",
  "pendo.io",
  "appcues.com",
  "intercom.io",
  "intercomcdn.com",
];

const TELEMETRY = [
  "google-analytics.com",
  "analytics.google.com",
  "ssl.google-analytics.com",
  "stats.g.doubleclick.net",
  "region1.google-analytics.com",
  "region1.analytics.google.com",
  "analytics.tiktok.com",
  "business-api.tiktok.com",
  "ads.tiktok.com",
  "analytics.twitter.com",
  "static.ads-twitter.com",
  "bat.bing.com",
  "clarity.ms",
  "c.bing.com",
  "mc.yandex.ru",
  "yandexmetrica.com",
  "mc.yandex.com",
  "vk.com/rtrg",
  "top-fwz1.mail.ru",
  "rs.mail.ru",
  "connect.facebook.net",
  "graph.facebook.com/tr",
  "pixel.facebook.com",
  "analytics.yahoo.com",
  "ads.yahoo.com",
  "geo.yahoo.com",
  "udc.yahoo.com",
  "analytics.pinterest.com",
  "ct.pinterest.com",
  "ads.reddit.com",
  "events.reddit.com",
  "analytics.snapchat.com",
  "tr.snapchat.com",
  "sc-static.net",
  "ads.linkedin.com",
  "px.ads.linkedin.com",
  "snap.licdn.com",
  "analytics.spotify.com",
  "telemetry.mozilla.org",
  "incoming.telemetry.mozilla.org",
  "telemetry.mozilla.org",
  "settings.crashlytics.com",
  "firebase-settings.crashlytics.com",
  "app-measurement.com",
  "firebaselogging-pa.googleapis.com",
  "play.google.com/log",
  "www.google-analytics.com",
  "analytics.google.com",
  "exposure.firebaseio.com",
];

const SOCIAL = [
  "platform.twitter.com",
  "syndication.twitter.com",
  "cdn.syndication.twimg.com",
  "connect.facebook.net",
  "platform.linkedin.com",
  "badges.linkedin.com",
  "platform.instagram.com",
  "platform.tumblr.com",
  "buttons.github.io",
  "platform-api.sharethis.com",
  "ws.sharethis.com",
  "l.sharethis.com",
  "sharethis.com",
  "addthis.com",
  "addthisedge.com",
  "platform.hootsuite.com",
];

function entries(domains: string[], category: TrackerCategory): BlocklistEntry[] {
  return domains.map((domain) => ({ domain: domain.toLowerCase(), category }));
}

export const BUILTIN_BLOCKLIST: readonly BlocklistEntry[] = [
  ...entries(ADVERTISING, "advertising"),
  ...entries(ANALYTICS, "analytics"),
  ...entries(FINGERPRINTING, "fingerprinting"),
  ...entries(SESSION_REPLAY, "session-replay"),
  ...entries(TELEMETRY, "telemetry"),
  ...entries(SOCIAL, "social"),
];

/** Domains that must keep working even though a heuristic might flag them. */
const ALLOWLIST = new Set<string>([
  // Payment / auth flows break badly and do not build ad profiles.
  "paypal.com",
  "paypalobjects.com",
  "stripe.com",
  "js.stripe.com",
  "cloudflare.com",
  "cdn.jsdelivr.net",
  "unpkg.com",
  "fonts.gstatic.com",
  "accounts.google.com",
]);

export class Blocklist {
  private readonly byDomain = new Map<string, TrackerCategory>();
  private readonly allow = new Set<string>();

  constructor(
    entries: Iterable<BlocklistEntry> = BUILTIN_BLOCKLIST,
    allowlist: Iterable<string> = ALLOWLIST
  ) {
    for (const entry of entries) {
      const domain = normaliseDomain(entry.domain);
      if (!domain) continue;
      this.byDomain.set(domain, entry.category);
    }
    for (const domain of allowlist) {
      const normalised = normaliseDomain(domain);
      if (normalised) this.allow.add(normalised);
    }
  }

  /** Merge operator-supplied domains (no category) into this blocklist. */
  extend(domains: Iterable<string>): void {
    for (const domain of domains) {
      const normalised = normaliseDomain(domain);
      if (!normalised) continue;
      if (!this.byDomain.has(normalised)) {
        this.byDomain.set(normalised, "advertising");
      }
    }
  }

  get size(): number {
    return this.byDomain.size;
  }

  /**
   * Returns the matched category, or `null`. Hostname suffixes are checked from
   * the most specific label down, so subdomains of a listed host match too.
   */
  match(hostname: string): TrackerCategory | null {
    const host = hostname.toLowerCase().replace(/\.$/, "");
    if (!host) return null;
    const labels = host.split(".");
    for (let i = 0; i < labels.length; i++) {
      const candidate = labels.slice(i).join(".");
      if (this.allow.has(candidate)) return null;
      const category = this.byDomain.get(candidate);
      if (category) return category;
    }
    return null;
  }
}

function normaliseDomain(value: string): string | null {
  const trimmed = value.trim().toLowerCase();
  if (!trimmed || trimmed.startsWith("#")) return null;
  if (!/^[a-z0-9.*-]+$/.test(trimmed)) return null;
  return trimmed.replace(/^\*\./, "").replace(/^\./, "").replace(/\.$/, "");
}

export const DEFAULT_BLOCKLIST = new Blocklist();
