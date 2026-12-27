/**
 * A deliberately tiny DOM layer.
 *
 * ScramOff does not need a client framework: the interactive surface is a
 * handful of pages and controls. Hyperscript + signals keeps the production
 * bundle small (everything below is tree-shaken), avoids a virtual DOM diffing
 * cost on the browsing view, and keeps the code readable for maintainers.
 */

export type Child = Node | string | number | boolean | null | undefined | Child[];

export interface ElementProps {
  class?: string;
  id?: string;
  text?: string;
  title?: string;
  role?: string;
  style?: string | Partial<CSSStyleDeclaration>;
  dataset?: Record<string, string>;
  on?: Record<string, (event: any) => void>;
  [key: string]: unknown;
}

function appendChild(parent: Node, child: Child): void {
  if (child === null || child === undefined || child === false || child === true) return;
  if (Array.isArray(child)) {
    for (const item of child) appendChild(parent, item);
    return;
  }
  if (typeof child === "string" || typeof child === "number") {
    parent.appendChild(document.createTextNode(String(child)));
    return;
  }
  parent.appendChild(child);
}

function applyProps(element: Element, props: ElementProps | null | undefined): void {
  if (!props) return;
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue;
    if (key === "class") element.setAttribute("class", String(value));
    else if (key === "text") element.textContent = String(value);
    else if (key === "html") element.innerHTML = String(value);
    else if (key === "style" && typeof value === "object") {
      Object.assign((element as HTMLElement).style, value);
    } else if (key === "dataset" && typeof value === "object") {
      for (const [dataKey, dataValue] of Object.entries(value as Record<string, string>)) {
        (element as HTMLElement).dataset[dataKey] = String(dataValue);
      }
    } else if (key === "on" && typeof value === "object") {
      for (const [eventName, handler] of Object.entries(
        value as Record<string, (event: Event) => void>
      )) {
        element.addEventListener(eventName, handler as EventListener);
      }
    } else if (value === true) {
      element.setAttribute(key, "");
    } else {
      element.setAttribute(key, String(value));
    }
  }
}

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props?: ElementProps | null,
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  applyProps(element, props);
  appendChild(element, children);
  return element;
}

const SVG_NS = "http://www.w3.org/2000/svg";

export function svg(tag: string, props?: ElementProps | null, ...children: Child[]): SVGElement {
  const element = document.createElementNS(SVG_NS, tag);
  applyProps(element, props);
  appendChild(element, children);
  return element;
}

export function fragment(...children: Child[]): DocumentFragment {
  const frag = document.createDocumentFragment();
  appendChild(frag, children);
  return frag;
}

export function clear(element: Element): void {
  while (element.firstChild) element.removeChild(element.firstChild);
}

export function replaceContent(element: Element, ...children: Child[]): void {
  clear(element);
  appendChild(element, children);
}

export function qs<T extends Element = HTMLElement>(
  selector: string,
  root: ParentNode = document
): T | null {
  return root.querySelector<T>(selector);
}

export function setText(element: Element | null, text: string): void {
  if (element && element.textContent !== text) element.textContent = text;
}

export function toggleClass(element: Element | null, name: string, enabled: boolean): void {
  if (!element) return;
  element.classList.toggle(name, enabled);
}

/* ------------------------------------------------------------------ signals */

export interface Signal<T> {
  get(): T;
  set(value: T): void;
  update(updater: (value: T) => T): void;
  subscribe(listener: (value: T) => void): () => void;
}

export function signal<T>(initial: T, equals: (a: T, b: T) => boolean = Object.is): Signal<T> {
  let value = initial;
  const listeners = new Set<(value: T) => void>();
  return {
    get: () => value,
    set(next: T) {
      if (equals(value, next)) return;
      value = next;
      for (const listener of [...listeners]) listener(value);
    },
    update(updater) {
      this.set(updater(value));
    },
    subscribe(listener) {
      listeners.add(listener);
      listener(value);
      return () => listeners.delete(listener);
    },
  };
}

/** Debounce helper used for input handling and resize observers. */
export function debounce<A extends unknown[]>(
  fn: (...args: A) => void,
  delay: number
): (...args: A) => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return (...args: A) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}
