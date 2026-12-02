# ADR-0079: Module installation and world activation

**Status:** Implemented — automated verification complete; operator service review pending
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
- [ ] Operator service review and visual acceptance.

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

Automatic recovery of Next development compilation after deleting a source
folder is excluded; the operator may restart development. Native browser runtime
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
