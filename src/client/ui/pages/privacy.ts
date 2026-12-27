import type { AppEnv } from "../../app";
import type { PageHandle } from "../../router";
import { h } from "../../lib/dom";
import { button, card } from "../components";
import { footer } from "../chrome";
import { icon } from "../icons";

/**
 * The privacy disclosure page.
 *
 * Written to be *useful*, not reassuring: each row says who can see what, and
 * the limitations section is as prominent as the feature list.
 */
export function createPrivacyPage(env: AppEnv): PageHandle {
  const element = h(
    "div",
    { class: "page page--doc" },
    h(
      "header",
      { class: "page-head" },
      h("p", { class: "page-head__eyebrow" }, "Privacy · educational protest project"),
      h("h1", null, "What is processed, where, and for how long"),
      h(
        "p",
        { class: "page-head__lead" },
        "ScramOff is a client-side proxy. Most of the work — rewriting pages, blocking trackers, holding cookies — happens in your browser. The parts that leave your device are listed below, next to who can see them. This is a protest site published for educational purposes only: it is not a full browser, not a permanent solution, and not a tool for hiding wrongdoing. Vendor names on this site are trademarks of their owners, used descriptively; no vendor code or material is used or reproduced."
      )
    ),
    card(
      "doc-card doc-card--wide",
      h("h2", null, "Data map"),
      h(
        "div",
        { class: "table-wrap" },
        h(
          "table",
          { class: "data-table" },
          h(
            "thead",
            null,
            h(
              "tr",
              null,
              h("th", null, "Data"),
              h("th", null, "Where it lives"),
              h("th", null, "Retention"),
              h("th", null, "Who can see it")
            )
          ),
          h(
            "tbody",
            null,
            row(
              "Destination URLs you navigate to",
              "Your browser, the proxy server, the destination",
              "Not stored by ScramOff",
              "Your network provider, endpoint software, this server's operator (transitively), the destination"
            ),
            row(
              "Proxied cookies",
              "Browser memory + IndexedDB (`__scramjet_controller`)",
              "Until you clear them or close the browser (if configured)",
              "You; the destination sites that set them"
            ),
            row("HTTP cache entries", "Browser Cache API", "Until cleared or evicted", "You"),
            row(
              "Session token",
              "HttpOnly cookie + memory",
              "12 hours (configurable), or until rotated",
              "You and this proxy server (it issued the token)"
            ),
            row("Privacy settings", "localStorage", "Until you clear site data", "You"),
            row(
              "Blocked/rewritten request log",
              "Memory only, per tab",
              "Discarded on tab close or reload",
              "You"
            ),
            row(
              "Server metrics",
              "Aggregate counters on the server",
              "Process lifetime",
              "The deployment operator (counts only — no hosts, paths or identifiers)"
            )
          )
        )
      )
    ),
    h(
      "div",
      { class: "doc-grid" },
      card(
        "doc-card",
        h("h2", null, "Limitations, stated plainly"),
        h(
          "ul",
          { class: "bullet-list bullet-list--warn" },
          h(
            "li",
            null,
            "Your network administrator can see that you connected to this proxy, when, and how much data moved. Traffic to the proxy is encrypted in transit, but the connection itself is visible."
          ),
          h(
            "li",
            null,
            "Endpoint monitoring software on the device can observe browser activity regardless of what any web proxy does. ScramOff cannot change that and does not pretend to."
          ),
          h(
            "li",
            null,
            "The operator of this deployment relays your requests. A responsible operator keeps no logs, and ScramOff is designed to make logging unnecessary — but hosting cannot be verified by the client."
          ),
          h(
            "li",
            null,
            "Destination websites still see the proxy's address, not yours. They can still fingerprint the browser, and they can still log the request."
          ),
          h(
            "li",
            null,
            "Browser-level characteristics (fonts, canvas, timing, extensions) remain fingerprintable inside proxied pages."
          ),
          h(
            "li",
            null,
            "Nothing here provides anonymity against a global observer, and there is no protection against a compromised device or browser."
          )
        )
      ),
      card(
        "doc-card",
        h("h2", null, "What the proxy server does not do"),
        h(
          "ul",
          { class: "bullet-list" },
          h("li", null, "No accounts, no email collection, no advertising identifiers."),
          h("li", null, "No per-user browsing history, URL log or content inspection."),
          h(
            "li",
            null,
            "No cross-site tracking pixels or third-party analytics in the application itself."
          ),
          h(
            "li",
            null,
            "No covert telemetry: the only outbound calls the app makes are to its own origin."
          ),
          h("li", null, "No selling or sharing of data — there is no data set to sell.")
        ),
        h(
          "p",
          { class: "card-note" },
          "Session tokens are stateless and signed with HMAC-SHA256. They contain a random id, an issue/expiry time and a coarse client fingerprint — nothing about what you browsed."
        )
      ),
      card(
        "doc-card",
        h("h2", null, "Your controls"),
        h(
          "ul",
          { class: "bullet-list" },
          h(
            "li",
            null,
            "Seven independent protections, each with a documented effect (Settings → Privacy shield)."
          ),
          h("li", null, "A per-tab report of every blocked and rewritten request."),
          h(
            "li",
            null,
            "One-click removal of cookies, cache, session storage and the session token."
          ),
          h(
            "li",
            null,
            "No destination URLs written into the address bar or browser history by the app."
          )
        ),
        h(
          "div",
          { class: "doc-card__actions" },
          button({
            label: "Open settings",
            variant: "primary",
            icon: "sliders",
            onClick: () => env.navigate("/settings"),
          }),
          button({
            label: "Read the threat model",
            variant: "ghost",
            icon: "book",
            onClick: () => window.open("/.well-known/security.txt", "_blank", "noopener"),
          })
        )
      ),
      card(
        "doc-card",
        h("h2", null, "Responsible use"),
        h(
          "p",
          null,
          "ScramOff exists to give people control over their own browsing and to make the behaviour of monitoring products legible. It is not intended, and must not be used, to access material that is illegal, or to conceal wrongdoing."
        ),
        h(
          "p",
          null,
          "If you are a student, the rule is simple: do not use this to reach anything you would not want your school to see. A proxy that hides the request does not make the request harmless, and it does not make you anonymous to the network you are on. Protest the filter by arguing about it — with a teacher, a parent, a school board, or in public — rather than by pretending it is not there."
        ),
        h(
          "p",
          null,
          "If a deployment is provided by an institution, the institution is the operator: it can restrict destinations, rate limits and retention. Deploy responsibly and disclose what you keep."
        ),
        h(
          "p",
          { class: "muted" },
          "Questions about this document: see the security contact in /.well-known/security.txt."
        )
      ),
      __ENGINE_PATHS__.stealth
        ? card(
            "doc-card",
            h("h2", null, "Experimental low-observability build"),
            h(
              "p",
              null,
              "This deployment was built with STEALTH_MODE: its service worker, engine assets, API routes, proxy mount and session headers use neutral, secret-derived names instead of the defaults. That reduces passive, path-and-name classification. It is not anonymity."
            ),
            h(
              "ul",
              { class: "bullet-list bullet-list--warn" },
              h(
                "li",
                null,
                "It does not change what the engine's code contains, and it does not hide the engine from a client that downloads and reads it."
              ),
              h(
                "li",
                null,
                "It does not defeat TLS interception, a device agent, or a domain that has already been categorised as a proxy."
              ),
              h(
                "li",
                null,
                "It does not make the rules go away. Do not use it to hide wrongdoing, and do not access anything you would not want your school to see."
              )
            ),
            h(
              "p",
              { class: "muted" },
              "Operators: see docs/LOW-OBSERVABILITY.md. The concrete identifiers live in the build manifest and rotate when STEALTH_SECRET rotates."
            )
          )
        : null
    ),
    footer(env)
  );

  return { element };
}

function row(data: string, where: string, retention: string, who: string): HTMLElement {
  return h(
    "tr",
    null,
    h("th", { scope: "row" }, data),
    h("td", null, where),
    h("td", null, retention),
    h("td", null, who)
  );
}
