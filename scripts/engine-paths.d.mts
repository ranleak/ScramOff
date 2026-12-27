export interface EnginePaths {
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
}

export function resolveEnginePaths(env?: {
  ENGINE_BASE?: string;
  FRAME_PREFIX?: string;
}): EnginePaths;
