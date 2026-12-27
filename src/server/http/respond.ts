import type { ServerResponse } from "node:http";

export const JSON_CONTENT_TYPE = "application/json; charset=utf-8";

export function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  headers: Record<string, string> = {}
): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": JSON_CONTENT_TYPE,
    "Content-Length": Buffer.byteLength(payload).toString(),
    "Cache-Control": "no-store",
    ...headers,
  });
  res.end(payload);
}

export function sendText(
  res: ServerResponse,
  status: number,
  body: string,
  contentType = "text/plain; charset=utf-8",
  headers: Record<string, string> = {}
): void {
  res.writeHead(status, {
    "Content-Type": contentType,
    "Content-Length": Buffer.byteLength(body).toString(),
    "Cache-Control": "no-store",
    ...headers,
  });
  res.end(body);
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    /** Milliseconds the client should wait before retrying, when applicable. */
    retryAfterMs?: number;
    requestId?: string;
  };
}

export function sendError(
  res: ServerResponse,
  status: number,
  code: string,
  message: string,
  extra: { retryAfterMs?: number; requestId?: string; headers?: Record<string, string> } = {}
): void {
  const body: ApiErrorBody = {
    error: {
      code,
      message,
      ...(extra.retryAfterMs ? { retryAfterMs: extra.retryAfterMs } : {}),
      ...(extra.requestId ? { requestId: extra.requestId } : {}),
    },
  };
  const headers: Record<string, string> = { ...extra.headers };
  if (extra.retryAfterMs) {
    headers["Retry-After"] = String(Math.ceil(extra.retryAfterMs / 1000));
  }
  sendJson(res, status, body, headers);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Self-contained HTML error page. Used for document requests that fail before
 * the application shell can be served (404s, 5xx). Deliberately plain: no
 * scripts, no external assets, no stack traces or internal paths.
 */
export function sendErrorPage(
  res: ServerResponse,
  status: number,
  title: string,
  detail: string,
  requestId?: string
): void {
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(title)} · ScramOff</title>
<style>
:root{color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#07080b;color:#e8ecf3;
font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;padding:32px}
main{max-width:560px;width:100%;border:1px solid rgba(255,255,255,.08);border-radius:18px;
padding:36px 32px;background:linear-gradient(160deg,#0d1016,#080a0e)}
.code{font:600 12px/1 ui-monospace,SFMono-Regular,monospace;letter-spacing:.16em;text-transform:uppercase;color:#4ee1c1}
h1{font-size:26px;letter-spacing:-.02em;margin:14px 0 10px}
p{margin:0;color:#9aa4b5;line-height:1.65;font-size:15px}
a{display:inline-block;margin-top:26px;color:#4ee1c1;text-decoration:none;font-size:14px}
a:hover{text-decoration:underline}
.meta{margin-top:22px;font:11px/1.6 ui-monospace,monospace;color:#5b6575}
</style></head>
<body><main>
<div class="code">HTTP ${status}</div>
<h1>${escapeHtml(title)}</h1>
<p>${escapeHtml(detail)}</p>
<a href="/">Return to ScramOff</a>
${requestId ? `<div class="meta">request ${escapeHtml(requestId)}</div>` : ""}
</main></body></html>`;
  res.writeHead(status, {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Length": Buffer.byteLength(html).toString(),
    "Cache-Control": "no-store",
    "Content-Security-Policy":
      "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  });
  res.end(html);
}
