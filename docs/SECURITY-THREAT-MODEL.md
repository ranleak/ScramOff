# Security threat model

Scope: the ScramOff application (client shell, service worker wiring, proxy server),
the Scramjet engine as deployed, and the build pipeline. The goal is to be honest
about what is defended, what is only mitigated, and what is out of scope.

---

## 1. Assets

| Asset                                                                         | Why it matters                                                                 |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Browsing destinations of a session                                            | The single most sensitive thing the operator can observe.                      |
| Session tokens                                                                | Bearer credentials for proxy traffic; leak = someone else's quota/attribution. |
| Cookies and credentials for sites the user logs into                          | Passed through the proxy; must not be persisted server-side.                   |
| The host and its network position                                             | A proxy is an SSRF primitive if unchecked.                                     |
| Build artifacts                                                               | Modifying `dist/client` would inject code into every proxied page.             |
| Operator secrets (`SESSION_SECRET`, `ADMIN_TOKEN`, `BLOCKLIST_FILE` contents) | Compromise enables forgery and admin access.                                   |

## 2. Adversaries

1. **Remote unauthenticated attacker** — scans the deployment, tries to use it as an
   open relay, probes for SSRF and file disclosure.
2. **Malicious proxied page** — a website the user visits that tries to attack the
   proxy host, the app shell, or exfiltrate other sessions' data.
3. **Cross-site attacker** — a page elsewhere on the internet that tries to make the
   user's browser issue proxy requests (CSRF) or read API responses.
4. **Network observer / administrator** — sees the connection to the proxy host and
   its volume; may also control TLS interception and endpoint software.
5. **Local attacker with filesystem write** — can replace build artifacts or
   environment variables.
6. **Supply-chain attacker** — upstream engine/controller/bare-server compromise.

Not in scope: a compromised browser, a compromised user device, a compromised
operating system, and anyone who can read the user's screen.

## 3. Controls by threat

### 3.1 Open-relay abuse

- Proxy traffic requires a **signed session** (`PROXY_REQUIRE_SESSION`); sessions are
  minted by `GET/POST /api/session` behind a per-network mint limit.
- Sliding-window limits: per session (`RATE_LIMIT_SESSION_RPM`), per network
  (`RATE_LIMIT_IP_RPM`), WebSocket upgrades (`RATE_LIMIT_UPGRADE_RPM`), plus a
  concurrency semaphore (`MAX_CONCURRENT_REQUESTS`) and an optional fleet ceiling
  (`GLOBAL_DAILY_REQUESTS`).
- Request bodies are capped (`MAX_REQUEST_BODY_BYTES`); the bare server's own
  connection limiter is enabled (24 connections / 60 s window / 30 s block).
- Operators can allowlist destinations and ports, which converts the deployment
  from "proxy" to "gateway for these sites".

### 3.2 SSRF and destination policy

`inspectRemote()` runs **before** the bare server resolves anything:

- schemes restricted to `http:`/`https:` (blocks `file:`, `gopher:`, `data:`, `blob:`);
- URLs with embedded credentials rejected;
- loopback, RFC1918, CGNAT, link-local (including `169.254.169.254` cloud metadata),
  multicast/reserved IPv4, IPv6 ULA/link-local/`::1`, `localhost`, `.local`,
  `.internal`, `.corp`, `.test`, `.onion` refused;
- URL length capped (8 KiB);
- operator suffix allow/deny lists and port allowlist applied.

The same check runs inside the bare server's `filterRemote` hook as defence in
depth, so redirects and WebSocket destinations are covered too. **Residual risk:**
DNS rebinding — a public hostname resolving to a private address after validation.
Mitigation: run the service where the private network is not interesting (egress-only
container, no cloud metadata access, blocked link-local), and prefer
`PROXY_ALLOWED_HOSTS` for high-assurance deployments.

### 3.3 Session and CSRF

- Sessions are **stateless** `v1.<payload>.<HMAC-SHA256>` tokens. The payload holds a
  random id, issued-at, expiry, and truncated hashes of the client network and
  User-Agent — never a raw IP, never a destination.
- `SESSION_SECRET` is mandatory in production (≥32 chars) and verified with
  `timingSafeEqual`; forged/expired/foreign tokens are rejected, and `iat` in the
  future is rejected.
- Token delivery: JSON body (for the `x-scramoff-session` header, since the bare
  client fetches with `credentials: "omit"`) and an `HttpOnly; SameSite=Strict`
  cookie (for WebSocket upgrades, which cannot set headers). `Secure` is added when
  the public origin is HTTPS.
- State-changing API calls require a **same-origin** request (Origin/Referer/
  `Sec-Fetch-Site` checks) and CSRF tokens for session rotation. Cross-site requests
  to `/api/*` are rejected with 403.
- Proxy requests require a matching origin/`Sec-Fetch-Site` as well
  (`PROXY_ENFORCE_ORIGIN`), so a third-party page cannot borrow a visitor's session
  without CORS-bypassing tricks that the app's CSP and `frame-ancestors 'none'`
  already prevent.
- Note: tokens are **not** HttpOnly when read from JSON by page JS — by design, the
  transport needs a header. XSS in the app shell would therefore expose the session;
  the shell is CSP-restricted and contains no user-controlled HTML injection points.

### 3.4 XSS and content isolation

- The app shell is served with a strict CSP: `default-src 'none'`, `script-src 'self'
'wasm-unsafe-eval'` (Scramjet compiles its rewriter to WASM), `object-src 'none'`,
  `base-uri 'none'`, `frame-ancestors 'none'`, `form-action 'self'`,
  `connect-src 'self' ws: wss:`.
- No proxied HTML is ever inserted into the app document. Proxied documents live in
  an iframe served from the app's own origin under the frame prefix, which the
  service worker intercepts — that is Scramjet's design, and it is why the app itself
  must not also host untrusted markup.
- User-supplied strings (addresses, error messages, blocklist counts) are inserted
  with `textContent`/DOM builders (`h()`), not `innerHTML`. Escaped links are routed
  through `/?goto=<encoded>` and re-validated by `inspectProxyUrl` before navigating.
- Error pages (`sendErrorPage`) escape title/detail/request-id.

### 3.5 Path traversal and file disclosure

- Static files resolve through `resolveStaticFile()`, which rejects `..` segments,
  encoded traversal, backslashes, NUL bytes and dotfiles, then confirms the resolved
  path stays inside the client directory.
- Only `/assets/*`, `/favicon.svg`, `/manifest.webmanifest`, the service worker,
  `/robots.txt`, `/.well-known/security.txt`, the API prefix and engine prefixes
  are servable; everything else 404s. The service worker, API prefix and engine
  prefixes come from the hashed, integrity-checked build manifest, so under `STEALTH_MODE` they are
  the secret-derived neutral paths rather than `/sw.js`, `/api/` and `/vendor/*`.
- Error responses never include stack traces; proxy 5xx bodies are replaced with
  `{"error":{"code":"proxy_failure"}}`, and the bare server's CORS headers are
  stripped (they would otherwise advertise this host as a general-purpose relay).

### 3.6 Build integrity and supply chain

- Every shipped file is hashed at build time (`dist/build-meta.json`, sha256 +
  sha384 SRI). The server re-hashes at boot and refuses to start on mismatch when
  `INTEGRITY_STRICT=true` (production default). SRI attributes are injected into the
  shell for the engine scripts, app bundle and stylesheet.
- Dependencies are pinned exactly in `package.json`; `package-lock.json` is committed;
  `npm audit --omit=dev` is clean; an `overrides` entry pins esbuild to a patched
  version.
- Engine, controller and utils code is used **unmodified**; no patches or vendored
  forks, so upgrades are auditable version bumps. The build may remove dead
  `sourceMappingURL` comments and rename emitted files under the optional profile.
- Licenses and attribution: [THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
- Residual risk: a malicious upstream release. Mitigation: review changelogs, pin
  versions, rebuild, and re-run the tests before deploying.

### 3.7 Operator-side data handling

- No request logs of destinations by default. Metrics are aggregate counters.
- Sessions are not stored server-side; only transient rate-limit buckets keyed by
  session id and network exist in memory.
- The in-browser request log lives in memory per tab and is cleared on reload; nothing
  is written to `localStorage` except preferences (no history).
- Cookies for proxied sites live in the engine's cookie jar (IndexedDB
  `__scramjet_controller`), local to the browser, and can be cleared from Settings.

### 3.8 Transport and headers

Hardened on every app response: `X-Content-Type-Options: nosniff`,
`Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, `Cross-Origin-Opener-Policy:
same-origin`, `Cross-Origin-Resource-Policy: same-origin`,
`Origin-Agent-Cluster: ?1`, `X-Permitted-Cross-Domain-Policies: none`, and a
`Permissions-Policy` that disables camera, microphone, geolocation, USB, payment,
interest cohorts and topics. `Strict-Transport-Security` is added when the public
origin is HTTPS. Proxy responses additionally carry `X-Robots-Tag: noindex` and
`Cache-Control: no-store`.

Note: COEP is intentionally **not** enabled. It would break the proxied frame in
exchange for cross-origin isolation, which Scramjet's default transport does not
need. That trade-off is documented in [BROWSER-COMPATIBILITY.md](BROWSER-COMPATIBILITY.md).

## 4. Residual risks (accepted, documented)

| Risk                                       | Why it remains                                                                                 | Mitigation                                                                                                                                                                                      |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Operator sees destination hosts            | The proxy is the network path.                                                                 | Documented; no per-destination logs by default; self-host if you do not trust the operator.                                                                                                     |
| Network admin sees proxy usage             | The connection is to your host.                                                                | TLS, no hostname leakage beyond your domain; documented in PRIVACY.md.                                                                                                                          |
| Passive path/name classification           | The default deployment exposes recognisable proxy paths and file names.                        | Optional experimental `STEALTH_MODE` derives those identifiers; it does not inspect or hide content, defeat TLS interception/endpoint agents, or reclassify a domain. See LOW-OBSERVABILITY.md. |
| Endpoint monitoring software               | Out of scope for any in-browser proxy.                                                         | Not claimed otherwise.                                                                                                                                                                          |
| DNS rebinding to private IPs               | Validation happens on the hostname.                                                            | Deployment guidance; allowlists; egress-only environments.                                                                                                                                      |
| Malicious proxied content attacking itself | The engine sandboxes per-frame, but a malicious site can still fingerprint/attack its own tab. | CSP on shell, no cross-frame secrets, cookie jar isolation.                                                                                                                                     |
| XSS in the app shell                       | Would expose the session token.                                                                | Strict CSP, DOM-only rendering, dependency pinning, no inline event handlers.                                                                                                                   |
| In-memory rate limits                      | Per-instance, reset on restart.                                                                | Global ceiling, proxy-level limiter, or shared limiter for clusters.                                                                                                                            |
| WebSocket abuse                            | Long-lived connections are expensive.                                                          | Upgrade rate limit, connection limiter, max concurrency.                                                                                                                                        |

## 5. Reporting

See [SECURITY.md](../SECURITY.md). Please do not open public issues for
vulnerabilities; include reproduction steps and the affected version (visible in
`/api/health`).
