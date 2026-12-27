import type { IncomingMessage, ServerResponse } from "node:http";
import type { Logger } from "../logger";
import type { SessionContext } from "../security/session";

/** Normalised request view shared by routes and middleware. */
export interface RequestContext {
  req: IncomingMessage;
  res: ServerResponse;
  method: string;
  url: URL;
  /** Lower-cased header accessor results (first value when repeated). */
  headers: Record<string, string | undefined>;
  /** Request body pulled off the wire (only for small JSON endpoints). */
  readJson: <T = unknown>(limitBytes?: number) => Promise<T | null>;
  /** Resolved client address (socket address, or trusted proxy header). */
  ip: string;
  /** Public origin of this deployment, e.g. `https://proxy.example.com`. */
  origin: string;
  userAgent: string;
  /** Verified proxy session, when present. */
  session: SessionContext | null;
  /** Short random id, echoed in error payloads and logs. */
  requestId: string;
  logger: Logger;
  secure: boolean;
  /** True when the client asked for a document rather than an asset. */
  wantsHtml: boolean;
}
