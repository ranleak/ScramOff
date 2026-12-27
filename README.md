# ScramOff

**A privacy-focused web proxy you can host yourself.** ScramOff puts a real
[Scramjet](https://github.com/MercuryWorkshop/scramjet) browsing engine behind a
dark, tightly built interface, then wraps it in controls that reduce routine
third-party tracking — and in a server that refuses to be an open relay.

It exists because students deserve better than opaque monitoring and broken
filtering dressed up as safety. It is **not** a tool for defeating access
controls, hiding prohibited activity, or promising anonymity it cannot deliver.
Read [docs/PRIVACY.md](docs/PRIVACY.md) before you trust it with anything
sensitive, and [docs/SECURITY-THREAT-MODEL.md](docs/SECURITY-THREAT-MODEL.md)
before you expose it to a network.

> **Protest statement (also on the in-app About page):**
> This project was created in protest of invasive student surveillance, opaque
> EdTech monitoring practices, and unreliable blocking technologies imposed on
> students without meaningful transparency or control. Privacy is not inherently
> suspicious, and access to information should not be unnecessarily restricted.

---

## What it actually does

| Area         | Implementation                                                                                                                                                                                                                                                                          |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Proxy engine | Scramjet 2.1.0 (interception-based, service-worker driven) + the official Scramjet controller. Nothing is emulated.                                                                                                                                                                     |
| Transport    | Bare Server v3 (`@tomphttp/bare-server-node`) mounted inside the app, with a session-bearing client transport.                                                                                                                                                                          |
| Navigation   | Address bar → engine `go/back/forward/reload/home`, redirect and history handling from the engine, escaped links routed back into the frame.                                                                                                                                            |
| Privacy      | Tracker/host blocklist (200+ hosts, subdomain aware), third-party cookie suppression in both directions, referrer minimisation, `DNT`/`Sec-GPC`, tracking-parameter stripping, HTTP→HTTPS upgrade, optional WebRTC removal, per-tab request statistics.                                 |
| Security     | Signed stateless sessions, CSRF tokens, origin checks, SSRF/policy filtering of destinations, rate limits per session and per network, capped concurrency, hardened response headers, strict CSP on the app shell, hashed build manifest with boot-time integrity verification and SRI. |
| Operations   | One production build (`dist/client` + `dist/server`), integrity manifest, pre-compressed assets, health/metrics endpoints, systemd/Docker/nginx examples, dependency + license documentation.                                                                                           |
| Tests        | 141 Vitest cases: URL parsing, SSRF policy, sessions, rate limiting, cookie/header policy, privacy plugin wiring against the real hook contract, HTTP integration tests including a live proxied request.                                                                               |

## Quick start

```bash
npm ci
npm run build            # client + engine assets + service worker + manifest, then the server bundle
SESSION_SECRET=$(openssl rand -hex 32) npm start
# → http://localhost:8787
```

Development loop (rebuilds on change, restarts on server edits):

```bash
npm run dev
```

Type-check and test:

```bash
npm run typecheck
npm test
```

## Requirements

- **Node.js 22.6+** (native TS stripping is not required, but the server uses
  modern Node APIs).
- A browser with **service workers, WebAssembly, ES modules** and WebSockets —
  see [docs/BROWSER-COMPATIBILITY.md](docs/BROWSER-COMPATIBILITY.md).
- A host that is allowed to make outbound HTTP/HTTPS requests. If your network
  requires an explicit egress proxy, terminate ScramOff behind it.

## How it works

```
browser ──► ScramOff app (/, /browse, /settings, /about, /privacy)
              │  service worker (/sw.js)  ← Scramjet controller
              │  engine assets (/vendor/sj, /vendor/ctl)
              ▼
           bare v3 endpoint (/bare/v3/) ──► destination site
```

1. The page registers `/sw.js`, which imports the Scramjet controller worker and
   takes over the frame prefix (`/~/sj/`).
2. `POST /api/session` (or `GET`) mints a signed session. The token is returned in
   JSON for the `x-scramoff-session` header (the bare client fetches with
   `credentials: "omit"`) **and** set as an `HttpOnly; SameSite=Strict` cookie for
   WebSocket upgrades, which cannot carry custom headers.
3. The browsing page creates a `Controller` with a `BareClient`-derived transport
   that attaches the session header, then creates a frame with plugins:
   - `PrivacyPlugin` — blocks trackers, rewrites URLs/headers, strips third-party
     `Set-Cookie`, publishes per-request events to the UI;
   - `UrlWatcherPlugin` — keeps the omnibox in sync with the engine;
   - `CatchEscapedLinksPlugin` — catches links that escape the frame;
   - `HttpCachePlugin` — optional local caching of proxied sub-resources.
4. Every proxy request is checked server-side before the engine resolves it: origin,
   session, destination policy (scheme, credentials, private networks, allow/deny
   lists, ports), rate limits, concurrency, then the response is hardened (CORS
   stripped, error bodies replaced, `noindex`, `no-store`).

## Configuration

All server settings are environment variables. The full table, defaults and
rationale live in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). The essentials:

| Variable                                       | Default              | Purpose                                                                           |
| ---------------------------------------------- | -------------------- | --------------------------------------------------------------------------------- |
| `SESSION_SECRET`                               | —                    | **Required in production** (≥32 chars). Signs session tokens and CSRF values.     |
| `PORT` / `HOST`                                | `8787` / `0.0.0.0`   | Listen address.                                                                   |
| `PUBLIC_ORIGIN`                                | derived from `Host`  | Canonical origin, used for origin checks and cookie scope. Set it behind a proxy. |
| `TRUST_PROXY`                                  | `false`              | Trust `X-Forwarded-For`/`Proto` (only behind your own reverse proxy).             |
| `PROXY_ALLOWED_HOSTS` / `PROXY_BLOCKED_HOSTS`  | empty                | Comma-separated host suffixes to restrict/deny destinations.                      |
| `PROXY_ALLOWED_PORTS`                          | any                  | Comma-separated port allowlist.                                                   |
| `PROXY_REQUIRE_SESSION`                        | `true`               | Refuse proxy traffic without a valid session.                                     |
| `RATE_LIMIT_SESSION_RPM` / `RATE_LIMIT_IP_RPM` | `900` / `1800`       | Sliding-window budgets.                                                           |
| `MAX_CONCURRENT_REQUESTS`                      | `64`                 | Per-instance in-flight cap.                                                       |
| `GLOBAL_DAILY_REQUESTS`                        | `0` (unlimited)      | Hard daily ceiling for public deployments.                                        |
| `ADMIN_TOKEN`                                  | unset                | Enables `/api/metrics`; unset keeps the endpoint invisible.                       |
| `INTEGRITY_STRICT`                             | `true` in production | Refuse to boot if a shipped asset does not match the build manifest.              |
| `ENGINE_BASE` / `FRAME_PREFIX`                 | `/vendor` / `/~/sj/` | Build-time engine paths, for deployments that want neutral URLs.                  |

Example minimal production start:

```bash
SESSION_SECRET=$(openssl rand -hex 32) \
PUBLIC_ORIGIN=https://proxy.example.org \
TRUST_PROXY=true \
PROXY_BLOCKED_HOSTS=example-bank.test \
GLOBAL_DAILY_REQUESTS=250000 \
node dist/server/index.js
```

## Project layout

```
src/
  client/            app shell, router, pages, styles, service worker
    core/            engine wrapper, privacy plugin, transport, session data
    lib/             dom helpers, settings store, address parsing, API client
    ui/              components, chrome, icons, pages
  server/            HTTP server, routes, proxy mount, security primitives
  shared/            URL safety, privacy policy, blocklist, types (isomorphic)
scripts/             build pipeline, dev loop, asset verification
tests/               Vitest suites (shared / client / server)
docs/                deployment, threat model, privacy, compatibility, EdTech notes
```

## Documentation

- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — build, run, reverse proxy, containers, upgrades, monitoring.
- [docs/SECURITY-THREAT-MODEL.md](docs/SECURITY-THREAT-MODEL.md) — assets, adversaries, mitigations, residual risk.
- [docs/PRIVACY.md](docs/PRIVACY.md) — exactly what is processed, stored, logged and shown.
- [docs/BROWSER-COMPATIBILITY.md](docs/BROWSER-COMPATIBILITY.md) — what works where, and why.
- [docs/EDTECH-COMPATIBILITY.md](docs/EDTECH-COMPATIBILITY.md) — behaviour on managed/filtered networks.
- [SECURITY.md](SECURITY.md) — reporting a vulnerability.
- [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) — dependency licenses and attribution.

## Code health

```bash
npm run typecheck   # TypeScript, no emit
npm test            # 141 tests, including a live proxied request
npm run audit       # reviewed allowlist: any new advisory fails the build
npm run verify:assets
```

## Limitations, stated plainly

- **Not anonymous.** The proxy operator sees the destination hosts your session
  requests; your network administrator sees that this host is being used and how
  much traffic it carries; endpoint software sees everything the browser shows.
  Embedded trackers, first-party analytics, browser fingerprinting and
  authentication cookies for sites you log into are outside what any in-tab proxy
  can control.
- **Rate limits and policies are deliberate.** A public deployment is capped so it
  cannot be repurposed as free egress; operators can restrict destinations.
- **Filtering is heuristic.** The blocklist covers common advertising, analytics,
  fingerprinting, session-replay and telemetry hosts, not every tracker ever
  shipped.
- **Some sites will not work.** Anything requiring cross-origin isolation, native
  clients, DRM key systems, or strict CSP `frame-ancestors` may fail. This is
  documented rather than papered over.

## License

ScramOff is licensed under **AGPL-3.0-only**, matching the Scramjet engine whose
code it links and redistributes at runtime. See [LICENSE](LICENSE) and
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Security issues: follow
[SECURITY.md](SECURITY.md), not the public tracker.
