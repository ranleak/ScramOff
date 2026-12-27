/**
 * Minimal structured logger.
 *
 * Rules:
 *  - never log cookies, session tokens, authorization headers or full URLs of
 *    proxied requests (paths can contain identifiers);
 *  - keep output machine-parseable when LOG_FORMAT=json.
 */

export type LogLevel = "debug" | "info" | "warn" | "error" | "silent";

const ORDER: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 100,
};

export interface Logger {
  debug(message: string, fields?: Record<string, unknown>): void;
  info(message: string, fields?: Record<string, unknown>): void;
  warn(message: string, fields?: Record<string, unknown>): void;
  error(message: string, fields?: Record<string, unknown>): void;
  child(fields: Record<string, unknown>): Logger;
}

const REDACTED_KEYS = new Set([
  "cookie",
  "set-cookie",
  "authorization",
  "token",
  "session",
  "sessionid",
  "secret",
  "password",
  "csrf",
]);

export function redact(fields: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (REDACTED_KEYS.has(key.toLowerCase())) {
      out[key] = "[redacted]";
    } else if (value instanceof Error) {
      out[key] = { name: value.name, message: value.message };
    } else {
      out[key] = value;
    }
  }
  return out;
}

export function createLogger(
  level: LogLevel,
  base: Record<string, unknown> = {},
  sink: (line: string) => void = (line) => process.stdout.write(line + "\n")
): Logger {
  const threshold = ORDER[level];

  const emit = (
    lvl: Exclude<LogLevel, "silent">,
    message: string,
    fields?: Record<string, unknown>
  ) => {
    if (ORDER[lvl] < threshold) return;
    const record = {
      time: new Date().toISOString(),
      level: lvl,
      msg: message,
      ...redact(base),
      ...(fields ? redact(fields) : {}),
    };
    let line: string;
    try {
      line = JSON.stringify(record);
    } catch {
      line = JSON.stringify({ time: record.time, level: lvl, msg: message });
    }
    sink(lvl === "error" || lvl === "warn" ? line : line);
  };

  const logger: Logger = {
    debug: (m, f) => emit("debug", m, f),
    info: (m, f) => emit("info", m, f),
    warn: (m, f) => emit("warn", m, f),
    error: (m, f) => emit("error", m, f),
    child: (fields) => createLogger(level, { ...base, ...fields }, sink),
  };
  return logger;
}

export const silentLogger: Logger = createLogger("silent");
