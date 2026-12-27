#!/usr/bin/env node
/**
 * Dependency audit with an explicit, reviewed allowlist.
 *
 * `npm audit` reports advisories inside the Scramjet engine's HTML parser
 * (`domutils`), which has no fixed release yet. Those are documented in
 * THIRD-PARTY-NOTICES.md and docs/SECURITY-THREAT-MODEL.md. Everything else
 * fails the build, so a *new* advisory cannot sneak in behind the exception.
 */

import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

/** Advisories accepted for deployment, with the reason they cannot be fixed here. */
const ALLOWED = new Set([
  // domutils: ReDoS/CPU-exhaustion fixes, no patched release; it is a transitive
  // dependency of @mercuryworkshop/scramjet, which we ship unmodified.
  "GHSA-42h4-gpjh-8xhf",
  "GHSA-qx47-vpjg-465w",
  "GHSA-f3vc-4w2g-4762",
  "GHSA-5pwf-qwq7-cwxj",
  "GHSA-pvqx-4ghw-x6gp",
  "GHSA-67qx-9g9r-35qr",
]);

async function audit() {
  try {
    const { stdout } = await run("npm", ["audit", "--omit=dev", "--json"], {
      maxBuffer: 32 * 1024 * 1024,
    });
    return JSON.parse(stdout);
  } catch (error) {
    // npm exits non-zero when advisories exist; the JSON payload is still valid.
    if (error?.stdout) return JSON.parse(error.stdout);
    throw error;
  }
}

const report = await audit();
const offenders = [];
const accepted = [];
let total = 0;

for (const [name, entry] of Object.entries(report.vulnerabilities ?? {})) {
  for (const via of entry.via ?? []) {
    if (typeof via === "string") continue;
    total += 1;
    const id = via.url ? String(via.url).split("/").pop() : via.source;
    if (ALLOWED.has(id)) {
      accepted.push(`${name} · ${id} · ${via.severity}`);
    } else {
      offenders.push(`${name} · ${id} · ${via.severity} · ${via.title}`);
    }
  }
}

const summary = report.metadata?.vulnerabilities ?? {};
process.stdout.write(
  `[audit] ${total} advisor${total === 1 ? "y" : "ies"} ` +
    `(critical ${summary.critical ?? 0}, high ${summary.high ?? 0}, ` +
    `moderate ${summary.moderate ?? 0}, low ${summary.low ?? 0}), ` +
    `${accepted.length} accepted, ${offenders.length} new\n`
);

for (const line of accepted) process.stdout.write(`  accepted: ${line}\n`);

if (offenders.length > 0) {
  for (const line of offenders) process.stderr.write(`  unmatched: ${line}\n`);
  process.stderr.write("[audit] unaccepted advisories present — review before shipping\n");
  process.exit(1);
}

process.stdout.write("[audit] no unaccepted advisories\n");
