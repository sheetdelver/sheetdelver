# Configuration Reference

Sheet Delver reads application configuration from
`<DATA_DIR>/config/settings.yaml`. This document describes the supported
settings, their defaults, and the environment variables used by normal
startup. Security procedures and key rotation are covered separately in
[`SECURITY_OPERATIONS.md`](SECURITY_OPERATIONS.md).

## Loading And Precedence

Complete maintenance, shipped in Core 0.19.1, persists its mode in
`<DATA_DIR>/config/module-upgrades/maintenance.json`. A restart honors that mode;
it does not restore ordinary Core/Next serving. Only the restricted admin/status
shell and one full-GM observation/write path run until reviewed completion.
Preserve the entire upgrade directory, receipts, leases and retained packages.
Do not delete mode/locks to escape recovery or downgrade to 0.19.0 to resume
new-format receipts. See [maintenance operations](MAINTENANCE_RUNTIME.md).

Normal `npm run dev`, `npm run build`, and `npm start` commands load a
project-root `.env` before starting Core or the application shell. Variables
already present in the process environment take precedence over `.env`.
Environment overrides then take precedence over `settings.yaml`, followed by
the defaults listed below.

The data directory is selected in this order:

1. `--data-dir=/absolute/or/relative/path`
2. `SHEET_DELVER_DATA`
3. `DATA_DIR` or `USER_DATA` compatibility aliases
4. Existing `./data`
5. Existing `~/.sheet-delver`
6. A newly created `./data`

Keep `.env` and `<DATA_DIR>/config/settings.yaml` owner-only (`0600` on
POSIX). Never expose server variables through `NEXT_PUBLIC_*` names.

## Reference Values

The Foundry username and secret-bearing settings accept either an inline
string or one structured reference:

```yaml
username: { env: FOUNDRY_USERNAME }
password: { file: /run/secrets/foundry-password }
```

Environment references must resolve to a populated variable. File references
must be absolute paths to regular, non-symlink files no larger than 16 KiB;
on POSIX they cannot grant group or other permissions. Inline usernames remain
supported for compatibility. Inline secret values remain migration-only and
produce an operator warning.

## Application Settings

| Setting | Required/default | Purpose |
| --- | --- | --- |
| `app.host` | Required; manager fallback `localhost` | Bind hostname used by the application shell and to construct its browser origin. |
| `app.port` | Required; manager fallback `3000` | Application shell HTTP port. |
| `app.api-port` | Required; manager fallback `3001` | Loopback Core Service port used by the shell proxy. Keep it separate from `app.port`. |
| `app.protocol` | Required; manager fallback `http` | Browser-facing `http` or `https` scheme. TLS may terminate at a reverse proxy. |
| `app.admin-origin` | Optional; defaults to the application origin | Exact local browser origin allowed to expose `/admin` and proxy `/api/admin`. Override with `APP_ADMIN_ORIGIN`. |
| `app.chat-history` | Optional; default `100` | Maximum chat messages returned when a request does not provide its own valid limit. |

`app.admin-origin` is a routing restriction, not the network boundary. Pair it
with `security.admin.allowed-networks`, a correctly configured reverse proxy,
and firewall policy.

## Foundry Connection

| Setting | Required/default | Purpose |
| --- | --- | --- |
| `foundry.host` | Required | Foundry hostname. Override with `FOUNDRY_HOST`. |
| `foundry.port` | Required | Foundry HTTP(S) port. Override with `FOUNDRY_PORT`. |
| `foundry.protocol` | Required | Foundry `http` or `https` scheme. Override with `FOUNDRY_PROTOCOL`. |
| `foundry.url` | Optional | Explicit endpoint retained for compatibility. `FOUNDRY_URL` has highest endpoint priority. Prefer host, port, and protocol for ordinary configuration. |
| `foundry.connector` | Recommended value `socket` | Selects the supported headless Socket.IO connection path. |
| `foundry.username` | Operationally required | Foundry service-account name used by Core; configure this user as full **Gamemaster** in each world (see role policy below). Accepts inline, `{ env }`, or `{ file }`; `FOUNDRY_USERNAME` directly overrides it. |
| `foundry.password` | Conditional | Service-account password. Omit only when that Foundry user has no password. Accepts inline, `{ env }`, or `{ file }`; `FOUNDRY_PASSWORD` directly overrides it. |
| `foundry.userId` | Optional compatibility field | Normally omit. Core resolves the service-account document ID from the configured username. |
| `foundry.foundryDataDirectory` | Legacy compatibility field | Parsed for existing configurations; live bootstrap does not read it. The retained offline import CLI takes its path explicitly. Do not set it for normal setup. |
| `foundry.allow-live-compendium-uuid-fallback` | Optional; default `false` | Diagnostic fallback for unresolved compendium UUIDs. Keep disabled so missing declarations are visible. Override with `APP_ALLOW_LIVE_COMPENDIUM_UUID_FALLBACK`. |

`FOUNDRY_HOST`, `FOUNDRY_PORT`, and `FOUNDRY_PROTOCOL` override their
individual settings. `FOUNDRY_URL` overrides the final connection endpoint,
but host, port, and protocol must still be valid because other configuration
and diagnostics use them.

### Service-account role and recovery

The configured Foundry service account **must be a full Gamemaster** in every
world SheetDelver serves. Assistant Gamemaster is insufficient. This requirement
applies to all Core world connections, not only module migration jobs. Set the
role on the actual Foundry user; neither `security.service-token`, SheetDelver
admin login nor a local configuration field grants Foundry permissions.

**Enforcement status:** [ADR-0064](adr/0064-module-world-context-and-data-migrations.md#full-gm-service-account-connection-and-recovery-prerequisite)
implements connection/reconnect/demotion checks shipped in Core0.19.0, absent
from0.18.1. Configure the full role before upgrading from older releases.

The implementation blocks bootstrap/world access for a missing, lower-role or
unverifiable service identity, while keeping administration available. Admin sees
that the configured account requires **Gamemaster**, with its observed role and
action to retry; players see only world unavailable. To recover, an administrator
changes the user's role in Foundry and retries the Core connection. Core verifies
fresh identity/role before publishing readiness, including after reconnect or a
world switch. It also blocks access if the account is demoted/deleted while active.
Core does not promote accounts automatically or retry indefinitely against the
same known role failure. This requirement does not change ordinary player or
Assistant user permissions, which remain caller-bound.

## Debug Settings

| Setting | Required/default | Purpose |
| --- | --- | --- |
| `debug.enabled` | Optional; default `false` | Enables debug-only HTTP routes and additional diagnostics. Disable outside active troubleshooting. |
| `debug.level` | Optional; default `1` | Logging threshold: `0` none, `1` error, `2` warning, `3` information, `4` debug. Level 4 also installs fatal process error handlers. |
| `debug.file-level` | Optional; default `3` | Server-only plain-text file threshold, using the same `0`–`4` levels. `0` disables file output. |

The existing logger writes `[LEVEL] message` lines to the console according
to `debug.level`. The manager and Core append the same messages, prefixed with
an ISO UTC timestamp, to `<DATA_DIR>/logs/sheetdelver-manager.log` and
`sheetdelver-core.log` according to `debug.file-level`. The files and directory
are owner-only. The application does not date filenames, rotate, or delete
these files. Set `debug.file-level: 0` to rely only on stdout/stderr capture
from a service manager, which can supply its own timestamps and retention. An operator
who uses the files should configure logrotate or equivalent. Each write
reopens the fixed file, so rename-based rotation works.
Level `4` can persist sensitive diagnostic arguments, just as the server
console can display them; restrict access and retention accordingly. A file
write failure is reported to stderr without stopping Core. For a default data
directory, `rg 'World lifecycle|Invalidating all sessions|Full-stack restart'
data/logs/sheetdelver-*.log` shows useful checkpoints. A setup log line alone
does not prove Foundry shut down: ambiguous status responses and timeouts need
separate investigation. Browser-only cookie expiry without a server request
may leave no server log line.
Routine Foundry `/api/status` handshake messages are DEBUG-level: they remain
visible with console level `4` but stay out of a level-`3` file log.

## Security Settings

### Credentials And Keys

| Setting | Required/default | Purpose |
| --- | --- | --- |
| `security.service-token` | Optional | Authenticates trusted server-to-server privileged API requests. It is never sent to browsers and does not affect player or admin login. If omitted, service-token bearer authentication is unavailable. Override with `APP_SERVICE_TOKEN`. |
| `security.admin-pepper` | Optional | Adds a deployment-held secret to the stored admin password verifier. Changing or removing it prevents the existing verifier from matching; use admin recovery to reset the password when rotating it. Override with `APP_ADMIN_PEPPER`. |
| `security.foundry-session-key` | Optional explicit override | Encrypts persisted Foundry user-session cookies with AES-256-GCM. It must decode to exactly 32 bytes with a `base64:` or `hex:` prefix. If omitted, Core creates an owner-only host key outside `<DATA_DIR>`. Override with `APP_FOUNDRY_SESSION_KEY`. |
| `security.foundry-session-previous-key` | Optional; rotation only | Allows one previous session key to decrypt and immediately re-encrypt existing sessions during rotation. It requires a current key and should be removed after successful rotation. Override with `APP_FOUNDRY_SESSION_PREVIOUS_KEY`. |

The automatic session key is stored under
`$XDG_CONFIG_HOME/sheet-delver/foundry-session.key`, or
`~/.config/sheet-delver/foundry-session.key` when `XDG_CONFIG_HOME` is unset.
It is separate from the Foundry password: losing it invalidates only persisted
Sheet Delver-to-Foundry sessions, requiring users to log in again.

`security.admin-setup-token` and `APP_ADMIN_SETUP_TOKEN` are obsolete and
ignored. Use `npm run admin:bootstrap` or `npm run admin:recover` instead.

### Request Policy

| Setting | Required/default | Purpose |
| --- | --- | --- |
| `security.rate-limit.enabled` | Optional; default `true` | Enables player-login rate limiting outside explicit `NODE_ENV=development`, plus CSP-report and Admin module-mutation limits in all modes. Admin login has additional controls described in the security runbook. |
| `security.rate-limit.window-minutes` | Optional; default `1` | Failed-login window per IP, in minutes. Existing explicit values are preserved; change a migrated `15` to `1` to shorten it. |
| `security.rate-limit.max-attempts` | Optional; default `5` | Maximum failed player-login attempts per IP in one window. Successful logins do not count. |
| `security.body-limit` | Optional; default `10mb` | Upper JSON-body ceiling. Sensitive routes impose smaller route-specific limits. |
| `security.cors.allow-all-origins` | Optional; default `false` | Explicitly permits every browser origin. Avoid in normal deployments. Override with `APP_CORS_ALLOW_ALL_ORIGINS`. |
| `security.cors.allowed-origins` | Optional; defaults to the application origin | Browser origins accepted by Express and Socket.IO. Override with comma-separated `APP_CORS_ALLOWED_ORIGINS`. |
| `security.admin.allowed-networks` | Optional; defaults to loopback CIDRs | IPv4/IPv6 client CIDRs permitted to reach Admin APIs. An empty or malformed list fails startup. Override with comma-separated `APP_ADMIN_ALLOWED_NETWORKS`. See the proxy requirements below. |
| `security.admin.proxy.trusted-networks` | Required when `security.admin.proxy` is present | Non-empty CIDR list of reverse-proxy peers **as seen by the Next.js shell**. Prefer exact `/32` or `/128` addresses. Separate from allowed visitor networks. |
| `security.admin.proxy.client-ip-header` | Required when `security.admin.proxy` is present | `x-real-ip` or `cf-connecting-ip`. The configured proxy must overwrite this header with one verified visitor IP. No automatic header selection or forwarding-chain fallback. |

| `security.client-proxies` | Optional; default empty list | Public HTTP/socket ingress policies. Each entry requires `trusted-networks` and `client-ip-header`, with the same validation as the Admin proxy. Independent of Admin trust. |
| `security.player-cookie-secure` | Optional; default `true`, except HTTP in explicit development mode | Browser player-cookie transport policy, independent of internal HTTP. Set `false` only for an intentional HTTP deployment. Must be a YAML boolean. |

#### Public client addresses and player cookies

Login/CSP throttles, socket admission and audit records use the verified client
address. Express forwarding-header trust is disabled. The shell stamps its TCP
peer for both HTTP requests and WebSocket upgrades; Core never uses caller XFF.
For public traffic through a proxy, configure its actual peer and a header it
**overwrites** with the verified visitor address:

```yaml
security:
    client-proxies:
        - trusted-networks: [192.0.2.10/32] # Replace with the actual shell-facing proxy peer.
          client-ip-header: x-real-ip
```

For a verified Cloudflare Tunnel path, use the connector's actual peer and
`cf-connecting-ip`. Do not copy the private Admin proxy into this list unless
it also serves public traffic. Public policies never grant Admin access;
Admin continues to use only `security.admin.proxy` and its visitor allowlist.
Do not define overlapping trusted-peer policies: ambiguous matches resolve to
an unknown address rather than selecting a caller-supplied header.

Without a matching policy, limits use the observed peer, so visitors behind an
unconfigured proxy share a bucket. Missing shell stamps or invalid assertions
from configured proxies share an `unresolved` bucket; they cannot reset limits
by rotating forwarding headers. Configure the verified public ingress to obtain
per-visitor limits. Socket admission also caps its address map at 10,000 entries.

Player cookies are Secure by default in production even with `app.protocol:
http`, because TLS can terminate upstream. Login and logout use identical
security attributes. HTTP local development keeps non-Secure cookies; deliberate
HTTP production requires `security.player-cookie-secure: false`. Forwarded
protocol headers never change this policy. Admin cookies retain their separate
policy derived from `app.admin-origin`.

#### Admin client addresses behind a proxy

Without `security.admin.proxy`, Admin uses the TCP peer observed by the shell
and ignores all visitor-IP headers. This is for direct connections. A reverse
proxy requires explicit configuration to enforce the allowlist against visitors
rather than the proxy itself; allowing the proxy's subnet is not a substitute.

Example for a reverse proxy on the same host that overwrites `X-Real-IP`:

```yaml
security:
    admin:
        allowed-networks:
            - 192.168.1.0/24
        proxy:
            trusted-networks:
                - 127.0.0.1/32
                - ::1/128
            client-ip-header: x-real-ip
```

Use the proxy's actual LAN address instead when it connects from another host.
For a deliberately configured Cloudflare origin path, `cf-connecting-ip` is
available; only trust the actual connector peer, prevent untrusted direct access
to that trusted path, and review [Cloudflare's header semantics](https://developers.cloudflare.com/fundamentals/reference/http-headers/).
A public player tunnel does not require exposing the private Admin hostname.

The shell overwrites `X-Sheet-Delver-Client-Address` from its TCP socket before
rewriting to Core. Loopback Core requests without a valid shell stamp are denied;
use the shell's `/api/admin/...` route for local HTTP administration. Offline
bootstrap/recovery commands remain unchanged. Direct non-loopback Core requests
use their TCP peer and cannot assert a shell or visitor address.

Only a configured trusted proxy may supply the selected visitor header. If that
header is missing, malformed, duplicated or contains multiple IPs, Admin denies
access rather than falling back to an allowed proxy/loopback address. Requests
from other peers use the observed peer and ignore visitor headers. Admin never
uses `X-Forwarded-For`. The proxy must **replace**, not append to or preserve,
the selected header supplied by a caller.

After configuring the actual deployment, test `/api/admin/auth/me` without a
cookie from allowed and disallowed networks: expect `401` (authentication needed)
and `403` with the network-denial message respectively. Forged forwarding headers
must not admit a disallowed caller. `404` on the public player hostname verifies
host isolation, not the private Admin network check.


### Module Policy

These settings govern lifecycle decisions for local archives, public releases,
and managed module artifacts.

| Setting | Required/default | Purpose |
| --- | --- | --- |
| `security.module-policy.minimum-trust-tier` | Optional; production `verified-third-party`, otherwise `unverified` | Lowest accepted tier: `first-party`, `verified-third-party`, or `unverified`. Override with `APP_MODULE_POLICY_MINIMUM_TRUST_TIER`. |
| `security.module-policy.allow-unverified-in-development` | Optional; `true` outside production | Allows unverified artifacts only in development policy. Override with `APP_MODULE_POLICY_ALLOW_UNVERIFIED_IN_DEVELOPMENT`. |
| `security.module-policy.require-admin-override-for-lower-trust` | Optional; `true` in production | Requires an explicit admin override below the configured trust floor. Override with `APP_MODULE_POLICY_REQUIRE_ADMIN_OVERRIDE_FOR_LOWER_TRUST`. |
| `security.module-policy.require-permission-escalation-approval` | Optional; default `true` | Requires approval when an upgrade requests additional module permissions. Override with `APP_MODULE_POLICY_REQUIRE_PERMISSION_ESCALATION_APPROVAL`. |
| `security.source-governance.host-allowlist` | Optional; defaults to SheetDelver catalog and public GitHub release hosts | Exact hosts or `*.example.org` wildcard suffixes permitted for catalogs, release manifests, archives, and every redirect hop. An explicitly empty list fails closed. |

Boolean environment overrides accept `true` or `false`. Invalid values are
ignored in favor of the YAML value or documented default.

Operator-supplied module archives default to the `unverified` tier. In
production, preview the archive first and pass an explicit trust override only
after reviewing its identity, digest, permissions, compatibility, dependencies,
and conflicts. Archive installation always targets `<DATA_DIR>/modules`; the
module manager never uses `<DATA_DIR>/local/modules` as an installation target.
See [API.md](API.md#local-archive-operations) for CLI and admin endpoint usage.

Public release retrieval uses the same transaction and also defaults to
`unverified`. The official catalog is
`https://sheetdelver.com/module-catalog/catalog.json`. The built-in allowlist
contains `sheetdelver.com`, the legacy redirect host `sheetdelver.github.io`,
`github.com`, and `*.githubusercontent.com` for the catalog and public GitHub
releases. Configure an explicit list to replace those defaults. Include
`sheetdelver.com` if the official catalog should work under a custom list. Every
redirect is revalidated against the allowlist and public-address policy;
development mode does not bypass it.

```yaml
security:
  source-governance:
    host-allowlist:
      - sheetdelver.com
      - github.com
      - "*.githubusercontent.com"
```

## Operational Environment Variables

| Variable | Purpose |
| --- | --- |
| `SHEET_DELVER_DATA` | Preferred data-directory override. |
| `DATA_DIR`, `USER_DATA` | Compatibility aliases for the data directory. |
| `SHEET_DELVER_LOCAL_MODULES` | Optional path to the local development module source tree used during managed build generation. |
| `HOST` | Shell-to-Core proxy hostname; default `127.0.0.1`. The standard manager keeps Core local, so override this only for custom process orchestration. |
| `PORT`, `API_PORT` | Core listener overrides. The manager normally supplies `API_PORT`; direct use is intended for process orchestration. |
| `NODE_ENV` | Security/runtime mode. Standard npm commands set this explicitly; use `npm run dev` or `npm start` rather than inventing another value. |
| `DEBUG` | Legacy narrow diagnostic switch that logs the resolved persistent-cache path when set to any non-empty value. Prefer `debug.enabled` and `debug.level`. |

## Minimal Environment Example

```dotenv
FOUNDRY_USERNAME="service-account-name"
FOUNDRY_PASSWORD="service-account-password"
APP_SERVICE_TOKEN="a-separate-random-server-token"
```

`FOUNDRY_PASSWORD` may be omitted for a passwordless Foundry account.
`APP_SERVICE_TOKEN` may be omitted when no trusted server-side caller uses
privileged bearer authentication. Session encryption needs no environment
entry unless the operator chooses an explicit key instead of the automatic
host key.


## Independent world monitoring

No existing world cache is required. A fresh data directory starts with an empty
world list; Core discovers the live world and prepares its runtime through the
normal connection flow. The optional imported Setup-world list is separate from
live runtime state. Setup configures the instance, not a required cache.
`isConfigured` describes the loaded Foundry endpoint; `initialized` separately
reports successful world preparation. An absent imported-world list cannot send
players back to configuration after a live world is ready. Imported user IDs are
not used for player login or session restoration. Runtime document/compendium
caches and encrypted session storage retain their existing responsibilities.

Core starts monitoring Foundry at service startup, including when Foundry is in
Setup and no SheetDelver browser is open. Setup status is checked every five
seconds; a launched world enters the normal service-account connection and
bootstrap flow automatically. Browser activity does not start or accelerate it.
Network/login failures use bounded retry backoff up to 60 seconds. Readiness still
requires a valid full-GM service account and successful world admission/preparation.
A known account-role failure retains explicit Admin recovery after correction.
See [monitoring ownership](adr/0080-browser-independent-world-monitoring.md).

## System integrations and native prerequisites

Admin **Systems** manages SheetDelver integrations. New manifests declare supported
Foundry systems and required/optional native modules; no additional YAML is needed.
Integration enablement remains manual and can be changed while Foundry is in Setup
or an unrelated world is running. The active matching world determines readiness.

For missing/disabled packages, install or enable them in Foundry. For a minimum
version failure, update that native package. Unknown metadata is reported explicitly;
it is not evidence that the package is missing. After Foundry reloads the world and
SheetDelver reconnects, refresh the Systems view. Optional content never blocks the
base integration. Required failures use Core's generic support without bypassing
approved maintenance. [Manifest details](MODULE_MANIFEST.md#native-system-prerequisites).

### Unavailable system content

In Admin → Systems, expand **Declared content** on the selected source to inspect
provider and pack status. Install, enable or update the provider in Foundry, then
reload the Foundry world when required. **Recheck world content** uses normal Core
recovery for that displayed world; it does not restart unrelated services or approve
a migration. Missing supplemental packs reduce available choices. Essential failures
must be resolved using the displayed prerequisites/world preparation diagnostics.
These policies come from the integration manifest; no additional YAML is required.

When an integration declares supported categories, **World content choices** lets an
Admin select those packs for the current world. **Use defaults** edits the draft;
**Save and recheck content** persists it and refreshes preparation. Missing providers
still need installation/enablement in Foundry. Stale choices remain visible for review
and exclude only their affected optional categories. Required packs cannot be removed.

Core stores these preferences in `<DATA_DIR>/config/content-selections.json`, separately
from caches and author manifests, scoped by Foundry instance, world and integration.
Back it up with configuration. No credentials are stored there. The file is owner-only
and bounded to 256 scopes/2 MB; malformed or unsafe storage is not overwritten.
If the file needs repair, optional categories remain excluded while base content can
prepare. Existing YAML and modules without categories need no changes.
