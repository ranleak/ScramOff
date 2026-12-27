import { svg } from "../lib/dom";

/**
 * Consistent, hand-written line iconography (24×24 grid, 1.75 stroke). Icons
 * are inline SVG so they inherit `currentColor` and never require a network
 * request or a font file.
 */

type IconName =
  | "arrow-left"
  | "arrow-right"
  | "refresh"
  | "home"
  | "shield"
  | "shield-off"
  | "sliders"
  | "info"
  | "globe"
  | "external"
  | "close"
  | "check"
  | "alert"
  | "trash"
  | "lock"
  | "search"
  | "lock-open"
  | "activity"
  | "cpu"
  | "code"
  | "layers"
  | "eye-off"
  | "cookie"
  | "book"
  | "github"
  | "send";

const PATHS: Record<IconName, string[]> = {
  "arrow-left": ["M19 12H5", "M12 19l-7-7 7-7"],
  "arrow-right": ["M5 12h14", "M12 5l7 7-7 7"],
  refresh: ["M21 12a9 9 0 1 1-3.2-6.9", "M21 3v5h-5"],
  home: ["M3 10.5 12 3l9 7.5", "M5 9.5V21h14V9.5"],
  shield: ["M12 3 20 6v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3Z", "M9 12l2 2 4-4"],
  "shield-off": ["M12 3 20 6v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3Z", "M9 9l6 6", "M15 9l-6 6"],
  sliders: ["M4 7h10", "M18 7h2", "M4 17h4", "M12 17h8", "M16 4v6", "M9 14v6"],
  info: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z", "M12 11v5", "M12 7.6v.6"],
  globe: [
    "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z",
    "M3.6 9h16.8",
    "M3.6 15h16.8",
    "M12 3c2.5 2.4 3.8 5.6 3.8 9S14.5 18.6 12 21c-2.5-2.4-3.8-5.6-3.8-9S9.5 5.4 12 3Z",
  ],
  external: [
    "M14 4h6v6",
    "M20 4 11 13",
    "M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5",
  ],
  close: ["M6 6l12 12", "M18 6 6 18"],
  check: ["M4 12.5 9 17.5 20 6.5"],
  alert: ["M12 3 2.5 20h19L12 3Z", "M12 9v5", "M12 17.2v.4"],
  trash: ["M4 7h16", "M9 7V4h6v3", "M6 7l1 13h10l1-13", "M10 11v6", "M14 11v6"],
  lock: ["M6 11h12v9H6z", "M9 11V8a3 3 0 0 1 6 0v3"],
  "lock-open": ["M6 11h12v9H6z", "M9 11V8a3 3 0 0 1 5.7-1.3"],
  search: ["M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z", "M21 21l-4.3-4.3"],
  activity: ["M3 12h4l2.5-7 4 14 2.5-7h5"],
  cpu: [
    "M7 7h10v10H7z",
    "M10 10h4v4h-4z",
    "M4 10h3",
    "M4 14h3",
    "M17 10h3",
    "M17 14h3",
    "M10 4v3",
    "M14 4v3",
    "M10 17v3",
    "M14 17v3",
  ],
  code: ["M9 8 4 12l5 4", "M15 8l5 4-5 4"],
  layers: ["M12 3 3 7.5 12 12l9-4.5L12 3Z", "M3 12.5 12 17l9-4.5", "M3 17 12 21.5 21 17"],
  "eye-off": [
    "M3 12s3.2-6 9-6c2 0 3.7.7 5.1 1.7",
    "M21 12s-3.2 6-9 6c-2 0-3.7-.7-5.1-1.7",
    "M4 4l16 16",
  ],
  cookie: [
    "M12 21a9 9 0 1 1 8.5-12 3.5 3.5 0 0 0 4 4A9 9 0 0 1 12 21Z",
    "M9 9.5v.5",
    "M8.5 14v.5",
    "M13 15v.5",
  ],
  book: ["M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5Z", "M4 20.5V5.5"],
  github: [
    "M9 20c-3.5 1-4-2-5.5-2.5",
    "M15 21v-3.6c0-1 .1-1.5-.5-2 2.4-.3 4.5-1.2 4.5-5a4 4 0 0 0-1.1-2.8 3.7 3.7 0 0 0-.1-2.7s-1.2-.3-3.6 1.3a12 12 0 0 0-6.4 0C5.4 4.6 4.2 4.9 4.2 4.9a3.7 3.7 0 0 0-.1 2.7A4 4 0 0 0 3 10.4c0 3.8 2.1 4.7 4.5 5-.4.4-.5.9-.5 1.6V21",
  ],
  send: ["M4 12 21 4l-7 17-3-7-7-2Z"],
};

export function icon(name: IconName, size = 18, className?: string): SVGSVGElement {
  const root = svg("svg", {
    viewBox: "0 0 24 24",
    width: size,
    height: size,
    fill: "none",
    stroke: "currentColor",
    "stroke-width": 1.75,
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "aria-hidden": "true",
    focusable: "false",
    ...(className ? { class: className } : {}),
  });
  for (const d of PATHS[name]) {
    root.appendChild(svg("path", { d }));
  }
  return root as unknown as SVGSVGElement;
}

export function logoMark(size = 28): SVGSVGElement {
  const root = svg("svg", {
    viewBox: "0 0 64 64",
    width: size,
    height: size,
    fill: "none",
    role: "img",
    "aria-label": "ScramOff",
  });
  const gradientId = `scramoff-mark-${Math.random().toString(36).slice(2, 8)}`;
  const defs = svg("defs");
  const gradient = svg("linearGradient", {
    id: gradientId,
    x1: "8",
    y1: "4",
    x2: "56",
    y2: "60",
    gradientUnits: "userSpaceOnUse",
  });
  gradient.appendChild(svg("stop", { offset: "0", "stop-color": "#5eead4" }));
  gradient.appendChild(svg("stop", { offset: "0.55", "stop-color": "#4ee1c1" }));
  gradient.appendChild(svg("stop", { offset: "1", "stop-color": "#6b8cff" }));
  defs.appendChild(gradient);
  root.appendChild(defs);
  root.appendChild(
    svg("path", {
      d: "M32 9.5 51 20v20.5L32 54.5 13 40.5V20L32 9.5Z",
      stroke: `url(#${gradientId})`,
      "stroke-width": "3.2",
      "stroke-linejoin": "round",
    })
  );
  root.appendChild(
    svg("path", {
      d: "M39.5 23.5 27 32l12.5 8.5",
      stroke: `url(#${gradientId})`,
      "stroke-width": "3.4",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    })
  );
  root.appendChild(svg("circle", { cx: "24", cy: "32", r: "3.4", fill: "#5eead4" }));
  return root as unknown as SVGSVGElement;
}
