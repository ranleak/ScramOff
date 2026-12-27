/**
 * Client-side router.
 *
 * Deep-linkable routes: `/`, `/browse`, `/settings`, `/about`, `/privacy`.
 * Notably, the *destination* of a proxied navigation is never written into the
 * address bar: the path stays `/browse`. That keeps visited sites out of browser
 * history, bookmark sync and screenshots of the UI. It is a deliberate privacy
 * trade-off, documented in docs/PRIVACY.md.
 */

import type { AppEnv } from "./app";
import { clear } from "./lib/dom";

export interface PageHandle {
  element: HTMLElement;
  /** Called every time the page becomes visible. */
  onShow?(): void;
  onHide?(): void;
  destroy?(): void;
}

export type PageFactory = (env: AppEnv) => PageHandle;

export interface RouteDefinition {
  path: string;
  title: string;
  factory: PageFactory;
  nav?: boolean;
}

export class Router {
  private readonly pages = new Map<string, PageHandle>();
  private readonly routes = new Map<string, RouteDefinition>();
  private current: string | null = null;
  private started = false;

  constructor(
    private readonly view: HTMLElement,
    private readonly env: AppEnv,
    routes: RouteDefinition[],
    private readonly onRoute?: (route: RouteDefinition) => void
  ) {
    for (const route of routes) this.routes.set(route.path, route);
  }

  start(): void {
    if (this.started) return;
    this.started = true;
    window.addEventListener("popstate", () => this.render(location.pathname, false));
    document.addEventListener("click", (event) => this.interceptLink(event));
    this.render(location.pathname, false);
  }

  navigate(path: string, options: { replace?: boolean } = {}): void {
    const target = normalisePath(path);
    if (target === location.pathname) {
      this.render(target, false);
      return;
    }
    if (options.replace) history.replaceState({}, "", target);
    else history.pushState({}, "", target);
    this.render(target, true);
  }

  private interceptLink(event: MouseEvent): void {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = (event.target as Element | null)?.closest?.("a");
    if (!anchor) return;
    const href = anchor.getAttribute("href");
    if (!href || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
    if (!href.startsWith("/") || href.startsWith("//")) return;
    const url = new URL(href, location.origin);
    if (url.origin !== location.origin) return;
    // API links are not SPA routes. Use the build-time prefix so custom and
    // low-observability deployments do not intercept their own API requests.
    if (url.pathname.startsWith(__ENGINE_PATHS__.apiPrefix)) return;
    event.preventDefault();
    this.navigate(url.pathname + url.search);
  }

  private render(path: string, focusView: boolean): void {
    const route = this.routes.get(normalisePath(path)) ?? this.routes.get("/");
    if (!route) return;

    for (const [key, page] of this.pages) {
      if (key !== route.path) {
        page.onHide?.();
        page.element.hidden = true;
      }
    }

    let page = this.pages.get(route.path);
    if (!page) {
      page = route.factory(this.env);
      this.pages.set(route.path, page);
      this.view.appendChild(page.element);
    }
    page.element.hidden = false;
    page.onShow?.();
    this.current = route.path;
    document.title = route.title;
    this.onRoute?.(route);

    if (focusView) {
      const heading = page.element.querySelector<HTMLElement>("h1");
      heading?.setAttribute("tabindex", "-1");
      heading?.focus({ preventScroll: true });
      window.scrollTo({ top: 0 });
    }
  }

  get currentPath(): string | null {
    return this.current;
  }

  destroy(): void {
    for (const page of this.pages.values()) page.destroy?.();
    this.pages.clear();
    clear(this.view);
  }
}

export function normalisePath(path: string): string {
  const withoutQuery = path.split("?")[0] ?? "/";
  if (withoutQuery.length > 1 && withoutQuery.endsWith("/")) {
    return withoutQuery.slice(0, -1);
  }
  return withoutQuery || "/";
}
