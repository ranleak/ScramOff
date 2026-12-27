/**
 * Privacy engine.
 *
 * Implemented as a Scramjet controller plugin so it sits exactly where the
 * engine decides what to fetch — no monkey-patching of the proxied document, no
 * extension, no server-side magic. For every request the engine is about to
 * make we can:
 *
 *   - refuse it (tracker blocklist) and answer with an empty 204;
 *   - rewrite the URL (HTTPS upgrade, tracking-parameter removal);
 *   - rewrite request headers (referrer minimisation, cookie policy, DNT/GPC);
 *   - strip `Set-Cookie` from responses (third-party cookie restriction).
 *
 * Every decision is a pure function in `src/shared/privacy/policies.ts`, which
 * is what the unit tests exercise.
 */

import {
  CatchEscapedLinksPlugin,
  HttpCachePlugin,
  ManagedPlugin,
  UrlWatcherPlugin,
} from "@mercuryworkshop/scramjet-utils";
import type { Frame } from "@mercuryworkshop/scramjet-controller";
import type { BareResponse } from "@mercuryworkshop/proxy-transports";
import type { PrivacySettings, BlockReason } from "../../shared/types";
import type { TrackerCategory } from "../../shared/privacy/blocklist";
import { Blocklist } from "../../shared/privacy/blocklist";
import {
  decideRequest,
  filterRequestHeaders,
  shouldStoreCookies,
} from "../../shared/privacy/policies";

export interface PrivacyEvent {
  kind: "blocked" | "allowed" | "rewritten";
  host: string;
  url: string;
  reason?: BlockReason;
  category?: TrackerCategory;
  at: number;
}

export interface PrivacyEngineOptions {
  getSettings: () => PrivacySettings;
  blocklist: Blocklist;
  onEvent?: (event: PrivacyEvent) => void;
}

/** Upper bound for the in-memory request log; never persisted. */
const MAX_LOG = 200;

export class PrivacyPlugin extends ManagedPlugin {
  private readonly options: PrivacyEngineOptions;
  private readonly log: PrivacyEvent[] = [];
  /** Running counters survive log truncation, so totals stay accurate. */
  private blockedCount = 0;
  private rewrittenCount = 0;
  private seenCount = 0;

  constructor(options: PrivacyEngineOptions) {
    super("scramoff-privacy", []);
    this.options = options;
  }

  override install(frame: Frame): void {
    const hooks = frame.hooks.fetch;

    this.tap(hooks.request, (context, props) => {
      const settings = this.options.getSettings();
      const documentUrl = context.request.referrer || context.parsed.clientUrl?.href || null;

      const decision = decideRequest(
        {
          url: props.url,
          documentUrl,
          destination: context.request.rawDestination ?? "other",
          settings,
        },
        (hostname) => this.options.blocklist.match(hostname)
      );

      if (decision.action === "block") {
        this.record({
          kind: "blocked",
          host: props.url.hostname,
          url: props.url.href,
          ...(decision.reason ? { reason: decision.reason } : {}),
          ...(decision.category ? { category: decision.category } : {}),
          at: Date.now(),
        });
        // Answer with an empty success so a blocked pixel/script cannot turn
        // into a visible site error, but keep it auditable in devtools.
        props.earlyResponse = new Response(null, {
          status: 204,
          statusText: "No Content",
          headers: {
            "x-scramoff-blocked": decision.reason ?? "policy",
          },
        }) as unknown as BareResponse;
        return;
      }

      if (decision.rewrittenUrl && decision.rewrittenUrl !== props.url.href) {
        try {
          props.url = new URL(decision.rewrittenUrl);
          this.record({
            kind: "rewritten",
            host: props.url.hostname,
            url: props.url.href,
            at: Date.now(),
          });
        } catch {
          /* keep the original URL if the rewrite is not parseable */
        }
      }

      if (Array.isArray(props.init.headers)) {
        props.init.headers = filterRequestHeaders(
          props.init.headers,
          settings,
          documentUrl,
          props.url
        );
      }

      if (!settings.cacheEnabled) {
        const headers = props.init.headers as Array<[string, string]>;
        headers.push(["Cache-Control", "no-store"]);
      }
    });

    this.tap(hooks.preresponse, (context, props) => {
      const settings = this.options.getSettings();
      if (!settings.blockThirdPartyCookies) return;
      const documentUrl = context.request.referrer || context.parsed.clientUrl?.href || null;
      const response = props.response as unknown as { rawHeaders?: Array<[string, string]> };
      if (!Array.isArray(response.rawHeaders)) return;

      const target = context.parsed.url?.href ? safeUrl(context.parsed.url.href) : null;
      if (!target) return;
      if (shouldStoreCookies(settings, documentUrl, target)) return;

      const before = response.rawHeaders.length;
      response.rawHeaders = response.rawHeaders.filter(
        ([name]) => name.toLowerCase() !== "set-cookie"
      );
      if (response.rawHeaders.length !== before) {
        this.record({
          kind: "blocked",
          host: target.hostname,
          url: target.href,
          reason: "third-party-cookie",
          at: Date.now(),
        });
      }
    });

    this.tap(frame.hooks.init.post, (context) => {
      if (!this.options.getSettings().blockWebRTC) return;
      const target = context.window as unknown as Record<string, unknown>;
      for (const key of ["RTCPeerConnection", "webkitRTCPeerConnection"]) {
        try {
          Object.defineProperty(target, key, {
            value: undefined,
            configurable: true,
            writable: false,
          });
        } catch {
          /* some engines expose it as non-configurable; best effort only */
        }
      }
    });
  }

  /** Current in-memory event log (most recent first). */
  recent(limit = 40): PrivacyEvent[] {
    return this.log.slice(-limit).reverse();
  }

  totals(): { blocked: number; rewritten: number; tracked: number } {
    return {
      blocked: this.blockedCount,
      rewritten: this.rewrittenCount,
      tracked: this.seenCount,
    };
  }

  private record(event: PrivacyEvent): void {
    if (event.kind === "blocked") this.blockedCount += 1;
    else if (event.kind === "rewritten") this.rewrittenCount += 1;
    this.seenCount += 1;
    this.log.push(event);
    if (this.log.length > MAX_LOG) this.log.shift();
    this.options.onEvent?.(event);
  }
}

function safeUrl(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

/**
 * Surfaces controller-level request failures (DNS, TLS, policy refusals, rate
 * limits) to the UI so the user gets a human explanation instead of a blank
 * frame. Errors are suppressed from the console to avoid noisy stacks for
 * ordinary failures such as blocked third-party fonts.
 */
export class RequestErrorPlugin extends ManagedPlugin {
  private readonly onError: (info: { url: string; message: string }) => void;

  constructor(onError: (info: { url: string; message: string }) => void) {
    super("scramoff-errors", []);
    this.onError = onError;
  }

  override install(frame: Frame): void {
    this.tap(frame.hooks.error.request, (context, props) => {
      props.suppressError = true;
      const message =
        context.error instanceof Error ? context.error.message : String(context.error);
      this.onError({
        url: context.rawrequest.rawUrl,
        message,
      });
    });
  }
}

export interface FramePlugins {
  plugins: ManagedPlugin[];
  cache: HttpCachePlugin | null;
  privacy: PrivacyPlugin;
}

export interface PluginContext {
  settings: () => PrivacySettings;
  blocklist: Blocklist;
  onEvent?: (event: PrivacyEvent) => void;
  onUrlChange: (url: string) => void;
  onEscapedLink: (url: URL) => string | URL;
  onRequestError?: (info: { url: string; message: string }) => void;
}

export function createFramePlugins(context: PluginContext): FramePlugins {
  const privacy = new PrivacyPlugin({
    getSettings: context.settings,
    blocklist: context.blocklist,
    ...(context.onEvent ? { onEvent: context.onEvent } : {}),
  });
  const urlWatcher = new UrlWatcherPlugin(context.onUrlChange);
  const escapedLinks = new CatchEscapedLinksPlugin(context.onEscapedLink);
  const cache = context.settings().cacheEnabled ? new HttpCachePlugin() : null;

  const plugins: ManagedPlugin[] = [privacy, urlWatcher, escapedLinks];
  if (context.onRequestError) plugins.push(new RequestErrorPlugin(context.onRequestError));
  if (cache) plugins.push(cache);
  return { plugins, cache, privacy };
}
