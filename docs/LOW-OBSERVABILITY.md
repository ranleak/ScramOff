# Experimental low-observability profile

> **Status: experimental, opt-in, off by default.** This is a general-purpose
> change to _this deployment's own naming_. It is not vendor-specific, it
> contains no vendor code, signatures or detection logic, and it is not
> anonymity. Read the limits in section 3 before relying on it.

## 1. What it is

`STEALTH_MODE=true` makes the build derive every internal identifier from a
secret (`STEALTH_SECRET`) instead of using the well-known defaults:

| Identifier                       | Default                          | Profile                      |
| -------------------------------- | -------------------------------- | ---------------------------- |
| Engine asset base                | `/vendor`                        | `/<secret-derived token>`    |
| Engine file names                | `scramjet.js`, `controller.*.js` | `<token>.js`, `<token>.wasm` |
| Service worker                   | `/sw.js`                         | `/<token>/<token>.js`        |
| Proxy mount (bare v3)            | `/bare/v3/`                      | `/<token>/`                  |
| JSON API prefix                  | `/api/`                          | `/<token>/`                  |
| Frame prefix (proxied documents) | `/~/sj/`                         | `/<token>/`                  |
| Session token header             | `x-scramoff-session`             | `x-<token>-<token>`          |
| CSRF header                      | `x-scramoff-csrf`                | `x-<token>-<token>`          |
| Session cookie name              | `scramoff_session`               | `<token>`                    |

The derivation is HMAC-SHA256 over a label, truncated to hexadecimal. It is
deterministic: the same secret produces the same paths, so rebuilds are
reproducible and the build manifest stays valid. Rotating the secret rotates
every identifier at once.

The build also strips the `//# sourceMappingURL=…` comment from the engine
bundles. No source map is shipped, so the comment is dead weight that names the
upstream file.

## 2. Why it exists

ScramOff is published in protest of opaque, inaccurate and disproportionate
filtering. A deployment that is recognised by its URL shape — `/bare/v3/`,
`/sw.js`, `/vendor/sj/scramjet.js` — can be classified as a proxy without anyone
looking at what it actually does. That is the same failure the project objects
to in vendor filters: a judgement made from a label rather than from behaviour.

The profile removes the labels. It does not claim to remove the behaviour.

## 3. What it does not do (read this twice)

- **It is not anonymity.** Your network, your device, this server's operator and
  the destination sites still see the connection. Nothing here changes that.
- **It does not hide the engine's code.** The Scramjet and controller bundles are
  copied without code changes (apart from removing dead source-map comments;
  their licences and the project's upgrade story depend on that). A client that
  downloads the bundle can still read `$scramjet` and the rest. The profile
  changes _where_ the bundle is, not _what_ it says.
- **It does not defeat TLS interception.** If the device trusts an interception
  certificate, the middlebox sees the requests, the headers and the bodies. It
  can also see the application bundle and the engine, and it can run them.
- **It does not defeat a device agent.** Endpoint software sees the screen, the
  keystrokes and the application inventory. No in-browser technique changes
  that.
- **It does not defeat domain categorisation.** If the hostname is already
  categorised as `proxy/anonymizer`, renaming paths on that host does not
  reclassify it. Hosting the deployment on a neutral domain, or in front of a
  CDN, is an operational decision — not something this code can do for you.
- **It does not make the rules go away.** It is a way to make a filter's
  behaviour visible and contestable, not a way to hide wrongdoing.

If any of the above is what you need, this profile will disappoint you, and no
browser-based proxy will help.

## 4. Enabling it

The identifiers are build-time: the client is compiled with them and the server
reads them from the hashed build manifest. Set both variables for the build:

```bash
STEALTH_MODE=true \
STEALTH_SECRET=$(openssl rand -hex 32) \
npm run build
```

`STEALTH_SECRET` must be at least 16 characters. Keep it secret: it is not
needed at runtime (the server trusts the manifest), but anyone who has it can
predict your paths.

Rebuild after changing it. The server logs a warning if `STEALTH_MODE` at
runtime disagrees with the manifest. For this profile the manifest is
authoritative: do not mix runtime path or header overrides into it.

Verify the result before shipping it:

```bash
npm run verify:assets
```

Then confirm the emitted identifiers:

```bash
node -e "console.log(require('./dist/build-meta.json').paths)"
```

A quick smoke test from the filtered network: request `/`, the service worker,
the API prefix and the proxy mount. Record which one fails, and at which layer.
That is the same measurement described in
[EDTECH-COMPATIBILITY.md](EDTECH-COMPATIBILITY.md#4-testing-your-own-filter-research-read-only).

## 5. Operational notes

- **Nothing else changes.** CSP, SRI, integrity verification, rate limits,
  sessions, cookie flags and the proxy policy are identical. The build manifest
  is recomputed after the engine bundles are copied and scrubbed, so SRI still
  matches.
- **The default paths 404.** Under the profile, `/api/*`, `/sw.js`,
  `/bare/v3/*` and `/vendor/*` are not routed. A bookmark or a reverse-proxy
  rule pointing at the old paths will break.
- **Rotate the secret, not the code.** If a deployment is flagged, changing
  `STEALTH_SECRET` and rebuilding produces a new fingerprint without a code
  change. Treat the old build as burned.
- **Do not pair it with an allowlist and call it safety.** `PROXY_ALLOWED_HOSTS`
  is the control that actually limits what a deployment can reach. The profile
  only changes how the deployment looks.

## 6. Ethics, and a note to students

This profile is published for the same reason the project exists: to make
filtering and monitoring legible, contestable and accountable. It is
general-purpose, it targets no vendor, and it reproduces nothing proprietary.

It is **not** a way to hide wrongdoing, and it must not be used that way.

> **Students:** do not use this to reach anything you would not want your school
> to see. A proxy that hides the request does not make the request harmless, and
> it does not make you anonymous to the network you are on. If a block is wrong —
> a crisis line, a health resource, an identity resource — the answer is to
> challenge it with evidence, in public, through a teacher, a parent or a school
> board. Hiding from a filter is not the same as contesting it.

The project's full position, including the boundaries it keeps, is in
[PROTEST.md](PROTEST.md).

## 7. What would go further, and why it is not here

The honest next steps are all outside what a browser page can safely do:

- **Content-level transformation of the engine** (renaming `$scramjet`, encoding
  string literals) would require changing the controller and engine integration
  together and revalidating the WebAssembly loading path. It is not shipped
  because it trades a working engine for a marginal gain.
- **Encrypting the transport** only helps against a passive observer. Against
  TLS interception the key is in the page, so it is security theatre.
- **Domain fronting** relies on a third-party CDN's policies and is not a
  project decision.

If you need those, you need a different tool — and, more importantly, a
different threat model than "my school's filter categorised my domain".
