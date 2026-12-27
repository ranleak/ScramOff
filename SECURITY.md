# Security policy

## Reporting a vulnerability

- **Do not open a public issue.** Use GitHub's private vulnerability reporting
  ("Security" → "Report a vulnerability") on this repository, or email the maintainer
  listed in the repository profile.
- Include: affected version (`GET /api/health` shows app version, build time and engine
  build hash), deployment configuration relevant to the issue (variables only — never
  secrets), reproduction steps, and impact.
- Expect an acknowledgement within 72 hours and a triage decision within 7 days.

## Scope

In scope:

- the server (`src/server/**`): session handling, CSRF, origin checks, destination
  policy/SSRF, rate limiting, static file serving, header policy, integrity checking;
- the client (`src/client/**`): any XSS/HTML injection, token handling, service-worker
  messaging, privacy-engine logic that fails to do what it claims;
- the build pipeline (`scripts/**`): integrity manifest, SRI injection, artifact
  handling;
- documentation that is materially wrong about a security or privacy property
  (for example, claiming traffic is not logged when it is).

Out of scope:

- the Scramjet engine itself — report those upstream
  (<https://github.com/MercuryWorkshop/scramjet/security>); we will help coordinate;
- `@tomphttp/bare-server-node` internals — report upstream, but tell us too since we
  mount it;
- findings that require a compromised browser, a compromised device, or an attacker who
  already has write access to the server's filesystem or environment;
- "the operator can see destinations" — that is inherent to a proxy and is documented
  in [docs/PRIVACY.md](docs/PRIVACY.md);
- rate-limit bypass that requires thousands of independent client addresses;
- missing hardening headers that no browser enforces for this origin model.

## Supported versions

The project tracks a single line. Fixes land on `main`; deployment is expected to run
the latest build. Because engine upgrades change the threat surface, always rebuild and
re-verify (`npm run verify:assets`) before deploying.

## Deployment expectations

A safe deployment, at minimum:

- `NODE_ENV=production`, `SESSION_SECRET` ≥32 random characters, served over HTTPS;
- `PROXY_REQUIRE_SESSION=true`, `PROXY_ENFORCE_ORIGIN=true`,
  `PROXY_BLOCK_PRIVATE_NETWORKS=true`, `INTEGRITY_STRICT=true`;
- a request ceiling (`GLOBAL_DAILY_REQUESTS` or a front-end limiter) if the deployment
  is reachable by strangers;
- `ADMIN_TOKEN` either unset or long, random and kept out of logs.

## Disclosure

We will credit reporters who want credit, publish an advisory for vulnerabilities that
affect deployed users, and document the fix in the changelog.
