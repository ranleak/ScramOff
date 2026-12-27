/// <reference types="vite/client" />

/**
 * Globals installed by the engine bundles that the server injects into the
 * shell (see `src/server/shell.ts`), plus the build-time constants injected by
 * Vite / esbuild `define`.
 *
 * The engine *types* are imported from the exact package versions we ship, so
 * the integration is type-checked against the real controller API.
 */
import type * as ScramjetController from "@mercuryworkshop/scramjet-controller";
import type * as Scramjet from "@mercuryworkshop/scramjet";

declare global {
  /** Application version from package.json. */
  const __APP_VERSION__: string;
  /** ISO timestamp of the build. */
  const __BUILD_TIME__: string;
  /** True for development builds. */
  const __DEV__: boolean;

  /** Engine asset locations and neutral identifiers, resolved at build time. */
  const __ENGINE_PATHS__: {
    /** True when the experimental low-observability profile is active. */
    stealth: boolean;
    engineBase: string;
    controllerBase: string;
    framePrefix: string;
    scramjetJs: string;
    scramjetWasm: string;
    controllerApi: string;
    controllerInject: string;
    controllerSw: string;
    virtualWasm: string;
    directories: { scramjet: string; controller: string };
    serviceWorker: string;
    barePath: string;
    apiPrefix: string;
    sessionHeader: string;
    csrfHeader: string;
    cookieName: string;
  };

  // eslint-disable-next-line no-var
  var $scramjetController: typeof ScramjetController;
  // eslint-disable-next-line no-var
  var $scramjet: typeof Scramjet;
}

export {};
