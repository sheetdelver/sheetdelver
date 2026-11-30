# ADR-0078: Core authentication and admin network hardening

**Status:** Implemented — high-severity fixes landed on `fix/security-auth-hardening`; pull request review and merge pending
**Date:** 2026-11-30
**Related:** ADR-0001, ADR-0033

---

## Context

A read-only audit of Core `main` at `4589b83` (v0.22.4) reviewed security,
architecture, player-data privacy, the module install path, the public SDK,
and Foundry integration. Dependencies had no known vulnerabilities at the
time of the audit. Two high-severity authentication issues were selected for
immediate repair on this branch. Medium and low findings, and SDK or
integration improvements, are recorded below as follow-ups rather than as
work in this change.

**High: the admin IP allowlist can be bypassed through the Next.js proxy.**
`requireAdminNetwork` in `src/server/security/policies.ts` trusted the first
`X-Forwarded-For` hop whenever the Core socket was loopback. The Next.js
shell rewrites `/api` and `/api/admin` to Core over loopback. Next 16.4.6's
httpxy rewrite does not enable `xfwd`, so a client-supplied
`X-Forwarded-For` is forwarded unchanged. Anyone who could reach the admin
host could claim `127.0.0.1` and pass the CIDR check. Password, CSRF, and
rate limits still applied, but the network lock did not.

**High: adding `socket.io` to a URL skipped the session check.**
`createAuthenticateSession` in `src/server/middleware/authenticateSession.ts`
called `next()` whenever `req.url` contained the substring `socket.io`.
Express includes the query string in `req.url`, so unauthenticated requests
such as `/api/system?x=socket.io` skipped the 401. Most handlers then failed
without a client, but `GET /system` returned `worldStateStore.getSystem()`
with no session. Socket.IO is mounted on the HTTP server at `/socket.io`,
not under the `/api` router, so the exemption was unnecessary.

## Decision

Do not use client-supplied `X-Forwarded-For` for admin CIDR checks. The
shell stamps `X-Sheet-Delver-Client-Address` from the TCP peer that
connected to Next.js, via a Node `instrumentation.ts` `register()` hook that
overwrites the header on every `request` and `upgrade`. Core uses that
header only when the Core socket is loopback (the rewrite proxy or a local
CLI). A non-loopback Core socket is treated as a direct caller and uses the
peer address only. `X-Real-IP` is consulted only when the shell itself also
observed a loopback peer, which covers a same-host TLS terminator that
overwrites that single header. `X-Forwarded-For` is never an input to the
allowlist decision, because a rightmost-hop rule is not viable when the
trusted proxy does not append a hop.

Remove the `req.url.includes('socket.io')` exemption from
`authenticateSession`. Session and service-token checks apply to every
request that reaches the `/api` router. Socket.IO authentication remains in
the gateway and the connection limiter.

Compare the service token with `timingSafeEqual` in both
`authenticateSession` and `tryAuthenticateSession`. This also closes the
low-severity `===` comparison noted in the audit.

`docs/CONFIGURATION.md` documents the stamped header, the ignored
`X-Forwarded-For` value, and the narrow `X-Real-IP` case.

## Consequences

- Admin allowlist decisions no longer follow a client-controlled forwarding
  header. The default loopback list still permits local CLI access to Core
  on loopback when no shell stamp is present.
- The admin fix depends on the Next.js Node instrumentation hook running
  before the server handles requests. Next.js documents that `register()`
  completes first. If the hook did not run, Core cannot distinguish the
  rewrite proxy from a local CLI, and the default loopback allowlist would
  still allow the proxied request.
- A TLS terminator on the same host as the shell still appears as
  `127.0.0.1` unless it overwrites `X-Real-IP`. That passes the default
  allowlist; a LAN-only list that drops loopback would deny the request
  until `X-Real-IP` is set.
- Express `trust proxy` remains `loopback`, so `req.ip` elsewhere can still
  follow client `X-Forwarded-For`. `requireAdminNetwork` no longer uses
  `req.ip` or that header. The Socket.IO connection rate limiter still
  reads `X-Forwarded-For`; that path was left out of scope.
- Unauthenticated `/api` URLs that mention `socket.io` now receive 401.
  Player socket logins are unchanged because they do not pass through this
  middleware.

## Implementation Plan

- [x] Complete the read-only Core audit of `main` at `4589b83` (v0.22.4).
- [x] Stamp the shell-observed client address and stop trusting
      `X-Forwarded-For` in `requireAdminNetwork`.
- [x] Remove the `socket.io` session exemption and compare service tokens
      with `timingSafeEqual`.
- [x] Add focused unit tests for both fixes and document the client-address
      behavior in `docs/CONFIGURATION.md`.
- [x] Record this audit and the branch work in ADR-0078.
- [ ] Publish `fix/security-auth-hardening` for review, then open a pull
      request into `main`. Merge remains the operator's decision.

## Closeout — November 30, 2026

This records the audit and the work completed on
`fix/security-auth-hardening`. It does not close review, merge, or
publication.

**Completed on this branch**

- Admin CIDR checks use `resolveProxiedAdminClientAddress` and the
  shell-stamped `X-Sheet-Delver-Client-Address` header
  (`src/shared/security/shellClientAddress.ts`,
  `src/server/security/shellClientAddressStamp.ts`,
  `src/instrumentation.ts`, `src/server/security/policies.ts`).
- API session middleware no longer skips authentication based on a
  `socket.io` substring (`src/server/middleware/authenticateSession.ts`).
- Service-token comparison uses `timingSafeEqual`
  (`src/server/security/serviceToken.ts`).
- Focused unit tests were added and registered in `src/tests/unit/run.ts`.
  `admin-client-address.test.ts`, `authenticate-session.test.ts`,
  `auth-status-smoke.test.ts`, `localhost-policy.test.ts`, and
  `socket-connection-policy.test.ts` passed. The full unit suite was not
  green in the implementation environment because existing release-helper
  tests require a `zip` binary that was not installed; those failures are
  unrelated to this change.

**Remaining follow-ups (not in this change)**

- Medium: enforce Content Security Policy instead of Report-Only; require a
  session or short-lived token for module UI; reject unmapped or remote
  imports during rewrite (see also ADR-0033's report-only CSP note).
- Medium: hide the service account from the public login roster; give
  logged-in players a narrower status payload than the full roster, Foundry
  URL, debug flags, and untyped `adapter.getConfig()`.
- Medium: replace the presence-only module `signature` check with a real
  signature, or stop calling the field a signature; sign catalogs and
  manifests.
- Medium: reload a module's adapter and UI in place instead of restarting
  the whole server on install or upgrade.
- Medium: run live Foundry socket tests, client tests, or acceptance tests
  in CI where practical.
- Low: return fixed public error codes from API failures, including login,
  and keep detailed `Error.message` values on the server.
- Out of scope on this branch: Socket.IO connection rate limiting still
  consults `X-Forwarded-For`.
- SDK and integration improvements from the audit, including typed actor
  and item data, adding or removing `getConfig()`, publishing the SDK as a
  versioned npm package, a CI check so authoring docs cannot lag the host
  version, clearer `module:check` errors for unmapped imports, and a tested
  Foundry login table, remain separate work.

A concrete new failure, or a decision to take up one of the follow-ups,
should be tracked in a new issue or ADR rather than by reopening this
record after merge.
