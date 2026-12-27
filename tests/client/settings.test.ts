// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import {
  SETTINGS_KEY,
  clearStoredSettings,
  createSettingsStore,
  normaliseHomeUrl,
  normaliseSettings,
} from "../../src/client/lib/settings";
import { DEFAULT_SETTINGS } from "../../src/shared/types";

beforeEach(() => {
  localStorage.clear();
});

describe("normaliseSettings", () => {
  it("falls back to defaults for garbage", () => {
    for (const input of [null, undefined, 42, "nope", [], {}]) {
      expect(normaliseSettings(input)).toEqual(DEFAULT_SETTINGS);
    }
  });

  it("keeps valid values and coerces booleans", () => {
    const result = normaliseSettings({
      blockTrackers: false,
      referrerPolicy: "none",
      searchEngine: "startpage",
      homeUrl: "https://example.com/home",
      showRequestLog: true,
    });
    expect(result.blockTrackers).toBe(false);
    expect(result.referrerPolicy).toBe("none");
    expect(result.searchEngine).toBe("startpage");
    expect(result.homeUrl).toBe("https://example.com/home");
    expect(result.showRequestLog).toBe(true);
  });

  it("rejects unknown enum values", () => {
    const result = normaliseSettings({ referrerPolicy: "leaky", searchEngine: "askjeeves" });
    expect(result.referrerPolicy).toBe(DEFAULT_SETTINGS.referrerPolicy);
    expect(result.searchEngine).toBe(DEFAULT_SETTINGS.searchEngine);
  });

  it("refuses non-https or non-http home pages", () => {
    expect(normaliseSettings({ homeUrl: "javascript:alert(1)" }).homeUrl).toBe(
      DEFAULT_SETTINGS.homeUrl
    );
    expect(normaliseSettings({ homeUrl: "file:///etc/passwd" }).homeUrl).toBe(
      DEFAULT_SETTINGS.homeUrl
    );
    expect(normaliseSettings({ homeUrl: "http://example.com" }).homeUrl).toBe(
      "http://example.com/"
    );
  });

  it("ignores non-boolean flags instead of truthy coercion", () => {
    expect(normaliseSettings({ blockTrackers: "yes" }).blockTrackers).toBe(
      DEFAULT_SETTINGS.blockTrackers
    );
  });
});

describe("normaliseHomeUrl", () => {
  it("normalises and validates", () => {
    expect(normaliseHomeUrl("https://duckduckgo.com")).toBe("https://duckduckgo.com/");
    expect(normaliseHomeUrl("  ")).toBe(DEFAULT_SETTINGS.homeUrl);
    expect(normaliseHomeUrl("about:blank")).toBe(DEFAULT_SETTINGS.homeUrl);
  });
});

describe("settings store", () => {
  it("persists changes and notifies subscribers", () => {
    const store = createSettingsStore(localStorage);
    const seen: string[] = [];
    const unsubscribe = store.subscribe((settings) => seen.push(settings.referrerPolicy));

    store.set({ referrerPolicy: "strict" });
    expect(store.get().referrerPolicy).toBe("strict");
    // subscribe replays current value once, then each change
    expect(seen).toEqual(["origin", "strict"]);

    unsubscribe();
    store.set({ referrerPolicy: "none" });
    expect(seen).toHaveLength(2);
  });

  it("writes to storage and reloads", () => {
    const store = createSettingsStore(localStorage);
    store.set({ blockThirdPartyCookies: false });
    const raw = localStorage.getItem(SETTINGS_KEY);
    expect(raw).toBeTruthy();
    expect(JSON.parse(raw!).blockThirdPartyCookies).toBe(false);

    const reloaded = createSettingsStore(localStorage);
    expect(reloaded.get().blockThirdPartyCookies).toBe(false);
  });

  it("survives corrupted storage", () => {
    localStorage.setItem(SETTINGS_KEY, "{not json");
    expect(createSettingsStore(localStorage).get()).toEqual(DEFAULT_SETTINGS);
  });

  it("resets to defaults", () => {
    const store = createSettingsStore(localStorage);
    store.set({ blockTrackers: false });
    expect(store.reset()).toEqual(DEFAULT_SETTINGS);
    expect(createSettingsStore(localStorage).get()).toEqual(DEFAULT_SETTINGS);
  });

  it("clears stored settings", () => {
    const store = createSettingsStore(localStorage);
    store.set({ blockTrackers: false });
    clearStoredSettings(localStorage);
    expect(localStorage.getItem(SETTINGS_KEY)).toBeNull();
  });

  it("keeps working when storage throws", () => {
    const hostile: Storage = {
      get length() {
        return 0;
      },
      clear() {},
      getItem() {
        throw new Error("denied");
      },
      key() {
        return null;
      },
      removeItem() {},
      setItem() {
        throw new Error("denied");
      },
    };
    const store = createSettingsStore(hostile);
    expect(store.get()).toEqual(DEFAULT_SETTINGS);
    expect(() => store.set({ blockTrackers: false })).not.toThrow();
    expect(store.get().blockTrackers).toBe(false);
  });
});
