import type { AppEnv } from "../../app";
import type { PageHandle } from "../../router";
import { h, setText } from "../../lib/dom";
import {
  addressForm,
  enginePill,
  footer,
  privacyNotice,
  primaryActions,
  protestNotice,
  studentNotice,
  suggestions,
} from "../chrome";
import { card, statTile } from "../components";
import { icon } from "../icons";

export function createHomePage(env: AppEnv): PageHandle {
  const shieldValue = h("div", { class: "shield-panel__value" }, "—");
  const shieldNote = h("p", { class: "shield-panel__note" }, "Reading settings…");
  const toggleList = h("ul", { class: "shield-panel__list" });

  const blocklistNote = h("span", { class: "muted" }, "…");

  const form = addressForm({ env, autoFocus: true });

  const element = h(
    "div",
    { class: "page page--home" },
    h(
      "section",
      { class: "hero" },
      h(
        "div",
        { class: "hero__content" },
        h(
          "div",
          { class: "hero__eyebrow" },
          h("span", { class: "dot dot--live" }),
          h("span", null, "Client-side proxy engine"),
          enginePill(env)
        ),
        h(
          "h1",
          { class: "hero__title" },
          "Browse without ",
          h("span", { class: "grad" }, "the audience"),
          "."
        ),
        h(
          "p",
          { class: "hero__lead" },
          "ScramOff routes pages through the Scramjet engine, rewrites them inside a sandboxed ",
          "frame and refuses known tracking requests before they leave your browser. You keep the ",
          "controls — and the receipts."
        ),
        form.element,
        suggestions(env),
        primaryActions(env),
        protestNotice(env),
        privacyNotice(env),
        studentNotice(env)
      ),
      h(
        "aside",
        { class: "hero__panel" },
        h(
          "div",
          { class: "shield-panel" },
          h(
            "header",
            { class: "shield-panel__header" },
            icon("shield", 18),
            h("span", null, "Privacy shield"),
            h("span", { class: "shield-panel__state" }, "active")
          ),
          shieldValue,
          h("div", { class: "shield-panel__label" }, "requests refused this session"),
          shieldNote,
          toggleList,
          h(
            "a",
            { class: "shield-panel__link", href: "/settings" },
            "Adjust protections",
            icon("arrow-right", 14)
          )
        ),
        h(
          "div",
          { class: "hero__facts" },
          statTile({
            label: "Blocklist",
            value: "—",
            hint: blocklistNote.textContent ?? undefined,
            iconName: "layers",
          }),
          statTile({
            label: "Engine",
            value: env.config ? `Scramjet ${env.config.engine.version}` : "starting",
            hint: "rewrites HTML, CSS and JS in your browser",
            iconName: "cpu",
          })
        )
      )
    ),
    h(
      "section",
      { class: "features", "aria-label": "What the proxy does for you" },
      card(
        "feature",
        h("div", { class: "feature__glyph" }, icon("shield", 20)),
        h("h2", null, "Tracker requests stopped locally"),
        h(
          "p",
          null,
          "A curated blocklist runs inside the fetch pipeline, so advertising, analytics, session-replay and telemetry hosts are refused with an empty response instead of being fetched through the proxy."
        ),
        h("span", { class: "feature__meta" }, "applies to every sub-resource")
      ),
      card(
        "feature",
        h("div", { class: "feature__glyph" }, icon("cookie", 20)),
        h("h2", null, "Third-party cookies cut both ways"),
        h(
          "p",
          null,
          "Cross-site cookies are dropped on the way out and their Set-Cookie headers are dropped on the way back. First-party logins keep working; cross-site profiling does not."
        ),
        h("span", { class: "feature__meta" }, "configurable per request class")
      ),
      card(
        "feature",
        h("div", { class: "feature__glyph" }, icon("eye-off", 20)),
        h("h2", null, "Referrers minimised"),
        h(
          "p",
          null,
          "Referrer headers are reduced to the origin, or removed entirely, on every proxied request. Campaign parameters (utm_*, gclid, fbclid and friends) are stripped from navigations."
        ),
        h("span", { class: "feature__meta" }, "strict · origin · none")
      ),
      card(
        "feature",
        h("div", { class: "feature__glyph" }, icon("lock", 20)),
        h("h2", null, "Honest about the limits"),
        h(
          "p",
          null,
          "No proxy can hide traffic from the network you are on or from software installed on the device. ScramOff documents exactly what each layer can see instead of selling anonymity it cannot deliver."
        ),
        h("span", { class: "feature__meta" }, "transparent by default")
      )
    ),
    h(
      "section",
      { class: "pipeline", "aria-label": "How a request flows" },
      h("h2", null, "One request, four decisions"),
      h(
        "ol",
        { class: "pipeline__steps" },
        pipelineStep(
          "1",
          "Policy",
          "Blocklist, cookie policy, referrer rules and HTTPS upgrade are applied to the outgoing request.",
          "policy"
        ),
        pipelineStep(
          "2",
          "Transport",
          "The request leaves through a session-authenticated transport to this deployment's proxy mount.",
          "transport"
        ),
        pipelineStep(
          "3",
          "Rewrite",
          "Scramjet rewrites the response (HTML, CSS, JS, URLs) so it runs inside a sandboxed frame.",
          "rewrite"
        ),
        pipelineStep(
          "4",
          "Report",
          "Blocked and rewritten requests are counted in memory so you can see the shield working.",
          "report"
        )
      )
    ),
    footer(env)
  );

  let unsubscribe = () => {};

  const refresh = () => {
    const settings = env.settings.get();
    const enabled = [
      settings.blockTrackers,
      settings.blockThirdPartyCookies,
      settings.stripTrackingParams,
      settings.upgradeInsecure,
      settings.sendDoNotTrack,
    ].filter(Boolean).length;

    setText(shieldValue, String(env.stats.get().blocked));
    setText(
      shieldNote,
      settings.blockTrackers
        ? `${enabled}/5 protections enabled · tracker list loaded`
        : "Tracker blocking is off — requests are passed through"
    );

    toggleList.textContent = "";
    const rows: Array<[string, boolean]> = [
      ["Tracker blocking", settings.blockTrackers],
      ["Third-party cookies", !settings.blockThirdPartyCookies ? false : true],
      [`Referrer: ${settings.referrerPolicy}`, settings.referrerPolicy !== "none"],
      ["HTTPS upgrade", settings.upgradeInsecure],
    ];
    for (const [label, on] of rows) {
      toggleList.appendChild(
        h(
          "li",
          null,
          h("span", { class: on ? "dot dot--on" : "dot dot--off" }),
          h("span", null, label)
        )
      );
    }

    setText(blocklistNote, `${env.engine.blocklistSize} hosts`);
    const factValue = element.querySelector<HTMLElement>(".hero__facts .stat__value");
    setText(factValue, `${env.engine.blocklistSize} hosts`);
    const factHint = element.querySelector<HTMLElement>(".hero__facts .stat__hint");
    setText(factHint, "curated advertising, analytics, fingerprinting and telemetry hosts");
  };

  return {
    element,
    onShow() {
      refresh();
      unsubscribe = env.stats.subscribe(() => refresh());
      void env.api
        .health()
        .then((health) => {
          env.health = health;
        })
        .catch(() => {
          /* the home page still works without a health probe */
        });
    },
    onHide() {
      unsubscribe();
    },
  };
}

function pipelineStep(
  index: string,
  title: string,
  description: string,
  tone: string
): HTMLElement {
  return h(
    "li",
    { class: `pipeline__step pipeline__step--${tone}` },
    h("span", { class: "pipeline__index" }, index),
    h("div", null, h("h3", null, title), h("p", null, description))
  );
}
