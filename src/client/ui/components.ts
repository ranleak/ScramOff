/**
 * Presentational building blocks shared by every page.
 */

import { clear, h, setText, type Child } from "../lib/dom";
import { icon } from "./icons";

export function button(options: {
  label: string;
  variant?: "primary" | "ghost" | "subtle" | "danger";
  size?: "sm" | "md";
  icon?: Parameters<typeof icon>[0];
  type?: "button" | "submit";
  onClick?: (event: MouseEvent) => void;
  title?: string;
  ariaLabel?: string;
  disabled?: boolean;
}): HTMLButtonElement {
  const classes = [
    "btn",
    `btn--${options.variant ?? "ghost"}`,
    options.size === "sm" ? "btn--sm" : "",
  ]
    .filter(Boolean)
    .join(" ");
  const element = h(
    "button",
    {
      class: classes,
      type: options.type ?? "button",
      ...(options.title ? { title: options.title } : {}),
      ...(options.ariaLabel ? { "aria-label": options.ariaLabel } : {}),
      ...(options.disabled ? { disabled: true } : {}),
      on: options.onClick ? { click: options.onClick } : {},
    },
    options.icon ? icon(options.icon, options.size === "sm" ? 15 : 17) : null,
    options.label ? h("span", null, options.label) : null
  );
  return element;
}

export function iconButton(options: {
  iconName: Parameters<typeof icon>[0];
  label: string;
  onClick?: (event: MouseEvent) => void;
  disabled?: boolean;
  active?: boolean;
  size?: number;
  className?: string;
}): HTMLButtonElement {
  return h(
    "button",
    {
      class: ["icon-btn", options.active ? "is-active" : "", options.className ?? ""]
        .filter(Boolean)
        .join(" "),
      type: "button",
      title: options.label,
      "aria-label": options.label,
      "aria-pressed": options.active ? "true" : undefined,
      ...(options.disabled ? { disabled: true } : {}),
      on: options.onClick ? { click: options.onClick } : {},
    },
    icon(options.iconName, options.size ?? 18)
  );
}

export function card(className: string, ...children: Child[]): HTMLElement {
  return h("section", { class: `card ${className}` }, ...children);
}

export function sectionTitle(title: string, description?: string): HTMLElement {
  return h(
    "header",
    { class: "section-title" },
    h("h2", null, title),
    description ? h("p", null, description) : null
  );
}

export interface ToggleOptions {
  id: string;
  label: string;
  description?: string;
  checked: boolean;
  badge?: string;
  onChange: (value: boolean) => void;
}

/** Accessible switch row used throughout settings. */
export function toggleRow(options: ToggleOptions): HTMLElement {
  const input = h("input", {
    type: "checkbox",
    id: options.id,
    class: "switch__input",
    ...(options.checked ? { checked: true } : {}),
    on: {
      change: (event: Event) => {
        options.onChange((event.target as HTMLInputElement).checked);
      },
    },
  }) as HTMLInputElement;

  return h(
    "div",
    { class: "toggle-row" },
    h(
      "div",
      { class: "toggle-row__text" },
      h(
        "label",
        { class: "toggle-row__label", for: options.id },
        h("span", null, options.label),
        options.badge ? h("span", { class: "badge" }, options.badge) : null
      ),
      options.description ? h("p", null, options.description) : null
    ),
    h(
      "label",
      { class: "switch", for: options.id },
      input,
      h("span", { class: "switch__track", "aria-hidden": "true" })
    )
  );
}

export function segmented<T extends string>(options: {
  name: string;
  value: T;
  choices: Array<{ value: T; label: string; description?: string }>;
  onChange: (value: T) => void;
}): HTMLElement {
  const container = h("div", {
    class: "segmented",
    role: "radiogroup",
    "aria-label": options.name,
  });
  const buttons: HTMLButtonElement[] = [];
  const select = (value: T) => {
    for (const button of buttons) {
      button.classList.toggle("is-selected", button.dataset.value === value);
      button.setAttribute("aria-checked", String(button.dataset.value === value));
    }
  };
  for (const choice of options.choices) {
    const button = h(
      "button",
      {
        class: "segmented__option",
        type: "button",
        role: "radio",
        dataset: { value: choice.value },
        title: choice.description ?? choice.label,
        on: {
          click: () => {
            select(choice.value);
            options.onChange(choice.value);
          },
        },
      },
      choice.label
    );
    buttons.push(button);
    container.appendChild(button);
  }
  select(options.value);
  return container;
}

export function statTile(options: {
  label: string;
  value: string;
  hint?: string;
  iconName?: Parameters<typeof icon>[0];
}): HTMLElement {
  return h(
    "div",
    { class: "stat" },
    h(
      "div",
      { class: "stat__label" },
      options.iconName ? icon(options.iconName, 14) : null,
      h("span", null, options.label)
    ),
    h("div", { class: "stat__value" }, options.value),
    options.hint ? h("div", { class: "stat__hint" }, options.hint) : null
  );
}

export function pill(options: {
  label: string;
  tone?: "neutral" | "accent" | "warn" | "danger";
  iconName?: Parameters<typeof icon>[0];
  title?: string;
}): HTMLElement {
  const element = h(
    "span",
    {
      class: `pill pill--${options.tone ?? "neutral"}`,
      ...(options.title ? { title: options.title } : {}),
    },
    options.iconName ? icon(options.iconName, 14) : null,
    h("span", { class: "pill__label" }, options.label)
  );
  return element;
}

export function setPillLabel(element: HTMLElement, label: string): void {
  setText(element.querySelector(".pill__label"), label);
}

export function spinner(size = 16): HTMLElement {
  return h("span", { class: "spinner", style: `--spinner-size:${size}px`, "aria-hidden": "true" });
}

export function emptyState(options: {
  iconName: Parameters<typeof icon>[0];
  title: string;
  description: string;
  actions?: HTMLElement[];
  children?: Child;
}): HTMLElement {
  return h(
    "div",
    { class: "empty" },
    h("div", { class: "empty__glyph" }, icon(options.iconName, 26)),
    h("h3", null, options.title),
    h("p", null, options.description),
    options.actions ? h("div", { class: "empty__actions" }, ...options.actions) : null,
    options.children ?? null
  );
}

export function errorState(options: {
  title: string;
  message: string;
  detail?: string;
  actions?: HTMLElement[];
}): HTMLElement {
  const element = h(
    "div",
    { class: "error-card", role: "alert" },
    h("div", { class: "error-card__glyph" }, icon("alert", 22)),
    h(
      "div",
      { class: "error-card__body" },
      h("h3", null, options.title),
      h("p", null, options.message),
      options.detail ? h("pre", { class: "error-card__detail" }, options.detail) : null,
      options.actions ? h("div", { class: "error-card__actions" }, ...options.actions) : null
    )
  );
  return element;
}

/* ------------------------------------------------------------------- toasts */

export type ToastKind = "info" | "success" | "error";

export function createToastHost(): {
  element: HTMLElement;
  push: (message: string, kind?: ToastKind) => void;
} {
  const element = h("div", { class: "toasts", role: "status", "aria-live": "polite" });
  const push = (message: string, kind: ToastKind = "info"): void => {
    const toast = h(
      "div",
      { class: `toast toast--${kind}` },
      icon(kind === "error" ? "alert" : kind === "success" ? "check" : "info", 16),
      h("span", null, message)
    );
    element.appendChild(toast);
    setTimeout(
      () => {
        toast.classList.add("is-leaving");
        setTimeout(() => toast.remove(), 220);
      },
      kind === "error" ? 6500 : 3800
    );
    while (element.children.length > 4) element.firstElementChild?.remove();
  };
  return { element, push };
}

/* -------------------------------------------------------------------- modal */

export function openDialog(options: {
  title: string;
  description?: string;
  content: HTMLElement;
  actions?: HTMLElement[];
  onClose?: () => void;
}): () => void {
  const closeButton = iconButton({ iconName: "close", label: "Close dialog" });
  const dialog = h(
    "div",
    { class: "dialog-backdrop", role: "presentation" },
    h(
      "div",
      { class: "dialog", role: "dialog", "aria-modal": "true", "aria-label": options.title },
      h(
        "header",
        { class: "dialog__header" },
        h(
          "div",
          null,
          h("h2", null, options.title),
          options.description ? h("p", null, options.description) : null
        ),
        closeButton
      ),
      h("div", { class: "dialog__body" }, options.content),
      options.actions ? h("footer", { class: "dialog__footer" }, ...options.actions) : null
    )
  );

  const close = () => {
    document.removeEventListener("keydown", onKeyDown);
    dialog.remove();
    options.onClose?.();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") close();
  };

  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) close();
  });
  closeButton.addEventListener("click", close);
  document.addEventListener("keydown", onKeyDown);
  document.body.appendChild(dialog);
  closeButton.focus();
  return close;
}

export function clearElement(element: Element): void {
  clear(element);
}
