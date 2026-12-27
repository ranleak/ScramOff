/**
 * Engine bootstrap.
 *
 * Wires the four moving parts together, in this order:
 *
 *   service worker → transport → Scramjet controller → frame (tab)
 *
 * The service worker must be active before the controller is constructed: the
 * controller talks to it over a MessagePort and routes proxied requests through
 * it. Failures at any step are reported with an actionable message instead of a
 * blank screen.
 */

import type { Controller, Frame } from "@mercuryworkshop/scramjet-controller";
import type { HttpCachePlugin } from "@mercuryworkshop/scramjet-utils";
import { ApiClient } from "../lib/api";
import type { SettingsStore } from "../lib/settings";
import { Blocklist } from "../../shared/privacy/blocklist";
import { inspectProxyUrl } from "../../shared/url";
import { createTransport } from "./transport";
import { createFramePlugins, type FramePlugins, type PrivacyEvent } from "./privacy-engine";
import { clearBrowsingData } from "./session-data";

export type EnginePhase = "idle" | "starting" | "ready" | "error";

export interface EngineStatus {
  phase: EnginePhase;
  message: string;
  detail?: string;
}

export interface EngineHooks {
  onStatus?: (status: EngineStatus) => void;
  onNavigate?: (url: string) => void;
  onLoadingChange?: (loading: boolean) => void;
  onLoadError?: (error: { message: string; url: string }) => void;
  onPrivacyEvent?: (event: PrivacyEvent) => void;
  onBlockedChanges?: () => void;
}

export class NavigationError extends Error {
  constructor(
    message: string,
    readonly reason: string
  ) {
    super(message);
    this.name = "NavigationError";
  }
}

const SW_READY_TIMEOUT_MS = 15_000;

export class BrowserEngine {
  readonly api: ApiClient;
  private readonly settings: SettingsStore;
  private readonly hookSets = new Set<EngineHooks>();
  private status_: EngineStatus = { phase: "idle", message: "Not started" };
  private readonly blocklist: Blocklist;

  controller: Controller | null = null;
  frame: Frame | null = null;
  plugins: FramePlugins | null = null;
  iframe: HTMLIFrameElement | null = null;

  currentUrl: string | null = null;
  lastLoadStartedAt = 0;
  lastLoadDurationMs: number | null = null;

  constructor(options: {
    api: ApiClient;
    settings: SettingsStore;
    hooks?: EngineHooks;
    extraBlocklist?: readonly string[];
  }) {
    this.api = options.api;
    this.settings = options.settings;
    if (options.hooks) this.hookSets.add(options.hooks);
    this.blocklist = new Blocklist();
    if (options.extraBlocklist && options.extraBlocklist.length > 0) {
      this.blocklist.extend(options.extraBlocklist);
    }
  }

  get blocklistSize(): number {
    return this.blocklist.size;
  }

  get privacyTotals(): { blocked: number; rewritten: number; tracked: number } {
    return this.plugins?.privacy.totals() ?? { blocked: 0, rewritten: 0, tracked: 0 };
  }

  recentPrivacyEvents(limit = 40): PrivacyEvent[] {
    return this.plugins?.privacy.recent(limit) ?? [];
  }

  /** Current bootstrap state (also broadcast to hooks). */
  get status(): EngineStatus {
    return this.status_;
  }

  /** Register a set of UI hooks; returns an unsubscribe function. */
  addHooks(hooks: EngineHooks): () => void {
    this.hookSets.add(hooks);
    hooks.onStatus?.(this.status_);
    return () => this.hookSets.delete(hooks);
  }

  private emit<K extends keyof EngineHooks>(
    name: K,
    ...args: Parameters<NonNullable<EngineHooks[K]>>
  ): void {
    for (const hooks of [...this.hookSets]) {
      const handler = hooks[name] as ((...a: typeof args) => void) | undefined;
      try {
        handler?.(...args);
      } catch {
        /* a broken UI hook must never break the engine */
      }
    }
  }

  private setPhase(phase: EnginePhase, message: string, detail?: string): void {
    this.status_ = { phase, message, ...(detail ? { detail } : {}) };
    this.emit("onStatus", this.status_);
  }

  /** Start the engine. Safe to call once; subsequent calls are no-ops. */
  async start(iframe: HTMLIFrameElement): Promise<void> {
    const support = detectSupport();
    if (!support.ok) {
      this.setPhase("error", "This browser cannot run the proxy engine.", support.reason);
      throw new NavigationError(support.reason ?? "Unsupported browser", "unsupported");
    }

    this.iframe = iframe;
    this.setPhase("starting", "Starting the proxy engine…");

    try {
      const registration = await registerServiceWorker((message) =>
        this.setPhase("starting", message)
      );

      this.setPhase("starting", "Creating a proxy session…");
      await this.api.createSession();

      const config = await this.api.config();
      if (config.privacy.blocklist.length > 0) {
        this.blocklist.extend(config.privacy.blocklist);
      }

      const transport = createTransport({
        bareUrl: config.transport.bareUrl,
        token: () => this.api.session?.token ?? null,
      });

      const activeWorker = navigator.serviceWorker.controller ?? registration.active;
      if (!activeWorker) {
        throw new NavigationError(
          "The service worker did not take control of this page.",
          "service-worker"
        );
      }

      const ControllerClass = $scramjetController.Controller;
      this.controller = new ControllerClass({
        serviceworker: activeWorker,
        transport,
        config: {
          prefix: __ENGINE_PATHS__.framePrefix,
          scramjetPath: __ENGINE_PATHS__.scramjetJs,
          injectPath: __ENGINE_PATHS__.controllerInject,
          wasmPath: __ENGINE_PATHS__.scramjetWasm,
          virtualWasmPath: __ENGINE_PATHS__.virtualWasm,
        },
        // The controller masks these files from performance entries and error
        // stacks. Keep the renamed injection and virtual-WASM files masked too;
        // its deepmerge retains the upstream entries for default builds.
        scramjetConfig: {
          maskedfiles: [
            __ENGINE_PATHS__.controllerInject.split("/").pop() ?? __ENGINE_PATHS__.controllerInject,
            __ENGINE_PATHS__.virtualWasm,
          ],
        },
      });

      await this.controller.wait();

      this.attachFrame(iframe);
      this.setPhase("ready", "Proxy engine ready");
    } catch (error) {
      const message = error instanceof Error ? error.message : "The proxy engine failed to start.";
      this.setPhase("error", "The proxy engine failed to start.", message);
      throw error;
    }
  }

  private attachFrame(iframe: HTMLIFrameElement): void {
    if (!this.controller) throw new Error("controller not initialised");

    iframe.addEventListener("load", () => {
      if (this.lastLoadStartedAt > 0) {
        this.lastLoadDurationMs = Math.round(performance.now() - this.lastLoadStartedAt);
      }
      this.emit("onLoadingChange", false);
    });

    const plugins = createFramePlugins({
      settings: () => this.settings.get(),
      blocklist: this.blocklist,
      onEvent: (event) => {
        this.emit("onPrivacyEvent", event);
        this.emit("onBlockedChanges");
      },
      onUrlChange: (url) => {
        this.currentUrl = url;
        this.emit("onNavigate", url);
      },
      onEscapedLink: (url) => `/?goto=${encodeURIComponent(url.href)}`,
      onRequestError: ({ url, message }) => {
        this.emit("onLoadError", { message: friendlyRequestError(message), url });
      },
    });
    this.plugins = plugins;

    this.frame = this.controller.createFrame(iframe, { plugins: plugins.plugins });
  }

  /** Navigate the active frame. Returns the URL that was requested. */
  navigate(input: string): string {
    const problem = inspectProxyUrl(input);
    if (problem) throw new NavigationError(problem.message, problem.reason);
    if (!this.frame) throw new NavigationError("The proxy engine is not ready yet.", "not-ready");

    this.lastLoadStartedAt = performance.now();
    this.lastLoadDurationMs = null;
    this.emit("onLoadingChange", true);
    this.currentUrl = input;
    this.frame.go(input);
    return input;
  }

  back(): void {
    this.frame?.back();
    this.emit("onLoadingChange", true);
    this.lastLoadStartedAt = performance.now();
  }

  forward(): void {
    this.frame?.forward();
    this.emit("onLoadingChange", true);
    this.lastLoadStartedAt = performance.now();
  }

  reload(): void {
    this.frame?.reload();
    this.emit("onLoadingChange", true);
    this.lastLoadStartedAt = performance.now();
  }

  /** Recreate the frame; used when a setting requires a fresh request pipeline. */
  recreateFrame(): void {
    if (!this.controller || !this.iframe) return;
    const container = this.iframe.parentElement;
    if (!container) return;
    const previousUrl = this.currentUrl;
    const fresh = document.createElement("iframe");
    fresh.className = this.iframe.className;
    fresh.setAttribute("title", this.iframe.getAttribute("title") ?? "Proxied site");
    container.replaceChild(fresh, this.iframe);
    this.iframe = fresh;
    this.attachFrame(fresh);
    if (previousUrl) {
      try {
        this.navigate(previousUrl);
      } catch {
        /* ignore */
      }
    }
  }

  get cachePlugin(): HttpCachePlugin | null {
    return this.plugins?.cache ?? null;
  }

  async clearBrowsingData(): Promise<{ cleared: string[] }> {
    const cleared: string[] = [];
    if (this.controller) {
      this.controller.cookieJar.clear();
      await this.controller.persistCookies();
      cleared.push("proxy cookies");
    }
    if (this.plugins?.cache) {
      if (await this.plugins.cache.bust()) cleared.push("http cache");
    }
    const extra = await clearBrowsingData();
    cleared.push(...extra);
    try {
      await this.api.rotateSession();
      cleared.push("session token");
    } catch {
      /* rotation is best effort; the user may be offline */
    }
    this.currentUrl = null;
    return { cleared };
  }
}

export interface SupportCheck {
  ok: boolean;
  reason?: string;
}

export function detectSupport(): SupportCheck {
  if (typeof window === "undefined") return { ok: false, reason: "No browser environment." };
  if (!window.isSecureContext) {
    return {
      ok: false,
      reason:
        "Proxying requires a secure context. Serve ScramOff over HTTPS or use http://localhost.",
    };
  }
  if (!("serviceWorker" in navigator)) {
    return { ok: false, reason: "This browser does not support service workers." };
  }
  if (typeof WebAssembly !== "object") {
    return { ok: false, reason: "This browser does not support WebAssembly." };
  }
  if (typeof MessageChannel !== "function") {
    return { ok: false, reason: "This browser does not support MessageChannel." };
  }
  return { ok: true };
}

export async function registerServiceWorker(
  onProgress?: (message: string) => void
): Promise<ServiceWorkerRegistration> {
  const expectedUrl = new URL(__ENGINE_PATHS__.serviceWorker, location.href).href;
  const rootScope = new URL("/", location.href).href;
  const existing = await navigator.serviceWorker.getRegistration();
  if (
    existing &&
    existing.scope === rootScope &&
    navigator.serviceWorker.controller?.scriptURL === expectedUrl &&
    existing.active?.scriptURL === expectedUrl
  ) {
    return existing;
  }

  // A previous build may have registered a different worker (notably when
  // rotating STEALTH_SECRET). Browsers reject register() for a scope whose
  // active worker has a different script URL, so unregister that stale scope
  // before installing the new fingerprint.
  if (existing?.scope === rootScope && existing.active?.scriptURL !== expectedUrl) {
    await existing.unregister();
  }

  onProgress?.("Installing the service worker…");
  const registration = await navigator.serviceWorker.register(__ENGINE_PATHS__.serviceWorker, {
    scope: "/",
    updateViaCache: "none",
  });

  const activation = await waitForActivation(registration, onProgress);
  onProgress?.("Waiting for the service worker to take control…");
  await waitForController(registration, expectedUrl);
  return activation;
}

function waitForActivation(
  registration: ServiceWorkerRegistration,
  onProgress?: (message: string) => void
): Promise<ServiceWorkerRegistration> {
  return new Promise((resolve, reject) => {
    const worker = registration.installing ?? registration.waiting ?? registration.active;
    if (!worker || worker.state === "activated") {
      resolve(registration);
      return;
    }
    const timer = setTimeout(() => {
      reject(new Error("The service worker did not activate in time."));
    }, SW_READY_TIMEOUT_MS);

    const onStateChange = () => {
      if (worker.state === "activated") {
        clearTimeout(timer);
        worker.removeEventListener("statechange", onStateChange);
        resolve(registration);
      } else if (worker.state === "redundant") {
        clearTimeout(timer);
        reject(new Error("The service worker became redundant during installation."));
      } else {
        onProgress?.(
          worker.state === "installing"
            ? "Installing the service worker…"
            : "Activating the service worker…"
        );
      }
    };
    worker.addEventListener("statechange", onStateChange);
    onStateChange();
  });
}

function waitForController(
  registration: ServiceWorkerRegistration,
  expectedUrl: string
): Promise<void> {
  if (navigator.serviceWorker.controller?.scriptURL === expectedUrl) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      navigator.serviceWorker.removeEventListener("controllerchange", onChange);
      reject(
        new Error(
          "The service worker installed but did not take control. Reload the page to retry."
        )
      );
    }, SW_READY_TIMEOUT_MS);
    const onChange = () => {
      if (navigator.serviceWorker.controller?.scriptURL !== expectedUrl) return;
      clearTimeout(timer);
      navigator.serviceWorker.removeEventListener("controllerchange", onChange);
      resolve();
    };
    navigator.serviceWorker.addEventListener("controllerchange", onChange);
    // Nudge an already-waiting worker into control.
    void registration.active?.postMessage({ type: "scramoff:claim" });
  });
}

export function friendlyRequestError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("session") || lower.includes("401")) {
    return "The proxy session expired. Reload the page to start a new session.";
  }
  if (lower.includes("429") || lower.includes("rate")) {
    return "The proxy is temporarily rate limiting this network. Wait a moment and retry.";
  }
  if (lower.includes("blocked by policy") || lower.includes("403")) {
    return "The destination was refused by this deployment's policy.";
  }
  if (lower.includes("certificate") || lower.includes("tls")) {
    return "The destination presented an invalid TLS certificate.";
  }
  if (lower.includes("timeout") || lower.includes("timed out")) {
    return "The destination did not respond in time.";
  }
  if (lower.includes("enotfound") || lower.includes("dns")) {
    return "The destination host could not be resolved.";
  }
  return message;
}
