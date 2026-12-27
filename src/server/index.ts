/**
 * ScramOff server entrypoint.
 *
 * Responsibilities kept intentionally small: load configuration, build the
 * application, listen, and shut down cleanly. Everything testable lives in
 * `app.ts` and below.
 */

import { loadConfig } from "./config";
import { createApp } from "./app";
import { createLogger } from "./logger";

async function main(): Promise<void> {
  const config = loadConfig();
  const logger = createLogger(config.logLevel);

  if (config.session.secretIsEphemeral) {
    logger.warn(
      "SESSION_SECRET is not set; using an ephemeral secret. Sessions will be invalidated on restart."
    );
  }
  if (config.environment === "production" && !config.publicOrigin) {
    logger.warn(
      "PUBLIC_ORIGIN is not set; the origin will be derived from the Host header. Set PUBLIC_ORIGIN in production."
    );
  }

  const app = await createApp({ config, logger });
  const { server } = app;

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(config.port, config.host, () => resolve());
  });

  logger.info("scramoff listening", {
    address: `${config.host}:${config.port}`,
    environment: config.environment,
    engine: app.meta.engine,
    barePath: app.config.proxy.barePath,
    framePrefix: app.meta.paths.framePrefix,
    stealth: app.config.stealth.enabled,
  });

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info("shutting down", { signal });
    const timer = setTimeout(() => {
      logger.warn("forced shutdown after timeout");
      process.exit(1);
    }, 10_000);
    timer.unref();
    try {
      await app.close();
    } finally {
      process.exit(0);
    }
  };

  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

main().catch((error) => {
  process.stderr.write(
    `scramoff failed to start: ${error instanceof Error ? error.message : String(error)}\n`
  );
  process.exit(1);
});
