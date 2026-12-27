# EdTech / filtered-network compatibility

This document explains how ScramOff behaves on managed networks — school districts,
libraries, corporate fleets — where filtering appliances, TLS inspection, endpoint
agents and DNS enforcement are in play. It describes **behaviour and limitations**.
It deliberately contains no instructions for evading policy, no appliance-specific
bypasses, and no attempt to reproduce proprietary filtering functionality.

If your network prohibits this class of software, that is a policy question for the
people responsible for it — not something this document will help you work around.

---

## 1. What a filtering appliance typically sees

| Layer                                 | What the appliance observes                                         | ScramOff's position                                                                    |
| ------------------------------------- | ------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| DNS                                   | The hostname of the proxy deployment (not the sites inside it)      | Your domain appears in queries/logs. ScramOff does no DNS smuggling.                   |
| SNI / TLS                             | The proxy host's hostname                                           | Same as any HTTPS site.                                                                |
| HTTP request                          | Host header of the proxy, path names (`/`, `/browse`, `/bare/v3/…`) | Paths are neutral; the engine prefix is configurable (`ENGINE_BASE`, `FRAME_PREFIX`).  |
| Device agent                          | Screen contents, keystrokes, application inventory                  | Nothing ScramOff can influence. Endpoint monitoring is out of scope and not mitigated. |
| Content inspection (TLS interception) | Everything, if the device trusts an interception CA                 | The proxy cannot hide content from an agent that terminates TLS on the device.         |

The honest summary: on a district-managed device with an agent and a trusted
interception certificate, **there is no in-browser technique that provides privacy
from that device's operator.** ScramOff does not claim otherwise, and its Privacy page
says so.

## 2. Behaviours that matter on filtered networks

| Situation                                        | Behaviour                                                                                                                                                     |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| WebSocket upgrades blocked                       | Navigation still works (bare v3 over HTTP), but apps that need sockets (chat, collaborative editors) fail. The UI reports the failure.                        |
| Service workers blocked by policy                | The browsing view reports "unsupported" instead of pretending; the rest of the app (About, Privacy, Settings) still works.                                    |
| Destination blocked upstream (DNS/RST)           | The proxy request fails; the user sees a load error with the destination host, not a blank frame.                                                             |
| Proxy host categorised as `Proxy/Anonymizer`     | The deployment may be blocked outright. This is the appliance doing its job; ScramOff does not disguise itself as another category and has no "stealth mode". |
| Destination requires a login tied to the network | Works, but third-party cookie restriction (on by default) can break SSO redirect chains — disable it for that session.                                        |
| Large file downloads                             | Streamed through the worker; some appliances throttle or block long-lived connections.                                                                        |
| Rate limiting by the network                     | `429` from ScramOff is surfaced with a retry hint in the UI.                                                                                                  |

## 3. Deployments that fit a filtered network

These are legitimate, policy-friendly uses — a school running its own proxy for
research access, a library offering an unfiltered-but-logged reading room, a district
testing its own filter's classification of a domain:

1. **Allowlist mode.** `PROXY_ALLOWED_HOSTS=wikipedia.org,archive.org,…` turns
   ScramOff into a gateway for an approved reading list. Nothing else is reachable.
2. **Denylist mode.** `PROXY_BLOCKED_HOSTS=` for known-problematic destinations while
   leaving general browsing intact.
3. **Port restriction.** `PROXY_ALLOWED_PORTS=443` removes non-web services from the
   reachable surface entirely.
4. **Budgeted public access.** `GLOBAL_DAILY_REQUESTS` plus `RATE_LIMIT_*` keeps a
   reading room's bandwidth predictable.
5. **Transparent data practice.** `/privacy` and [PRIVACY.md](PRIVACY.md) document what
   the operator can see; `ADMIN_TOKEN` unset means no metrics surface at all.

Those settings are the intended way to make a proxy acceptable to a network
administrator. They are documented because "narrow the proxy until it is a
gateway + audit surface" is a legitimate deployment, not a workaround.

## 4. Testing your own filter (research, read-only)

If you want to know how a filtering product classifies this deployment — for
documentation, procurement or academic purposes — you can measure it yourself:

1. Deploy ScramOff on a hostname you control, behind TLS.
2. From the filtered network, request `/`, `/bare/v3/`, and a proxied page.
3. Record which request fails, with which status/block page, at which layer (DNS, TLS,
   HTTP, agent).
4. Compare against the categories the vendor publishes.

Do not attempt to extract credentials, reproduce proprietary detection logic, or
automate evasion. This repository intentionally contains no integration with any
vendor's product, no vendor code, and no reverse-engineered detection signatures.

### About the `lightspeed-filter` reference

An early line of research referenced a third-party mirror of a Lightspeed Filter
component. During development that repository was unreachable (HTTP 403/404 via the
GitHub API, `git ls-remote` and codeload), so **no code, configuration or behaviour
from it was used, inspected or executed**, and none is present in this repository.
Nothing here derives from that product, its credentials, its detection logic or its
proprietary functionality. If you have a legitimate need to study a filtering product,
obtain it from the vendor under its own license and terms.

## 5. Policy and ethics

- ScramOff is published as a privacy tool for people who are allowed to use it, and as
  a demonstration that transparency and control are possible.
- It is not marketed as a way to defeat school security policies, bypass access
  controls, or conceal prohibited activity, and it should not be deployed that way.
- Operators are responsible for their own acceptable-use rules. If your deployment is
  meant to be auditable, keep the default privacy posture of _no destination logs_ and
  publish that fact — logging destinations is a policy decision the operator must make
  explicitly, and it changes what you must disclose to users.
