# ADR-0079: Module installation and world activation

**Status:** Completed — released in Core 0.23.0; operator feedback and isolated service/security verification
**Date:** 2026-12-01

---

## Problem

Package management, discovery, enabled intent and world readiness currently share
mutable state and a global refresh/restart path. Installing an unrelated module
can interrupt a ready world; packages declaring migrations require a matching
world even when only being installed. Removed development directories leave stale
Admin records. Invalid persistence can silently reset disabled intent, and a
registry refresh does not invalidate Node's imported module graph.

## Decision

Separate the following responsibilities within the existing Core architecture:

| State | Owner | Meaning |
| --- | --- | --- |
| Observed sources | Registry discovery | Present, missing, invalid or changed source |
| Installed packages | Package operations | Verified files and installation metadata |
| Desired selection | Lifecycle store | Selected source and enabled intent |
| Serving generation | World bootstrap | Module code used by the current world |
| World admission | Migration coordinator | Compatibility, exact approval and readiness |
| Admin presentation | Admin API/UI | Projection of these states and recovery actions |

An installation validates archive confinement, identity, integrity, trust,
permissions, contracts and migration history. It does not require a ready world.
World checks and migration execution belong to activation of the relevant source.
A disconnected world is still relevant until its runtime is affirmatively retired.
Aliases participate in the same module identity resolution as primary system IDs.

Operations on unrelated modules, or an inactive source beside the serving source,
run without resetting the world or restarting services. Changes affecting the
current world retain coordinated restart and migration approval. Later activation
must load the installed revision, including its dependency graph; a registry cache
clear alone is insufficient. This narrows ADR-0036's global restart policy without
introducing general-purpose adapter hot reload. It separates package-only work
from ADR-0064's activation path without weakening its write evidence or approval.

Persistence must use atomic replacement and preserve corrupt evidence rather than
resetting user intent. Package changes must report truthful recovery outcomes;
metadata and filesystem compensation must be coordinated. Missing sources stay
visible with explicit recovery actions. Admin can rescan and forget unavailable
local records without deleting files, installed siblings or migration history.
Rescan must preserve unrelated serving adapters and browser styles.

## Implementation checkpoints

- [x] Record state ownership, scope and acceptance.
- [x] Persistence integrity and local-source recovery.
- [x] Separate package preparation from world admission.
- [x] Scope runtime changes and ensure fresh later activation.
- [x] Admin recovery controls and public documentation.
- [x] Isolated lifecycle scenarios.
- [x] Operator feedback reconciled with isolated service acceptance (see closeout).

Each checkpoint records actual evidence and remaining limitations here. No release
or SDK compatibility change is implied by this decision.

## Acceptance

Verify missing/renamed local sources, corrupt state, failed package changes,
managed/local siblings, aliases, inactive and active systems, no world and retained
disconnected worlds. Unrelated operations must preserve adapter identity and world
readiness. Active changes must retain approval and supervised restart. Later world
activation must use new code, not an old import cache. Admin recovery must preserve
files and migration history. Use disposable local fixtures; running user services
and configuration are outside automated verification.

## Exclusions

Addendum A includes automatic import-list recovery after directory membership
changes; arbitrary source compilation errors remain outside recovery. Native browser runtime
bridges and deferred SDK features remain separate. This work does not change
system rules, install module dependencies into Core, or bypass package security.

## Checkpoint 1 — persistence and discovery foundation

Lifecycle/artifact stores now reject malformed documents and replace files
atomically; uninstall compensation restores artifact metadata as well as lifecycle
metadata. Rescans preserve unchanged adapters and selected-source intent. Missing
local metadata can be forgotten independently of files. Revision tracking rejects
reuse of a previously imported dependency graph after it changes; supervised
activation and Admin controls are the next checkpoint.

Verified: type check, existing lifecycle/manager suites, and an isolated recovery
scenario covering alias resolution, unrelated adapter identity, changed code,
missing-source removal and corrupt evidence preservation. No running services or
user configuration were changed. Multi-file operation recovery remains pending.

## Checkpoint 2 — package commands, activation and Admin recovery

Package commands and bootstrap/recovery share a reentrant serialization boundary.
A separate package receipt snapshots lifecycle/artifact metadata and previous files;
interrupted package-only promotions restore before discovery. Existing migration
jobs retain their original journal and approval boundaries. Verified replacement
packages repair missing files or artifact records. Removing a managed sibling
preserves local intent.

Restart impact uses the retained world's system, aliases, selected source and
module dependencies. Unrelated/inactive migration-bearing packages skip world
preview and install in the background. Historical step integrity still applies.
Previously imported changed dependency graphs request supervised restart at later
activation; package updates do not attempt JavaScript hot reload. This retains the
existing managed directory layout rather than introducing a second package loader.

Admin now exposes rescan and forget-missing-local controls. Inactive world checks
are deferred, while explicit inactive-source previews retain their review evidence.
The existing supervised maintenance path is unchanged for relevant activation.

Full unit and client suites pass. Migration/bootstrap boundaries, 29 corrective
integration cases and 11 migration-attention HTTP cases pass in isolated fixtures.
The integration aggregate and final static/documentation review continue in the
next checkpoint; no live service/operator acceptance is claimed.

## Checkpoint 3 — recovery review and implementation closeout

Recovery validates the receipt snapshots and previous/candidate package digests
before replacing files. Changed files or an unreadable receipt remain available
for inspection; incomplete recovery is not reported as successful rollback.
Disabled source selection does not request activation. Runtime impact is evaluated
against the current retained system, rather than a system that changed while the
request was being prepared. Targeted browser invalidation preserves other styles; inactive sibling updates
do not invalidate the selected source UI.

The implementation retains existing managed package paths. It does not introduce
immutable revision directories or support multiple Core processes mutating one data
directory. Package commands serialize with bootstrap in the owning Core process;
receipts detect a live different process before recovery. Relevant updates use the
existing migration/restart path, and changed previously imported code cannot be
activated in the same process. This is the bounded alternative to a new loader or
filesystem-layout migration proposed during the audit.

Verification: full unit and client suites, TypeScript, ESLint, ADR metadata and
relative documentation links. Final inactive-sibling notification changes were
rechecked with recovery, client and route tests, types and lint. The integration suite covers lifecycle dependencies,
archive/bootstrap boundaries, migration corrections, complete maintenance,
migration attention and G8 corrections using disposable fixtures. G8 now resets
the registry between its simulated separate Core installations; it does not bypass
the production freshness guard. No user service, configuration or native world was
changed. Automated restart signals are not live supervisor acceptance.

Public guides updated: API, UI, architecture, module authoring, module migrations,
maintenance runtime and the new module lifecycle guide. Manifest, configuration,
SDK exports and contract constants were checked and remain unchanged. No release
version or module compatibility floor changes. No screenshots are claimed current
for the new Admin controls; visual acceptance is part of the operator review.

Remaining operator checks: rescan and forget a disposable missing local source;
update an unrelated module while a sheet remains connected; update an inactive
managed sibling; then verify a relevant source change uses the normal supervised
restart and world admission flow. Use isolated data and ports; leave user
configuration intact. Deferred SDK work remains separate.


### Operator startup correction

The operator's first development startup exposed an instrumentation build failure:
Webpack's Edge compilation retained Node networking imports after an early-return
runtime guard. The earlier unit/type/integration checks did not compile this Next
hook. The import now sits inside the explicit positive `NEXT_RUNTIME === 'nodejs'`
branch documented by the installed Next version. No networking polyfill or Admin
security bypass was added.

An isolated Next 16.4.6 Webpack fixture reproduced both routes returning 500 before
the change. Afterward, Node and Edge routes returned 200; the Node route replaced a
forged address header with the actual loopback peer. A regression test compiles the
real hook/dependencies for both targets with Next's Webpack and runs in the unit
suite. The temporary shell was stopped after verification. This does not establish
full user-service acceptance. The operator also reported a separate Foundry login
HTTP 400; its cause remains unverified and no hosted Foundry probe was performed.


## Addendum A — 2026-12-01: discovery and development imports

New module discovery must not authorize execution. New records and missing-state
runtime fallbacks are disabled; Admin enablement is explicit. Existing saved
choices remain authoritative. Enabling a source does not manufacture metadata
for an absent sibling. Installation and rescan do not grant enablement.

The development manager also owns reconciliation of its generated UI import list.
A shallow one-second scan detects renamed, removed, added or restored local entry
paths, with atomic writes only when membership changes. Next owns recompilation
and source HMR; Core retains backend discovery and activation. No additional Core
service, module execution or world restart is introduced. The monitor is disposed
on shutdown/replacement and is not started in production or maintenance-only mode.
A transient compilation error before the scan finishes is possible; persistent
source errors are not hidden. This supersedes the manual development restart
limitation for directory membership changes only.


## Addendum B — 2026-12-02: active-module disable and manifest authority

Operator review exposed native `CoC7` versus manifest `coc7`: adapter resolution
normalized case but the impact decision did not. Impact, adapter resolution and
bootstrap compatibility now match manifest IDs/declared aliases consistently.
No system-specific mapping or title/directory inference is introduced. Disabling
the serving module triggers the existing supervised restart and generic bootstrap.
Disabled modules do not own compatibility hooks for Core fallback. Unfinished
approved jobs and maintenance-only preparation retain their gates.

The generated local UI registry now validates info.json and resolves its declared
UI entry using the same confined entry resolution as discovery. Missing required
entries and invalid/mismatched identity are reported and excluded rather than
guessed from filenames. Module compliance remains authoritative; no module source
or manifest was modified to compensate for host behavior.


### Review disposition — 2026-12-02

| Item | Decision / evidence | Remaining acceptance |
| --- | --- | --- |
| New discovery/install | Disabled until explicit Admin enable; existing choices retained. Unit and archive fixtures verify the distinction. | Operator review of a fresh module |
| Renamed/removed local source | Manager regenerates imports without restarting Core. Real Next Webpack regression covers rename, removal, restore and manifest entry changes. | Operator repeat with a disposable checkout |
| Manifest authority | ID and aliases from info.json; required metadata/entries validated. No fallback filename guessing or system-specific mapping. Confined extensionless resolution preserves the exact selected file. | Fix invalid module manifests in their owning repositories |
| Active-module disable | Real Admin-handler regression verifies mixed-case world matching, scoped restart and generic bootstrap, with no world writes. Unfinished maintenance remains protected. | Operator disable/re-enable while viewing a sheet |
| Unrelated module toggle | Operator reports no forced reload; impact regressions preserve unrelated/inactive-source behavior. | Retain during remaining service checks |

The independent world monitor is tracked separately in
[ADR-0080](0080-browser-independent-world-monitoring.md). A fresh data directory
also exposed an obsolete manager prerequisite for cache/core/worlds.json. Copying
a previous local review cache initially unblocked testing. The December 2
ADR-0080 addendum removes that prerequisite and verifies cacheless startup;
copying or importing worlds is no longer required.

These addenda amend the earlier closeout and manual-restart limitation. They do
not mark the entire operator acceptance checklist complete or authorize a release.
Public lifecycle, contribution, architecture, manifest and authoring guidance is
updated with the behavior; API/SDK/UI contract versions remain unchanged.


### Automated checkpoint evidence — 2026-12-02

The full unit and integration suites pass with the operator-review corrections.
Integration includes the real Admin disable/enable handlers, mixed-case manifest
matching, generic bootstrap, no world writes, maintenance-gate protection, package
activation boundaries and the existing approved-recovery regressions. TypeScript,
scoped ESLint, ADR metadata and relative guide links pass. The generated-import
regression compiles with Next's Webpack; clean-checkout generation remains isolated
from service startup. These results do not substitute for the remaining operator
sheet/service acceptance listed above.


## Closeout — 2026-12-02

The operator reports that the lifecycle now responds correctly to changes. The
remaining review items above are resolved for this implementation by that feedback
and the following isolated checks; earlier pending notes are historical.

- Full unit, client and integration suites pass, including unrelated archive
  installation, inactive-source impact, retained adapter identity, corrupt-state
  preservation, interrupted package recovery and migration approval boundaries.
- The real manager/Core/Next acceptance starts without cached worlds, waits in
  simulated Foundry Setup and becomes ready after world launch before any client
  request. It rescans a disposable local source, confirms disabled-by-default,
  renames and forgets it, preserves its files, and retains the serving processes.
- A relevant local-to-managed source change enters approved maintenance, replaces
  services, preserves Admin session continuity and prepares the new runtime.
  Player access remains fenced during preparation and stale mutations are rejected.
- TypeScript, scoped lint, ADR metadata and whitespace checks pass. Development
  import recovery and active-disable generic fallback retain their focused tests.

The service scenario is reproducible with
`node --import tsx src/tests/acceptance/adr0064-supervised.test.ts --run-isolated --local-switch`.
It uses random loopback ports, a copied workspace, disposable data and a fake
Foundry upstream. Its maintenance write changes only fixture data. Admin requests
go through the real shell proxy; the fixture persists explicit prior enablement
instead of relying on discovery to enable a module.

### Security review

The initial review covered Admin authorization, package confinement, discovery,
activation and monitoring. It missed the rate-limiting and generated-code findings
reported below; its earlier no-regression conclusion was too broad. Real HTTP acceptance rejects
anonymous rescan/forget requests and authenticated browser requests with missing
or invalid CSRF. Admin origin/network checks and the shell peer stamp remain in
the existing ingress path. Direct unstamped loopback Core requests fail closed.

Archive confinement, integrity, trust and permission checks remain enforced before
package promotion; existing traversal/symlink and metadata-mismatch regressions
pass. Recovery retains its physical-directory and digest checks, preserves corrupt
evidence, and never treats an unproven rollback as success. Forget removes only an
unavailable local record. Default-disabled discovery does not authorize code use.
Disabling a module does not bypass unfinished approved maintenance. Historical
migration-step integrity, exact approval and readiness fencing remain enforced.

This is a bounded source and regression review, not a security certification.
Inactive package-update continuity is covered by isolated registry/route/client
tests, not a new production sheet session. No native Foundry world was mutated;
no new screenshot set or production rollout is claimed. Source-code errors,
multiple Core writers and general adapter hot reload remain excluded. No remaining
implementation blocker was found in that initial review. SDK improvements remain deferred;
release, push and compatibility/version changes are not part of this closeout.

### PR security and dependency follow-up — December 2

PR #68's CodeQL review identified missing throttling on the shared module-mutation
middleware (alert 16) and JSON-only encoding of generated import paths (alert 15).
Module mutations now share a 30/minute budget per verified ingress address, before
authorization and impact capture. Read-only polling is excluded; the global rate-limit
switch remains authoritative. Auth, CSRF, origin and network gates are unchanged.

Generated source now additionally escapes angle brackets and Unicode line separators,
and normalizes only the platform's directory separator. Exact import identity and
realpath confinement remain intact. Tests parse the generated source and compile
filenames containing quotes, JavaScript-like text, HTML delimiters and Unicode line
separators with Next's Webpack. The finding did not establish an HTML injection path:
this registry is a compiled source file, not an inline script element.

CI also failed its production dependency audit for `tar` 7.5.22. The lock now selects
8.0.5; archive inspection and fixtures use its explicit synchronous APIs. Existing
archive limits, confinement, integrity and promotion checks remain enforced.
Local validation and remote CodeQL results are separate: remote alerts must be
rechecked after the operator pushes this correction. No alert was dismissed.

Follow-up verification passed: full unit/integration suites, TypeScript, ESLint,
ADR metadata, Node 22 archive regressions and the real isolated manager/Core/Next
acceptance scenario above. The production npm audit reports zero vulnerabilities
for the updated lock. These results do not substitute for the pending remote scan.

The remote run on `ec68d218` passed Node 22 verification and dependency review;
CodeQL marked the generated-code alert fixed but raised alert 17 on the injected
limiter registration. The registrar now constructs `express-rate-limit` directly,
instead of accepting an arbitrary middleware callback. The HTTP regression uses
the actual registered routes to verify their shared budget and authentication
rejection. This preserves the same policy and makes construction and registration
visible together. Alert 17 still requires a remote scan of this follow-up; it has
not been dismissed or claimed fixed based only on local checks.

### Publication — December 2

[Core 0.23.0](https://github.com/sheetdelver/sheetdelver/releases/tag/v0.23.0)
was published after [PR #68](https://github.com/sheetdelver/sheetdelver/pull/68)
merged as `41af5a1b`. All five final PR checks passed, including Node 22 validation,
dependency review and the CodeQL security gate. CodeQL marked alert 17 fixed after
the direct-construction correction; it was not dismissed. The earlier pending-scan
notes above describe intermediate checkpoints, not outstanding release blockers.
SDK and API contract versions are unchanged. Publication does not add native
production verification beyond the operator feedback and isolated evidence recorded here.
