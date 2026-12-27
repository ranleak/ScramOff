/**
 * Application chrome: the address form, the footer and the privacy summary.
 * Shared so every page speaks with the same voice and the same behaviour.
 */

import type { AppEnv } from "../app";
import { h } from "../lib/dom";
import { resolveAddress } from "../lib/address";
import { SEARCH_ENGINES } from "../../shared/types";
import { icon, logoMark } from "./icons";
import { button, pill } from "./components";

export interface AddressFormOptions {
  env: AppEnv;
  placeholder?: string;
  compact?: boolean;
  initialValue?: string;
  autoFocus?: boolean;
  onSubmit?: (url: string) => void;
}

export function addressForm(options: AddressFormOptions): {
  element: HTMLFormElement;
  input: HTMLInputElement;
  setError: (message: string | null) => void;
  setValue: (value: string) => void;
  focus: () => void;
} {
  const { env } = options;

  const input = h("input", {
    class: "address-input",
    type: "text",
    name: "address",
    inputmode: "url",
    autocomplete: "off",
    autocapitalize: "off",
    spellcheck: "false",
    enterkeyhint: "go",
    placeholder: options.placeholder ?? "Enter a website address or search the web",
    "aria-label": "Website address or search query",
    ...(options.initialValue ? { value: options.initialValue } : {}),
  }) as HTMLInputElement;

  const hint = h("p", { class: "address-form__hint", role: "status" });

  const setError = (message: string | null) => {
    hint.textContent = message ?? defaultHint(env);
    hint.classList.toggle("is-error", Boolean(message));
    input.classList.toggle("is-invalid", Boolean(message));
  };

  const submit = h(
    "button",
    { class: "address-form__submit", type: "submit" },
    h("span", null, "Go"),
    icon("arrow-right", 16)
  );

  const form = h(
    "form",
    {
      class: options.compact ? "address-form address-form--compact" : "address-form",
      role: "search",
      on: {
        submit: (event: Event) => {
          event.preventDefault();
          const resolution = resolveAddress(input.value, env.settings.get());
          if (resolution.kind === "invalid") {
            setError(resolution.message);
            input.focus();
            return;
          }
          setError(null);
          if (options.onSubmit) options.onSubmit(resolution.url);
          else env.browseTo(resolution.url);
        },
      },
    },
    h(
      "div",
      { class: "address-form__shell" },
      h("span", { class: "address-form__glyph" }, icon("search", 17)),
      input,
      submit
    ),
    hint
  ) as HTMLFormElement;

  if (options.autoFocus) {
    queueMicrotask(() => input.focus());
  }

  return {
    element: form,
    input,
    setError,
    setValue: (value: string) => {
      input.value = value;
    },
    focus: () => input.focus(),
  };
}

function defaultHint(env: AppEnv): string {
  const engine = SEARCH_ENGINES.find(
    (candidate) => candidate.id === env.settings.get().searchEngine
  );
  const shield = env.settings.get().blockTrackers ? "tracker blocking on" : "tracker blocking off";
  return engine
    ? `Searches go to ${engine.label} through the proxy · ${shield}`
    : `Enter a full https:// address · ${shield}`;
}

export function suggestions(env: AppEnv): HTMLElement {
  const items: Array<{ label: string; url: string }> = [
    { label: "DuckDuckGo", url: "https://duckduckgo.com/" },
    { label: "Wikipedia", url: "https://en.wikipedia.org/" },
    { label: "Hacker News", url: "https://news.ycombinator.com/" },
    { label: "arXiv", url: "https://arxiv.org/" },
    { label: "MDN", url: "https://developer.mozilla.org/" },
  ];
  return h(
    "div",
    { class: "suggestions", role: "list" },
    h("span", { class: "suggestions__label" }, "Try"),
    ...items.map((item) =>
      h(
        "button",
        {
          class: "chip",
          type: "button",
          role: "listitem",
          on: { click: () => env.browseTo(item.url) },
        },
        h("span", null, item.label),
        icon("arrow-right", 13)
      )
    )
  );
}

/**
 * Protest framing shown on the home page. It states what the site is for, who it
 * is against, and — in the same breath — what it is not, so the disclaimers are
 * never further away than the address bar.
 */
export function protestNotice(env: AppEnv): HTMLElement {
  return h(
    "div",
    { class: "notice notice--protest" },
    h("span", { class: "notice__glyph" }, icon("shield", 16)),
    h(
      "p",
      null,
      "A protest site about EdTech filtering and student surveillance — ",
      "built because inaccurate blocking cuts students off from mental-health and identity ",
      "resources, and because being watched should not be the price of learning. ",
      h("a", { href: "/about", class: "link" }, "Why this exists"),
      ". Educational use only: not affiliated with any vendor, not a full browser, ",
      "and not a permanent fix."
    )
  );
}

export function privacyNotice(env: AppEnv): HTMLElement {
  return h(
    "div",
    { class: "notice" },
    h("span", { class: "notice__glyph" }, icon("info", 16)),
    h(
      "p",
      null,
      "A browser proxy is not anonymity. Your network operator, any endpoint software, this ",
      "proxy server and the sites you visit can still observe connections. ",
      h(
        "a",
        { href: "/privacy", class: "link" },
        "Read exactly what ScramOff does and does not protect"
      ),
      "."
    )
  );
}

/**
 * The student advisory, shown on the home page next to the other notices.
 *
 * It is deliberately short and concrete: the project's whole point is to make
 * filtering and surveillance visible, so the one rule that keeps it on the right
 * side of its own purpose is "don't use it to hide things you'd be happy for the
 * school to see". The full position is on the Privacy page.
 */
export function studentNotice(env: AppEnv): HTMLElement {
  return h(
    "div",
    { class: "notice notice--student" },
    h("span", { class: "notice__glyph" }, icon("info", 16)),
    h(
      "p",
      null,
      "If you are a student: treat this like any other connection to your school's ",
      "network. Do not use it to reach anything you would not want your school to see, and ",
      "do not use it to hide wrongdoing. ScramOff exists to make filtering and monitoring ",
      "visible and contestable — not to help anyone get away with something. ",
      h("a", { href: "/privacy", class: "link" }, "Responsible use")
    )
  );
}

export function footer(env: AppEnv): HTMLElement {
  const config = env.config;
  return h(
    "footer",
    { class: "site-footer" },
    h(
      "div",
      { class: "site-footer__brand" },
      logoMark(20),
      h("span", null, "ScramOff"),
      h("span", { class: "site-footer__version" }, `v${__APP_VERSION__}`)
    ),
    h(
      "nav",
      { class: "site-footer__links", "aria-label": "Footer" },
      h("a", { href: "/about" }, "About"),
      h("a", { href: "/privacy" }, "Privacy"),
      h("a", { href: "/settings" }, "Settings"),
      h(
        "a",
        {
          href: "https://github.com/MercuryWorkshop/scramjet",
          target: "_blank",
          rel: "noreferrer noopener",
        },
        `Scramjet ${config?.engine.version ?? ""}`.trim()
      )
    ),
    h(
      "p",
      { class: "site-footer__legal" },
      "Built on the Scramjet engine. ScramOff is free software under the AGPL-3.0. ",
      "A protest site about EdTech filtering and student surveillance: educational use ",
      "only, no affiliation with any vendor, not a full browser, not a permanent ",
      "solution, and not a way to hide wrongdoing."
    )
  );
}

export function enginePill(env: AppEnv): HTMLElement {
  const engine = env.config?.engine;
  return pill({
    label: engine ? `Scramjet ${engine.version}` : "Engine",
    tone: "neutral",
    iconName: "cpu",
    title: "Proxy engine version",
  });
}

export function primaryActions(env: AppEnv): HTMLElement {
  return h(
    "div",
    { class: "hero__actions" },
    button({
      label: "Open the browser",
      variant: "primary",
      icon: "globe",
      onClick: () => env.navigate("/browse"),
    }),
    button({
      label: "Privacy settings",
      variant: "subtle",
      icon: "sliders",
      onClick: () => env.navigate("/settings"),
    })
  );
}
