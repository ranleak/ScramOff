# EdTech / filtered-network compatibility

This document explains how ScramOff behaves on managed networks — school districts,
libraries, corporate fleets — where filtering appliances, TLS inspection, endpoint
agents and DNS enforcement are in play. It describes **behaviour and limitations**.

ScramOff ships one opt-in, off-by-default experimental profile that changes the
deployment's own naming (`STEALTH_MODE`; see
[LOW-OBSERVABILITY.md](LOW-OBSERVABILITY.md)). It is general-purpose: it contains no
appliance-specific bypass, no vendor signature and no attempt to reproduce proprietary
filtering functionality. It cannot defeat TLS interception, a device agent or an
already-categorised domain, and the documentation says so.

If your network prohibits this class of software, that is a policy question for the
people responsible for it. Renaming a path does not change what the software does, and
this document will not help you hide wrongdoing.

---

## 1. What a filtering appliance typically sees

| Layer                                 | What the appliance observes                                         | ScramOff's position                                                                                                                                                                       |
| ------------------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DNS                                   | The hostname of the proxy deployment (not the sites inside it)      | Your domain appears in queries/logs. ScramOff does no DNS smuggling.                                                                                                                      |
| SNI / TLS                             | The proxy host's hostname                                           | Same as any HTTPS site.                                                                                                                                                                   |
| HTTP request                          | Host header of the proxy, path names (`/`, `/browse`, `/bare/v3/…`) | Default paths are proxy-shaped. They are configurable (`ENGINE_BASE`, `FRAME_PREFIX`, `API_PREFIX`, `BARE_PATH`) and the opt-in `STEALTH_MODE` profile derives all of them from a secret. |
| Device agent                          | Screen contents, keystrokes, application inventory                  | Nothing ScramOff can influence. Endpoint monitoring is out of scope and not mitigated.                                                                                                    |
| Content inspection (TLS interception) | Everything, if the device trusts an interception CA                 | The proxy cannot hide content from an agent that terminates TLS on the device.                                                                                                            |

The honest summary: on a district-managed device with an agent and a trusted
interception certificate, **there is no in-browser technique that provides privacy
from that device's operator.** ScramOff does not claim otherwise, and its Privacy page
says so.

## 2. Behaviours that matter on filtered networks

| Situation                                        | Behaviour                                                                                                                                                                                                                                                   |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| WebSocket upgrades blocked                       | Navigation still works (bare v3 over HTTP), but apps that need sockets (chat, collaborative editors) fail. The UI reports the failure.                                                                                                                      |
| Service workers blocked by policy                | The browsing view reports "unsupported" instead of pretending; the rest of the app (About, Privacy, Settings) still works.                                                                                                                                  |
| Destination blocked upstream (DNS/RST)           | The proxy request fails; the user sees a load error with the destination host, not a blank frame.                                                                                                                                                           |
| Proxy host categorised as `Proxy/Anonymizer`     | The deployment may be blocked outright. The default build does not disguise the deployment. The opt-in `STEALTH_MODE` profile renames paths, filenames and headers, but it cannot reclassify a hostname — see [LOW-OBSERVABILITY.md](LOW-OBSERVABILITY.md). |
| Destination requires a login tied to the network | Works, but third-party cookie restriction (on by default) can break SSO redirect chains — disable it for that session.                                                                                                                                      |
| Large file downloads                             | Streamed through the worker; some appliances throttle or block long-lived connections.                                                                                                                                                                      |
| Rate limiting by the network                     | `429` from ScramOff is surfaced with a retry hint in the UI.                                                                                                                                                                                                |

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
2. From the filtered network, request `/`, the service worker, the API prefix and the
   proxy mount. The exact paths are in `dist/build-meta.json` (`paths`) — they are the
   defaults unless the deployment was built with `STEALTH_MODE`.
3. Record which request fails, with which status/block page, at which layer (DNS, TLS,
   HTTP, agent).
4. Compare against the categories the vendor publishes.

Do not attempt to extract credentials, reproduce proprietary detection logic, or build
tooling that targets one product's detection. This repository intentionally contains
no integration with any vendor's product, no vendor code, and no reverse-engineered
detection signatures.

### About the `lightspeed-filter` reference

An early line of research referenced a third-party mirror of a Lightspeed Filter
component. During development that repository was unreachable (HTTP 403/404 via the
GitHub API, `git ls-remote` and codeload), so **no code, configuration or behaviour
from it was used, inspected or executed**, and none is present in this repository.
Nothing here derives from that product, its credentials, its detection logic or its
proprietary functionality. If you have a legitimate need to study a filtering product,
obtain it from the vendor under its own license and terms.

## 5. Policy, ethics and legal boundaries

### 5.1 What is being objected to

ScramOff is published specifically in protest of EdTech filtering and surveillance as
commonly deployed:

- **Inaccurate blocking.** Vendor-maintained categories, applied district-wide, sweep up
  crisis and mental-health information, trans and queer health resources, sex education,
  harm-reduction advice and peer support, and label them `adult`, `unknown` or
  `proxy/anonymizer`. The block page usually does not say what matched, who decided, or
  how to appeal. Students looking for help are told the site is unavailable — sometimes
  in an emergency. Filtering products including **Lightspeed Systems** are widely reported
  by students, teachers and journalists to misclassify exactly these categories.
- **Disparate impact.** Identity content reads as adult content, community organising as
  activism, research on race and sexuality as controversy. Queer students, and Black and
  brown students, meet the block page most often; keyword alerting turns curiosity into a
  disciplinary record.
- **Surveillance as a default.** Appliances, extensions and device agents log searches,
  page titles and screenshots, sometimes escalating keyword- or keystroke-level alerts to
  an adult dashboard — for children, at scale, without meaningful notice, consent,
  retention limits or appeal. That is a digital privacy rights problem before it is a
  technical one.

We do not claim every block is malicious, or that schools should filter nothing. Some
filtering is legitimate and some material should not reach children. The objection is to
systems that are opaque, inaccurate and disproportionate.

### 5.2 Boundaries this project keeps

- **Vendor intellectual property is off limits.** No vendor code, binary, installer,
  configuration, detection signature, category export or credential is included,
  inspected, extracted or redistributed here. Nothing reproduces proprietary
  functionality, and nothing is reverse-engineered. Vendor names are used
  descriptively — they are the trademarks of their owners. ScramOff is not affiliated
  with, endorsed by or acting on behalf of any vendor, district or school. There is no
  vendor-specific bypass logic in this repository. The one evasion-adjacent feature is
  the opt-in, off-by-default low-observability profile (`STEALTH_MODE`), which changes
  only this deployment's own path, file and header names; it is general-purpose,
  contains no vendor signature, and is documented with hard limits in
  [LOW-OBSERVABILITY.md](LOW-OBSERVABILITY.md).
- **No illegal activity, no cover for it.** The project is not meant to facilitate
  illegal activity, harassment or the concealment of wrongdoing. It does not hide that a
  connection happened, and it cannot make legal or policy decisions for anyone. The
  low-observability profile is not a hiding place: it is told to students in the app and
  in the docs, in plain terms, that they should not use it to reach anything they would
  not want their school to see.
- **Not a browser, not permanent, educational only.** ScramOff is not a full browser and
  does not replace one. It is a temporary fix and a teaching artefact, published for
  educational purposes only, and it should be taken down once it has served its purpose.
- **Operators own their deployment.** Acceptable-use rules are theirs. If a deployment is
  meant to be auditable, keep the default posture of no destination logs and publish that
  fact — logging destinations is a policy decision the operator must make explicitly, and
  it changes what they must disclose to users.

The full position is in [PROTEST.md](PROTEST.md).
