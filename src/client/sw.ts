/// <reference lib="webworker" />
/**
 * ScramOff service worker.
 *
 * Responsibilities are intentionally minimal: Scramjet's reference controller
 * ships its own service-worker half (`controller.sw.js`) which owns the routing
 * table, the per-tab RPC channel and cookie synchronisation. We only install
 * it, keep the worker lifecycle predictable, and forward matching requests.
 *
 * This file is built as a *classic* worker on purpose: `importScripts` is not
 * available in module workers, and the controller's SW half is a classic
 * script.
 */

importScripts(__ENGINE_PATHS__.controllerSw);

interface ControllerGlobal {
  shouldRoute(event: FetchEvent): boolean;
  route(event: FetchEvent): Promise<Response>;
}

const scope = self as unknown as ServiceWorkerGlobalScope;
const controller = (self as unknown as { $scramjetController?: ControllerGlobal })
  .$scramjetController;

scope.addEventListener("install", () => {
  void scope.skipWaiting();
});

scope.addEventListener("activate", (event: ExtendableEvent) => {
  event.waitUntil(scope.clients.claim());
});

scope.addEventListener("fetch", (event: FetchEvent) => {
  if (!controller) return;
  if (!controller.shouldRoute(event)) return;
  event.respondWith(controller.route(event));
});

scope.addEventListener("message", (event: ExtendableMessageEvent) => {
  const type = (event.data as { type?: string } | null)?.type;
  if (type === "scramoff:claim") {
    event.waitUntil(scope.clients.claim());
  } else if (type === "scramoff:ping") {
    const port = event.ports?.[0];
    port?.postMessage({ type: "scramoff:pong", at: Date.now() });
  }
});
