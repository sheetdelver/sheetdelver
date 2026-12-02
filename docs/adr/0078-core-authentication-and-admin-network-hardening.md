# ADR-0078: Core authentication and admin network hardening

**Status:** Completed — published in Core 0.22.5; operator acceptance recorded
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
work in the initial change. The December 1 expanded audit and user-approved
repair scope are recorded below; their decisions supersede the stated initial
exclusions where noted.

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

Do not use client-supplied `X-Forwarded-For` for Admin CIDR checks. The
shell overwrites `X-Sheet-Delver-Client-Address` from its TCP peer using the Node
instrumentation hook before rewrites. Core requires a valid stamp on loopback
Admin requests; direct non-loopback Core callers use their socket address only.
Local HTTP administration goes through the shell, while offline bootstrap and
recovery commands are unchanged.

December 1 review replaces the initial implicit loopback/X-Real-IP trust with
explicit `security.admin.proxy` configuration: exact trusted proxy CIDRs and a
selected `x-real-ip` or `cf-connecting-ip` header. A configured proxy must overwrite
that header with one verified visitor address. Missing or malformed assertions
are denied, never replaced with loopback. Other peers use their observed address
and cannot assert a visitor IP. Without proxy configuration, the TCP peer is the
client; a deployment behind a proxy must configure it to filter original visitors.
All Node-dependent parsing lives under server/security.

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

- Admin no longer derives network authority from caller-controlled XFF.
- A missing shell hook/stamp denies loopback Core Admin traffic instead of
  treating it as a local CLI. Use the shell for local HTTP administration.
- Proxy trust and allowed visitor networks are separate. Operators must configure
  their actual reverse-proxy peer and overwrite the selected visitor header;
  no code can recover an original address that the deployment does not provide.
- Direct deployments need no proxy configuration. Configured proxies with absent
  or invalid assertions are denied even if the proxy itself is in an allowed CIDR.
- The initial correction left Express/socket forwarding trust unchanged.
  The expanded December 1 correction below replaces that remaining trust.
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
  (`src/server/security/shellClientAddress.ts`,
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
- Initially deferred: Socket.IO forwarding trust. Selected and corrected in
  the December 1 expansion below.
- SDK and integration improvements from the audit, including typed actor
  and item data, adding or removing `getConfig()`, publishing the SDK as a
  versioned npm package, a CI check so authoring docs cannot lag the host
  version, clearer `module:check` errors for unmapped imports, and a tested
  Foundry login table, remain separate work.

A concrete new failure, or a decision to take up one of the follow-ups,
should be tracked in a new issue or ADR rather than by reopening this
record after merge.

## Review corrections — December 1, 2026

Authorized read-only production checks reproduced both original defects on the
running 0.22.3 deployment: `/api/system` returned 401 while the same request with
`?x=socket.io` returned 200 without credentials. On the private Admin hostname,
a caller-selected disallowed XFF produced 403; changing only XFF to loopback
reached authentication (401). This establishes caller-controlled network
decisions, not successful Admin password bypass or an off-network acceptance
test. The public hostname continued to hide Admin with 404. No world mutations,
character reads, logins, configuration changes or deployment occurred.

Review also found malformed proxy assertions falling back to allowed loopback,
implicit proxy trust, a missing-stamp fallback, and a Node import in shared code.
The current decision above supersedes those initial behaviors. The new real-HTTP
regression checks plain/query variants, invalid credentials and valid player
cookies through Express without Foundry. Address tests cover direct peers,
missing instrumentation, trusted loopback/LAN proxies, untrusted header spoofing,
missing/invalid visitor assertions, both supported header configurations and
actual CIDR decisions.

The operator confirmed the private HAProxy connection's source address using a
VM packet capture. Deployment instructions now specify that exact peer and an
HAProxy rule overwriting X-Real-IP. Subsequent operator acceptance is recorded below; local tests alone did not
establish production acceptance. Application metadata and SDK/API versions are
unchanged. PR/merge and release remain pending.

Validation after review corrections: the full Core unit suite, full TypeScript
check, ADR metadata check and changed-document relative links pass. Type checking
also identified and corrected the original hook's overly broad `emit` signature.
Isolated Next16.4.6 webpack development and production fixtures pass five real
request cases: trusted proxy/allowed visitor; denied visitor with forged XFF;
missing visitor header; malformed visitor header; and an untrusted socket peer
forging visitor and internal shell headers. The production fixture build passed;
this is not a full application build or deployed-branch acceptance. All temporary
listeners were stopped after validation; operator configuration was untouched.

## Deployed branch smoke verification — December 1, 2026

The operator reported adding the proxy settings and reloading production with
the branch. Authorized unauthenticated, read-only checks then observed:

- Public status reports0.22.4, connected and initialized.
- Both plain `/api/system` and the former `?x=socket.io` bypass return401.
- The public player hostname still hides `/api/admin/auth/me` with404.
- The private Admin endpoint returns401 (authentication required) for baseline,
  forged outside/loopback XFF and forged visitor/internal shell-address headers.
  Unlike the earlier deployment, these headers no longer change the observed
  network decision from this allowed test location.

These checks establish deployed smoke acceptance of the URL fix, public-host
isolation and header-spoof resistance from the tested location. The operator then excluded their client network from the application allowlist:
plain and forged XFF/X-Real-IP loopback requests both returned403. After restoring
the allowlist both returned401. This verifies application denial and restoration
through the deployed private proxy; no firewall rule changes were required.
Transient500s cleared, but their cause was not log-confirmed. Running process Git
SHA and authenticated Admin actions were not independently checked. Missing or
malformed proxy assertions were verified in isolated policy/Next tests. The
agent did not change production data or configuration.

## Expanded security correction — December 1, 2026

The user selected all six additional application findings and both dependency
advisories from the broader audit for repair on this branch. No module or SDK
feature work is included; application/SDK/API versions remain unchanged.

| Finding | Correction | Regression evidence |
| --- | --- | --- |
| SEC-01: wrong passwords destroyed an existing player connection | Authenticate and persist replacement first; serialize same-name login attempts and check identity/world authority | Mocked actual service verifies failed passwords/storage, successful replacement, concurrent attempts, identity mismatch and world transition |
| SEC-02: any player UI-error report could disable a managed module | Separate bounded browser diagnostics from executable lifecycle authority; UI-serving GET failures only log | Managed/local report tests preserve enablement and status |
| SEC-03: Engine.IO advisory | Lock 6.6.11 → 6.6.13, with its compatible ws dependency | Installed lock graph and production audit |
| SEC-04: throttles/socket limits/audits still trusted XFF | Disable Express proxy trust; use one verified address resolver, separate public proxy policies, bounded socket map | Actual HTTP limits resist forged-header rotation; socket/address tests cover trusted, missing, invalid and ambiguous policies |
| SEC-05: Admin status/worlds/cache lacked session checks | Require account and Admin session, no-store responses; restart UI handles expired sessions | Actual registrar returns401 without valid credentials and200 with synthetic Admin session |
| SEC-06: internal HTTP disabled Secure player cookies behind TLS | Production Secure default, explicit HTTP override, consistent creation/deletion | Captured synthetic Set-Cookie for both actions and policy validation |
| SEC-07: case variants bypassed small request-body caps | Match Express case-insensitive routing | Actual HTTP case/trailing-slash variants return413 |
| SEC-08: Windows cross-spawn advisory | Lock 7.0.6 → 7.1.2 | Full graph audit; no claim of Linux application RCE |

Public ingress trust is opt-in via `security.client-proxies`, independent of the
Admin allowlist and its proxy policy. Without it, visitors behind a proxy share
its observed-address bucket. Invalid or ambiguous assertions share an unresolved
bucket, never a caller-selected identity. Operators must verify the public
connector path before configuring per-visitor limits. `security.player-cookie-secure`
defaults true outside explicit HTTP development; intentional HTTP production must
opt out. These additions are documented configuration, not SDK contract changes.

Validation: full Core unit suite (including client suites), standalone client
suite, full integration suite, lint, TypeScript, ADR metadata, changed-document
relative file links and `git diff --check` pass. The final isolated production
build passes using generated CI settings without the root `.env` or user data.
Both complete and production-only npm audits report zero known advisories on
December 1. A real local Engine.IO/WebSocket fixture verifies the same address
bucket survives forged-XFF rotation and rejects the 31st connection attempt.
Two preexisting integration fixtures now supply the required shell stamp while
explicitly asserting denial without it; no security gate was weakened.

New regressions cover storage failure and authority changes during both login
and persistence. Maintenance intentionally closes live sockets; the race test
verifies only the preexisting encrypted record survives, not the rejected new
login. The restart recovery UI has type/build coverage but no new browser
acceptance run. Public guides updated: API, configuration, security operations,
module manifest, UI and architecture. Module authoring/contract exports, README,
release procedure and screenshots require no changes for these corrections.

The new fixes have not been exercised against production credentials or a live
Foundry world. No production disruption, configuration change or world mutation
was part of this implementation.

## Production-install dependency follow-up — December 1, 2026

After commit1cf675d3 was pushed, the operator's `npm ci` reported four high
vulnerabilities. Rechecking the same lock reproduced those findings: one
[ws memory-exhaustion advisory](https://github.com/advisories/GHSA-37g9-w4hg-h9qr)
propagated through engine.io-client, socket.io-client and socket.io-adapter.
The earlier zero-advisory result is preserved as dated evidence, not treated as
proof that the remaining ws8.21.3 copy was safe. Engine.IO already used ws8.23.1;
the client and adapter still resolved the vulnerable copy.

Update socket.io-adapter2.5.8 →2.5.9 and deduplicate all ws copies to8.23.1.
Keep socket.io/socket.io-client4.8.4. Engine.io-client6.6.6 requires `~8.21.0`
(and the queried latest6.6.8 retains that restriction), so add a scoped
`engine.io-client` → `ws:^8.23.1` override. Remove it when the upstream dependency
range accepts patched ws. This is a reviewed same-major WebSocket correction;
reject npm's suggested Socket.IO4.2.0 downgrade. No application or SDK/API version
bump, protocol change, production mutation or exploit stress test is included.

Validation passed with a clean isolated `npm ci` (zero advisories), complete and
production-only audits (zero), lint, TypeScript, full unit/client and integration
suites, and the production build. Existing real HTTP/WebSocket regressions ran
against the patched graph. ADR metadata, documentation links and diff whitespace
also pass. Deployment/operator acceptance remain pending.


## Publication closeout — December 1, 2026

Core0.22.5 is released (local main/tag829b1c48 verified; publication completion
reported by the operator). The operator confirmed the deployment running and the
Admin cookie's Secure, HttpOnly and Strict flags. Earlier production network
checks and automated session-replacement evidence retain their recorded limits.
Hosted release workflows were not independently re-queried during this closeout.
The historical pending statements above describe their dated checkpoints.
