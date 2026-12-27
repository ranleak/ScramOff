# Privacy

ScramOff is a proxy. That sentence contains the most important privacy fact about
it: **the operator of a proxy is on the network path.** Anything that claims
otherwise is marketing.

This document states exactly what ScramOff processes, where it is stored, who can
see it, and what the controls actually do. The in-app Privacy page renders the same
information so users never have to trust a README.

---

## 1. What is processed

### In your browser

| Data                                                    | Where it lives                                   | Lifetime                             | Who can read it                      |
| ------------------------------------------------------- | ------------------------------------------------ | ------------------------------------ | ------------------------------------ |
| Preferences (privacy toggles, home page, search engine) | `localStorage` key `scramoff.settings.v1`        | until you reset/clear                | page JS, you                         |
| Session token                                           | JS memory + `HttpOnly` cookie `scramoff_session` | `SESSION_TTL_SECONDS` (12 h default) | app JS (memory copy), server         |
| Proxy cookie jar (cookies for sites you visit)          | IndexedDB `__scramjet_controller`                | until you clear browsing data        | proxied sites via the engine, app JS |
| Cached proxied responses (optional)                     | Cache Storage behind `HttpCachePlugin`           | until cleared/evicted                | the service worker                   |
| Per-tab request statistics and blocked-request log      | JS memory only                                   | until reload                         | page JS, you                         |
| Proxied page state (Web Storage per proxied origin)     | browser storage, namespaced by the engine        | until cleared/evicted                | the proxied site itself              |

Nothing in that list is uploaded anywhere except the session token, which the proxy
server verifies on each request.

### On the server

| Data                                                                      | Where                        | Lifetime                                                           | Notes                                                       |
| ------------------------------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------- |
| Session claims (random id, issued/expiry, coarse network + UA hashes)     | inside the signed token only | token lifetime                                                     | not stored server-side; the token is returned to the client |
| Rate-limit buckets (session id, network key, timestamps)                  | process memory               | ≤ 60 s window, swept                                               | no destination data                                         |
| Aggregate counters (requests allowed/rejected by reason, sessions minted) | process memory               | until restart; exported only via `/api/metrics` with `ADMIN_TOKEN` | no per-user detail                                          |
| Nothing about destinations                                                | —                            | —                                                                  | ScramOff does **not** log requested URLs by default         |

### What the network path sees

- **The operator of this instance** sees, per request, the destination host and the
  full URL — that is how a proxy works. ScramOff does not write those to disk, but
  the process (and anyone with access to it) could observe them live.
- **Your network administrator / ISP** sees a TLS connection to this deployment and
  the volume of traffic. They do not see the destination hosts inside it — unless
  they also operate TLS interception or endpoint monitoring software, in which case
  they see everything the browser renders regardless of this app.
- **Destination sites** see a request originating from this server's IP, with the
  headers ScramOff's privacy engine allowed through. They do not see your IP.
  They do see whatever the page itself sends (forms, logins, first-party analytics).

## 2. What ScramOff is not

- **Not anonymity software.** It hides your IP from destination sites; it does not
  hide you from the operator, your network, or your device's management software. It
  is not Tor, and it does not defend against global traffic correlation.
- **Not a tracking blocker for everything.** The blocklist covers common advertising,
  analytics, fingerprinting, session-replay, telemetry and social hosts. First-party
  analytics, server-side tracking, exotic trackers and fingerprinting inside a site
  you chose to visit can still work.
- **Not a guarantee against malware or phishing.** The proxy fetches what you ask it
  to fetch.

## 3. What the protections actually do

| Control (default)                     | Implementation                                                                                                                                                                                                                        | Limit                                                                              |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Block known trackers (on)             | Request refused inside Scramjet's fetch hook; answered with an empty `204` so pages keep working. Subdomain-aware, allowlist for payment/auth hosts. Top-level navigations are never blocked — you can always reach a site you typed. | Static list; no heuristics, no machine learning, no filter-list URL subscriptions. |
| Restrict third-party cookies (on)     | Cross-site `Cookie` requests are dropped and cross-site `Set-Cookie` headers are stripped before the response reaches the page.                                                                                                       | Approximate eTLD+1 logic, not a full public-suffix list.                           |
| Minimise referrers (origin)           | Every outgoing request carries at most `https://origin/`; `strict` sends it only to same-site targets; `none` sends nothing.                                                                                                          | Sites that require a full referer for hotlink protection may fail.                 |
| Strip tracking parameters (on)        | `utm_*`, `fbclid`, `gclid`, `msclkid`, `mc_eid`, `igshid` and friends are removed from outgoing URLs.                                                                                                                                 | Parameter names are listed in `src/shared/url.ts`.                                 |
| Upgrade insecure requests (on)        | `http://` sub-resources are fetched over `https://`.                                                                                                                                                                                  | Final redirects are the destination's choice.                                      |
| Send DNT / Sec-GPC (on)               | `DNT: 1` and `Sec-GPC: 1` are added.                                                                                                                                                                                                  | Advisory signals; many sites ignore them.                                          |
| Disable WebRTC in proxied pages (off) | Best-effort removal of `RTCPeerConnection` inside the frame.                                                                                                                                                                          | Can be defeated by a determined page; may break video calls.                       |
| Cache proxied responses locally (on)  | The engine's HTTP cache serves repeat sub-resources; turning it off adds `Cache-Control: no-store` to proxied requests.                                                                                                               | Cached responses are on your disk — clear them any time.                           |

Every toggle in Settings maps to code in `src/shared/privacy/policies.ts`, which is
unit-tested. There are no placebo switches.

## 4. Controls you have

In the app:

- **Settings → Privacy**: toggle each protection; the request counter shows what has
  been refused this session.
- **Settings → Clear browsing data**: deletes the proxy cookie store, cached proxied
  responses and `sessionStorage`, then rotates the session token (see
  `clearBrowsingData()` / `rotateSession()`).
- **Settings → Remove service worker**: unregisters ScramOff's service worker and
  clears caches, removing the proxy from your browser entirely.
- **Settings → Reset settings**: restores defaults (preferences only).
- **Privacy page**: the data map, the limitations, and who can see what.

The operator has (see [DEPLOYMENT.md](DEPLOYMENT.md)):

- destination allow/deny lists and port restrictions (`PROXY_*`);
- request ceilings (`RATE_LIMIT_*`, `GLOBAL_DAILY_REQUESTS`, `MAX_CONCURRENT_REQUESTS`);
- `ADMIN_TOKEN` gating of aggregate metrics — leave it unset and the endpoint does not
  exist.

## 5. Transparency commitments

- **No silent collection.** ScramOff does not record browsing history, credentials,
  form input or page content, and does not ship analytics, error reporting or ad SDKs.
- **No third-party assets in the shell.** Fonts are system fonts; icons are inline SVG;
  there is no CDN, no Google Fonts, no external script.
- **No cookies beyond the session.** The session cookie is `HttpOnly`,
  `SameSite=Strict`, `Path=/`, and `Secure` over HTTPS.
- **Self-describing build.** `GET <api-prefix>/health` reports the app version, build
  time and engine build hash so users can audit what is running. The prefix is
  `/api/` unless the deployment was built with `STEALTH_MODE`.

If you fork or host ScramOff, keep this document honest: update it when your
deployment behaves differently (extra logging, extra proxies, extra headers).

## 6. The experimental low-observability profile

A deployment can be built with `STEALTH_MODE=true` and a `STEALTH_SECRET`. That
derives the service worker, engine asset names, API prefix, proxy mount, frame
prefix, session header and cookie name from the secret, so the deployment is not
recognisable by the default ScramOff/Scramjet path names.

**What it changes:** names only. **What it does not change:** the engine code
(code unchanged), the operator's visibility, the network's visibility, the
destination's view, or any rule that applies to you.

It is not anonymity, it does not defeat TLS interception or a device agent, and it
does not reclassify a domain that is already categorised as a proxy. The full
analysis is in [LOW-OBSERVABILITY.md](LOW-OBSERVABILITY.md).

**Students:** do not use it to reach anything you would not want your school to see.
A proxy that hides the request does not make the request harmless.

## 7. Retention summary

| Data                         | Retention                                                             |
| ---------------------------- | --------------------------------------------------------------------- |
| Preferences                  | until cleared                                                         |
| Session                      | ≤ `SESSION_TTL_SECONDS`, invalidated by restart if the secret rotates |
| Cookie jar / caches          | until you clear them or the browser evicts them                       |
| Request statistics / log     | tab lifetime                                                          |
| Server counters              | process lifetime                                                      |
| Server-side destination logs | none by default                                                       |
