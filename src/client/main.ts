/**
 * Application entrypoint: builds the shared services, the persistent chrome and
 * the router, then hands control to the pages.
 */

import "./styles/index.css";

import { ApiClient } from "./lib/api";
import { createSettingsStore } from "./lib/settings";
import { h, setText, signal } from "./lib/dom";
import { APP_VERSION, createStatsSignals, type AppEnv } from "./app";
import { BrowserEngine, type EngineStatus } from "./core/engine";
import { Router, type RouteDefinition } from "./router";
import { icon, logoMark } from "./ui/icons";
import { createToastHost, pill, setPillLabel } from "./ui/components";
import { createHomePage } from "./ui/pages/home";
import { createBrowsePage } from "./ui/pages/browse";
import { createSettingsPage } from "./ui/pages/settings";
import { createAboutPage } from "./ui/pages/about";
import { createPrivacyPage } from "./ui/pages/privacy";

const ticker = signal(0);

function boot(): void {
  const root = document.getElementById("app");
  if (!root) throw new Error("Application root missing");

  const api = new ApiClient();
  const settings = createSettingsStore();
  const counters = createStatsSignals();
  const toasts = createToastHost();

  const engine = new BrowserEngine({
    api,
    settings,
    hooks: {
      onPrivacyEvent: (event) => counters.record(event),
    },
  });

  let pendingUrl: string | null = null;

  const env: AppEnv = {
    api,
    settings,
    engine,
    config: null,
    health: null,
    toast: (message, kind) => toasts.push(message, kind),
    navigate: (path, options) => router.navigate(path, options),
    stats: counters.stats,
    requestLog: counters.requestLog,
    browseTo: (url) => {
      pendingUrl = url;
      router.navigate("/browse");
    },
    consumePendingUrl: () => {
      const next = pendingUrl;
      pendingUrl = null;
      return next;
    },
  };

  /* --------------------------------------------------------------- chrome */

  const statusChip = h(
    "span",
    { class: "status-chip", title: "Proxy engine status" },
    h("span", { class: "dot dot--idle" }),
    h("span", { class: "status-chip__label" }, "Engine idle")
  );

  const shieldPill = pill({
    label: "Shield on",
    tone: "accent",
    iconName: "shield",
    title: "Requests refused this session — click for settings",
  });
  const shieldButton = h(
    "button",
    { class: "pill-button", type: "button", on: { click: () => env.navigate("/settings") } },
    shieldPill
  );

  const navLinks = [
    { href: "/", label: "Home" },
    { href: "/browse", label: "Browser" },
    { href: "/settings", label: "Settings" },
    { href: "/about", label: "About" },
    { href: "/privacy", label: "Privacy" },
  ];
  const navElements = navLinks.map((link) =>
    h("a", { class: "topnav__link", href: link.href, dataset: { path: link.href } }, link.label)
  );

  const topbar = h(
    "header",
    { class: "topbar" },
    h(
      "a",
      { class: "brand", href: "/", "aria-label": "ScramOff home" },
      logoMark(26),
      h("span", { class: "brand__name" }, "Scram", h("em", null, "Off")),
      h("span", { class: "brand__tag" }, `v${APP_VERSION}`)
    ),
    h("nav", { class: "topnav", "aria-label": "Primary" }, ...navElements),
    h(
      "div",
      { class: "topbar__actions" },
      statusChip,
      shieldButton,
      h(
        "button",
        {
          class: "icon-btn",
          type: "button",
          title: "Settings",
          "aria-label": "Settings",
          on: { click: () => env.navigate("/settings") },
        },
        icon("sliders", 18)
      ),
      h(
        "a",
        {
          class: "icon-btn",
          href: "https://github.com/ranleak/ScramOff",
          target: "_blank",
          rel: "noreferrer noopener",
          title: "Source code",
          "aria-label": "Source code",
        },
        icon("github", 18)
      )
    )
  );

  const view = h("main", { class: "stage", id: "view" });
  root.append(h("div", { class: "app" }, topbar, view), toasts.element);

  /* --------------------------------------------------------------- router */

  const routes: RouteDefinition[] = [
    { path: "/", title: "ScramOff · private web proxy", factory: createHomePage },
    { path: "/browse", title: "Browser · ScramOff", factory: createBrowsePage },
    { path: "/settings", title: "Settings · ScramOff", factory: createSettingsPage },
    { path: "/about", title: "About · ScramOff", factory: createAboutPage },
    { path: "/privacy", title: "Privacy · ScramOff", factory: createPrivacyPage },
  ];

  const router = new Router(view, env, routes, (route) => {
    for (const element of navElements) {
      element.classList.toggle("is-active", element.dataset.path === route.path);
    }
    document.body.dataset.route = route.path.replace("/", "") || "home";
  });

  /* ------------------------------------------------------------- signals */

  engine.addHooks({
    onStatus: (status: EngineStatus) => {
      const dot = statusChip.querySelector(".dot");
      if (dot) {
        dot.className = "dot";
        dot.classList.add(
          status.phase === "ready"
            ? "dot--on"
            : status.phase === "error"
              ? "dot--off"
              : status.phase === "starting"
                ? "dot--live"
                : "dot--idle"
        );
      }
      setText(statusChip.querySelector(".status-chip__label"), status.message);
      statusChip.title = status.detail ? `${status.message} — ${status.detail}` : status.message;
    },
    onBlockedChanges: () => ticker.set(ticker.get() + 1),
  });

  counters.stats.subscribe((stats) => {
    const settingsValue = settings.get();
    if (!settingsValue.blockTrackers) {
      setPillLabel(shieldPill, "Shield off");
      shieldPill.classList.remove("pill--accent", "pill--warn");
      shieldPill.classList.add("pill--neutral");
      return;
    }
    setPillLabel(shieldPill, stats.blocked > 0 ? `${stats.blocked} blocked` : "Shield on");
    shieldPill.classList.toggle("pill--warn", stats.blocked > 0);
  });

  settings.subscribe(() => ticker.set(ticker.get() + 1));

  router.start();

  /* ------------------------------------------------------------ bootstrap */

  void api
    .config()
    .then((config) => {
      env.config = config;
      if (config.privacy.blocklist.length > 0) {
        countsBlocklist(config.privacy.blocklist.length);
      }
    })
    .catch(() => {
      /* the app degrades gracefully: the engine will report the failure */
    });

  void api
    .health()
    .then((health) => {
      env.health = health;
      if (!health.integrity.ok) {
        toasts.push("Asset integrity check failed on this deployment.", "error");
      }
    })
    .catch(() => {});

  const params = new URLSearchParams(location.search);
  const goto = params.get("goto");
  if (goto) {
    history.replaceState({}, "", "/");
    env.browseTo(goto);
  }

  document.addEventListener("keydown", (event) => {
    const target = event.target as HTMLElement | null;
    const typing =
      target?.tagName === "INPUT" ||
      target?.tagName === "TEXTAREA" ||
      target?.tagName === "SELECT" ||
      target?.isContentEditable;
    if ((event.key === "l" && (event.metaKey || event.ctrlKey)) || (event.key === "/" && !typing)) {
      if (location.pathname !== "/browse") env.navigate("/browse");
      setTimeout(
        () => document.querySelector<HTMLInputElement>(".toolbar .address-input")?.focus(),
        60
      );
      event.preventDefault();
    }
  });
}

function countsBlocklist(size: number): void {
  document.documentElement.dataset.blocklistSize = String(size);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot, { once: true });
} else {
  boot();
}
