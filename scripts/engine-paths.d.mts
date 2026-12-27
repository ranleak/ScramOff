export interface EnginePaths {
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
  /** Bare-server v3 mount path. */
  barePath: string;
  /** JSON API prefix (ends with "/"). */
  apiPrefix: string;
  /** Session token header name. */
  sessionHeader: string;
  /** CSRF token header name. */
  csrfHeader: string;
  /** Session cookie name. */
  cookieName: string;
}

export function resolveEnginePaths(env?: {
  ENGINE_BASE?: string;
  FRAME_PREFIX?: string;
  BARE_PATH?: string;
  API_PREFIX?: string;
  SERVICE_WORKER?: string;
  VIRTUAL_WASM?: string;
  SESSION_HEADER?: string;
  CSRF_HEADER?: string;
  SESSION_COOKIE_NAME?: string;
  STEALTH_MODE?: string;
  STEALTH_SECRET?: string;
}): EnginePaths;
