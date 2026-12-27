import type { AppEnv } from "../../app";
import type { PageHandle } from "../../router";
import { h, setText } from "../../lib/dom";
import { addressForm } from "../chrome";
import {
  button,
  card,
  openDialog,
  sectionTitle,
  segmented,
  statTile,
  toggleRow,
} from "../components";
import { SEARCH_ENGINES, type ReferrerMode, type SearchEngineId } from "../../../shared/types";
import { DEFAULT_SETTINGS } from "../../../shared/types";

export function createSettingsPage(env: AppEnv): PageHandle {
  const saved = h("span", { class: "saved-flag" }, "Saved");

  const element = h(
    "div",
    { class: "page page--settings" },
    h(
      "header",
      { class: "page-head" },
      h("p", { class: "page-head__eyebrow" }, "Controls"),
      h("h1", null, "Privacy settings"),
      h(
        "p",
        { class: "page-head__lead" },
        "Every switch below changes what the proxy actually does with a request. Nothing here is cosmetic; the descriptions state the exact behaviour so you can predict the trade-offs."
      ),
      saved
    ),
    h(
      "div",
      { class: "settings-grid" },
      buildShieldSection(),
      buildSessionSection(),
      buildHomeSection(),
      buildEngineSection()
    ),
    h(
      "p",
      { class: "fineprint" },
      "Settings are stored in this browser's local storage under a versioned key. They are never sent to the server. See the ",
      h("a", { href: "/privacy", class: "link" }, "privacy documentation"),
      " for the full data map."
    )
  );

  let savedTimer: ReturnType<typeof setTimeout> | undefined;
  const markSaved = () => {
    saved.classList.add("is-visible");
    if (savedTimer) clearTimeout(savedTimer);
    savedTimer = setTimeout(() => saved.classList.remove("is-visible"), 1400);
  };

  function apply(patch: Parameters<typeof env.settings.set>[0]): void {
    env.settings.set(patch);
    markSaved();
  }

  function buildShieldSection(): HTMLElement {
    const settings = env.settings.get();
    return card(
      "settings-card",
      sectionTitle("Privacy shield", "Applied to every request the engine makes."),
      toggleRow({
        id: "toggle-trackers",
        label: "Block known trackers",
        description:
          "Refuse advertising, analytics, session-replay, fingerprinting and telemetry hosts from a curated list. Blocked requests are answered with an empty response so pages keep rendering.",
        badge: `${env.engine.blocklistSize} hosts`,
        checked: settings.blockTrackers,
        onChange: (value) => apply({ blockTrackers: value }),
      }),
      toggleRow({
        id: "toggle-cookies",
        label: "Block third-party cookies",
        description:
          "Cross-site cookies are removed from outgoing requests and Set-Cookie headers from cross-site responses are discarded. First-party sessions keep working.",
        checked: settings.blockThirdPartyCookies,
        onChange: (value) => apply({ blockThirdPartyCookies: value }),
      }),
      h(
        "div",
        { class: "control-block" },
        h(
          "div",
          { class: "control-block__text" },
          h("label", null, "Referrer policy"),
          h(
            "p",
            null,
            "How much of the referring page is forwarded. Origin-only is the modern browser default; strict limits referrers to same-site requests; none removes them entirely."
          )
        ),
        segmented<ReferrerMode>({
          name: "Referrer policy",
          value: settings.referrerPolicy,
          choices: [
            {
              value: "strict",
              label: "Strict",
              description: "Same-site requests only, origin only",
            },
            { value: "origin", label: "Origin", description: "Origin only, always" },
            { value: "none", label: "None", description: "Never send a referrer" },
          ],
          onChange: (value) => apply({ referrerPolicy: value }),
        })
      ),
      toggleRow({
        id: "toggle-params",
        label: "Strip tracking parameters",
        description:
          "Remove utm_*, gclid, fbclid, msclkid, mc_eid and similar campaign identifiers from URLs before they are fetched.",
        checked: settings.stripTrackingParams,
        onChange: (value) => apply({ stripTrackingParams: value }),
      }),
      toggleRow({
        id: "toggle-https",
        label: "Upgrade http:// to https://",
        description:
          "Attempt the encrypted version of plain-text destinations. Sites that only serve HTTP will fail to load with this on.",
        checked: settings.upgradeInsecure,
        onChange: (value) => apply({ upgradeInsecure: value }),
      }),
      toggleRow({
        id: "toggle-dnt",
        label: "Send Do Not Track / Global Privacy Control",
        description:
          "Adds DNT: 1 and Sec-GPC: 1 headers. Sites are free to ignore them, but they make your preference explicit.",
        checked: settings.sendDoNotTrack,
        onChange: (value) => apply({ sendDoNotTrack: value }),
      }),
      toggleRow({
        id: "toggle-webrtc",
        label: "Disable WebRTC in proxied pages",
        description:
          "Best-effort removal of RTCPeerConnection inside proxied documents, which prevents direct peer connections that can reveal IP addresses. Breaks video calling sites.",
        checked: settings.blockWebRTC,
        onChange: (value) => apply({ blockWebRTC: value }),
      }),
      toggleRow({
        id: "toggle-cache",
        label: "Use the local HTTP cache",
        description:
          "Serve repeat sub-resources from the service worker cache instead of refetching them. Turning this off takes effect for frames created after your next navigation.",
        checked: settings.cacheEnabled,
        onChange: (value) => apply({ cacheEnabled: value }),
      })
    );
  }

  function buildSessionSection(): HTMLElement {
    const session = env.api.session;
    return card(
      "settings-card",
      sectionTitle(
        "Session and data",
        "What the proxy holds while you browse, and how to remove it."
      ),
      h(
        "div",
        { class: "stat-row" },
        statTile({ label: "Blocked this session", value: "0", iconName: "shield" }),
        statTile({
          label: "Session expires",
          value: session ? new Date(session.expiresAt).toLocaleTimeString() : "—",
          hint: "stateless signed token",
          iconName: "lock",
        }),
        statTile({
          label: "Transport",
          value: env.config?.transport.bareUrl ?? __ENGINE_PATHS__.barePath,
          hint: "session-authenticated",
          iconName: "activity",
        })
      ),
      h(
        "div",
        { class: "button-row" },
        button({
          label: "Clear browsing data",
          variant: "danger",
          icon: "trash",
          onClick: () => clearData(),
        }),
        button({
          label: "Rotate session",
          variant: "subtle",
          icon: "refresh",
          onClick: async () => {
            try {
              await env.api.rotateSession();
              env.toast("Session token rotated", "success");
            } catch (error) {
              env.toast(
                error instanceof Error ? error.message : "Could not rotate session",
                "error"
              );
            }
          },
        })
      ),
      h(
        "p",
        { class: "card-note" },
        "ScramOff stores no browsing history, no visited-URL log and no credentials. The proxy cookie jar and HTTP cache live in this browser only; the server keeps no per-session record beyond short-lived rate-limit counters."
      )
    );
  }

  function buildHomeSection(): HTMLElement {
    let homeUrl = env.settings.get().homeUrl;
    const form = addressForm({
      env,
      compact: true,
      initialValue: homeUrl,
      placeholder: "https://example.com",
      onSubmit: (url) => {
        homeUrl = url;
        form.setValue(url);
        apply({ homeUrl: url });
        env.toast("Home page updated", "success");
      },
    });

    return card(
      "settings-card",
      sectionTitle(
        "Home page and search",
        "Where the Home button goes and which engine handles plain text input."
      ),
      h(
        "div",
        { class: "control-block control-block--stacked" },
        h("label", null, "Home page"),
        form.element
      ),
      h(
        "div",
        { class: "control-block control-block--stacked" },
        h("label", null, "Search engine"),
        h(
          "select",
          {
            class: "select",
            on: {
              change: (event: Event) => {
                const value = (event.target as HTMLSelectElement).value as SearchEngineId | "none";
                apply({ searchEngine: value });
              },
            },
          },
          ...SEARCH_ENGINES.map((engine) =>
            h(
              "option",
              {
                value: engine.id,
                ...(env.settings.get().searchEngine === engine.id ? { selected: true } : {}),
              },
              engine.label
            )
          ),
          h(
            "option",
            {
              value: "none",
              ...(env.settings.get().searchEngine === "none" ? { selected: true } : {}),
            },
            "No search (addresses only)"
          )
        ),
        h(
          "p",
          { class: "card-note" },
          "Search queries are sent to the selected engine through the proxy, so the engine sees this deployment's address rather than yours."
        )
      )
    );
  }

  function buildEngineSection(): HTMLElement {
    const config = env.config;
    const health = env.health;
    return card(
      "settings-card",
      sectionTitle("Engine and deployment", "What this build ships, and how to verify it."),
      h(
        "dl",
        { class: "definition-list" },
        definition("Engine", config ? `${config.engine.name} ${config.engine.version}` : "—"),
        definition("Engine build", config?.engine.build?.slice(0, 12) ?? "—"),
        definition("App version", config?.app.version ?? __APP_VERSION__),
        definition(
          "Build time",
          config ? new Date(config.app.buildTime).toLocaleString() : __BUILD_TIME__
        ),
        definition("Environment", config?.app.environment ?? "production"),
        definition(
          "Asset integrity",
          health
            ? health.integrity.ok
              ? `verified (${health.integrity.files} files)`
              : "failed"
            : "not probed"
        ),
        definition("Blocklist size", `${env.engine.blocklistSize} hosts`),
        definition("Frame prefix", config?.transport.framePrefix ?? "—"),
        definition(
          "Low-observability build",
          __ENGINE_PATHS__.stealth ? "on — neutral, secret-derived paths" : "off"
        )
      ),
      __ENGINE_PATHS__.stealth
        ? h(
            "p",
            { class: "card-note" },
            "This deployment uses neutral, secret-derived identifiers for its service worker, ",
            "engine assets, API routes and proxy mount. It reduces path-and-name classification; ",
            "it is not anonymity. See the privacy documentation for the limits and the advisory ",
            "to students."
          )
        : null,
      h(
        "div",
        { class: "button-row" },
        button({
          label: "Reset all settings",
          variant: "subtle",
          icon: "refresh",
          onClick: () => {
            env.settings.reset();
            env.toast("Settings reset to defaults", "success");
            location.reload();
          },
        }),
        button({
          label: "Security policy",
          variant: "ghost",
          icon: "external",
          onClick: () => window.open("/.well-known/security.txt", "_blank", "noopener"),
        }),
        button({
          label: "Source code",
          variant: "ghost",
          icon: "github",
          onClick: () =>
            window.open(
              config?.links.repository ?? "https://github.com/ranleak/ScramOff",
              "_blank",
              "noopener,noreferrer"
            ),
        })
      ),
      h(
        "p",
        { class: "card-note" },
        `Defaults for a fresh install: ${DEFAULT_SETTINGS.blockTrackers ? "tracker blocking on" : "tracker blocking off"}, `,
        `referrer ${DEFAULT_SETTINGS.referrerPolicy}, HTTPS upgrade ${DEFAULT_SETTINGS.upgradeInsecure ? "on" : "off"}.`
      )
    );
  }

  function definition(term: string, value: string): HTMLElement {
    return h("div", { class: "definition-list__row" }, h("dt", null, term), h("dd", null, value));
  }

  function clearData(): void {
    openDialog({
      title: "Clear browsing data?",
      description:
        "Removes proxy cookies, the HTTP cache, session storage and rotates the session token.",
      content: h(
        "p",
        { class: "dialog__note" },
        "This does not and cannot clear records held by your network operator, installed monitoring software, or the websites you visited."
      ),
      actions: [
        button({
          label: "Cancel",
          variant: "ghost",
          onClick: () => document.querySelector(".dialog-backdrop")?.remove(),
        }),
        button({
          label: "Clear data",
          variant: "danger",
          icon: "trash",
          onClick: async () => {
            document.querySelector(".dialog-backdrop")?.remove();
            const result = await env.engine.clearBrowsingData();
            env.toast(
              result.cleared.length > 0
                ? `Cleared ${result.cleared.join(", ")}`
                : "Nothing to clear",
              "success"
            );
          },
        }),
      ],
    });
  }

  const unsubscribe = env.stats.subscribe((stats) => {
    const tile = element.querySelector<HTMLElement>(".settings-card .stat__value");
    if (tile && tile.textContent !== String(stats.blocked)) setText(tile, String(stats.blocked));
  });

  return {
    element,
    onShow() {
      const session = env.api.session;
      const tiles = element.querySelectorAll<HTMLElement>(".stat-row .stat__value");
      setText(tiles[0] ?? null, String(env.stats.get().blocked));
      setText(tiles[1] ?? null, session ? new Date(session.expiresAt).toLocaleTimeString() : "—");
    },
    onHide() {
      /* keep state; settings are read live by the engine */
    },
    destroy() {
      unsubscribe();
    },
  };
}
