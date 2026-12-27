# Security Operations

This runbook covers the local operator actions introduced by ADR-0033 Phases 3
and 4.
All paths are relative to the configured `<DATA_DIR>` unless stated otherwise.
For setting purpose, defaults, and required/optional status, see
[`CONFIGURATION.md`](CONFIGURATION.md).

## Core service-account role

Use a dedicated **full Gamemaster** Foundry account for Core in each world.
Assistant Gamemaster is not sufficient for the service account. Keep its credentials
server-side using the references below; human users retain separate caller-bound
connections. A SheetDelver administrator session is not a Foundry role grant.

[ADR-0064](adr/0064-module-world-context-and-data-migrations.md#full-gm-service-account-connection-and-recovery-prerequisite)
requires Core to block world connection/readiness on lower or unknown roles and
on active demotion, with an actionable admin error and fresh-role retry after
manual correction in Foundry. **Role enforcement shipped in Core 0.19.0**;
Core 0.18.1 does not enforce it. See the
[configuration recovery procedure](CONFIGURATION.md#service-account-role-and-recovery).
Never work around a blocked service account by borrowing a human GM session,
changing player ownership or automatically promoting the account.

## External Secrets

The Foundry service-account username and secret-bearing settings accept
exactly one structured reference:

```yaml
foundry:
    username: { env: FOUNDRY_USERNAME }
    password: { env: FOUNDRY_PASSWORD }

security:
    service-token: { env: APP_SERVICE_TOKEN }
    admin-pepper: { file: /run/secrets/sheet-delver-admin-pepper }
    foundry-session-key: { file: /run/secrets/sheet-delver-session-key }
```

Environment references must name a populated variable. File references must be
absolute, regular non-symlink files no larger than 16 KiB. On POSIX systems,
file mode must deny all group/other access, for example `0600`. A Foundry
session-key file must be outside `<DATA_DIR>` so copying the data directory does
not also copy the decryption key.

Legacy inline values still load with an operator warning to permit migration.
Move each value to its secret provider, replace it with a structured reference,
restart, and confirm the warning is gone. The legacy `admin-setup-token` setting
and `APP_ADMIN_SETUP_TOKEN` are ignored and should be removed.

## Admin Origin And Sessions

The application runs one Next.js shell and one Core Service. Configure the
local browser URL that may expose the admin route group:

```yaml
app:
    admin-origin: https://sheetdelver.internal.example

security:
    admin:
        allowed-networks:
            - 127.0.0.0/8
            - ::1/128
            - 192.168.1.0/24
```

`APP_ADMIN_ORIGIN` and comma-separated `APP_ADMIN_ALLOWED_NETWORKS` override
those settings. The origin must contain only HTTP(S) scheme, hostname, and an
optional port. CIDRs are validated during startup and an empty list is rejected.

The shell serves `/admin` and proxies `/api/admin` only when the request `Host`
matches the configured origin. Other local or external hostnames receive `404`.
Core also checks browser `Origin`/`Referer` and the effective client address.
The reverse proxy must preserve `Host`, keep the application listener off the
public network, and overwrite the single visitor-IP header selected under
`security.admin.proxy`. Configure its exact trusted peer CIDRs separately from
allowed client networks; missing or invalid visitor addresses from a configured
proxy are denied. Without proxy configuration, the allowlist checks the shell's
TCP peer, not the original visitor. `X-Forwarded-For` is not used for Admin.
See [proxy configuration and verification](CONFIGURATION.md#admin-client-addresses-behind-a-proxy).
Loopback Core Admin HTTP calls must go through the shell's `/api/admin` route;
local bootstrap/recovery tools still operate offline. Do not publish the local admin hostname through an external
tunnel. Host matching is routing policy; the CIDR/firewall rule is the network
security boundary.

Admin browser sessions are in-memory, revocable, and valid for 15 minutes. The
opaque credential is held only in an HttpOnly, SameSite=Strict cookie scoped to
`/api/admin`; `Secure` follows the configured admin origin's HTTPS scheme.
Browser code retains only the CSRF token in module memory. Cold and unplanned
restarts revoke all admin sessions. A successful supervised module-runtime
restart uses a two-minute, single-use owner-only handoff containing one-way
opaque-token digests and server-side claims; the browser cookie value is never
written to disk. The replacement process consumes and deletes that handoff.
On the first Phase 3 admin load, the exact legacy
`admin-token` and `admin-csrf` local-storage entries are removed without reading
or clearing unrelated preferences.

### Module Mutation Limits

Module mutations under `/api/admin/modules`, `/lifecycle`, `/manager` and `/catalog`
share a budget of 30 requests per minute per verified client address, before
authentication and filesystem work. Exhaustion returns HTTP 429 and `Retry-After`.
GET, HEAD and OPTIONS do not consume this budget, so status polling remains
available. This limit applies in development too; the explicit
`security.rate-limit.enabled: false` switch disables it. Login window/attempt
settings do not change this separate operational budget. Counters are in memory
and reset when Core restarts. Missing verified addresses share a fallback budget;
raw forwarded headers cannot choose a different key.

### Development-Only Lockout Exception

`npm run dev` explicitly runs Core and the shell with `NODE_ENV=development`.
In that operator-controlled mode, admin setup/login/reset requests are not
rate-limited and failed admin passwords do not increment or honor the persisted
account lockout. `npm start` explicitly uses `NODE_ENV=production` and retains
both protections. An unset or unrecognized `NODE_ENV` also retains them; only
explicit development bypasses the controls. This distinction does not change
the 15-minute lifetime of a successful admin session or the player-login rate
limiter. Do not expose a development process to an untrusted network: password
verification still runs, but brute-force throttling and lockout do not.

## Bootstrap And Recovery

When no admin account exists, issue a bootstrap credential from the local
console:

```bash
npm run admin:bootstrap -- --data-dir=<DATA_DIR>
```

It is valid for 60 minutes and only for account creation. Issuing another
bootstrap credential replaces the previous one. The stored file contains a
salted digest, not the displayed credential; success or expiry consumes it.

When an admin account already exists, issue a recovery credential:

```bash
npm run admin:recover -- --data-dir=<DATA_DIR>
```

It is valid for 10 minutes and only for password reset. A successful reset
revokes every active admin session. Wrong guesses do not consume an otherwise
valid bootstrap or recovery credential.

## Foundry Session Encryption

Cross-restart Foundry user sessions use one installation key to encrypt the
map of independent browser/Foundry session records. An explicit
`APP_FOUNDRY_SESSION_KEY` or resolved `security.foundry-session-key` takes
priority. The value must decode to exactly 32 bytes and use an explicit prefix:

```bash
printf 'base64:'; openssl rand -base64 32 | tr -d '\n'; printf '\n'
```

The encrypted AES-256-GCM envelope is written atomically with owner-only mode at
`<DATA_DIR>/security/foundry-sessions.enc.json`. It contains a key identifier,
IV, authentication tag, and ciphertext, never plaintext cookies.

When no explicit current or previous key is configured, Core creates and reuses
an owner-only automatic key at
`$XDG_CONFIG_HOME/sheet-delver/foundry-session.key`, or
`~/.config/sheet-delver/foundry-session.key` when `XDG_CONFIG_HOME` is unset.
This path is outside `<DATA_DIR>` and does not require changing `settings.yaml`.
Back up the key separately from the data directory if cross-host restoration is
required. Startup resolves parent symlinks before enforcing this separation, so
an `XDG_CONFIG_HOME` symlink cannot place the key physically inside
`<DATA_DIR>`.

At first startup with either an explicit or automatic key, the old
`<DATA_DIR>/cache/core/sessions.json` is encrypted and then removed. If no key
can be created or loaded, startup reports the failure. Core never replaces a
missing automatic key while an encrypted envelope exists; restore that key or
configure a matching explicit current/previous key.

## Key Rotation

1. Preserve current key A in the secret provider.
2. Generate key B and set B as `APP_FOUNDRY_SESSION_KEY`.
3. Set A as `APP_FOUNDRY_SESSION_PREVIOUS_KEY`.
4. Restart. A successful load with A immediately rewrites the envelope with B
   and logs that re-encryption completed.
5. Confirm restoration and the re-encryption log, then remove the previous-key
   setting and retire A.

Do not remove A before one successful load. A previous key without a current
key is rejected at startup. Both keys use the same explicit encoding rules.

## Rollback And Loss Of Key

A pre-Phase-3 binary cannot read the encrypted envelope. Rolling code back may
recreate plaintext persistence and is therefore a security regression; retain
the encrypted file, restore Phase 3 code, and re-authenticate users instead.

If neither configured key matches the envelope, startup fails rather than
discarding or silently accepting session data. Restore the matching key. If the
key is permanently lost, move or delete only
`<DATA_DIR>/security/foundry-sessions.enc.json` during an intentional maintenance
window and have users log in again. Do not place a replacement key under
`<DATA_DIR>` merely to make startup succeed.

For an application rollback that must proceed, disable persistence, preserve a
copy of the encrypted envelope outside the running data directory, and require
fresh Foundry logins. Never convert the encrypted envelope back to plaintext.

## Credential Rotation Checklist

- Rotate the Foundry account password in Foundry and its external secret
  provider together, then restart and verify the Core account login.
- Rotate the service token in its external secret provider and every trusted
  server-side caller; it is never a browser credential.
- Rotate the optional admin pepper only together with an admin password reset,
  because changing it invalidates the stored password verifier.
- Use the recovery flow to rotate the admin password; all admin sessions are
  revoked automatically.
- Use the current/previous procedure above for session encryption keys.

After migration or rotation, verify player login/restoration, admin login and
logout, host/origin/network denial outside the local admin policy, and absence of reusable
secrets in `<DATA_DIR>/config/settings.yaml` and plaintext session caches.

## Request And Realtime Diagnostics

Every Core HTTP request receives a server-generated UUID returned through
`X-Request-ID`. When the browser reports a stable `internal-error`,
`invalid-json`, or `request-body-too-large` code, use that ID to find the
corresponding Core log entry. HTTP 500 logs contain a bounded response type/code
summary and query-free path; raw exception response bodies, credentials, and
upstream payloads are not echoed to the client.

Credential and telemetry requests use smaller JSON limits than document
mutation routes: player login is 8 KiB, admin setup/login/recovery is 16 KiB,
and module UI-health is 4 KiB. A rejection at these boundaries occurs before
the route invokes Foundry session creation, admin credential verification, or
module diagnostic recording. Matching is case-insensitive, including trailing
slashes, just like the protected Express routes.

Guest Socket.IO clients receive only the public status projection. Authenticated
clients receive the private projection after server-side session restoration.
Socket payloads are limited to 256 KiB and connection attempts to 30 per
effective client address per minute, with at most 10,000 tracked addresses.
HTTP limits, socket admission and audit attribution share a verified address
resolver. Caller `X-Forwarded-For` never selects an identity. Public ingress
uses `security.client-proxies`; private Admin uses only `security.admin.proxy`.
Without public proxy configuration visitors share the observed proxy's bucket.
Missing/invalid assertions share an unresolved bucket, not a caller-chosen one.
See [client address configuration](CONFIGURATION.md#public-client-addresses-and-player-cookies).

Admin operational reads (`status`, `worlds`, `cache`) require an Admin session,
in addition to network/origin checks, and use `Cache-Control: no-store`.
Authentication bootstrap remains on `/admin/auth/status`. If a restart expires
the session, the Admin restart screen returns to the normal login flow.

Player login authenticates and saves the new session before replacing an existing
connection. Failed passwords or failed persistence do not revoke that connection;
same-user concurrent login attempts are serialized. World-authority changes
still reject in-flight logins. Production player cookies default to Secure even
with an internal HTTP hop; see the explicit HTTP exception in configuration.

Browser module UI-error reports are bounded, untrusted diagnostics for Admin
review. They never disable either managed or local modules. UI-serving GET
failures are logged without changing lifecycle state. Administrative actions
and independently detected server runtime failures retain their lifecycle rules.

## Dependency Security Maintenance

Install the committed dependency graph with `npm ci`. Run `npm audit` for the
complete graph and `npm audit --omit=dev` for production dependencies; a passing
high-severity CI gate does not mean there are no lower-severity findings. Review
compatible fixes before updating the lockfile, then run lint, type checks, unit,
client and integration tests and an isolated production build. Avoid forced
dependency downgrades or unreviewed overrides to silence an audit.

The November 26, 2026 dependency correction updates Next.js and eslint-config-next
from 16.4.2 to 16.4.6. The [November Next.js security release](https://nextjs.org/blog/november-2026-security-release)
provides the fixes; 16.4.6 includes subsequent bug fixes. TypeScript ESLint's
transitive packages move from 8.72.0 to 8.74.0 within the existing supported range,
updating minimatch from 10.2.6 to 11.0.9 to resolve its
[glob amplification advisory](https://github.com/advisories/GHSA-g3hv-75wg-m249).
The full npm audit changed from eight moderate findings to zero on that date.
This is a dated audit result, not a guarantee against future advisories.

The Next development HMR correction described in [Contributing](CONTRIBUTING.md#next-development-synchronization-correction)
is retained for 16.4.6: the vendor target is byte-identical to 16.4.2 and still
broadcasts the initial synchronization. Its original/corrected SHA-256 checks
remain unchanged; only the supported version and manifest name change. Production
build/start do not apply that development-only patch. Application and SDK/API
versions are unchanged by this dependency correction.

Validation passed with Node 22.23.5 in a clean copied workspace: lint, type checks,
unit/client/integration suites and a production build with a generated BUILD_ID.
The tests used isolated fixture data without deployment credentials or a live
Foundry connection. Production login recovery still requires operator verification.

For deployment, follow the [PM2 install/build/restart sequence](GETTING_STARTED.md#running-locally).
An upgrade prompt is not a completed production build. Keep the process stopped
until installation and build finish successfully.

The December 1, 2026 follow-up updates Engine.IO 6.6.11 → 6.6.13 and
cross-spawn 7.0.6 → 7.1.2, including Engine.IO's ws dependency. These address
[GHSA-v775-f652-7rv6](https://github.com/advisories/GHSA-v775-f652-7rv6) and
[GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m).
The cross-spawn advisory concerns Windows command execution; this is not evidence
of a Linux application RCE. Re-run both audits when deploying: advisory results
are time-dependent, not a permanent security guarantee.

A subsequent December 1 production-install report exposed four high findings
from one additional [ws advisory](https://github.com/advisories/GHSA-37g9-w4hg-h9qr).
The lock still used ws8.21.3 beneath engine.io-client and socket.io-adapter, even
though the earlier audit response reported zero. The corrected graph uses
ws8.23.1 throughout, with socket.io-adapter2.5.9. Socket.IO remains4.8.4.
A scoped `engine.io-client` override permits patched ws8 releases because that
client's declared `~8.21.0` range excludes the fix. Remove the override once an
upstream client accepts a patched range, and verify every resolved ws copy.
Do not use `npm audit fix --force` to apply its suggested Socket.IO4.2.0 downgrade.

The December 27, 2026 correction for the planned 0.26.1 patch updates
sanitize-html 2.18.1 → 2.19.0, its types 2.16.1 → 2.16.2, domutils
4.0.2 → 4.1.2 and resolved semver copies to 6.3.2 / 7.8.6. The types update
also removes its obsolete htmlparser2/domutils dependency subtree. This addresses
the [SVG/SMIL sanitization advisory](https://github.com/advisories/GHSA-8g6g-w2rq-xcmc),
[DOM traversal denial of service](https://github.com/advisories/GHSA-42h4-gpjh-8xhf)
and [version-range parsing denial of service](https://github.com/advisories/GHSA-rfgr-cjwv-66j6).
The five reported package findings include inherited dependency-chain findings;
they do not establish five independently exploitable application paths.
Core already discards SVG/MathML at its rich-HTML boundary, and the regression
suite verifies that SVG/SMIL is removed while supported Foundry markup remains.
The correction uses compatible dependency updates without new overrides. Next.js,
its development patch and SDK/API contracts are unchanged.

On December 27, a clean install and both full/production audits reported zero
findings. Lint, type checks and unit/client/integration suites passed on Node
24.24.0; the sanitizer boundary also passed on Node 22.24.0, and an isolated
production build completed on that CI-compatible Node 22 runtime. Fixtures used
no deployment credentials or live Foundry sessions. These are local results;
CI and production deployment acceptance remain separate.
