# Deployment

This document covers building ScramOff, running it in production, putting it
behind a reverse proxy, upgrading it, and the operational signals you should
watch.

ScramOff is a **self-hosted** application. There is no hosted service, no
telemetry, no phone-home. Everything below assumes you control the host.

---

## 1. Requirements

| Requirement                | Notes                                                                                                                                                                                     |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Node.js ≥ 22.6             | `node --version`. No native modules are compiled.                                                                                                                                         |
| ~40 MB disk for `dist/`    | Engine bundles are ~1.2 MB uncompressed, ~600 KB gzipped.                                                                                                                                 |
| Outbound HTTP/HTTPS egress | The proxy is useless without it. If your host requires an egress proxy, terminate ScramOff behind it or set `NODE_USE_ENV_PROXY=1` with `HTTP_PROXY`/`HTTPS_PROXY`/`NO_PROXY` (Node 24+). |
| A domain + TLS             | Strongly recommended: cookies are `Secure` and `SameSite=Strict` in production, and the service worker requires a secure context (`https://` or `localhost`).                             |

## 2. Build

```bash
npm ci                     # exact, audited dependency tree
npm run typecheck          # TypeScript, no emit
npm test                   # 161 tests
npm run build              # client + engine + SW + manifest, then the server bundle
npm run verify:assets      # re-hash dist/client against dist/build-meta.json
npm audit --omit=dev       # dependency audit
```

`npm run build` produces:

```
dist/
  client/                 static application shell + engine assets (served by the server)
    index.html
    assets/app-<hash>.js, assets/style-<hash>.css
    sw.js
    vendor/sj/scramjet.js, scramjet.wasm
    vendor/ctl/controller.{api,inject,sw}.js
  server/index.js         bundled server (dependencies external, installed by npm ci)
  build-meta.json         hashes, SRI strings, engine version, paths
```

Build characteristics:

- **Minified, tree-shaken, dead-code eliminated** by Vite/esbuild in production mode.
- **`console.debug`/`info`/`log` calls are dropped** and `debugger` statements removed; warn/error remain, so field diagnostics are still possible.
- **No source maps are shipped** in production (`sourcemap: false` for both client and server). Use `--dev` builds when you need them locally.
- **Subresource Integrity**: the server injects `integrity` attributes for the engine scripts, the app bundle and the stylesheet from `build-meta.json`.
- **Boot-time verification**: with `INTEGRITY_STRICT=true` (the production default) the server hashes every advertised file and refuses to start if anything differs. This is the defence against an attacker who can write to `dist/client` — the classic way to inject code into proxied pages.
- **Engine files are copied verbatim** from `@mercuryworkshop/scramjet` and
  `@mercuryworkshop/scramjet-controller`; we never patch their code, which keeps
  engine upgrades a version bump. The only edit is dropping the dead
  `sourceMappingURL` comment (no source map is shipped). Under `STEALTH_MODE` the
  files are additionally given neutral, secret-derived names — see
  [LOW-OBSERVABILITY.md](LOW-OBSERVABILITY.md).

## 3. Run

```bash
SESSION_SECRET=$(openssl rand -hex 32) \
PUBLIC_ORIGIN=https://proxy.example.org \
TRUST_PROXY=true \
NODE_ENV=production \
node dist/server/index.js
```

The process logs JSON lines (`{"time","level","msg",...}`) to stdout. It handles
`SIGTERM`/`SIGINT` by stopping new work, closing WebSocket connections and
exiting.

### Environment variables

| Variable                          | Default                                | Description                                                                                                                        |
| --------------------------------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                        | `production`                           | `development` relaxes integrity strictness and enables dev logging.                                                                |
| `SESSION_SECRET`                  | —                                      | **Required** in production, ≥32 characters. Rotating it invalidates all sessions.                                                  |
| `SCRAMOFF_ALLOW_EPHEMERAL_SECRET` | `false`                                | Allow a random per-boot secret (development only — sessions die on restart).                                                       |
| `HOST`                            | `0.0.0.0`                              | Bind address.                                                                                                                      |
| `PORT`                            | `8787`                                 | Listen port.                                                                                                                       |
| `PUBLIC_ORIGIN`                   | derived from `Host`                    | Canonical `scheme://host[:port]`. Required for correct origin checks behind a proxy.                                               |
| `TRUST_PROXY`                     | `false`                                | Honour `X-Forwarded-Proto`/`-For`/`-Host` (and `Forwarded`). Only enable behind a proxy you control: it changes rate-limit keying. |
| `LOG_LEVEL`                       | `info`                                 | `debug`, `info`, `warn`, `error`, `silent`.                                                                                        |
| `SESSION_TTL_SECONDS`             | `43200`                                | Session lifetime (60 s – 7 days).                                                                                                  |
| `SESSION_BIND_ADDRESS`            | `true`                                 | Bind tokens to a coarse network fingerprint and the User-Agent.                                                                    |
| `SESSION_COOKIE_NAME`             | `scramoff_session`                     | Cookie name.                                                                                                                       |
| `SESSION_COOKIE_SECURE`           | `auto`                                 | `auto` adds `Secure` when the public origin is HTTPS.                                                                              |
| `PROXY_REQUIRE_SESSION`           | `true`                                 | Refuse proxy traffic without a valid session token.                                                                                |
| `BARE_PATH`                       | `/bare/v3/`                            | Mount path of the bare server. The build manifest supplies the matching client URL.                                                |
| `PROXY_BLOCK_PRIVATE_NETWORKS`    | `true`                                 | Refuse loopback, RFC1918, CGNAT, link-local, multicast, `.local`/`.internal` targets.                                              |
| `PROXY_ALLOWED_HOSTS`             | empty                                  | Comma-separated suffix allowlist. If set, **only** these hosts can be reached.                                                     |
| `PROXY_BLOCKED_HOSTS`             | empty                                  | Comma-separated suffix denylist.                                                                                                   |
| `PROXY_ALLOWED_PORTS`             | empty (any)                            | Comma-separated port allowlist, e.g. `443,80,8080`.                                                                                |
| `PROXY_ENFORCE_ORIGIN`            | `true`                                 | Reject proxy requests whose `Origin`/`Sec-Fetch-Site` does not match this deployment.                                              |
| `RATE_LIMIT_SESSION_RPM`          | `900`                                  | Requests per minute per session.                                                                                                   |
| `RATE_LIMIT_IP_RPM`               | `1800`                                 | Requests per minute per client network (/24 or /64).                                                                               |
| `RATE_LIMIT_SESSION_MINTS`        | `30`                                   | Session issuances per network per minute.                                                                                          |
| `RATE_LIMIT_UPGRADE_RPM`          | `120`                                  | WebSocket upgrades per network per minute.                                                                                         |
| `MAX_CONCURRENT_REQUESTS`         | `64`                                   | In-flight proxy requests per instance.                                                                                             |
| `MAX_REQUEST_BODY_BYTES`          | `16777216`                             | Request body ceiling (16 MB).                                                                                                      |
| `GLOBAL_DAILY_REQUESTS`           | `0`                                    | Fleet-wide daily request ceiling; `0` disables.                                                                                    |
| `ADMIN_TOKEN`                     | unset                                  | ≥24 chars. Enables `GET /api/metrics`. When unset the route answers 404 (no admin surface is advertised).                          |
| `INTEGRITY_STRICT`                | `true` in production                   | Refuse to boot on hash mismatch.                                                                                                   |
| `BLOCKLIST_FILE`                  | unset                                  | Newline/comma-separated extra blocked host suffixes, merged into the client blocklist.                                             |
| `REPOSITORY_URL`                  | project URL                            | Shown on the About/Privacy pages and in `security.txt`.                                                                            |
| `CLIENT_DIR` / `BUILD_META`       | `dist/client` / `dist/build-meta.json` | Paths to the build artifacts.                                                                                                      |

Build-time variables (they change emitted paths, so rebuild after changing them):

| Variable         | Default     | Description                                                                                                                      |
| ---------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `ENGINE_BASE`    | `/vendor`   | Path prefix for engine assets, e.g. `/assets/v` for less recognisable URLs.                                                      |
| `FRAME_PREFIX`   | `/~/sj/`    | URL prefix occupied by proxied documents.                                                                                        |
| `BARE_PATH`      | `/bare/v3/` | Mount path of the bare server (also a runtime variable).                                                                         |
| `API_PREFIX`     | `/api/`     | Prefix for the JSON API.                                                                                                         |
| `STEALTH_MODE`   | `false`     | **Experimental.** Derive every identifier above from `STEALTH_SECRET` instead. See [LOW-OBSERVABILITY.md](LOW-OBSERVABILITY.md). |
| `STEALTH_SECRET` | —           | Required when `STEALTH_MODE=true` (≥16 chars). Rotating it rotates the whole fingerprint.                                        |

`STEALTH_MODE` is also read at boot: the server warns if it disagrees with the
build manifest, and the manifest wins. `STEALTH_SECRET` is **not** needed at
runtime — the server trusts the hashed, integrity-checked manifest. For
`STEALTH_MODE`, do not mix runtime path or header overrides into that fingerprint.
Normal builds retain explicit runtime overrides for compatibility, but changing
`API_PREFIX`, `SESSION_HEADER` or `CSRF_HEADER` requires rebuilding so the client
and server agree.

## 4. Reverse proxy

The application **must** be served with WebSocket upgrades enabled and without
response buffering: the proxy streams arbitrary payloads, including large media
and NDJSON.

### nginx

```nginx
map $http_upgrade $connection_upgrade {
  default upgrade;
  ''      close;
}

server {
  listen 443 ssl http2;
  server_name proxy.example.org;

  ssl_certificate     /etc/letsencrypt/live/proxy.example.org/fullchain.pem;
  ssl_certificate_key /etc/letsencrypt/live/proxy.example.org/privkey.pem;

  client_max_body_size 32m;

  location / {
    proxy_pass         http://127.0.0.1:8787;
    proxy_http_version 1.1;
    proxy_set_header   Host              $host;
    proxy_set_header   X-Forwarded-For   $proxy_add_x_forwarded_for;
    proxy_set_header   X-Forwarded-Proto $scheme;
    proxy_set_header   X-Forwarded-Host  $host;
    proxy_set_header   Upgrade           $http_upgrade;
    proxy_set_header   Connection        $connection_upgrade;

    proxy_buffering     off;
    proxy_read_timeout  3600s;
    proxy_send_timeout  3600s;
    proxy_request_buffering off;
  }
}
```

A copy lives in [`deploy/nginx.conf`](../deploy/nginx.conf).

### Caddy

```caddyfile
proxy.example.org {
  reverse_proxy 127.0.0.1:8787
}
```

Caddy handles WebSockets and streaming automatically; set `PUBLIC_ORIGIN` and
`TRUST_PROXY=true`.

> Set `PUBLIC_ORIGIN` whenever you terminate TLS in front of the app. Origin
> checks compare against it, and the session cookie's `Secure` flag depends on it.

## 5. systemd

```ini
[Unit]
Description=ScramOff privacy proxy
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=scramoff
Group=scramoff
WorkingDirectory=/opt/scramoff
EnvironmentFile=/etc/scramoff/env
ExecStart=/usr/bin/node dist/server/index.js
Restart=on-failure
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadOnlyPaths=/opt/scramoff
CapabilityBoundingSet=
AmbientCapabilities=
LimitNOFILE=65535

[Install]
WantedBy=multi-user.target
```

`/etc/scramoff/env` (mode `0600`, owner `root`):

```ini
NODE_ENV=production
PORT=8787
HOST=127.0.0.1
PUBLIC_ORIGIN=https://proxy.example.org
TRUST_PROXY=true
SESSION_SECRET=<openssl rand -hex 32>
GLOBAL_DAILY_REQUESTS=250000
```

A copy lives in [`deploy/scramoff.service`](../deploy/scramoff.service).

## 6. Docker

```bash
docker build -t scramoff .
docker run -d --name scramoff -p 8787:8787 \
  -e SESSION_SECRET="$(openssl rand -hex 32)" \
  -e PUBLIC_ORIGIN=https://proxy.example.org \
  scramoff
```

The image builds the app in a builder stage and ships only `dist/`, production
dependencies and a non-root user. See [`Dockerfile`](../Dockerfile).

## 7. Health, metrics, observability

| Endpoint                                           | Auth                                         | Contents                                                                                                        |
| -------------------------------------------------- | -------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `GET <api-prefix>/health`                          | none                                         | `status`, app version, build time, engine version, integrity result (file count, ok flag).                      |
| `GET <api-prefix>/metrics`                         | `X-Admin-Token` (or `Authorization: Bearer`) | Counters: sessions minted, proxy allowed/blocked with reasons, rate-limit rejections, integrity result, uptime. |
| `GET <api-prefix>/config`                          | none                                         | Non-secret client configuration.                                                                                |
| `GET /robots.txt`, `GET /.well-known/security.txt` | none                                         | `Disallow: /` and a disclosure contact.                                                                         |

`<api-prefix>` is `/api/` by default and a secret-derived path under
`STEALTH_MODE`.

Log lines are JSON with a `msg` field; notable events are `asset integrity
verified`, `scramoff listening`, `proxy request failed`, `shutting down`.

Recommended alerts: integrity failure at boot, sustained `proxy.rejected.*`
counters (abuse or a misconfigured client), and p95 latency of `<api-prefix>/health`.

## 8. Upgrading

1. `npm ci && npm run build && npm run build:server && npm test && npm run verify:assets && npm run audit`
2. Restart the service. Boot logs must show `asset integrity verified` and a new
   `engine.build` hash. **A restart is required after every rebuild**: the shell HTML,
   the build manifest and the asset hashes are read once at boot, so a running process
   keeps serving the previous build (and its hashed filenames will no longer exist).
   `ALLOW_EMBEDDING` and everything else in the table below is read the same way.
3. Bump the engine deliberately: `npm install @mercuryworkshop/scramjet@<version>
@mercuryworkshop/scramjet-controller@<version> @mercuryworkshop/scramjet-utils@<version>` —
   versions must stay compatible (the controller asserts a matching minor), then
   rebuild and re-run the tests. `src/client/core/engine.ts` is the only file that
   touches controller APIs, so upgrades are localised by design.

Because engine files are served from your origin, an engine upgrade is also a
security event: review the upstream changelog and re-run the threat model checks
in [SECURITY-THREAT-MODEL.md](SECURITY-THREAT-MODEL.md).

## 9. Scaling

- The server is stateless apart from in-memory rate-limit buckets and metrics, so
  you can run several instances behind a load balancer with sticky sessions
  (session tokens are self-contained and signed, so any instance can verify them
  — stickiness is only needed to keep cookie/WebSocket locality sane).
- Rate limits are per instance. For a cluster-wide budget, set
  `GLOBAL_DAILY_REQUESTS` conservatively per instance or front the service with a
  limiter (nginx `limit_req`, Cloudflare, an API gateway).
- WebSocket connections are long-lived; size `LimitNOFILE` and proxy read
  timeouts accordingly.

## 10. Public deployments

If you open a deployment to strangers, you inherit the abuse risk:

- Keep `PROXY_REQUIRE_SESSION=true`, `PROXY_ENFORCE_ORIGIN=true`, and
  `PROXY_BLOCK_PRIVATE_NETWORKS=true`.
- Set `GLOBAL_DAILY_REQUESTS` to a number you are willing to pay for.
- Consider `PROXY_ALLOWED_HOSTS` for allowlist-style deployments (classroom,
  intranet) and `PROXY_ALLOWED_PORTS=443,80` to shrink the reachable surface.
- Publish an abuse contact and a privacy notice that matches
  [PRIVACY.md](PRIVACY.md).
- Do **not** advertise it as anonymity. It is not.
