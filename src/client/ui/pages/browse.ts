import type { AppEnv, RequestLogEntry } from "../../app";
import type { PageHandle } from "../../router";
import { clear, h, replaceContent, setText, toggleClass } from "../../lib/dom";
import { resolveAddress } from "../../lib/address";
import { addressForm } from "../chrome";
import { button, errorState, iconButton, openDialog, pill, setPillLabel } from "../components";
import { icon } from "../icons";
import type { EngineStatus } from "../../core/engine";
import { friendlyRequestError } from "../../core/engine";

/**
 * The browsing surface.
 *
 * This page owns the frame that Scramjet renders into. It is mounted once and
 * kept alive across route changes so that a browsing session survives a visit
 * to Settings — the destination itself is never written to the address bar.
 */
export function createBrowsePage(env: AppEnv): PageHandle {
  let started = false;
  let pendingUrl: string | null = null;
  let currentUrl: string | null = null;
  let lastError: { message: string; url: string } | null = null;
  let unsubscribeStats = () => {};
  let unsubscribeHooks = () => {};

  const iframe = h("iframe", {
    class: "browser-frame",
    title: "Proxied website",
    referrerpolicy: "no-referrer",
    allow: "clipboard-read; clipboard-write; fullscreen",
    hidden: true,
  }) as HTMLIFrameElement;

  const progress = h(
    "div",
    { class: "progress", hidden: true },
    h("div", { class: "progress__bar" })
  );

  const address = addressForm({
    env,
    compact: true,
    placeholder: "Search or enter an address",
    onSubmit: (url) => navigateTo(url),
  });

  const shield = pill({
    label: "Shield",
    tone: "accent",
    iconName: "shield",
    title: "Requests refused this session",
  });
  const shieldButton = h(
    "button",
    {
      class: "pill-button",
      type: "button",
      title: "View blocked requests",
      on: { click: () => openShieldReport() },
    },
    shield
  );

  const statusText = h("span", { class: "statusbar__text" }, "Ready");
  const statusHost = h("span", { class: "statusbar__host" }, "");

  const toolbar = h(
    "div",
    { class: "toolbar" },
    h(
      "div",
      { class: "toolbar__nav" },
      iconButton({ iconName: "arrow-left", label: "Back", onClick: () => env.engine.back() }),
      iconButton({
        iconName: "arrow-right",
        label: "Forward",
        onClick: () => env.engine.forward(),
      }),
      iconButton({ iconName: "refresh", label: "Reload", onClick: () => env.engine.reload() }),
      iconButton({
        iconName: "home",
        label: "Home page",
        onClick: () => navigateTo(env.settings.get().homeUrl),
      })
    ),
    h("div", { class: "toolbar__address" }, address.element),
    h(
      "div",
      { class: "toolbar__actions" },
      shieldButton,
      iconButton({
        iconName: "trash",
        label: "Clear session and browsing data",
        onClick: () => confirmClearData(),
      }),
      iconButton({
        iconName: "globe",
        label: "Open current page directly (not proxied)",
        onClick: () => openDirect(),
      })
    )
  );

  const overlay = h("div", { class: "viewport__overlay" });
  const viewport = h(
    "div",
    { class: "viewport" },
    iframe,
    overlay,
    progress,
    h("div", { class: "statusbar" }, statusHost, statusText)
  );

  const element = h(
    "div",
    { class: "page page--browse" },
    h("section", { class: "browser-shell" }, toolbar, viewport)
  );

  /* ------------------------------------------------------------- behaviours */

  function navigateTo(url: string): void {
    lastError = null;
    hideOverlay();
    if (!started) {
      pendingUrl = url;
      void bootEngine();
      return;
    }
    try {
      currentUrl = env.engine.navigate(url);
      address.setValue(url);
      address.setError(null);
      iframe.hidden = false;
      showLoading();
    } catch (error) {
      showError({
        message: error instanceof Error ? error.message : String(error),
        url,
      });
    }
  }

  function bootEngine(): void {
    if (started) return;
    started = true;
    showBootOverlay();

    unsubscribeHooks();
    unsubscribeHooks = env.engine.addHooks({
      onStatus: (status: EngineStatus) => {
        if (status.phase === "error") {
          showError({ message: status.detail ?? status.message, url: pendingUrl ?? "" });
        } else if (status.phase === "starting") {
          showBootOverlay(status.message);
        } else if (status.phase === "ready") {
          setText(statusText, "Engine ready");
          if (pendingUrl) {
            const url = pendingUrl;
            pendingUrl = null;
            navigateTo(url);
          }
        }
      },
      onNavigate: (url) => {
        currentUrl = url;
        if (document.activeElement !== address.input) address.setValue(url);
        setText(statusHost, labelFor(url));
        setText(statusText, "Loaded");
      },
      onLoadingChange: (loading) => {
        toggleClass(progress, "is-active", loading);
        progress.hidden = !loading;
        if (loading) {
          setText(statusText, "Loading…");
          hideOverlay();
        } else if (env.engine.lastLoadDurationMs !== null) {
          setText(statusText, `Loaded in ${env.engine.lastLoadDurationMs} ms`);
        }
        updateShield();
      },
      onLoadError: (error) => {
        // Ignore sub-resource noise once a document has rendered: the page is
        // usually usable even when a font or tracker endpoint fails.
        if (!lastError && env.engine.lastLoadDurationMs === null) {
          lastError = { message: friendlyRequestError(error.message), url: error.url };
          showError(lastError);
        } else {
          setText(statusText, `Partial load · ${friendlyRequestError(error.message)}`);
        }
      },
      onBlockedChanges: () => updateShield(),
    });

    env.engine
      .start(iframe)
      .then(() => {
        started = true;
        iframe.hidden = !pendingUrl && !currentUrl;
        if (pendingUrl) {
          const url = pendingUrl;
          pendingUrl = null;
          navigateTo(url);
        } else if (!currentUrl) {
          showEmptyOverlay();
        }
      })
      .catch((error: unknown) => {
        started = false;
        showError({
          message: error instanceof Error ? error.message : "The proxy engine failed to start.",
          url: "",
        });
      });
  }

  function updateShield(): void {
    const stats = env.stats.get();
    setPillLabel(shield, stats.blocked > 0 ? `${stats.blocked} blocked` : "Shield on");
    shield.classList.toggle("pill--warn", stats.blocked > 0);
    const settings = env.settings.get();
    shield.classList.toggle("pill--neutral", !settings.blockTrackers);
    if (!settings.blockTrackers) setPillLabel(shield, "Shield off");
  }

  function showLoading(): void {
    clear(overlay);
    overlay.hidden = false;
    overlay.classList.add("is-loading");
    overlay.appendChild(
      h(
        "div",
        { class: "skeleton" },
        h("div", { class: "skeleton__bar skeleton__bar--title" }),
        h("div", { class: "skeleton__bar" }),
        h("div", { class: "skeleton__bar skeleton__bar--short" }),
        h("div", { class: "skeleton__blocks" }, h("div"), h("div"), h("div"))
      )
    );
    // Don't hide the skeleton immediately: the frame may fire `load` for an
    // intermediate document, and a flash of skeleton is worse than a beat of
    // latency.
    setTimeout(() => {
      if (!lastError) overlay.classList.remove("is-blank");
    }, 250);
  }

  function showBootOverlay(message = "Starting the proxy engine…"): void {
    replaceContent(
      overlay,
      h(
        "div",
        { class: "boot" },
        h("div", { class: "boot__spinner" }),
        h("h2", null, message),
        h(
          "p",
          null,
          "Registering the service worker, opening a proxy session and loading the Scramjet runtime."
        ),
        h(
          "ol",
          { class: "boot__steps" },
          h("li", null, "Service worker"),
          h("li", null, "Session token"),
          h("li", null, "Engine + WASM rewriter")
        )
      )
    );
    overlay.hidden = false;
    overlay.classList.remove("is-loading");
  }

  function showEmptyOverlay(): void {
    replaceContent(
      overlay,
      h(
        "div",
        { class: "empty empty--viewport" },
        h("div", { class: "empty__glyph" }, icon("globe", 26)),
        h("h3", null, "Nothing loaded yet"),
        h(
          "p",
          null,
          "Type an address above, or open the start page to see this deployment's protections."
        ),
        h(
          "div",
          { class: "empty__actions" },
          button({
            label: "Open start page",
            variant: "primary",
            icon: "home",
            onClick: () => navigateTo(env.settings.get().homeUrl),
          }),
          button({
            label: "Privacy settings",
            variant: "subtle",
            icon: "sliders",
            onClick: () => env.navigate("/settings"),
          })
        )
      )
    );
    overlay.hidden = false;
    overlay.classList.remove("is-loading");
  }

  function showError(error: { message: string; url: string }): void {
    replaceContent(
      overlay,
      errorState({
        title: "This page could not be loaded",
        message: error.message,
        ...(error.url ? { detail: error.url } : {}),
        actions: [
          button({
            label: "Retry",
            variant: "primary",
            icon: "refresh",
            onClick: () => {
              if (error.url) navigateTo(error.url);
              else bootEngine();
            },
          }),
          button({
            label: "Start page",
            variant: "subtle",
            icon: "home",
            onClick: () => navigateTo(env.settings.get().homeUrl),
          }),
          button({
            label: "Why pages break",
            variant: "ghost",
            icon: "info",
            onClick: () => env.navigate("/about"),
          }),
        ],
      })
    );
    overlay.hidden = false;
    overlay.classList.remove("is-loading");
    setText(statusText, "Failed");
  }

  function hideOverlay(): void {
    overlay.hidden = true;
    clear(overlay);
    overlay.classList.remove("is-loading");
  }

  function openShieldReport(): void {
    const entries = env.requestLog.get();
    const content = h(
      "div",
      { class: "report" },
      h(
        "p",
        { class: "report__intro" },
        "Decisions taken by the privacy engine in this tab. The list is kept in memory only and disappears when the tab closes."
      ),
      entries.length === 0
        ? h(
            "p",
            { class: "report__empty" },
            "No blocked or rewritten requests yet. Browse something and come back."
          )
        : h("ul", { class: "report__list" }, ...entries.map((entry) => reportRow(entry)))
    );
    openDialog({
      title: "Privacy report",
      description: `${env.stats.get().blocked} blocked · ${env.stats.get().rewritten} rewritten · ${env.engine.blocklistSize} hosts on the list`,
      content,
      actions: [
        button({
          label: "Settings",
          variant: "subtle",
          icon: "sliders",
          onClick: () => env.navigate("/settings"),
        }),
      ],
    });
  }

  function reportRow(entry: RequestLogEntry): HTMLElement {
    const tone = entry.kind === "blocked" ? "danger" : "accent";
    const reason =
      entry.reason === "tracker"
        ? `tracker · ${entry.category ?? "unknown"}`
        : entry.reason === "third-party-cookie"
          ? "third-party cookie"
          : entry.kind;
    return h(
      "li",
      { class: "report__row" },
      h("span", { class: `dot dot--${tone}` }),
      h(
        "div",
        { class: "report__row-body" },
        h("span", { class: "report__host" }, entry.host),
        h("span", { class: "report__reason" }, reason)
      ),
      h("time", { class: "report__time" }, new Date(entry.at).toLocaleTimeString())
    );
  }

  function confirmClearData(): void {
    const note = h("p", { class: "dialog__note" }, "Choose what to clear:");
    const result = h("ul", { class: "clear-list" });
    const options = [
      { id: "cookies", label: "Proxy cookie jar", hint: "all proxied site cookies" },
      { id: "cache", label: "Proxied HTTP cache", hint: "cached responses and revalidators" },
      { id: "storage", label: "Session storage + caches", hint: "service worker caches" },
      { id: "token", label: "Rotate session token", hint: "invalidates the current proxy session" },
    ];
    const checked = new Set(options.map((option) => option.id));
    for (const option of options) {
      const input = h("input", {
        type: "checkbox",
        checked: true,
        on: {
          change: (event: Event) => {
            if ((event.target as HTMLInputElement).checked) checked.add(option.id);
            else checked.delete(option.id);
          },
        },
      }) as HTMLInputElement;
      result.appendChild(
        h(
          "li",
          null,
          h(
            "label",
            { class: "clear-list__row" },
            input,
            h("span", null, option.label),
            h("em", null, option.hint)
          )
        )
      );
    }

    const close = openDialog({
      title: "Clear browsing data",
      description:
        "This removes data held by the proxy in this browser. It cannot clear your network provider's or the destination site's records.",
      content: h("div", null, note, result),
      actions: [
        button({
          label: "Cancel",
          variant: "ghost",
          onClick: () => close(),
        }),
        button({
          label: "Clear now",
          variant: "danger",
          icon: "trash",
          onClick: async () => {
            close();
            const cleared: string[] = [];
            if (checked.size > 0) {
              const outcome = await env.engine.clearBrowsingData();
              cleared.push(...outcome.cleared);
              updateShield();
            }
            currentUrl = null;
            iframe.hidden = true;
            showEmptyOverlay();
            setText(statusText, "Session cleared");
            env.toast(
              cleared.length > 0 ? `Cleared ${cleared.join(", ")}` : "Nothing to clear",
              "success"
            );
          },
        }),
      ],
    });
  }

  function openDirect(): void {
    if (!currentUrl) {
      env.toast("Nothing loaded to open.", "info");
      return;
    }
    const url = currentUrl;
    openDialog({
      title: "Open without the proxy?",
      description: "This leaves ScramOff and loads the address directly in a new tab.",
      content: h(
        "p",
        { class: "dialog__note" },
        "Opening directly exposes your IP address and browser fingerprint to the site, and removes every protection described on the Privacy page. This is useful when a site refuses proxy traffic."
      ),
      actions: [
        button({
          label: "Copy address instead",
          variant: "ghost",
          onClick: async () => {
            try {
              await navigator.clipboard.writeText(url);
              env.toast("Address copied", "success");
            } catch {
              env.toast("Could not copy address", "error");
            }
          },
        }),
        button({
          label: "Open directly",
          variant: "danger",
          icon: "external",
          onClick: () => {
            window.open(url, "_blank", "noopener,noreferrer");
          },
        }),
      ],
    });
  }

  function labelFor(url: string): string {
    try {
      return new URL(url).hostname.replace(/^www\./, "");
    } catch {
      return url;
    }
  }

  /* ------------------------------------------------------------ page wiring */

  function syncAddressFromEngine(): void {
    const url = env.engine.currentUrl;
    if (url && document.activeElement !== address.input) address.setValue(url);
  }

  return {
    element,
    onShow() {
      updateShield();
      unsubscribeStats = env.stats.subscribe(() => updateShield());
      if (!started) {
        if (!env.engine.currentUrl) showEmptyOverlay();
        bootEngine();
      } else {
        syncAddressFromEngine();
        if (pendingUrl) {
          const url = pendingUrl;
          pendingUrl = null;
          navigateTo(url);
        }
      }
      const target = env.consumePendingUrl?.();
      if (target) navigateTo(target);
    },
    onHide() {
      unsubscribeStats();
    },
    destroy() {
      unsubscribeStats();
    },
  };
}
