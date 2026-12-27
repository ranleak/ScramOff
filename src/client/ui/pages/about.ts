import type { AppEnv } from "../../app";
import type { PageHandle } from "../../router";
import { h } from "../../lib/dom";
import { button, card } from "../components";
import { footer } from "../chrome";
import { icon } from "../icons";

/**
 * The founding statement. Reproduced verbatim on every build — do not edit it to
 * fit a layout; wrap it instead.
 */
export const PROTEST_STATEMENT =
  "This project was created in protest of invasive student surveillance, opaque EdTech monitoring practices, and unreliable blocking technologies imposed on students without meaningful transparency or control. Privacy is not inherently suspicious, and access to information should not be unnecessarily restricted.";

/** One-line framing used in the page head and by the tests. */
export const PROJECT_PURPOSE =
  "A temporary, educational protest site about EdTech filtering and student surveillance.";

export function createAboutPage(env: AppEnv): PageHandle {
  const engine = env.config?.engine;
  const repository = env.config?.links.repository ?? "https://github.com/ranleak/ScramOff";

  const element = h(
    "div",
    { class: "page page--doc" },
    h(
      "header",
      { class: "page-head" },
      h("p", { class: "page-head__eyebrow" }, "About · educational protest project"),
      h("h1", null, "A filter that blocks the crisis line is not safety"),
      h(
        "p",
        { class: "page-head__lead" },
        "ScramOff is a small, temporary website published to make one argument visible: that ",
        "the filtering and monitoring sold to schools is often inaccurate, applied unevenly, and ",
        "incompatible with students' privacy. The proxy is real and it works — that is the ",
        "demonstration. The argument is the point."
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
        "— the founding statement, reproduced verbatim on every build."
      )
    ),

    h(
      "section",
      { class: "section-block", "aria-label": "What we are objecting to" },
      h("h2", { class: "section-block__title" }, "What we are objecting to"),
      h(
        "div",
        { class: "doc-grid" },
        card(
          "doc-card",
          h("h2", null, "Filters that fail the students who need them"),
          h(
            "p",
            null,
            "Category filters are chosen by a vendor, tuned for a district and applied to ",
            "everyone. Crisis and mental-health information, trans and queer health resources, ",
            "sex education, harm-reduction advice and peer support communities are routinely ",
            "swept into broad categories — ",
            h("em", null, "adult"),
            ", ",
            h("em", null, "unknown"),
            ", ",
            h("em", null, "proxy/anonymizer"),
            " — and refused."
          ),
          h(
            "p",
            null,
            "The block page rarely says which category matched, who decided, or how to appeal. ",
            "A student looking for help is simply told the site is unavailable. Sometimes that ",
            "happens during an emergency."
          ),
          h(
            "p",
            null,
            "Being blocked is not neutral. It is a decision made about a student, by an ",
            "institution, without that student's input."
          )
        ),
        card(
          "doc-card",
          h("h2", null, "It does not land evenly"),
          h(
            "p",
            null,
            "Identity content is read as adult content. Community organising is read as ",
            "activism or disorder. Research on race, history and sexuality is read as ",
            "controversy. The students whose lives those topics describe meet the block page ",
            "most often — and a filter that quietly removes the resources a queer student or a ",
            "Black or brown student needs is not protecting anyone."
          ),
          h(
            "p",
            null,
            "Keyword alerts turn ordinary curiosity into an item in a disciplinary file. The ",
            "chilling effect arrives before any consequence: students stop searching, and the ",
            "silence looks like compliance."
          )
        ),
        card(
          "doc-card",
          h("h2", null, "Surveillance as policy"),
          h(
            "p",
            null,
            "Filtering appliances, browser extensions and device agents can record searches, ",
            "page titles, screenshots and — in some deployments — keyword and keystroke-level ",
            "alerts to an adult's dashboard."
          ),
          h(
            "p",
            null,
            "This usually happens without plain-language notice, meaningful consent, retention ",
            "limits, or any way to see, correct or contest what was recorded. It is applied to ",
            "children, at scale, as a default."
          ),
          h(
            "p",
            null,
            "That is a privacy rights problem before it is a technical one. It also teaches ",
            "students that being watched is the normal condition of learning."
          )
        )
      ),
      h(
        "div",
        { class: "notice" },
        h("span", { class: "notice__glyph" }, icon("info", 16)),
        h(
          "p",
          null,
          "None of this means every block is malicious, or that schools should filter nothing. ",
          "Some filtering is legitimate and some content genuinely should not be served to ",
          "children. The objection is to systems that are opaque, inaccurate and ",
          "disproportionate — and that are imposed without meaningful transparency or appeal. ",
          "ScramOff does not attempt to reproduce, copy or interfere with any vendor's ",
          "technology; it exists so the behaviour can be seen and discussed."
        )
      ),
      h(
        "p",
        { class: "muted" },
        "The long version of this position — including the legal and ethical boundaries, and ",
        'what "educational purposes only" means here — is in ',
        h(
          "a",
          {
            class: "link",
            href: `${repository}/blob/main/docs/PROTEST.md`,
            target: "_blank",
            rel: "noreferrer noopener",
          },
          "docs/PROTEST.md"
        ),
        " in the repository."
      ),
      h(
        "div",
        { class: "notice" },
        h("span", { class: "notice__glyph" }, icon("shield", 16)),
        h(
          "p",
          null,
          "If you need help now, do not wait on a filter: contact your local emergency number, ",
          "or in the United States call or text 988 (Suicide & Crisis Lifeline). Tell a trusted ",
          "adult if you can."
        )
      )
    ),

    h(
      "section",
      { class: "section-block", "aria-label": "What this project will not do" },
      h("h2", { class: "section-block__title" }, "What this project will not do"),
      h(
        "div",
        { class: "doc-grid" },
        card(
          "doc-card",
          h("h2", null, "No harm to a vendor's intellectual property"),
          h(
            "p",
            null,
            "ScramOff is not intended to harm the intellectual property of Lightspeed Systems or ",
            "any similar company."
          ),
          h(
            "ul",
            { class: "bullet-list bullet-list--warn" },
            h(
              "li",
              null,
              "No vendor code, binary, installer, configuration, detection signature or ",
              "credential is included, inspected, extracted or redistributed here."
            ),
            h(
              "li",
              null,
              "No proprietary functionality is reproduced, and no attempt is made to ",
              "reverse-engineer a product."
            ),
            h(
              "li",
              null,
              "Vendor names appear only to describe publicly discussed practices. ScramOff is ",
              "not affiliated with, endorsed by, or acting on behalf of any vendor, district or ",
              "school."
            )
          )
        ),
        card(
          "doc-card",
          h("h2", null, "No illegal activity, no cover for it"),
          h(
            "p",
            null,
            "ScramOff is not meant to facilitate illegal activity, harassment, or the ",
            "concealment of wrongdoing, and it should not be used that way."
          ),
          h(
            "ul",
            { class: "bullet-list bullet-list--warn" },
            h(
              "li",
              null,
              "It does not hide your traffic: your network, your device and this proxy's ",
              "operator can still see that the connection happened."
            ),
            h(
              "li",
              null,
              "It cannot make legal or policy decisions for you. Rules that apply to you still ",
              "apply; this site exists to make those rules visible, not to argue they do not ",
              "exist."
            ),
            h(
              "li",
              null,
              "It is not a way to obtain illegal material, and using it that way is outside ",
              "both its purpose and its license."
            )
          )
        ),
        card(
          "doc-card",
          h("h2", null, "Not a browser, not a product, not permanent"),
          h(
            "p",
            null,
            "ScramOff is a single page that proxies a view. It is not a full browser and does ",
            "not replace one: extensions, password managers, downloads, printing, native apps ",
            "and many accessibility tools live outside it."
          ),
          h(
            "ul",
            { class: "bullet-list" },
            h(
              "li",
              null,
              "It is a temporary fix, not a permanent solution to surveillance or to bad ",
              "filtering — and it should not be deployed as if it were."
            ),
            h(
              "li",
              null,
              "It is published for educational purposes only: the mechanism is inspectable, ",
              "documented and test-covered so that the argument can be checked rather than ",
              "believed."
            ),
            h(
              "li",
              null,
              "Any deployment is the operator's responsibility, including taking it down once ",
              "it has served its purpose."
            )
          )
        )
      )
    ),

    h(
      "section",
      { class: "section-block", "aria-label": "The project in detail" },
      h("h2", { class: "section-block__title" }, "The project in detail"),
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
              "A self-hostable proxy front end for the Scramjet engine, running the rewriting ",
              "and sandboxing in your browser."
            ),
            h(
              "li",
              null,
              "A privacy control surface you can inspect: every switch maps to a documented ",
              "behaviour in the fetch pipeline."
            ),
            h(
              "li",
              null,
              "Free software (AGPL-3.0) with a reproducible build, an integrity manifest and ",
              "automated tests."
            ),
            h(
              "li",
              null,
              "A research artefact: it documents how browser-based proxies behave against real ",
              "filtering and monitoring products."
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
              "Not an anonymity network. There is no onion routing, no traffic padding and no ",
              "cover traffic."
            ),
            h(
              "li",
              null,
              "Not invisible. Network operators, endpoint management agents, this proxy's ",
              "operator and destination sites can retain records."
            ),
            h(
              "li",
              null,
              "Not a way to hide prohibited activity, and not a substitute for talking to ",
              "someone about a policy you think is wrong."
            ),
            h(
              "li",
              null,
              "Not a guarantee that a given site will work. See the compatibility ",
              "documentation for known failures."
            )
          )
        ),
        card(
          "doc-card",
          h("h2", null, "How the engine is wired"),
          h(
            "p",
            null,
            "Scramjet is the interception engine: it rewrites HTML, CSS, JavaScript and URLs so ",
            "a remote site runs inside a sandboxed frame on this origin. ScramOff does not fork ",
            "it. The official engine bundles are copied verbatim at build time and configured ",
            "through the controller's public API:"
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
              "ScramOff plugins tap the fetch hooks for the blocklist, cookie policy, referrer ",
              "policy and HTTPS upgrade."
            ),
            h(
              "li",
              null,
              "A session-authenticated transport moves bytes to this deployment's Bare Server v3 ",
              "mount."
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
              "Sites that pin themselves to their own origin (strict CSP, COEP, DRM/EME) ",
              "frequently break."
            ),
            h(
              "li",
              null,
              "Cross-origin logins and payment flows may refuse proxied traffic; use the ",
              "direct-open escape hatch knowingly."
            ),
            h(
              "li",
              null,
              "Browser fingerprinting inside a proxied page is reduced but not eliminated."
            ),
            h(
              "li",
              null,
              "Performance overhead is real: every asset is rewritten and routed through the ",
              "transport."
            ),
            h("li", null, "WebSockets work through the transport; raw TCP/UDP protocols do not."),
            h(
              "li",
              null,
              "A network that blocks this deployment, or a device agent that watches the screen, ",
              "defeats it entirely. No in-browser technique can change that."
            )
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
      )
    ),

    h(
      "section",
      { class: "section-block", "aria-label": "Experimental low-observability build" },
      h("h2", { class: "section-block__title" }, "An experimental low-observability build"),
      h(
        "div",
        { class: "doc-grid" },
        card(
          "doc-card",
          h("h2", null, "What it is"),
          h(
            "p",
            null,
            "An optional, off-by-default build profile. With STEALTH_MODE enabled and a ",
            "STEALTH_SECRET set, every internal identifier — the service worker, the engine ",
            "assets, the API routes, the proxy mount, the frame prefix, the session header and ",
            "cookie — is derived from that secret instead of using the defaults. The point is ",
            "to avoid being recognised by path and filename alone."
          ),
          h(
            "p",
            null,
            "It is a general-purpose change to this deployment's own naming. It is not ",
            "vendor-specific, it contains no vendor code or signatures, and it does not ",
            "reverse-engineer anyone's product."
          )
        ),
        card(
          "doc-card",
          h("h2", null, "What it is not"),
          h(
            "ul",
            { class: "bullet-list bullet-list--warn" },
            h(
              "li",
              null,
              "Not anonymity. Your network, your device and this server still see the connection."
            ),
            h(
              "li",
              null,
              "Not a way to hide the engine. The engine code is served unchanged; a client that ",
              "downloads it can still read it."
            ),
            h(
              "li",
              null,
              "Not a defence against TLS interception, a device agent, or a domain that is ",
              "already categorised as a proxy. Against those, nothing in a browser helps."
            ),
            h(
              "li",
              null,
              "Not a licence to break rules. It exists to make filtering contestable, not to ",
              "make wrongdoing invisible."
            )
          )
        )
      ),
      h(
        "div",
        { class: "notice notice--student" },
        h("span", { class: "notice__glyph" }, icon("info", 16)),
        h(
          "p",
          null,
          "Students: do not use this to reach anything you would not want your school to see. ",
          "If a block is wrong, the answer is to challenge it — with evidence, in public — not to ",
          "hide from it."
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
        "ScramOff depends on Scramjet and its reference controller by Mercury Workshop ",
        "(AGPL-3.0-only), the Bare Server v3 by TOMP (GPL-3.0), and a small set of audited ",
        "Node.js modules. The combined work is distributed under the AGPL-3.0. Vendor names ",
        "mentioned anywhere on this site are the trademarks of their respective owners and are ",
        "used descriptively; no vendor code or confidential material is used. Full attribution, ",
        "version pins and license texts are in THIRD-PARTY-NOTICES.md in the repository."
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
