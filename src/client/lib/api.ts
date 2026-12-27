/**
 * Thin client for the ScramOff JSON API.
 *
 * Requests are same-origin, `credentials: "same-origin"`, `cache: "no-store"`.
 * Every call is bounded by a timeout so a stalled server cannot leave the UI in
 * a permanent loading state.
 */

import type { PublicConfig } from "../../shared/types";

export interface SessionInfo {
  token: string;
  csrf: string;
  expiresAt: string;
  bareUrl: string;
  sessionRequired: boolean;
}

export interface HealthInfo {
  status: "ok" | "degraded";
  version: string;
  builtAt: string;
  engine: { name: string; version: string; build: string };
  integrity: { ok: boolean; files: number };
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly retryAfterMs?: number
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const DEFAULT_TIMEOUT = 10_000;

async function request<T>(
  path: string,
  init: RequestInit = {},
  timeout = DEFAULT_TIMEOUT
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(path, {
      ...init,
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error",
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        ...(init.headers ?? {}),
      },
    });
    const text = await response.text();
    const payload = text ? (JSON.parse(text) as unknown) : null;
    if (!response.ok) {
      const error = (
        payload as { error?: { code?: string; message?: string; retryAfterMs?: number } }
      )?.error;
      throw new ApiError(
        error?.message ?? `Request failed with status ${response.status}`,
        response.status,
        error?.code ?? "unknown",
        error?.retryAfterMs
      );
    }
    return payload as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if ((error as Error)?.name === "AbortError") {
      throw new ApiError("The proxy did not respond in time.", 0, "timeout");
    }
    throw new ApiError((error as Error)?.message ?? "Network request failed", 0, "network");
  } finally {
    clearTimeout(timer);
  }
}

export class ApiClient {
  private sessionInfo: SessionInfo | null = null;

  get session(): SessionInfo | null {
    return this.sessionInfo;
  }

  async config(): Promise<PublicConfig> {
    return request<PublicConfig>(`${__ENGINE_PATHS__.apiPrefix}config`);
  }

  async health(): Promise<HealthInfo> {
    return request<HealthInfo>(`${__ENGINE_PATHS__.apiPrefix}health`, {}, 5000);
  }

  /** Obtain (or refresh) the proxy session token used for transport requests. */
  async createSession(): Promise<SessionInfo> {
    const info = await request<SessionInfo>(`${__ENGINE_PATHS__.apiPrefix}session`);
    this.sessionInfo = info;
    return info;
  }

  /** Rotate the session (invalidate the previous token server-side state). */
  async rotateSession(): Promise<SessionInfo> {
    const csrf = this.sessionInfo?.csrf;
    if (!csrf) throw new ApiError("No session to rotate.", 0, "no_session");
    const info = await request<SessionInfo>(`${__ENGINE_PATHS__.apiPrefix}session/rotate`, {
      method: "POST",
      headers: { [__ENGINE_PATHS__.csrfHeader]: csrf },
    });
    this.sessionInfo = info;
    return info;
  }

  clearLocalSession(): void {
    this.sessionInfo = null;
  }
}
