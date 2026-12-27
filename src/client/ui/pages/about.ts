import type { AppEnv } from "../../app";
import type { PageHandle } from "../../router";
import { h } from "../../lib/dom";
import { button, card } from "../components";
import { footer } from "../chrome";
import { icon } from "../icons";

const PROTEST_STATEMENT =
  "This project was created in protest of invasive student surveillance, opaque EdTech monitoring practices, and unreliable blocking technologies imposed on students without meaningful transparency or control. Privacy is not inherently suspicious, and access to information should not be unnecessarily restricted.";

export function createAboutPage(env: AppEnv): PageHandle {
  const engine = env.config?.engine;

  const element = h(
    "div",
    { class: "page page--doc" },
    h(
      "header",
      { class: "page-head" },
      h("p", { class: "page-head__eyebrow" }, "About"),
      h("h1", null, "A proxy built on purpose, not on marketing"),
      h(
        "p",
        { class: "page-head__lead" },
        "ScramOff is a general-purpose web proxy for people who want to understand and control what their browser sends. It is deliberately boring about the parts that matter: no account, no analytics, no browsing log, no claims it cannot back up."
      )
    ),
    h(
      "section",
      { class: "statement", "aria-label": "Project statement" },
      h("div", { class: "statement__mark" }, icon("shield", 22)),
      h("blockquote", { class: "statement__quote" }, PROTEST_STATEMENT),
      h(
        "p",
        { class: "statement__attribution" },
        "— the project's founding statement, reproduced verbatim on every build."
      )
    ),
    h(
      "div",
      { class: "doc-grid" },
      card(
        "doc-card",
        h("h2", null, "What ScramOff is"),
        h(
          "ul",
          { class: "bullet-list" },
          h(
            "li",
            null,
            "A self-hostable proxy front end for the Scramjet engine, running the rewriting and sandboxing in your browser."
          ),
          h(
            "li",
            null,
            "A privacy control surface you can inspect: every switch maps to a documented behaviour in the fetch pipeline."
          ),
          h(
            "li",
            null,
            "Free software (AGPL-3.0) with a reproducible build, an integrity manifest and automated tests."
          ),
          h(
            "li",
            null,
            "A research artefact: it documents how browser-based proxies behave against real filtering and monitoring products."
          )
        )
      ),
      card(
        "doc-card",
        h("h2", null, "What ScramOff is not"),
        h(
          "ul",
          { class: "bullet-list bullet-list--warn" },
          h(
            "li",
            null,
            "Not an anonymity network. There is no onion routing, no traffic padding and no cover traffic."
          ),
          h(
            "li",
            null,
            "Not a tool for defeating school or employer policy, bypassing access controls, or concealing prohibited activity."
          ),
          h(
            "li",
            null,
            "Not invisible. Network operators, endpoint management agents, this proxy's operator and destination sites can retain records."
          ),
          h(
            "li",
            null,
            "Not a guarantee that a given site will work. See the compatibility documentation for known failures."
          )
        )
      ),
      card(
        "doc-card",
        h("h2", null, "How the engine is wired"),
        h(
          "p",
          null,
          "Scramjet is the interception engine: it rewrites HTML, CSS, JavaScript and URLs so a remote site runs inside a sandboxed frame on this origin. ScramOff does not fork it. The official engine bundles are copied verbatim at build time and configured through the controller's public API:"
        ),
        h(
          "ol",
          { class: "number-list" },
          h("li", null, "A service worker owns the frame prefix and routes proxied requests."),
          h(
            "li",
            null,
            "The controller holds the cookie jar, the fetch handler and per-frame hooks."
          ),
          h(
            "li",
            null,
            "ScramOff plugins tap the fetch hooks for the blocklist, cookie policy, referrer policy and HTTPS upgrade."
          ),
          h(
            "li",
            null,
            "A session-authenticated transport moves bytes to this deployment's Bare Server v3 mount."
          )
        ),
        h(
          "p",
          { class: "muted" },
          engine
            ? `Shipping ${engine.name} ${engine.version} (build ${engine.build.slice(0, 10)}).`
            : "Engine version is reported at runtime."
        )
      ),
      card(
        "doc-card",
        h("h2", null, "Known limitations"),
        h(
          "ul",
          { class: "bullet-list" },
          h(
            "li",
            null,
            "Sites that pin themselves to their own origin (strict CSP, COEP, DRM/EME) frequently break."
          ),
          h(
            "li",
            null,
            "Cross-origin logins and payment flows may refuse proxied traffic; use the direct-open escape hatch knowingly."
          ),
          h(
            "li",
            null,
            "Browser fingerprinting inside a proxied page is reduced but not eliminated."
          ),
          h(
            "li",
            null,
            "Performance overhead is real: every asset is rewritten and routed through the transport."
          ),
          h("li", null, "WebSockets work through the transport; raw TCP/UDP protocols do not.")
        ),
        h(
          "div",
          { class: "doc-card__actions" },
          button({
            label: "Read the privacy documentation",
            variant: "subtle",
            icon: "book",
            onClick: () => env.navigate("/privacy"),
          })
        )
      )
    ),
    h(
      "section",
      { class: "credits" },
      h("h2", null, "Credits and licensing"),
      h(
        "p",
        null,
        "ScramOff depends on Scramjet and its reference controller by Mercury Workshop (AGPL-3.0-only), the Bare Server v3 by TOMP (GPL-3.0), and a small set of audited Node.js modules. The combined work is distributed under the AGPL-3.0. Full attribution, version pins and license texts are in LICENSING.md in the repository."
      ),
      h(
        "div",
        { class: "button-row" },
        button({
          label: "Scramjet source",
          variant: "ghost",
          icon: "github",
          onClick: () =>
            window.open(
              "https://github.com/MercuryWorkshop/scramjet",
              "_blank",
              "noopener,noreferrer"
            ),
        }),
        button({
          label: "Report a security issue",
          variant: "ghost",
          icon: "lock",
          onClick: () => window.open("/.well-known/security.txt", "_blank", "noopener"),
        })
      )
    ),
    footer(env)
  );

  return { element };
}
