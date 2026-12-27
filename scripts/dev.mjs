#!/usr/bin/env node
/**
 * Development loop.
 *
 *  - rebuilds the client + service worker on change (Vite build --watch, no
 *    HMR: the browsing view holds a live proxied frame, so a full reload is the
 *    honest unit of change here);
 *  - runs the server with `tsx --watch` so server edits restart instantly;
 *  - prints one prefixed stream so failures are obvious.
 *
 * The server serves the real production pipeline (service worker, engine
 * assets, integrity manifest), which is what makes proxy bugs reproducible.
 */

import { execFileSync, spawn } from "node:child_process";
import { resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const children = [];

function run(name, command, args, env = {}) {
  const child = spawn(command, args, {
    cwd: ROOT,
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const prefix = `[${name}] `;
  const pipe = (stream, target) => {
    stream.setEncoding("utf8");
    let buffer = "";
    stream.on("data", (chunk) => {
      buffer += chunk;
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (line.trim()) target.write(prefix + line + "\n");
      }
    });
  };
  pipe(child.stdout, process.stdout);
  pipe(child.stderr, process.stderr);
  child.on("exit", (code) => {
    process.stdout.write(`${prefix}exited with code ${code}\n`);
    shutdown(code ?? 0);
  });
  children.push(child);
  return child;
}

let stopping = false;
function shutdown(code) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (!child.killed) child.kill("SIGTERM");
  }
  setTimeout(() => process.exit(code), 400);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

// Build once *before* starting the server: the watch loop empties dist/client on
// every rebuild, and the server refuses to start without a shell.
execFileSync("node", ["scripts/build.mjs", "--dev"], { cwd: ROOT, stdio: "inherit" });

run("client", "node", ["scripts/build.mjs", "--dev", "--watch"]);
run("server", "node", ["--import", "tsx", "src/server/index.ts"], {
  NODE_ENV: "development",
  SESSION_SECRET: process.env.SESSION_SECRET ?? "development-secret-development-secret-32",
  SCRAMOFF_ALLOW_EPHEMERAL_SECRET: "true",
  LOG_LEVEL: process.env.LOG_LEVEL ?? "debug",
});
