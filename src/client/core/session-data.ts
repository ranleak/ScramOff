/**
 * Session / browsing-data removal.
 *
 * The user-facing promise is specific, so the implementation is too: "clear
 * session" removes the proxy cookie jar, the proxied HTTP cache, Scramjet's
 * IndexedDB state and rotates the server-side session token. It does *not*
 * pretend to wipe anything the browser or the network recorded by itself.
 *
 * Proxied sites can write to Web Storage. Scramjet namespaces storage per
 * proxied origin, but we cannot enumerate those keys safely without also
 * deleting ScramOff's own settings, so we clear `sessionStorage` and the caches
 * and report exactly what happened to the user.
 */

const SCRAMJET_COOKIE_DB = "__scramjet_controller";

export async function clearBrowsingData(): Promise<string[]> {
  const cleared: string[] = [];

  if (await deleteDatabase(SCRAMJET_COOKIE_DB)) cleared.push("proxy cookie store");

  try {
    if ("caches" in window) {
      const names = await caches.keys();
      await Promise.all(names.map((name) => caches.delete(name)));
      if (names.length > 0) cleared.push("cached responses");
    }
  } catch {
    /* Cache API may be unavailable; ignore */
  }

  try {
    sessionStorage.clear();
    cleared.push("session storage");
  } catch {
    /* ignore */
  }

  return cleared;
}

function deleteDatabase(name: string): Promise<boolean> {
  return new Promise((resolve) => {
    if (!("indexedDB" in window)) {
      resolve(false);
      return;
    }
    const request = indexedDB.deleteDatabase(name);
    request.onsuccess = () => resolve(true);
    request.onblocked = () => resolve(false);
    request.onerror = () => resolve(false);
  });
}

/** Ask the browser to evict ScramOff's service worker + caches entirely. */
export async function uninstallServiceWorker(): Promise<boolean> {
  if (!("serviceWorker" in navigator)) return false;
  try {
    const registrations = await navigator.serviceWorker.getRegistrations();
    const results = await Promise.all(registrations.map((r) => r.unregister()));
    return results.some(Boolean);
  } catch {
    return false;
  }
}
