/**
 * Application container: shared services, routing, and the persistent shell.
 */

import type { PublicConfig } from "../shared/types";
import { ApiClient, type HealthInfo } from "./lib/api";
import type { SettingsStore } from "./lib/settings";
import { signal, type Signal } from "./lib/dom";
import type { BrowserEngine } from "./core/engine";
import type { PrivacyEvent } from "./core/privacy-engine";
import type { ToastKind } from "./ui/components";

export interface RequestLogEntry extends PrivacyEvent {
  id: number;
}

export interface AppEnv {
  api: ApiClient;
  settings: SettingsStore;
  engine: BrowserEngine;
  config: PublicConfig | null;
  health: HealthInfo | null;
  toast: (message: string, kind?: ToastKind) => void;
  navigate: (path: string, options?: { replace?: boolean }) => void;
  stats: Signal<{ blocked: number; rewritten: number; tracked: number }>;
  requestLog: Signal<RequestLogEntry[]>;
  /** Open the browsing view at a URL (used by every "go" affordance). */
  browseTo: (url: string) => void;
  /** One-shot URL handed to the browsing page when it becomes visible. */
  consumePendingUrl: () => string | null;
}

export const APP_VERSION = __APP_VERSION__;
export const BUILD_TIME = __BUILD_TIME__;
export const IS_DEV = __DEV__;

export function createStatsSignals(): {
  stats: Signal<{ blocked: number; rewritten: number; tracked: number }>;
  requestLog: Signal<RequestLogEntry[]>;
  record: (event: PrivacyEvent) => void;
  reset: () => void;
} {
  const stats = signal({ blocked: 0, rewritten: 0, tracked: 0 });
  const requestLog = signal<RequestLogEntry[]>([]);
  let counter = 0;

  return {
    stats,
    requestLog,
    record(event: PrivacyEvent) {
      const current = stats.get();
      stats.set({
        blocked: current.blocked + (event.kind === "blocked" ? 1 : 0),
        rewritten: current.rewritten + (event.kind === "rewritten" ? 1 : 0),
        tracked: current.tracked + 1,
      });
      const entry: RequestLogEntry = { ...event, id: ++counter };
      const next = [entry, ...requestLog.get()].slice(0, 120);
      requestLog.set(next);
    },
    reset() {
      stats.set({ blocked: 0, rewritten: 0, tracked: 0 });
      requestLog.set([]);
    },
  };
}
