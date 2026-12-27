/**
 * Response header policy.
 *
 * Two profiles exist:
 *
 *  - `app`: the ScramOff shell. Strict: no inline script, no framing, no
 *    referrers, no third-party subresources.
 *  - `engine`: static proxy-engine assets (Scramjet + controller). They need
 *    `wasm-unsafe-eval` and blob workers, and they are loaded by proxied
 *    documents too, so they are cacheable and CORS-readable by the same origin.
 *
 * Proxy traffic itself (served by the service worker) is *not* touched here:
 * remote response headers are forwarded by the engine, because rewriting them
 * silently would break sites in unpredictable ways. See docs/PRIVACY.md for the
 * implications of that decision.
 */

export interface HeaderProfile {
  name: "app" | "engine" | "static" | "api";
}

export interface HeaderContext {
  /** True when the request arrived over TLS (directly or via a trusted proxy). */
  secure: boolean;
  /** Dev mode relaxes CSP so Vite's HMR client keeps working. */
  development?: boolean;
  /**
   * Permit embedding in a foreign-origin frame. Disabled by default because a
   * framed proxy can be click-jacked into spending a visitor's session. Only
   * enable it for local demos and preview panes (`ALLOW_EMBEDDING=true`).
   */
  allowEmbedding?: boolean;
}

export function securityHeaders(
  profile: HeaderProfile["name"],
  ctx: HeaderContext
): Record<string, string> {
  const base: Record<string, string> = {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "DENY",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Origin-Agent-Cluster": "?1",
    "X-Permitted-Cross-Domain-Policies": "none",
    "Permissions-Policy": [
      "accelerometer=()",
      "autoplay=()",
      "browsing-topics=()",
      "camera=()",
      "display-capture=()",
      "encrypted-media=()",
      "geolocation=()",
      "gyroscope=()",
      "magnetometer=()",
      "microphone=()",
      "midi=()",
      "payment=()",
      "usb=()",
      "interest-cohort=()",
    ].join(", "),
  };

  if (ctx.secure) {
    base["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains";
  }

  if (ctx.allowEmbedding) {
    delete base["X-Frame-Options"];
  }

  if (profile === "app") {
    base["Content-Security-Policy"] = appCsp(ctx.development === true, ctx.allowEmbedding === true);
  } else if (profile === "api") {
    base["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'";
    base["Cache-Control"] = "no-store";
  } else if (profile === "engine") {
    base["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'self'; base-uri 'none'";
  } else {
    base["Cross-Origin-Resource-Policy"] = "same-origin";
  }

  return base;
}

function appCsp(development: boolean, allowEmbedding = false): string {
  const scriptSrc = development
    ? "'self' 'unsafe-inline' 'unsafe-eval' blob:"
    : "'self' 'wasm-unsafe-eval'";
  const connectSrc = development
    ? "'self' ws: wss: http://localhost:* http://127.0.0.1:*"
    : "'self' ws: wss:";
  return [
    "default-src 'none'",
    `script-src ${scriptSrc}`,
    // Scramjet injects <style> blocks into proxied documents it renders; the
    // shell itself only loads stylesheets, but inline styles appear in the
    // engine's own UI chrome.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "media-src 'self' blob: data:",
    "connect-src " + connectSrc,
    "worker-src 'self' blob:",
    "child-src 'self' blob: data:",
    "frame-src 'self' blob: data:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    allowEmbedding ? "frame-ancestors *" : "frame-ancestors 'none'",
    "manifest-src 'self'",
    "upgrade-insecure-requests",
  ].join("; ");
}
