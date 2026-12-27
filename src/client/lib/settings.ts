/**
 * Settings persistence.
 *
 * Only user preferences are stored, in `localStorage`, under a versioned key.
 * Browsing history, visited hosts and proxied URLs are never written to disk by
 * the application itself (see docs/PRIVACY.md). Values read back from storage
 * are treated as untrusted input and validated field by field.
 */

import {
  DEFAULT_SETTINGS,
  SEARCH_ENGINES,
  type AppSettings,
  type PrivacySettings,
  type ReferrerMode,
  type SearchEngineId,
} from "../../shared/types";
import { parseAddressInput } from "../../shared/url";

export const SETTINGS_KEY = "scramoff.settings.v1";

const REFERRER_MODES: ReferrerMode[] = ["strict", "origin", "none"];

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

export function normaliseHomeUrl(value: unknown): string {
  if (typeof value !== "string") return DEFAULT_SETTINGS.homeUrl;
  const parsed = parseAddressInput(value);
  if (parsed.kind === "url") return parsed.url;
  return DEFAULT_SETTINGS.homeUrl;
}

export function normaliseSettings(raw: unknown): AppSettings {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_SETTINGS };
  const input = raw as Record<string, unknown>;
  const privacy: PrivacySettings = {
    blockTrackers: bool(input.blockTrackers, DEFAULT_SETTINGS.blockTrackers),
    blockThirdPartyCookies: bool(
      input.blockThirdPartyCookies,
      DEFAULT_SETTINGS.blockThirdPartyCookies
    ),
    referrerPolicy: oneOf(input.referrerPolicy, REFERRER_MODES, DEFAULT_SETTINGS.referrerPolicy),
    stripTrackingParams: bool(input.stripTrackingParams, DEFAULT_SETTINGS.stripTrackingParams),
    upgradeInsecure: bool(input.upgradeInsecure, DEFAULT_SETTINGS.upgradeInsecure),
    sendDoNotTrack: bool(input.sendDoNotTrack, DEFAULT_SETTINGS.sendDoNotTrack),
    blockWebRTC: bool(input.blockWebRTC, DEFAULT_SETTINGS.blockWebRTC),
    cacheEnabled: bool(input.cacheEnabled, DEFAULT_SETTINGS.cacheEnabled),
  };
  const engineIds = SEARCH_ENGINES.map((engine) => engine.id);
  return {
    ...privacy,
    homeUrl: normaliseHomeUrl(input.homeUrl),
    searchEngine: oneOf(
      input.searchEngine,
      [...engineIds, "none"],
      DEFAULT_SETTINGS.searchEngine
    ) as SearchEngineId,
    showRequestLog: bool(input.showRequestLog, DEFAULT_SETTINGS.showRequestLog),
  };
}

export interface SettingsStore {
  get(): AppSettings;
  set(patch: Partial<AppSettings>): AppSettings;
  reset(): AppSettings;
  subscribe(listener: (settings: AppSettings) => void): () => void;
}

export function createSettingsStore(storage: Storage = localStorage): SettingsStore {
  let current = load(storage);
  const listeners = new Set<(settings: AppSettings) => void>();

  const persist = (): void => {
    try {
      storage.setItem(SETTINGS_KEY, JSON.stringify(current));
    } catch {
      // Storage may be unavailable (private mode, quota). The UI keeps working
      // with in-memory settings for the session.
    }
  };

  return {
    get: () => current,
    set(patch) {
      current = normaliseSettings({ ...current, ...patch });
      persist();
      for (const listener of listeners) listener(current);
      return current;
    },
    reset() {
      current = { ...DEFAULT_SETTINGS };
      persist();
      for (const listener of listeners) listener(current);
      return current;
    },
    subscribe(listener) {
      listeners.add(listener);
      listener(current);
      return () => listeners.delete(listener);
    },
  };
}

function load(storage: Storage): AppSettings {
  try {
    const raw = storage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return normaliseSettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function clearStoredSettings(storage: Storage = localStorage): void {
  try {
    storage.removeItem(SETTINGS_KEY);
  } catch {
    /* ignore */
  }
}
