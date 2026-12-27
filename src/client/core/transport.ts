/**
 * Transport adapter.
 *
 * Scramjet talks to the network through a "proxy transport" (see
 * `@mercuryworkshop/proxy-transports`). ScramOff mounts the Bare Server v3
 * transport and adds two things:
 *
 *  - a session header on every request, so the proxy mount is never an open
 *    relay (`credentials: "omit"` in the transport means cookies are not
 *    available for these fetches);
 *  - a single place to swap transports. Pointing ScramOff at a Wisp/Epoxy
 *    transport instead is a matter of returning a different object here.
 */

import BareClient from "@mercuryworkshop/bare-transport";
import type {
  ProxyTransport,
  RawHeaders,
  TransferrableResponse,
} from "@mercuryworkshop/proxy-transports";

export class SessionTransport extends BareClient implements ProxyTransport {
  private readonly tokenProvider: () => string | null;
  private readonly onActivity: ((bytes: number) => void) | undefined;

  constructor(
    server: URL,
    tokenProvider: () => string | null,
    onActivity?: (bytes: number) => void
  ) {
    super(server);
    this.tokenProvider = tokenProvider;
    this.onActivity = onActivity;
  }

  override createBareHeaders(
    remote: URL,
    bareHeaders: RawHeaders,
    forwardHeaders: string[] = [],
    passHeaders: string[] = [],
    passStatus: number[] = []
  ): Headers {
    const headers = super.createBareHeaders(
      remote,
      bareHeaders,
      forwardHeaders,
      passHeaders,
      passStatus
    );
    const token = this.tokenProvider();
    if (token) headers.set(__ENGINE_PATHS__.sessionHeader, token);
    return headers;
  }

  override async request(
    remote: URL,
    method: string,
    body: BodyInit | null,
    headers: RawHeaders,
    signal: AbortSignal | undefined
  ): Promise<TransferrableResponse> {
    const response = await super.request(remote, method, body, headers, signal);
    this.onActivity?.(estimateSize(response));
    return response;
  }
}

function estimateSize(response: TransferrableResponse): number {
  const contentLength = response.headers.find(
    ([name]) => name.toLowerCase() === "content-length"
  )?.[1];
  const parsed = contentLength ? Number(contentLength) : 0;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export interface TransportOptions {
  /** Bare server endpoint, using the deployment's configured mount path. */
  bareUrl: string;
  /** Provider for the current session token. */
  token: () => string | null;
  onActivity?: (bytes: number) => void;
}

export function createTransport(options: TransportOptions): ProxyTransport {
  const url = new URL(options.bareUrl, location.origin);
  return new SessionTransport(url, options.token, options.onActivity);
}
