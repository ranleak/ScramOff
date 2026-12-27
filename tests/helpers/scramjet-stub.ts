/**
 * Stub of the Scramjet globals.
 *
 * The real engine bundles are IIFE artifacts that expect to run inside a
 * proxied document and read `globalThis.$scramjet*` at import time. Tests that
 * only exercise our own wiring install these stubs first, so importing
 * `src/client/core/*` does not explode before a single assertion runs.
 */

type Registered = { callback: (context: any, props: any) => unknown };

export interface FakeHook {
  key: string;
  tap: { callbacks: Record<string, Registered[]> };
}

export function fakeHook(key: string): FakeHook {
  return { key, tap: { callbacks: {} } };
}

export function callbacksOf(node: FakeHook): Registered[] {
  return node.tap.callbacks[node.key] ?? [];
}

/** Minimal stand-in for `Plugin`, the base class plugins inherit from. */
export class FakePlugin {
  readonly name: string;
  constructor(name: string) {
    this.name = name;
  }
  tap(node: FakeHook, callback: Registered["callback"]): void {
    const list = (node.tap.callbacks[node.key] ??= []);
    list.push({ callback });
  }
}

export function installScramjetStub(): void {
  (globalThis as any).$scramjet = {
    versionInfo: { version: "2.1.0", build: "test", date: "2026-01-01" },
    Plugin: FakePlugin,
    Tap: { create: () => fakeHook("x"), dispatch: async () => null },
    ScramjetHeaders: class {},
    CookieJar: class {},
    ScramjetClient: class {},
    ScramjetFetchHandler: class {},
    ScramjetFetchTrackedClient: class {},
    defaultConfig: {},
    defaultConfigDev: {},
    createLocationProxy: () => ({}),
    getRewriter: () => undefined,
    getScriptBlockTypeString: () => "",
    htmlRules: [],
    rewriteUrl: (value: unknown) => value,
    setWasm: () => {},
    unrewriteUrl: (value: unknown) => value,
  };

  (globalThis as any).$scramjetController = {
    versionInfo: { version: "0.1.0", build: "test", date: "2026-01-01" },
    ManagedPlugin: FakePlugin,
    Plugin: FakePlugin,
    Controller: class {},
    Frame: class {},
    config: {
      prefix: "/~/sj/",
      scramjetPath: "/scramjet/scramjet.js",
      injectPath: "/controller/controller.inject.js",
      wasmPath: "/scramjet/scramjet.wasm",
      virtualWasmPath: "scramjet.wasm.js",
      codec: { encode: (value: string) => value, decode: (value: string) => value },
    },
  };
}
