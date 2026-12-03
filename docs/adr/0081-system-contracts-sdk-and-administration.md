# ADR-0081: System contracts, SDK capabilities and administration

**Status:** Implemented — C0–C7 and selected operator acceptance complete; remote CI and coordinated publication pending
**Date:** 2026-12-02

---

## Purpose and baseline

Organize the selected post-0.23.0 work into one coordinated Core and system-adoption
programme. This includes system terminology and manifests, Foundry prerequisites,
compendium recovery, deferred SDK capabilities, optional dashboard status, linked
dice staging and two outstanding correctness findings. It is not limited to the
manifest overhaul. Each workstream has a separate completion boundary below.

Baseline: Core **0.23.0**, SDK **3.8.0**, module API **1.7.0**, UI extension API
**3.6.0**, roll-engine API **1.0.0**. Branch: `feat/system-manifest-contracts`.
The user authorized proceeding through the full plan with checkpoints. Checkpoint
commits remain local; pushes, publication and release metadata changes require their
separate authorization. Module adoption follows each repository’s branch guidance.

The lifecycle ownership and recovery work in [ADR-0079](0079-module-installation-and-world-activation.md)
and independent monitoring in [ADR-0080](0080-browser-independent-world-monitoring.md)
remain the foundation. Do not introduce another registry, polling service, cache,
transport or browser-dependent runtime. Core owns authorization/lifecycle and shared
presentation; systems own rules, native data interpretation and their sheet content.

## Work order and checkpoints

| Checkpoint | Workstream | Selected outcome | Depends on |
| --- | --- | --- | --- |
| C0 | Contract and adoption inventory | Final field/terminology map, compatibility and release matrix | This proposal |
| C1 | Core correctness | Typed context conflicts and deterministic migration packaging | C0 inventory; independent of new UI |
| C2 | System manifests and configuration | Explicit system kind, native requirements, compatibility transition | C0 |
| C3 | Content availability and Admin | Provider-linked packs, guided reconciliation, scoped optional degradation | C2; C1 packaging for adoption |
| C4a | SDK editor and effect creation | Direct edit/save contract and validated effect ID preservation | C0; can progress independently of C2/C3 |
| C4b | SDK context and graph coverage | Bounded time/context design and dependency-data findings | C0; evidence gate before new APIs |
| C5a | Dashboard status | Optional manifest-enabled system-defined status presentation | C2 and existing actor-card projection |
| C5b | Dice staging | Preserve intended linked roll stages; retain existing preferences | C0; independent of dashboard |
| C6 | Administrative cleanup | Inventory existing recovery and select justified bounded tools | C3; evidence gate before tools |
| C7 | Adoption and release | Existing system packages adopt approved contracts; coordinated acceptance | Completed selected checkpoints |

Use small reviewable checkpoints; consolidate evidence here without marking
investigations as implemented features. SDK/editor and dice work need not wait for
unrelated Admin UI work, but avoid simultaneous incompatible changes to shared
contracts. Record discovered constraints before widening scope.

## C0 — terminology, configuration and compatibility inventory

Current manifests use `id`/`aliases` for native system matching. Their `dependencies`
array targets other SheetDelver packages, not Foundry add-ons. Local manifests for
D&D, Shadowdark, Mörk Borg and CoC7 and the inspected managed copies have no nonempty
interdependencies. External package usage is unknown.

Distinguish three concepts:

- **SheetDelver system integration:** rules, preparation, sheets and supported content
  for a Foundry system. User-facing management calls these **Systems**.
- **SheetDelver plugin:** future cross-system extension capability. No creation,
  installation or execution framework is part of this release; do not advertise one.
- **Foundry system/module:** native packages which an integration may require or use.

Prepare a nomenclature map covering Admin navigation, diagnostics, manifest types,
scaffolds/checkers, SDK exports, CLI, routes, storage paths, distribution metadata
and authoring guides. Rename user-facing concepts coherently; do not mechanically
rename every `module` identifier or move installed directories. Decide explicit
aliases/migrations for public names before changing them. Preserve package IDs,
source selection, enabled intent, historical migration identities and stored state.
No new global YAML configuration should be introduced merely to duplicate manifests
or existing world-scoped Admin selections.

Legacy no-kind manifests remain systems during transition. New system-to-system
dependency declarations are not the desired model. Identify/deprecate legacy use
with actionable compatibility guidance; do not silently reinterpret existing IDs
as future plugins. Plugin kind can be reserved in design, but must not be accepted
as an executable package until a supported plugin contract exists.

**Exit:** agreed manifest shape and compatibility policy; inventory of affected
contracts/files and system adopters; no hidden directory migration or broad rename.

## C1 — two outstanding correctness corrections

### Typed mid-request context changes

`ModuleWorldContextService.assertRevision` throws a plain Error, propagated by
`moduleDocumentServices.ensureScope`. Existing route pre-request conflict checks do
not fully represent world changes during awaited operations. Define a typed conflict
and consistent SDK/HTTP presentation with refresh guidance. Do not automatically
replay a mutation whose outcome is uncertain. Preserve authorization and revision
checks around reads and dispatch.

### Deterministic migration packaging

The actual `packageMigrations` helper produced different hook bytes/hashes for
identical synthetic sources built under different temporary checkout paths. Audit
path/config-dependent compilation inputs, normalize them and specify compatibility
with recorded migration digests. Never erase history, waive digest checks or rerun
completed migrations merely because compilation changed. A format distinction or
legacy verification path must be decided from artifact evidence before adoption.

These findings should have been explicitly reconciled at the 0.23.0 closeout. That
release does not contain these corrections; they belong to this next change.

**Exit:** focused context-race regression and two-location packaging comparison,
plus existing-history/recovery acceptance. No native migration write is implied.

## C2 — explicit system and Foundry dependency contracts

Implementation is divided into C2a (pure declaration/resolution rules) and C2b
(registry, bootstrap, UI, tooling and compatibility adoption). C2a is an internal
foundation, not acceptance of the new fields in published manifests. Public SDK
exports and contract floors land with C2b so older/runtime paths cannot silently
ignore prerequisites. The C2 exit remains the complete end-to-end behavior below.

C2a now defines bounded declarations, authoritative native IDs, alternative system
selection, explicit ambiguity and prerequisite diagnostics from the existing native
package snapshot. Versions use one to four numeric components; custom/prerelease
labels with a declared minimum remain unknown rather than guessed compatible.
Optional prerequisites cannot block readiness. Setup/incomplete metadata is unknown,
not missing; unrelated worlds are distinguished from unavailable integrations.
Focused table tests cover these boundaries, malformed declarations and safe publisher
references. No service, configuration, public API or release version changes in C2a.

Supported additive manifest shape (SDK 3.9.0 / module-api 1.8.0):

```json
{
  "kind": "system",
  "foundry": {
    "systems": [{ "id": "shadowdark" }],
    "modules": {
      "required": [],
      "optional": [
        { "id": "shadowdark-community-content", "purpose": "Additional content" },
        { "id": "shadowdark-community-tokens", "purpose": "Additional artwork" }
      ]
    }
  }
}
```

Entries may declare a minimum version and a publisher/installation reference.
System entries are alternatives: match ONE native system, not all of them. No
implicit maximum version. Verify actual package IDs/version requirements during
adoption rather than turning illustrative examples into compatibility claims.

Explicit native system lists become matching authority when present; id/aliases
must not widen that list. Older manifests retain legacy matching until migrated.
Audit client/server resolution, lifecycle relevance, adapter selection and source
previews together. Ambiguous enabled integrations need a deliberate selection or
conflict outcome, not arbitrary first-match resolution.

Package installation, manual enablement and current-world readiness stay distinct.
Allow managing an integration while Foundry is in Setup or another system is active.
Required native prerequisites affect the matching integration's readiness, not all
services. Optional packages never block base support. Distinguish missing, disabled,
below-minimum and unknown metadata; absence of evidence is not proof of absence.
Reuse authoritative observed package context and existing lifecycle owners.

**Exit:** schema/checker/scaffold/distribution validation, old-manifest compatibility,
explicit matching, minimum/unknown versions, setup/unrelated/matching world behavior,
manual enablement and scoped fallback. Public name migration is documented.

## C3 — provider-linked compendiums and Admin recovery

Keep one explicit pack declaration list with type, hydration and requested fields.
Associate entries with declared native providers, rather than duplicating pack
lists inside dependencies. Determine a per-pack essential/supplemental distinction;
a present optional provider does not automatically make all its packs essential.
Do not ingest every pack from an installed package. Artwork-only providers need
not declare packs, and package presence does not imply native script/hook support.

Reuse `runtime.packages`, the compendium store, world context and scoped refresh.
Extend their contracts only for demonstrated missing metadata. Preserve caller
visibility, authorized UUID reads and current source-version fences. Paid D&D
supplements are optional providers; declared availability is not entitlement and
must not expose unavailable content or require buying books for base operation.

Admin should show expected provider, observed state, affected feature/content,
required minimum and actionable resolution. Guide installation/enablement through
Foundry and provide recheck/refresh. Direct native package installation is not
promised. Publisher URLs are references, not unrestricted server-fetch inputs.
Allow additional/alternative packs only through system-supported categories and
validated type/schema rules; do not rewrite canonical UUIDs or author manifests.

Optional absence/exclusion must consistently affect discovery, hydration, cached
availability, UUID resolution and consumers. Never present stale excluded content as
current. Required data integrity/migration failures remain actionable gates; exclusion
cannot silently waive them. Specify the narrow change to [ADR-0075](0075-compendium-content-freshness.md)
for optional content, preserving fresh reads and failure handling for required inputs.
Re-evaluate on relevant package/world changes, without new polling or global restarts.

**Exit:** missing/disabled/restored/unauthorized/failed provider cases; declared-only
loading; optional feature degradation; required-input recovery; cross-world isolation
and one rendered Admin recovery flow. Native installation remains operator-managed.

## C4 — SDK capabilities

### C4a. Shared editor contract

Exported RichTextEditor props and injected implementation currently differ. Provide
one typed contract with opt-in direct editing, preview-first compatibility, awaited
save, pending/error state, retained draft on failure and explicit cancellation.
Preserve unchanged HTML including Secret nodes. Audit advertised legacy props rather
than silently replacing them. D&D adoption must return/propagate its save Promise;
Core alone does not fix a wrapper which discards it.

### C4a. Canonical effect IDs

Effect creation currently dispatches data/parent without a keep-ID option. Add only
a narrow validated creation option through the existing owner-bound document service.
Define malformed/colliding ID behavior; no implicit update, arbitrary native options
or system-specific ID constants in Core. Existing random-ID behavior stays default.
Native acknowledgement must confirm ID preservation in an authorized disposable
local fixture before claiming native acceptance.

### C4b. Read-only world time and combat context

Combat reads/events already exist. Reuse them; add only missing typed read-only
clock/context with readiness, freshness and revision semantics. Choose actor/action
combat relevance, including multiple/no combats and hidden encounters. Missing time
means unknown, not zero. Avoid invalidating every preparation context per tick.
Systems own durations/rules; no automatic expiry, turn progression or browser runtime.
Deliver the contract decision before implementing a clock surface.

### C4b. Dependency coverage for concentration cleanup

Native D&D combines forward references and a reverse dependency registry. Existing
Actor/Item/effect reads/deletes do not prove a complete graph, particularly synthetic
actors/scene data. First establish bounded authorized graph coverage and freshness.
Only demonstrated generic identity/data gaps belong in Core; D&D owns interpretation
and cleanup policy. No blind delete-all-dependents endpoint. Document partial failure,
permission changes and unsupported roots; keep manual cleanup where coverage is not
proven. A finding that needs broader scene support is a reassessment, not permission
to introduce that support silently.

**Exit:** focused typed-consumer/editor/dispatch tests and one editor visual check;
qualified native ID acceptance; separate clock decision and graph-coverage report.
Investigation completion does not assert full concentration/timed-effect parity.

## C5 — shared presentation

### Optional dashboard status

An explicit info.json option enables system-supplied status. Absent/false declaration,
missing optional hook or empty output means no status UI, no placeholder and no
validation/bootstrap block. Reuse the existing actor-card projection where possible.
Systems choose interpretation, labels, icons and supported display choices. Core
provides accessible themed rendering; no arbitrary HTML or saved-name mutation.

Foundry has common ActiveEffect status IDs and a prepared Actor status collection;
that runtime collection is not guaranteed raw source data. Systems decide active,
suppressed/transferred/derived semantics. Zero HP is not a universal dead status.
Preserve permissions and avoid exposing hidden effect details. Start read-only;
condition editing is outside this dashboard addition.

### Linked dice stages

Existing preferences (linger, immediate results, visual effects) and concurrent
independent messages are already implemented. Preserve [ADR-0050](0050-dice-presentation-parity.md).
The remaining source-confirmed gap is flattening multiple top-level Rolls in one
message into one visual throw. Define intended linked stages, then start the next
at settlement without waiting for linger. Do not blindly serialize all multi-roll
messages or split advantage/critical children/percentile pairs. Use recorded structure
and add optional intent metadata only if necessary. Optional extra inter-stage pause
is a separate preference decision, not a replacement for existing display duration.

No animation callback may gate authoritative rolls/writes. Preserve privacy, immediate
result overrides, unrelated concurrency, failure release and teardown cancellation.

**Exit:** no-status compatibility and representative accessible card check; linked
roll grouping/settlement regression plus visual acceptance alongside concurrent rolls.
No broad per-condition or per-die UI test matrix.

## C6 — bounded administrative cleanup investigation

Inventory existing rescan/prune, transaction recovery and cache rebuild behavior
before adding tools. Explore rebuilding one derived pack index/cache, removing
confirmed unreferenced failed-install staging, or rechecking stale discovery evidence.
These are candidate use cases, not confirmed new defects. Each selected operation
needs an identified target, impact preview, ownership checks, preserved source data
and verified outcome. Prefer rebuild to deletion; never treat actors, settings,
enabled intent or migration history/digests as disposable caches.

Review general settings administration and recovery visibility for concrete gaps.
Backups/restore/undo, offline database mutation, continuous repair and arbitrary
scene/package writes are not automatically selected. Report justified bounded tools
or close the investigation as already covered. User review chooses expanded scope.

## C7 — existing system adoption and coordinated release

Plan adoption for Shadowdark, Mörk Borg, D&D and CoC7 where present, including manifest
kind, native requirements, provider-linked packs, terminology, applicable SDK consumers,
scaffolds/CI and documentation. Module-owned work belongs in each repository under
its own guidance/branch. This Core planning branch does not authorize changing their
current worktrees. Preserve D&D's experimental work and CoC7's development status;
a coordinated update does not automatically make them stable published systems.

Provisional application target: **Core 0.24.0**, a feature release rather than a
0.23.x maintenance-only release. Final version/publication requires separate approval.
Do not pre-bump package metadata. Implemented additive contracts are SDK **3.8.0 → 3.9.0**, module API
**1.7.0 → 1.8.0** and UI API **3.6.0 → 3.7.0**. The roll-engine API remains
**1.0.0**. Application metadata remains 0.23.0 until authorized release preparation. New manifest consumers must require a Core/contract
floor that enforces their declarations, rather than an older host silently ignoring
them. Unadopted optional features alone do not require raising unrelated floors.

Recommended publication order: validate Core plus all adopting systems against the
release candidate; publish approved Core/SDK support; publish each adopting system
with stable host/toolchain requirements. Ensure old system releases work on the new
host during the documented transition, and new system releases fail clearly on an
unsupported old host. Final system release numbers depend on their own compatibility
impact. No release is authorized merely by this ordering.

## Documentation, verification and completion

Update affected public guides in the implementation checkpoint: MODULE_MANIFEST.md,
MODULE_AUTHORING.md, API.md, UI.md, architecture.md, configuration and maintenance
instructions, contribution/scaffold guidance, AGENTS.md/CLAUDE.md and release
procedures where their instructions change. Keep README concise and release procedure
version-neutral. Reconcile stale ADR-index publication wording during documentation
closeout; preserve dated history. Module guides/agent instructions stay module-owned.

Reuse existing tests and focused boundary cases, then required Core/system CI at
integration. Add one representative visual/native check where mocks cannot establish
behavior. No new heavyweight permutation suite or normal runtime browser dependency.
Preserve security: caller authorization before/after reads, safe labels/URLs/imports,
mutation rate limits, world/session fences and exact maintenance approvals. Use
isolated data/config and local test services; never default production-connected data.

- [x] Record full scope, source findings, ownership and work order.
- [x] C0 contracts, nomenclature, adoption and compatibility inventory recorded below.
- [x] C1 corrections with preserved history and typed outcomes.
- [x] C2 system declarations and configuration transition.
- [x] C3 provider/pack availability, supported content selections and Admin reconciliation.
- [x] C4a editor and effect-ID capabilities, including local native ID acceptance.
- [x] C4b clock/context and dependency coverage decisions; bounded stored-clock API.
- [x] C5 optional status and explicitly linked dice presentation.
- [x] C6 cleanup/settings investigation; reuse bounded tools, no broad purge selected.
- [x] C7 system adoption, public guides, isolated integration checks and release matrix.
- [x] Automated local live Admin recovery and provider/content checks.
- [x] User review of selected shared presentation and optional-provider installation scenarios; acceptance boundaries recorded below.
- [ ] Separately authorized coordinated publication and remote CI.

The original planning baseline used read-only source inspection and isolated packaging
reproduction. Implementation and acceptance evidence is recorded in the checkpoints below. Planning
validation was ADR metadata and document-link checks. Application and system release
versions remain unchanged; implemented contract increments are recorded above.

## Explicit exclusions and retained decisions

Keep the verified Next development patch until an upstream replacement is validated.
Do not build a SheetDelver plugin framework, Foundry browser companion or automatic
native hook/scene engine. Shadowdark PDF/table import remains module-owned and deferred.
Directed private roll requests, encounter history, grouped initiative and richer live
combat cards remain separately unselected product choices. This full-audit scope
includes their disposition, not their implementation. Completed lifecycle/security
work is not reopened; regressions discovered here receive explicit evidence and scope.

## C0 checkpoint — contract and transition decisions

Proceed incrementally on the existing registry. The accepted target structure is
`kind: "system"`, `foundry.systems` alternatives, and `foundry.modules.required` /
`optional` native provider lists. Provider descriptors carry ID, optional minimum
version, purpose and reference URL. Pack descriptors retain their existing fields
and add an explicit provider reference and required/supplemental policy. Final
validation bounds and default policy are documented with C2/C3 implementation.

Compatibility decisions:
- Missing kind/native tree preserves current system behavior. Explicit system lists
  are authoritative and must also drive setting namespaces, migrations and lifecycle
  relevance. New explicit systems cannot declare system-to-system dependencies.
- Existing public SDK type names/import paths, `/api/modules` routes, module CLI
  commands, storage directories and artifact IDs stay valid during this release.
  Rename user-facing Admin concepts to Systems and clarify authoring terminology;
  do not require a data-directory migration merely for nomenclature. Existing
  `ModuleInfo` may gain a system-oriented alias without a breaking export removal.
- Plugin kind remains unsupported at runtime with actionable validation. No plugin
  scaffolder, dependency resolver or plugin launch path is added.
- Legacy dependency fields are not reinterpreted as Foundry references; legacy
  manifests retain their prior meaning while adopting explicit systems remove them.
- New manifest behavior requires an explicit supported contract/Core floor. Target
  additive contract increments if legacy behavior is preserved; finalize versions
  when exports land, and record baseline-to-final changes before adoption.

Affected surfaces: SDK ModuleInfo/compendium/world/editor/document types and testing
helpers; shared system matching and manifest validator; registry selection/lifecycle;
world context/bootstrap and compendium hydration; distribution/checker/scaffolds;
Admin Systems/recovery; shared cards/dice; public guides and all adopting systems.
Reusing SdkError(conflict) for C1 needs no new error taxonomy or contract bump.

Adopters: Shadowdark and Mörk Borg published packages, plus D&D and CoC7 development
packages without changing their experimental/publication status. Per-system native
floors, provider IDs, consumer adaptations and stable-host CI pins are checked in
those owning repositories at C7; no changes to their worktrees yet.

C0 verification: read current manifest/matching/dependency/dice/editor/package sources,
recorded caller/host ownership, and checked current manifests for dependency usage.
ADR metadata and documentation links pass. No runtime test or native parity claim
is needed for this inventory checkpoint. Next: C1 correctness implementation.

## C1 checkpoint — context conflicts and packaging

Context revision and retired-handle failures now use existing SdkError conflict/409;
missing current context uses not_ready/503. The SDK testing host matches the conflict
contract. No new taxonomy or contract version is needed. Existing route error handling
recognizes actual host errors through packaged modules without leaking untyped errors.

New migration-source compilation fixes absWorkingDir to the source root and supplies
an explicit tsconfig, so checkout paths and inherited application options do not
change hook output. Reserved `<step-id>.<hook>.cjs` inputs are retained packaged
artifacts and copied exactly. Their original definitions/digests stay authoritative;
changed historical hooks still fail coordinator preview. Authors must preserve old
published artifacts, not rebuild and silently bless changed historical source.

Verification: world/migration unit suite including an awaited context race and
completed-history mutation rejection; isolated packaged-route HTTP acceptance across
managed/external/local installations; deterministic build comparison across checkout
depths and conflicting inherited compiler options; exact retained-artifact digest;
TypeScript and focused lint (tests excluded by existing lint config). No live Foundry
connection or native write. Earlier standalone unit harness attempts lacked the
normal test data initialization; the corrected isolated harness passes.

Docs updated: API.md, MODULE_MIGRATIONS.md and terse Unreleased changelog. Checked
manifest/authoring/UI/architecture guidance: no export, signature, rendering or ownership
change in C1 requires updates there. Their broader terminology/contract work remains
C2–C7. No screenshot or application/SDK version change.

## C2 checkpoint — system declarations and native readiness

C2a committed the internal pure policy before public activation. C2b now wires it
through validation, registry ownership, bootstrap/recovery, world-impact decisions,
migration admission, distribution metadata, scaffolds, routes and UI selection.
Explicit native declarations replace aliases for matching; package identity still
owns runtime dataStore storage, SDK access context, assets and UI scope. Compendium
reads retain the native system hydration namespace; a focused regression verifies
this split when the package ID and native ID differ. A single enabled
integration is selected. Conflicting persisted ownership falls back without first-match
selection; Admin enable preflight reports the conflict. Core fallback does not waive
unfinished approved maintenance or historical migration integrity.

Native prerequisite evaluation reuses the existing package metadata projection, with
no new poller/cache/transport. Optional absence is non-blocking. Missing/disabled/
below-minimum/unknown required inputs prevent custom runtime execution and hydration.
Setup and unrelated-world installation/enablement stay available. Recovery reselects
the integration when native availability changes. Native system case normalization
is retained (including CoC7); native module IDs retain exact identity. Invalid aliases
now fail manifest validation instead of throwing while settings validation spreads them.

Admin navigation calls integrations Systems and selected-source cards report native
readiness/remediation. Existing routes, SDK ModuleInfo, CLI and directory names are
retained. The UI source endpoint has an additive scoped query, returning package ID
and source only; no native package inventory is exposed publicly. Retired UI source
requests cannot repopulate caches or attach stale styles. Existing native metadata
remains read-only; installation/enabling native add-ons happens in Foundry.

Contracts: SDK **3.8.0 → 3.9.0**, module API **1.7.0 → 1.8.0**. UI and roll contracts
unchanged. Adopting kind/foundry requires an explicit module-api 1.8 floor; legacy
manifests remain compatible. Core application version remains 0.23.0 on the feature
branch; provisional application release target remains 0.24.0. New scaffolds verify
the default local release tag has supporting contracts, otherwise require explicit
`--core-ref`; do not pin generated CI to the old 0.23.0 host. C7 retains ownership
of published toolchain pins, system repository adoption and release authorization.

Verification: full existing Core unit suite passed; additional native-resolution,
manifest/floor, distribution metadata, archive identity and bootstrap-runtime-owner
cases pass. Type check and focused lint pass. A local, network-blocked browser fixture
rendered the real prerequisites component with Core styles at 390 and 1280 pixels;
no overflow or page errors. A separate real-registry browser fixture verifies
retired-request retry, package-ID source caching and unavailable-source fallback. This is rendered component acceptance, not an operator
run against a real Foundry world. No application service was started or configuration
changed. Reused existing tests, with narrow new policy/identity boundaries.

Guides updated: MODULE_MANIFEST.md, MODULE_AUTHORING.md, API.md, UI.md,
architecture.md, CONFIGURATION.md, agent guidance and CHANGELOG.md. README feature
wording now uses system integrations. RELEASING.md checked: no version-specific
procedure needed there.
MODULE_MIGRATIONS.md retains C1 historical integrity guidance; native identity now
uses the shared resolver without a new migration format. Provider-linked compendium
policy/recheck controls remain C3; no claim that declaring a provider imports its packs.


## C3a checkpoint — content availability and scoped recovery

Provider-linked pack declarations now support explicit essential/supplemental policy.
Legacy absence/read-failure behavior is retained. Exclusions live in the existing
CompendiumStore and fence cached rows, discovery and UUID/live-fallback reads;
fresh successful hydration restores availability. Full recovery snapshots remove
obsolete catalog metadata. Source/world retirement is fatal to the batch, never an
optional failure. Required source integrity and approved migration gates remain.

Admin reports provider/content state and offers a world-bound content recheck through
SystemService recovery. The route inherits Admin auth, CSRF, audit and rate limiting;
stale/unrelated requests fail before recovery. No new polling or process restart.
The narrow ADR-0075 change is that explicitly supplemental read failures exclude
content and permit base preparation, rather than blocking the whole integration.
Essential and legacy present-pack errors keep the existing freshness gate.

C3 remains open for category-constrained additional/alternative content selection and
its final acceptance. C4–C7 are not implemented by this checkpoint. Contract versions
remain the C2 branch versions (SDK 3.9.0/module-api 1.8.0); Core release metadata stays
0.23.0. No native installation or live operator acceptance is claimed.

Verification: maintained full unit suite, TypeScript, focused production lint and
ADR metadata checks pass. Provider-state matrix exercises no-read exclusion, fresh
restoration, essential failure, type mismatch, deleted catalog entries and UUID
fallback suppression. Existing freshness/retirement and authorization suites remain
green. All seven installed/local manifests validate under the additive rules.
Admin panel rendered at390/1280 with blocked network; recheck action, no overflow and
both screenshots inspected. This is isolated UI acceptance, not a live Foundry test.

## C4a editor checkpoint

The exported/injected/host editor props now share a checked contract. Optional direct
editing removes the redundant Edit step. Save awaits persistence, disables controls
and retains the draft on rejection; cancel restores the latest supplied content.
Dirty drafts survive external updates and cannot silently overwrite them. No-op HTML
preserves source bytes and actual edits retain Secret wrappers. Legacy preview-first
behavior and the advertised onChange save alias remain supported. Core's journal
wrapper returns errors and uses direct mode; D&D adoption still belongs to C7.

SDK remains3.9.0; UI extension changes3.6.0→3.7.0 on the unreleased branch, without an
application version bump. Opt-in adopters require UI3.7; existing packages need no
floor increase merely to retain old behavior. Browser acceptance uses the actual
component with network blocked: direct/preview modes, single pending save, retained
failed draft, retry, source-byte/Secret preservation, external conflict and cancel.
TypeScript and production lint pass; styled retry state inspected in isolation.
Effects/keep-ID work is the next C4a subcheckpoint, not included here.

## C4a effect creation checkpoint

Added create-only EffectCreateOptions.keepId with strict native ID shape, existing
sibling conflict, owner recheck after parent read and exact acknowledgement. Default
creation remains native-generated. The mock uses separate parent namespaces and
rejects duplicate preserved IDs; it does not imply native authorization parity.
Isolated full unit suite and typing verify dispatch, owner/collision/malformed-ID
denial, context conflict and uncertain acknowledgement without retry.

Native acceptance initially waited for the operator to launch a test world and
provide an available account. The later local acceptance below closes this gate.
The contract remains unreleased SDK3.9/module-api1.8; no production or all-system
acceptance is implied.

## C4b decision checkpoint — reuse stored time; bound dependency coverage

Source inspection on December 2 used local Foundry 14.371 and D&D 6.1.2.
This is source evidence, not native workflow acceptance. Foundry's
`client/helpers/time.mjs` writes `core.time` through world settings; the
`document:false` option controls the return shape, not whether a Setting is stored.
`client/helpers/client-settings.mjs` creates or updates that Setting. Its separate
`time` socket supplies initial canonical time, but no additional transport or polling
is required to expose an already observed stored value.

Selected clock contract:

- Add a read-only `runtime.world.clock` snapshot and revision assertion. Reuse
  `SettingStore`, its per-key revision and the existing world-context lifetime.
- Report ready only for a current, ready store containing a safe integer
  `core.time`. Absence, invalid data and unavailable context are distinct unknowns.
  In particular, a newly created world without a stored value is not assumed zero.
- Use a separate opaque revision covering context lifetime and the setting's
  revision. A change and reversion must invalidate an earlier action. Ordinary
  clock changes must not invalidate every prepared Actor or increment rule context.
- Return recorded seconds, including backward changes. Do not interpolate with
  wall-clock time, infer pause, advance combat or expire effects. No raw Setting
  rows, clock writes or new browser event bus are exposed.
- Keep Combat reads and existing document invalidations. Modules choose relevance
  among caller-visible encounters; Core does not choose a globally current combat
  from a viewer's scene. No encounter, multiple encounters and unavailable/hidden
  encounters remain distinct from a proven active encounter.

Initial canonical-time synchronization and native timer parity remain acceptance
questions. This bounded API can honestly return unavailable without introducing a
second observer. A new canonical initialization path requires demonstrated need.

Dependency findings: D&D's `DependentDocumentMixin`, `ActiveEffect5e.getDependents`
and `DependentsRegistry` combine explicit `dependents` with reverse `dependentOn`
references, resolving relative and full UUIDs. Core's internal SceneStore already
mirrors tokens and ActorDelta data; calling it an unimplemented stub was inaccurate.
However, public SDK Scene/synthetic-Actor identity and visibility are intentionally
unexposed. Existing authorized world Actor/Item/effect reads therefore cannot prove
a complete graph across scenes, compendiums and caller-hidden documents.

Keep dependency interpretation and cleanup in D&D. It may offer a bounded preview
of known readable targets, deduplicate cycles, recheck each target before mutation
and report each outcome without replaying uncertain writes. Missing or unsupported
roots must be explicit omissions, never evidence of no dependents. Full automatic
concentration cleanup requires a separately reviewed synthetic-identity/visibility
design; no new generic graph or delete-all API is justified by this investigation.

Local acceptance attempt: the operator launched `shadowdark-test` on port 30000.
Gamemaster was already active; the free `doratheexplorer` account rejected a blank
password. No Item/effect was created, no account was changed and the existing Core
connection was not displaced. This unsuccessful attempt preceded the successful
Warden acceptance recorded below.

### C4b implementation checkpoint

The selected server-only clock surface now uses SettingStore's per-key revisions,
strict reconciliation readiness and context suspension/retirement. It exports
`ModuleWorldClock` / `WorldClockSnapshot`; the mock accepts optional `worldTime`.
Unobserved or invalid time remains unavailable; no initialization query or polling
was added. Focused tests cover zero, backward changes, user-scoped exclusion,
invalid values, change/revert, unrelated settings, suspension, repair and retired
handles. General world-context preparation revisions remain independent.

Public API, authoring and architecture guides describe the contract. No manifest,
configuration, UI or release-procedure change is needed for this server capability.
SDK 3.9 / module-api 1.8 are the existing branch targets; Core remains 0.23.0.
Dependency findings close the investigation, not D&D automatic-cleanup coverage.

## C6 investigation checkpoint — existing tools and remaining boundaries

Source review covered the Admin router, lifecycle routes and controls, cache panel,
upgrade cleanup service, orphan-token service and configuration/settings ownership.
This is an inventory of implemented controls, not a new production acceptance run.

| Operator task | Existing owner / disposition |
| --- | --- |
| Directory moved, removed or repaired | Systems: rescan sources and forget an absent local record (ADR-0079). Keep installed files, enabled intent and migration evidence. |
| Missing or restored native content | C3a provider diagnostics and world-scoped recheck use normal recovery. A second cache-clearing endpoint is unnecessary. C3b selections remain open. |
| Inspect persisted cache | CacheInfoPanel and authenticated `/admin/cache` are read-only. Refresh reloads evidence; it does not purge source or prepared data. |
| Release retained completed-upgrade files | `cleanupRetainedUpgradeFiles` accepts only completed jobs, limits paths to direct archive-root children and rejects symlinks. It preserves the journal and marks cleanup complete. Existing UI previews the job and confirms removal. |
| Unreferenced failed-install staging | No general deletion tool selected. A directory name/age does not prove it is unreferenced by transaction or recovery evidence. Preserve it until an explicit reference inventory justifies a future bounded proposal. |
| Orphan tokens | Existing reviewed cleanup checks exact token identity, fresh native actor absence, Admin authority and world scope, then reads back deletion. Batch results distinguish deleted, uncertain and unattempted targets; uncertain writes are not replayed. |
| General settings | Deployment YAML/environment, native Foundry world settings and player/system UI settings have separate owners. No demonstrated need justifies an unrestricted Admin JSON editor or another settings registry. |

No additional destructive tool is selected by this audit. The source controls use
the existing Admin network/origin/session and mutation CSRF/audit boundaries; this
inventory is not a claim that every historical Admin route has identical rate-limit
policy or a fresh security review. New C3 operations retain their explicit mutation
limiter. Broader cleanup, configuration editing and backup/undo remain separate
proposals requiring concrete targets and operator review.

## C5a checkpoint — optional actor-card status

`dashboardStatus?: boolean` opts into `ActorCardData.statuses`; missing support is
silent and existing packages need no new floor merely to omit it. Read-only inspection
of local D&D, Shadowdark and Mörk Borg card hooks found no current status projection;
D&D has separate prepared condition data, which remains module-owned. No integration
was modified or assumed to infer death from HP.

Core reuses the current manifest resolver, ActorStore/UserStore authority and card
refresh paths. Status labels are omitted without current OBSERVER access, even if a
LIMITED card is otherwise discoverable. The server bounds/deduplicates entries and
allows only text plus named icons, tones and badge/indicator display. There is no
arbitrary HTML/CSS, private-effect fallback, name mutation, new hook or status service.

Manifest and release/archive metadata carry the opt-in. Focused tests cover optional
compatibility, bounded projection, no-hook/empty output, revocation and store retirement.
The actual ActorCard browser fixture verifies absent/updated/removed status, accessible
indicators, unchanged navigation/delete behavior and phone/dark plus desktop/light
layout. Both rendered captures were inspected. Full unit suite, typing and focused
lint pass. API/UI/manifest/authoring/architecture/changelog are updated; configuration
and release procedures are unaffected. System adoption remains C7; C5b dice work is open.

## C5b checkpoint — explicit linked Roll stages

Optional `ChatCard.diceSequence: 'linked'` serializes separately from display-card
data as `flags.sheetDelver.diceSequence`. Only explicit intent sequences top-level
recorded Rolls; unmarked messages remain simultaneous. Nested Rolls, advantage,
critical terms and percentile partners remain in their existing group. Constants
create no throw and unsupported/oversized messages retain whole-message rejection.

The existing queue reserves the whole message's physical-dice budget, admits one
stage at a time and advances on settlement before linger. The final stage releases
its card, subject to immediate-results preference. Unrelated messages retain shared
scene concurrency. Failure/timeout releases the affected message without attempting
later stages; edited content/intent, revoked visibility and session teardown retire
queued work. No new renderer, preference, server callback or automatic module adoption.

Focused grouping/queue and SDK serialization tests pass, including privacy, stale
callbacks, cancellation, nested grouping and immediate results. The real shared
renderer browser fixture used local assets and no service/Foundry connection: one
canvas replayed 17, 4 and 9, the unrelated d12 started before the d20 settled, and the
linked d6 began approximately 9 ms after d20 settlement rather than its five-second
linger. All results released and cancellation removed remaining meshes. The settled
capture was inspected. This is isolated acceptance, not a device-performance promise.
Public authoring/API/UI/dice/architecture guides describe the optional intent;
manifest/configuration/release procedures need no new fields for dice staging.

## C3b policy checkpoint — supported content categories

The first C3b slice establishes an internal, pure selection policy. It is not yet
accepted manifest syntax or an Admin/SDK feature. Each category lists finite,
author-supported candidate pack IDs, defaults, a document type and either additional
or alternative selection behavior. Candidates must already be provider-linked,
fully hydrated supplemental declarations. Required and legacy declarations remain
outside categories and cannot be disabled by a content choice. One pack belongs to
at most one category, so conflicting selection or schema policies are rejected.

Each category declares bounded required-field paths and value types, with optional
native document subtypes. Fresh full documents must satisfy those structural checks
before selected contents are published. This does not execute native hooks or prove
system-rule equivalence. Empty packs are valid empty content; rejected documents
must exclude their pack rather than publish a partially validated subset. Canonical
UUIDs and author manifests remain unchanged. No provider-wide ingestion is implied.

Selections have bounded counts, strict category/candidate IDs and deterministic
manifest ordering. Empty alternative selections remove only optional category
content; additional selections retain author defaults. Unknown categories or removed
candidates require explicit review. Lifecycle adoption must distinguish invalid
Admin submissions from stale persisted intent: the latter needs visible diagnostics
and optional-category exclusion, not a new whole-world migration blocker or silent
substitution of an unrelated pack. Persisted intent must survive for correction.

Focused policy tests cover required-input preservation, replacement/addition/empty
choices, stale and malformed selections, bounds, shared candidates, prototype paths,
subtype/field validation and immutable input. C3b remains open for durable scoped
preferences, lifecycle hydration/exclusion, caller-filtered category reads and the
Admin selection flow. Public guides describe only implemented capabilities until
those owners adopt the policy; this checkpoint adds no public contract or version.

## C4a native acceptance — local Shadowdark

On December 2, the operator-launched `shadowdark-test` world used Foundry 14.371
and Shadowdark 4.1.2. The free passwordless Warden account (Assistant role) could
create and own the disposable Item under native permissions; this was an ordinary
test user transport, not Core's service account. Core retained its existing full
Gamemaster connection. No accounts, permissions, characters or services changed.

The fixture exercised the real SDK document store and native socket transport:
explicit `keepId` preserved a valid supplied effect ID on acknowledgement and fresh
readback; duplicate creation was rejected; default creation generated a different
ID; deletion was verified by fresh readback. Finally, the uniquely marked disposable
Item and all remaining effects were deleted, and absence was confirmed. The process
disconnected successfully. This closes C4a's native ID gate; D&D-specific condition
semantics and adoption still belong to C7 and the owning system repository.

## C3b integration checkpoint — world content choices

`compendiumPacks.categories` now adopts the bounded policy in manifest validation,
effective hydration declarations and Admin Systems. Core stores preferences in an
owner-only, bounded configuration file keyed by instance/world/integration, separately
from caches and author manifests. Revisions prevent stale concurrent saves. Removed
candidate selections remain stored for review; their affected optional categories
are excluded without suppressing required inputs. Invalid storage is not silently
replaced, and its optional categories remain excluded with diagnostics.

Initial bootstrap, recovery and pack-change refresh use the same selected declaration.
Fresh full documents pass structural checks before index or row publication. A failed
schema excludes the whole supplemental pack until a successful fresh read; empty
packs are valid. Existing runtime query handles resolve current choices on every
read and fence context changes across awaits. Package/artwork projections, discovery,
cached UUID reads and caller-bound filtering retain exclusions and native permissions.

The new Admin mutation uses the existing auth, CSRF, audit and rate-limit chain.
ContentSelectionService validates the displayed world/source/context/preference
revision, fences overlapping mutations, persists choices and delegates to existing
world recovery. It does not introduce a lifecycle owner or process restart. An
uncertain or failed recovery reports whether choices were saved; no mutation is
replayed and another owner's maintenance gate is never released. Admin UI retains
failed drafts, disables pending controls and resets only on a new review revision.

Full unit validation passes, including isolated persistence/scope, symlink rejection,
stale/concurrent saves, post-await retirement, failure/gate ownership, selected-only
hydration, schema rejection/restoration and changed long-lived query scope. The real
Admin panel was rendered and exercised in isolated Chromium at 390px dark and 1280px
light; both captures were visually inspected. This is component/service acceptance,
not native installation or live operator acceptance of a system's categories.

Manifest, authoring, API, configuration, UI and architecture guides are updated with
the implemented contracts. README/release procedure need no new content. C3 is
complete on the Core branch; C7 owns system adoption, final integration review and
the coordinated publication matrix. Contract versions remain SDK3.9/module-api1.8/
UI3.7 versus release baselines3.8/1.7/3.6. Application metadata remains0.23.0.

## C7 adoption inventory — December 2

The following inventory records the pre-adoption baseline. The completed local
adoption checkpoint below records the final requirements and verification.

| Integration | Current module version | Current Core minimum | Current module / UI API minimum | Adoption boundary |
| --- | --- | --- | --- | --- |
| Shadowdark | 1.0.3 | 0.22.3 | 1.7 / 3.6 | Preserve the parked native 4.1 mechanics plan; declare native prerequisites and verified optional community content/artwork. |
| Mörk Borg | 1.0.4 | 0.19.3 | 1.5 / 3.2 | Declare native prerequisites and existing packs; use explicit linked dice intent for ordered combat rolls. |
| D&D | 0.4.1, experimental | 0.19.3 | 1.5 / 3.1 | Preserve the rules catalog and sheet work; adopt manifest/content contracts and applicable editor/effect/clock capabilities with module-owned verification. |
| CoC7 | 0.0.1, experimental | 0.22.3 | 1.7 / 3.6 | Preserve the current development scope; explicitly match case-sensitive native ID `CoC7`. No invented pack or paid-content support. |

All explicit native prerequisite/category declarations require module API 1.8;
the proposed supporting Core floor is 0.24.0, contingent on its publication.
Direct editor consumers require UI API 3.7. Other optional capabilities do not
automatically raise the UI or roll-engine floor. Each owning repository must
record its actual baseline-to-final changes, checks and remaining acceptance.
Core must publish before adopting system releases. Stable system release numbers
and publication remain separately authorized; experimental integrations stay so.

Only verified package IDs, schemas and consumer support qualify for declarations.
Categories are not a reason to add unused packs or declare all paid supplements
supported. Optional dashboard status must use substantiated module rules; absence
remains silent. Clock availability does not establish native timed-effect parity
or complete the concentration dependency graph.

Documentation reconciliation also closes stale publication wording for ADR-0077
(Core 0.22.4 tag/changelog and operator release report) and the authoring guide's
old G8 hold (supporting Core 0.19.7). Historical verification limits remain.


## C7 implementation checkpoint — four-system adoption

The authorized module checkpoints are local and unpublished:

| Integration | Owning checkpoint / ADR | Core floor change | Module / UI API floor change |
| --- | --- | --- | --- |
| Shadowdark | `1f4fbf7`, ADR-0016 | 0.22.3 → 0.24.0 | 1.7 → 1.8 / 3.6 unchanged |
| Mörk Borg | `dfaee50`, ADR-0006 | 0.19.3 → 0.24.0 | 1.5 → 1.8 / 3.2 unchanged |
| D&D | `606c036`, ADR-0006 | 0.19.3 → 0.24.0 | 1.5 → 1.8 / 3.1 → 3.7 |
| CoC7 | `4e2be6b`, ADR-0003 | 0.22.3 → 0.24.0 | 1.7 → 1.8 / 3.6 unchanged |

All declare explicit system identity and native minimum versions without upper
caps. Existing system packs retain essential availability. Shadowdark declares
optional community monsters (selected by default) and artwork; its parked native
4.1 mechanics plan remains untouched in the original checkout. Mörk Borg marks
multi-roll attack/defence messages as linked without changing roll execution.
D&D supports eight explicitly selected Item-pack categories from PHB/DMG/MM,
initially unselected, with verified structural schemas and unchanged permission
and native-source filters. D&D's qualified conditions supply optional dashboard
badges, and narrative editing adopts direct entry with awaited save/retry.
CoC7 explicitly matches native `CoC7` without inventing optional content consumers.

All four pass the maintained module checker, including typing, import boundaries,
styles and entry bundling, against actual branch contracts in an isolated workspace
with candidate Core metadata 0.24.0. Compatibility checks also verify rejection on
0.23.0. Actual archives build from isolated source copies, including Shadowdark's
migration hooks. These are test artifacts with unchanged module release versions,
not replacements for published archives or proof of installed-world acceptance.

D&D's maintained 9 tooling suites and 84 module suites pass; Mörk Borg's 19 and
CoC7's three source suites plus their tooling pass. Affected Shadowdark content,
presentation and migration tests pass. D&D's actual modal and shared editor pass
isolated browser checks at 390px and 1280px for direct edit, pending controls,
retained draft after failure and retry; final captures were visually inspected.
Module-owned ADRs record detailed evidence. No native rules-parity claim is added.

Each module updates its manifest, assertions, agent guidance, public documentation,
changelog and CI/release toolchain pin. Core public guides already document the
implemented exports; no new contract increment is introduced by adoption. Core
metadata remains 0.23.0, module versions remain unchanged, and no pushes, tags or
releases were performed. Module CI targets v0.24.0 and therefore requires Core's
separately authorized publication first; remote CI has not been claimed as passed.

Ready for operator review: native provider diagnostics, optional content selection
and recovery, dashboard badges, direct editing and linked dice. Selected C0–C7
implementation is complete. Publication remains separate. Module-specific timed
effects and Unconscious's Prone rider still require rules work despite the now
available clock/keepId capabilities; the concentration graph remains partial.
Do not convert these limitations into an automatic new Core or module work queue.


## C7 live acceptance correction — native snapshot cooldown

Automated Admin testing against local Foundry 14.371 / Shadowdark 4.1.2 found that
an immediate recheck after a successful save could falsely report
`service-account-gm-required`. Foundry's world-data socket returns a millisecond
`retryAfter` acknowledgement during its per-user cooldown. Core had passed that
control response to the identity verifier as if it were a world snapshot.

CoreSocket now retries only the world read, honoring a finite positive delay,
with at most three attempts inside the original ten-second deadline. Transport
identity and connection generation must still match. Disconnects, late replies,
malformed/excessive delays and empty/error acknowledgements yield unavailable
data. Real user/role data still goes through the unchanged full-GM authority gate.
No lifecycle owner, poller, role fallback, cached-authority substitute or write
retry was introduced. This is an internal correction with no contract/version bump.

The corrected candidate passed actual browser Admin login and enablement, followed
by deselect/save, page reload, defaults/save and immediate content recheck. All 15
essential Shadowdark packs were freshly available; the absent community-content
provider produced non-blocking diagnostics with mitigation instructions. Selection
choices persisted and Core retained the same PID across save/restore/recheck.
Unrelated Mörk Borg enable/disable returned no restart, restored its disabled state,
and a recheck for that unrelated system was rejected. Stale revision, missing CSRF
and undeclared-pack requests returned 409, 403 and 400 respectively without changing
saved intent. Final phone/desktop controls were inspected with no page errors or
phone horizontal overflow. Full Core unit tests, typing and focused transport lint
pass, including cooldown, timeout, retirement and role-change regression cases.

The live host was an isolated copy of the branch with candidate 0.24.0 metadata,
fresh data and a temporary Admin, using ports 8100/8101 and the approved local
Foundry world. Real repository versions and user configuration were not changed.
No native characters, packages, permissions or migration data were modified.
This verifies the absent-provider recovery path, not installation/activation of a
previously absent Foundry package or gameplay parity for every system. User review,
remote CI and coordinated publication remain separate.


## Installed-card clarification after user review

The user found repeated "World check deferred" blocks misleading on disabled and
incompatible sources. Installed cards now show source-specific compatibility errors
or the applicable inactive reason directly. Only the relevant active source shows
its world-data check; source evidence remains accessible in Details. The global
empty state explains both connection and enablement requirements. This changes
presentation only, with no gate, source-selection or compatibility relaxation.
Actual local Admin desktop/phone checks pass without page errors or horizontal
overflow; existing renderer regressions verify retained active migration warnings
and escaped compatibility errors. Typing and focused component lint pass.


### Installed action feedback correction

User review exposed a shared busy flag changing every toggle to Processing and
unrelated content controls to Rechecking. Mutation locking remains shared, while
progress presentation now follows the exact toggle/source or content operation.
Toggle widths remain stable. Refresh keeps its label and exposes a persistent
success message after an explicit list refresh. No server or security contract
changed. Local browser checks used held requests to inspect both toggle directions
and refresh, restored the inactive integration's original state, and verified no
Core restart, page errors or phone overflow. TypeScript and component lint pass.


## Fresh-instance configuration and imported identity audit

Operator review found a prepared live world reporting `connected: true` and
`initialized: true` but `isConfigured: false`. The player page consequently showed
Configuration Required. Status still consulted the imported-world cache even though
normal bootstrap had fetched the world, eight users and all sixteen declared packs.
The operator also confirmed installing/enabling community content in Foundry was
automatically observed as present; manual recheck was not needed for that transition.
Bestiary consumption remains an operator check, distinct from provider discovery.

The importer did historically collect user IDs, names and roles along with world
metadata. The current consumer audit distinguishes these owners:

| Data / operation | Current owner and disposition |
| --- | --- |
| Core service-account ID | Live join probe in `CoreSocket`; full-GM verification remains. |
| Player-name to ID | `FoundryUserIdentityResolver` reads current `UserStore`, then native discovery if needed. Imported IDs are not read. |
| Live user/actor data | Accepted world snapshot and primary-document coordinator seed Stores; native events maintain them. |
| Restored player session | Separate encrypted session store; current world and upstream user identity must match. |
| Imported offline worlds/users | `SetupManager` still feeds Admin world listing/cache inspection and a legacy Store snapshot. Preserve these consumers and existing data. |
| Configuration / readiness | Loaded Foundry endpoint sets `isConfigured`; readiness, compatibility, maintenance and authentication remain independently enforced. |

Both status routes now use the same configuration indicator. The imported cache is
not deleted or substituted for live authority. CLI utilities remain available for
legacy offline inventory; neither is a normal setup/login step. The setup wizard
no longer asks for a local Foundry directory: the parsed compatibility setting has
no live consumer, and the offline import tool takes its path explicitly. No existing
settings or cached records are rewritten by this change.

Verification extends maintained status and login tests: empty import cache,
configured-but-unprepared state, Setup/no-world, live login routing, missing endpoint,
stale imported user IDs, live Store/native identity resolution, wrong identity and
world-transition protection. The maintained session-restoration suite passes its
world-mismatch/identity/revocation cases. A local anonymous browser reaches live
user selection without an import or player login. Native credential restoration and
world switching were not newly exercised by that browser check.

Updated GETTING_STARTED, CONTRIBUTING, CONFIGURATION, MODULE_AUTHORING,
MODULE_MANIFEST, API, UI, architecture and the concise README entry. Authoring now
separates the verified 0.23.0 release baseline (SDK3.8/API1.7/UI3.6) from implemented
0.24.0-targeted contracts (SDK3.9/API1.8/UI3.7; roll1.0 unchanged), corrects native vs
integration identity examples, and removes obsolete module-specific floor claims.
RELEASING remains version-neutral and unchanged. Historical ADR import decisions
remain historical; deleting/replacing the legacy inventory tools is not selected.


The follow-up offline-inventory audit found that the installed Foundry14.371
`SetupView` socket handler (`getSetupData`) refuses inventory while a world is
running and checks Setup administrator authority when protected by an admin
password. Its active-world join/status handlers do not enumerate installed worlds.
Replacing offline import therefore needs an explicit local-filesystem inventory
or separately authorized Setup-session design; it cannot be inferred from a world
GM connection. Retain the tools and cached records until those Admin consumers and
remote-deployment constraints are addressed. No new Setup credentials, transport,
filesystem scan or package deletion is part of this change.

## Operator acceptance and cross-world navigation correction — December 3

The operator verified Shadowdark dashboard tools, Assistant treasure access and
monster artwork; D&D condition badges and direct editor save/cancel; Mörk Borg
linked dice; and world switching with only active-system changes requiring reload.
At that checkpoint, D&D badges chose a circle for most conditions and a skull for Dead;
Core renders the integration's bounded icon choice, not native condition artwork.
Optional DMG equipment selection saved and reloaded, but presence in its consumer
picker remains an operator check. These findings do not claim complete gameplay
coverage or publication acceptance.

Review exposed a retained Actor URL across world replacement. The existing boundary
unmounted the old sheet and correctly required a new login, but then remounted the
same `/actors/...` route in the new world. Core now retains a non-credential,
tab-local world ID through Setup/reload, replaces old deep routes with `/` when a
different world is known, and withholds page effects until navigation completes.
Same-world reconnects retain their route; first visits without a previous route
owner can still open shared deep links. Session authorization and server caches
are unchanged; this is not evidence of cross-world credential reuse.

Maintained policy tests and a browser test of the actual boundary verify Setup,
login-before-navigation completion, same-ID Actors in different worlds, same-world
reconnection/reload, cross-world reload and fresh deep links. The existing rendered
boundary suite also passes all eight viewport/theme cases. TypeScript and focused
lint pass. Native operator repetition of the reported sequence remains pending.
UI and architecture guides document ownership; API, MODULE_AUTHORING,
MODULE_MANIFEST, CONFIGURATION and RELEASING need no contract or configuration
change. No version bump or release is included.


## Final operator follow-up — inventory and status artwork

The operator verified the cross-world route correction. D&D's subsequent inventory
picker failure was traced to synchronous repeated pack enumeration in its catalog;
the owning module ADR-0006 records the bounded correction, isolated reproduction
and recovery behavior. Core lifecycle owners and permission policy were unchanged.
The resulting proxy timeouts explain the non-JSON response and client reconnect
symptoms; no process crash was established in the reviewed log.

The operator also requested native condition artwork. Foundry D&D defines these
paths in conditionTypes/statusEffects; Core does not infer them or load native
client scripts. ActorCardStatus now accepts optional `img`, a bounded static path
under icons/systems/modules. Both server and client normalization reject absolute,
remote/data, traversal, encoded and query/fragment paths. Rendering uses an image
element through existing configured Foundry URL resolution, with the named icon
as load-failure fallback and preserved accessible label. Existing detailed Actor
access and manifest opt-in gates are unchanged. No backend fetch or new service.

This completes the selected optional presentation contract within the existing
unpublished SDK3.9/UI3.7 target; release-baseline SDK3.8→3.9/API1.7→1.8/UI3.6→3.7
and actual Core0.23.0 metadata remain unchanged. D&D adopts explicit known native
paths with its existing0.24.0/UI3.7 requirement; no floor increase. Core publication
still precedes module publication. Authoring, manifest, API, UI and architecture
now document images and rejection/fallback behavior. Configuration, CONTRIBUTING,
README and RELEASING are unchanged; no screenshot embeds are affected.

### Cached item lookup correction — December 3

Operator selection of DMG Amulet of the Planes exposed a Core read inconsistency:
list results derived a canonical UUID, but query matching ran against the native
source before that derivation. Native cached documents lack the persisted UUID,
so the add request reported Item unavailable before any command was journaled or
dispatched. CompendiumStore now matches the same derived identity it returns in
lists. No cache rewrite, native fetch, permission relaxation or contract bump.

The maintained SDK reader fixture now uses native-shaped rows without UUIDs;
it failed before the correction and passes afterward. Store, scoped-reader and
content-selection integration checks cover exclusions, query scope, missing packs,
document type mismatch and unchanged cached sources. A separate read-only check of
the operator's cached Amulet source passed through the actual Core reader and D&D
command into an in-memory create/readback fixture; repeated operation ID produced
only one simulated write. This is not native inventory-write acceptance.

The operator deferred D&D recovery-dialog refinement: pre-command failures retain
a client operation reference and a subsequent status request obscures the original
error with Operation not found. That module-owned follow-up remains open; this Core
correction does not change uncertain-write recovery behavior. Authoring and
architecture guides document identity projection; API/UI/manifest/configuration
contracts are unchanged.

## Implementation closeout — December 3, 2026

This is the current acceptance summary; earlier pending observations above are
dated checkpoints. The operator confirmed provider installation/activation and
automatic recognition, inactive system toggles without unrelated reloads, world
switching and stale Actor-route cleanup, direct editor save/cancel, linked dice,
Shadowdark treasure/monster tools and artwork, D&D condition badges and numeric
exhaustion, and successful addition of the selected DMG Amulet of the Planes.
Native status-image rendering/fallback retains its isolated browser evidence;
this is not blanket acceptance of every native condition or paid-book behavior.

Boolean versus leveled interpretation remains system-owned. The SDK transports
bounded read-only presentation, including a formatted label such as Exhaustion 2;
no generic condition counter, editing API or rules inference is introduced.

Final local checks pass on Node24.22.3: full Core unit/client and integration
suites, ESLint, TypeScript, isolated production build with a credential-free CI
fixture, and production dependency audit (zero vulnerabilities). D&D's complete
nine tooling/84 source suites and explicit 538-file type check pass. Previously
recorded four-system candidate packaging/adoption and browser evidence remain
applicable; no native writes were added for closeout. Remote Node22 CI has not run.

The final integration run exposed one stale fixture: its simulated Foundry
bootstrap omitted packs that the test had seeded directly into Core. The current
catalog replacement correctly removed those missing packs. The fixture now
advertises its packs in the upstream snapshot; all 29 corrective, 27 maintenance,
11 attention cases and the remaining integration suites pass without weakening
production exclusion or migration checks.

Security review of changed boundaries retained Admin rate limiting/authentication/
CSRF, revision-fenced selections, caller pack checks after awaits, detailed Actor
status access, bounded static artwork paths and confined migration imports.
No additional security defect was identified in this review; this is not an
independent penetration-test claim. No source/configuration credentials were copied.

MODULE_AUTHORING documents derived UUID lookup and status presentation ownership;
architecture, this ADR and its index reflect final behavior. MODULE_MANIFEST, API,
UI, CONFIGURATION, CONTRIBUTING, GETTING_STARTED, README and RELEASING were checked
against current exports and require no additional closeout change. All 210 checked
local documentation links and ADR metadata pass. No screenshot embeds changed.

Remaining selected work is remote review/CI and separately authorized publication:
Core0.24.0 first, then integrations requiring it. Application metadata remains
0.23.0; SDK3.8→3.9, module-api1.7→1.8, UI3.6→3.7 and unchanged roll1.0 are the final
baseline-to-release contract changes. No versions, tags or remote refs changed.
D&D recovery-dialog refinement and outstanding effect/rule work stay module-owned;
the broader dependency graph, additional cleanup and parked experiments remain
deferred. This ADR is implemented and operator-accepted, not yet published.
