# Browser compatibility

ScramOff is a service-worker proxy with a WebAssembly rewriter. There is no
"graceful degradation" for the proxy path: without the platform features below, the
engine cannot intercept requests correctly, so the app refuses to start the browsing
view and tells the user why (rather than pretending to proxy and serving a broken
page).

---

## 1. Required platform features

| Feature                                                 | Why                                                                                                         | Detected by               |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------- |
| Service workers + `importScripts`                       | The Scramjet controller worker intercepts `/~/sj/…` requests.                                               | `navigator.serviceWorker` |
| WebAssembly (`WebAssembly.instantiate`, no `--jitless`) | Scramjet compiles its URL/CSS/HTML rewriter to WASM.                                                        | `typeof WebAssembly`      |
| ES modules                                              | App bundle.                                                                                                 | `<script type="module">`  |
| `fetch` + `ReadableStream` + `AbortController`          | Transport to the bare endpoint.                                                                             | feature checks            |
| WebSocket                                               | Not required for navigation, but required for many proxied apps; the bare server also uses it for upgrades. | —                         |
| Secure context                                          | Service workers need HTTPS or `localhost`.                                                                  | `isSecureContext`         |
| MessageChannel / BroadcastChannel                       | Controller ⇄ worker, cookie sync.                                                                           | —                         |
| IndexedDB                                               | Engine cookie jar persistence.                                                                              | —                         |
| Cache API                                               | Optional proxied-response cache.                                                                            | —                         |

`detectSupport()` in `src/client/core/engine.ts` checks the critical bits and the
browsing view shows a specific message when something is missing.

## 2. Tested / expected matrix

| Browser                                            | Status            | Notes                                                                                                                                                                  |
| -------------------------------------------------- | ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chromium 118+ (Chrome, Edge, Brave, Vivaldi)       | ✅ Primary target | Full engine support, including WASM and streaming.                                                                                                                     |
| Firefox 121+ (desktop)                             | ✅ Works          | Service worker + WASM fine. `Sec-GPC` is ignored by the engine but sent only when enabled. Slightly slower HTML rewriting.                                             |
| Safari 17+ (macOS)                                 | ⚠️ Mostly works   | Service workers and WASM are supported. Safari is stricter about third-party storage and may evict the cookie jar sooner; some streaming responses use buffered reads. |
| Safari / Chrome on iOS & iPadOS                    | ⚠️ Limited        | All iOS browsers use WebKit; expect the Safari caveats. Background/suspended tabs can drop the worker connection — reload the page.                                    |
| Chromium-based Android browsers                    | ✅ Works          | Watch memory on low-end devices; the engine keeps multiple caches.                                                                                                     |
| In-app browsers (Instagram, Slack, school portals) | ❌ No             | They often disable service workers or sandbox storage. Open the app in a real browser.                                                                                 |
| Firefox private windows                            | ⚠️                | Works per-session; storage is discarded on close, so sessions do not persist.                                                                                          |
| `--jitless` Chromium, kiosk mode without WASM      | ❌                | Engine cannot rewrite.                                                                                                                                                 |

## 3. Embedded frames (important)

ScramOff sends `X-Frame-Options: DENY`, `frame-ancestors 'none'` and
`Cross-Origin-Opener-Policy: same-origin` on its own pages. That means:

- The **app** cannot be embedded in another site's iframe, including many LMS or
  dashboard-style wrappers. This is intentional: embedding a proxy that carries a
  session token would hand that token to the host page.
- The **proxied document** lives in a same-origin iframe _inside_ ScramOff, which is
  what the engine requires. Sites that set `X-Frame-Options: DENY` themselves will
  still be framed by ScramOff because the engine rewrites their headers — but sites
  that rely on frame-busting JavaScript may reload themselves.

### Platform previews / remote IDE viewers

Live preview panes that render your app inside an iframe of a different origin will
show a blank page for `/` because embedding is denied. That is the security posture
working as designed. Either open the app in a direct browser tab
(`http://localhost:8787` or your deployment URL), or — **for local demos only** — start
the server with `ALLOW_EMBEDDING=true`, which drops `X-Frame-Options` and sets
`frame-ancestors *`. Never ship a production deployment with that flag: a framed proxy
can be click-jacked into spending a visitor's session.

## 4. Cross-origin isolation (COOP/COEP)

Scramjet's default `BareClient` transport (Bare v3 over HTTP + WebSocket) does **not**
require `SharedArrayBuffer` or cross-origin isolation. ScramOff therefore does not
enable `Cross-Origin-Embedder-Policy`, because COEP would break most proxied documents
that load cross-origin sub-resources directly.

Consequence: transports that require SAB (e.g. `epoxy-tls`) are not enabled by
default. If you run your own transport with cross-origin isolation, you must serve the
app with COEP and accept that ordinary sites break — that trade-off is not worth it
for general browsing.

## 5. Storage and eviction

- Preferences, the engine cookie jar and the optional response cache are stored in the
  browser. Safari and Firefox evict storage under pressure or after periods of
  inactivity, which logs you out of proxied sites. That is a browser policy, not a bug.
- Clearing "cookies and site data" for the ScramOff origin removes the session, the
  cookie jar and the cache at once.

## 6. Known engine-level limitations

| Symptom                                           | Cause                                                                    | Workaround                                                               |
| ------------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| Blank frame, console shows a service-worker error | Worker not active yet (first load) or was killed                         | Reload the page; the engine re-registers.                                |
| Site loads but images/scripts 404                 | Destination uses exotic URL schemes or CSP that disallows blob/data      | Not fixable in the proxy; report with the URL.                           |
| Login loops                                       | Third-party-cookie restriction (on by default) blocks the session cookie | Disable "Block third-party cookies" for that site's session in Settings. |
| Video (DRM) fails                                 | Widevine/PlayReady key systems cannot run inside a rewriter              | Out of scope.                                                            |
| Downloads behave oddly                            | Downloads are streamed through the worker; some browsers rename the file | Save, then rename.                                                       |
| High memory after long sessions                   | Engine caches parsed documents per site                                  | Clear browsing data, or disable the local cache.                         |

## 7. Accessibility and display

- Dark-first and dark-only by design (`color-scheme: dark`), so native controls,
  scrollbars and form widgets render correctly against the dark surfaces.
- `prefers-reduced-motion: reduce` disables animations and smooth scrolling.
- Focus is always visible (`:focus-visible`), controls are real `<button>`/`<a>`
  elements with labels, and `Ctrl/⌘+L` or `/` focuses the address bar.
- The layout is responsive down to 360 px wide; the browsing view uses the full
  viewport height minus the chrome.
