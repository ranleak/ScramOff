#!/usr/bin/env node
/**
 * Verifies the on-disk build against `dist/build-meta.json`.
 *
 * Used by CI and by operators who want to confirm a deployment was not tampered
 * with after the build (the server performs the same check at boot).
 */

import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const CLIENT = join(ROOT, "dist/client");

const meta = JSON.parse(await readFile(join(ROOT, "dist/build-meta.json"), "utf8"));
let failed = 0;
let checked = 0;

for (const [file, info] of Object.entries(meta.files)) {
  try {
    const buffer = await readFile(join(CLIENT, file));
    const digest = createHash("sha256").update(buffer).digest("hex");
    checked += 1;
    if (digest !== info.sha256) {
      failed += 1;
      process.stderr.write(`mismatch: ${file}\n`);
    }
  } catch {
    failed += 1;
    process.stderr.write(`missing: ${file}\n`);
  }
}

process.stdout.write(
  `[verify] ${checked} files checked, ${failed} problem${failed === 1 ? "" : "s"}\n`
);
process.exit(failed === 0 ? 0 : 1);
