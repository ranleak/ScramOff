# Contributing

Thanks for taking the time. ScramOff is a small, opinionated codebase; the rules
below keep it maintainable and keep its privacy claims honest.

## Ground rules

1. **No placebo features.** Every privacy control must map to code in
   `src/shared/privacy/policies.ts` (or an equally testable seam) and must be covered
   by a test. If it cannot be verified, it does not ship.
2. **No mock proxying.** The engine is the real Scramjet. Do not replace it with
   fixtures, canned HTML or "demo mode" outside of tests.
3. **Do not weaken the security posture** (session requirement, origin checks,
   destination policy, integrity checks, CSP) without a documented threat-model
   update and a reviewer's agreement.
4. **Documentation is part of the change.** Privacy or security behaviour changes
   require edits to `docs/PRIVACY.md` / `docs/SECURITY-THREAT-MODEL.md`.
5. **Be precise about anonymity.** Never claim complete anonymity, complete
   surveillance prevention, or invisibility to the proxy operator, the network or
   endpoint software.

## Development

```bash
npm ci
npm run dev          # rebuilds on change; restarts the server on edits
npm run typecheck
npm test
npm run build && npm run verify:assets
```

`npm run dev` serves the real production pipeline (service worker, engine assets,
integrity manifest) — that is what makes proxy bugs reproducible. There is no HMR for
the browsing view; reload the page after a rebuild.

## Layout conventions

- `src/shared/**` — isomorphic, dependency-free, unit-tested. No DOM, no Node APIs.
- `src/server/**` — Node only. Every exported function that touches input either
  validates it or documents why it is safe.
- `src/client/**` — browser only. UI strings are literal; DOM is built with helpers
  (`h`, `svg`, `setText`), never `innerHTML` with dynamic content.
- `src/client/styles/**` — one file per concern; design tokens live in `tokens.css`.
  No new colours that are not tokens.

## Tests

- Put tests in `tests/{shared,client,server}` mirroring the source path.
- Browser-only modules use a `// @vitest-environment happy-dom` docblock.
- Server integration tests build a throwaway app with `tests/helpers/build.ts`; do not
  depend on `dist/` existing.
- Security-relevant behaviour (policy refusals, traversal, CSRF, rate limits, header
  filtering) needs a test that fails if the check is removed.

## Commits and pull requests

- Conventional-ish subjects (`fix(server): reject credentialed destinations`).
- Keep PRs focused; include what changed, how it was verified, and any privacy/security
  implications.
- Do not add dependencies without stating why, which license, and how it is audited.
  AGPL-compatible licenses only for runtime dependencies.

## Formatting

`npm run lint:format` runs Prettier in check mode. Run `npx prettier --write .` before
pushing; formatting-only diffs mixed with logic changes will be asked to split.
