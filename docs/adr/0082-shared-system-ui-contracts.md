# ADR-0082: Shared system UI contracts

**Status:** Completed — selected implementation published in Core 0.25.0; live and installed-host acceptance remain qualified
**Date:** 2026-12-08
**Scope:** Core SDK shared dialogs, roll input presentation, styling and authoring guidance
**Baseline:** Core 0.24.0; SDK 3.9.0, module-api 1.8.0, ui-extension-api 3.7.0, roll-engine-api 1.0.0

---

## Publication status

Core [v0.25.0](https://github.com/sheetdelver/sheetdelver/releases/tag/v0.25.0)
was published on December 9, 2026 after
[PR70](https://github.com/sheetdelver/sheetdelver/pull/70) passed Node 22 verification,
CodeQL and dependency review and was squash-merged as `2315cdf7`.
The release provides SDK **3.10.0**, module-api **1.8.0**, ui-extension-api **3.8.0**
and roll-engine-api **1.0.0**. Application metadata is **0.25.0**.

The dated implementation checkpoints below preserve their pre-release state;
their references to unpublished contracts or pending CI/publication are historical.
The existing-system visual review records isolated rendered checks and the user's
CoC7 appearance acceptance. Live D&D, Shadowdark and Mörk Borg world checks and
installed-host acceptance were not established by the release.
The separately owned CoC7 pilot was pushed at `7c9d3eb`; it can now pin its build
toolchain to published Core `v0.25.0` and validate before integration/publication.
Optional adoption does not require raising unrelated runtime floors.

## Context and evidence

System authors need reusable controls that preserve their sheet appearance and
present their own rules. CoC7 exposed limitations in the shared roller's fixed
bonus fields and advantage choices. D&D and Mörk Borg maintain their own roll
dialogs; Shadowdark uses the SDK sheet and initiative dialogs. These consumers
justify improving shared infrastructure without making Core a system rules engine.

The initial findings below are a static source audit of the released Core baseline;
checkpoint dispositions are recorded at the end of this ADR. Module source was
inspected read-only as consumer evidence, not as a coordinated implementation or
native acceptance test. The following findings distinguish missing capabilities
from existing facilities and module-specific mistakes.

| ID | Finding and source | Implication |
| --- | --- | --- |
| SUI-01 | `SheetRollDialogProps` in `src/shared/sdk/ui.ts` and `src/client/ui/components/RollDialog.tsx` fix the controls to ability/item/talent bonuses and normal/advantage/disadvantage. | Difficulty choices, counted bonus/penalty dice and different labels cannot be configured through this contract. |
| SUI-02 | `SystemComponentStyles` in `src/shared/sdk/interfaces.ts` supplies CSS class slots. `RollDialog` also uses fixed `sd-ui-*` classes for parts of its footer. | Named CSS classes already work; hexadecimal utility classes are not required. Complete styling and portable instance tokens need a consistent contract. |
| SUI-03 | `ConfirmationModal.tsx` portals to `document.body` without transferring the module CSS scope or sheet-local variables. The roller frame renders locally instead. | A class selector scoped to a module or variables inherited from a sheet ancestor may stop working at a portal boundary. Dialog ownership and styling must travel together. |
| SUI-04 | Public `ConfirmationModalProps` omits the implementation's required `isOpen`; public `LoadingModalProps` omits `visible`, `submessage` and the `subtext` theme slot, and differs on message optionality. `SDKComponentsValue` in `src/shared/sdk/react.ts` uses `ComponentType<any>` for these components and the roller. | Public types, injection and implementations can drift undetected. Tightening types requires compatibility fixtures, not just removing `any`. |
| SUI-05 | The sheet roller always offers manual input, converts its nonempty value with `Number`, and does not reset manual mode/value in its opening effect. Stored roll mode is read/written without an allowlist or storage-failure handling. | Provide explicit manual policy, bounded validation, deliberate reopening semantics and resilient preference handling. These are source findings; reopening and storage failures still need isolated reproduction. |
| SUI-06 | Shared roller and confirmation handlers do not await submission or define pending/error behavior. Ordinary confirmation does not use the modal-focus hook; its native top-layer variant does. Sheet field labels lack explicit input associations. | Define predictable submission and accessibility behavior across shared components. Parent flows may already compensate; this does not establish that every caller is broken. |
| SUI-07 | `LoadingModal.tsx` presents an overlay/spinner without an explicit status/live-region contract. | Distinguish inline action progress from a genuinely blocking operation; neither should expose backend recovery choreography to players. |
| SUI-08 | `SharedContentModal.tsx` intentionally returns `null`; the persistent Core host owns shared content. `MODULE_AUTHORING.md` already describes the compatibility shim. | Preserve and document the shim accurately; do not create another shared-content host. |

### Consumer observations

- CoC7's `src/ui/InvestigatorSheet.tsx` defines paper variables on its article,
  but renders the SDK roller as a sibling and supplies white/neutral classes.
  Moving styling into a shared ancestor or using packaged, scoped CSS can improve
  that consumer today. Core need not add a sepia preset or a system-name exception.
- CoC7's `src/rules/shared/percentile-pool.ts` also models only normal/bonus/penalty
  with one extra tens die. A configurable UI alone will not implement counted dice
  or difficulty adjudication; its module must validate and execute those rules.
- D&D's local roll modal already presents configurable fields/manual policy.
  Mörk Borg has a local roll modal. Use these as migration cases, not permission to
  replace their mechanics or discard existing behavior.
- Shadowdark uses SDK sheet/initiative dialogs. Retain those contracts during
  additive adoption; do not make all systems migrate together.

### Existing infrastructure to retain

`useModalFocus` and the body-scroll lock already handle nested dialog focus,
Escape and cleanup. ADR-0064's CG-5 correction is completed and is **not reopened**.
The existing isolated `src/tests/acceptance/adr0064-g8-roll-dialog.mjs` fixture is a
regression baseline. `RichTextEditor` already awaits saves and preserves failed
drafts. `PageHeader` demonstrates typed instance theme tokens. Core's shared chat,
dice queue, initiative resolution, settings appearance and world/session boundaries
retain their owners (ADRs 0044, 0072, 0073, 0076 and 0081).

## Proposed design

### 1. A shared dialog foundation with explicit scope

Expose a supported dialog/frame through `useSDKComponents()` after reconciling its
actual public props. Reuse existing focus/scroll behavior; consolidate layering
without maintaining two competing focus managers. Handle nesting inside a native
dialog and the host top layer explicitly rather than increasing z-index values.

Add a small, typed set of instance tokens for surface, text, muted text, border,
accent, focus and font, with optional existing class overrides. Core appearance
is the fallback. Sheet-specific appearance can be supplied explicitly; application
settings panels remain Core-themed. Do not change the user's global theme to style
a single sheet or modal.

C2 selected a native `<dialog>` rendered in the owning DOM tree: top-layer
placement preserves CSS ancestry without a body portal, copied styles or another
focus manager. The proposed portal wrapper is therefore unnecessary. The existing
player-world boundary supplies interaction eligibility; blocked retained pages
hide shared dialogs and release their focus/scroll ownership. Identity replacement
unmounts the page. Other host surfaces retain their own lifecycle owners.

### 2. Configurable roll input, system-owned rules

Provide an additive configured mode or new component alongside legacy sheet and
initiative props; choose the exact exported name in checkpoint C3. It should accept
stable field IDs, labels, defaults and bounded number/select/checkbox/choice fields,
plus explicit manual-input availability and constraints. Return typed input values,
the selected visibility mode and optional manual result to the module callback.

For example, a CoC7 consumer could request difficulty choices and bonus/penalty
counts without displaying ability/item/talent bonuses. Core renders and validates
the shape; the system validates combinations and calculates its percentile pool,
thresholds and outcomes through the existing authorized roll path. A D&D consumer
can retain advantage and configured modifiers. Initiative remains its separate,
bounded contract with Core-owned formula resolution.

Do not introduce a formula language, dynamic executable schema, new roll transport,
result store or animation queue. Arbitrary domain forms may use the shared dialog
with module content rather than forcing every rule into a generic form schema.

Use common mechanic families to test the abstraction, rather than designing a
generic API that is still a renamed d20 form:

| Family / fixture | Inputs the shared UI can present | Interpretation retained by the system |
| --- | --- | --- |
| d20 plus modifiers | Ability/modifier choices, optional advantage, situational bonus | Formula, proficiency, criticals and success rules |
| Percentile / d100 | Target skill, regular/hard/extreme choices, bonus/penalty counts | Tens/units selection, thresholds, exceptional success and failure |
| Dice pool | Pool size, optional target/success threshold and bounded options | Which dice count, rerolls, exploding dice and net successes |
| Multiple dice / roll under | Ability/target and system-defined modifier choices | Comparison direction, sums and degree of success |

These are presentation and contract fixtures, not new Core rules implementations
or a claim that every family already has full native execution support. Avoid a
required `abilityBonus`, `advantageMode`, single-d20 result assumption or universal
"higher is better" display in the new configured contract. Manual result policy
must be explicit: a system can accept a total, require a structured result in its
own content, or disable manual entry. Do not collapse a dice pool to a scalar if
that discards the data required to adjudicate it. Any demonstrated gap in existing
roll transport/result contracts needs a separately reviewed extension before a
consumer can claim support; no silent roll-engine version change.

### 3. Shared interaction behavior

Expose only reusable controls demonstrated by these flows: labeled fields with
help/error associations, choice groups, action buttons with pending state, and
inline status. Styling must cover hover, focus, disabled, pending and invalid states.
Tabs, inventory grids and complete sheet layouts are not selected for replacement.

Await async confirmation when the caller supplies a Promise, prevent duplicate
submission while pending and present safe, actionable errors inline. Keep one owner
for open/close state. Define dismissal during pending work without implying that
closing cancels an already submitted mutation. A fresh opening resets transient
state according to the documented contract; confirmed saved preferences persist.
Never automatically replay uncertain mutations after reconnect or replace ordinary
actions with status-check/recovery dialogs. Existing server reconciliation remains
behind the normal workflow.

Manual input must be optional, finite and constrained by the consumer's declared
range/integer policy. Client validation improves feedback; server/module validation
remains authoritative. Roll visibility defaults use the existing preference and
allowed values, with a safe fallback when storage is unavailable or invalid.

## Implementation checkpoints and acceptance

Every checkpoint includes its affected guide updates and tests before checkpoint
completion. Passing a source/type check does not substitute for rendered acceptance.

| Checkpoint | Work and primary targets | Completion evidence |
| --- | --- | --- |
| C0 — audit and plan | This ADR, decision index, public guide caveats and local tracker | Findings qualified; baseline/version and deferred boundaries recorded; ADR metadata and documentation links checked. No runtime change. |
| C1 — contract reconciliation | `sdk/ui.ts`, `interfaces.ts`, `react.ts`, `entry-react.ts`, `testing.ts`, SDKProvider and actual component props | Type fixtures exercise real injected components, legacy callers and test mocks. Resolve confirmation/loading mismatches without silently changing callers. Document shim and migration behavior. |
| C2 — dialog and theme foundation | Shared frame/confirmation/loading, existing focus hooks, scoped host integration and SDK theme tokens | Isolated browser checks at 320/390/820/1440 widths, light/dark Core and distinct paper/character themes; no style bleed; labels, keyboard, top-layer nesting, return focus, overflow and unmount cleanup. World/session replacement blocks stale submissions and removes orphan portals. |
| C3 — configurable roller and controls | Additive public roll input types/component, reusable fields, manual and roll-mode handling | d20, percentile, dice-pool and roll-under presentation fixtures; no unrelated bonus controls or forced scalar results; number validation, manual disabled/enabled, reopened state, unavailable storage, pending rejection/success and double-click handling. Legacy sheet and initiative contracts continue to work. |
| C4 — consumer pilots and compatibility | CoC7 pilot in its owning approved branch; read-only compatibility review/fixtures for D&D, Shadowdark and Mörk Borg | CoC7 tokens and options render through public SDK only; its rules tests independently cover the values it enables. Package output retains scoped styling. Other systems retain existing rolls, audience and shared dice presentation. Actual module migrations require their own checkpoints and documentation. |
| C5 — closeout | Relevant Core unit/client/type/lint/build/package checks, contract examples and release documentation | Independent implementation review, isolated rendered evidence and operator review recorded separately. No undocumented exports, falsely claimed native tests, unnecessary module floors or pending screenshot embeds. |

C1 precedes C2; C2 provides the frame and controls for C3; C4 follows the final
public contract. C5 closes the selected scope. The user approved proceeding with
Core implementation on December 8. Module pilot edits remain separately owned;
Core approval does not authorize unrelated module changes.

## Documentation and compatibility gate

For each checkpoint, update public guidance **with the implementation**, not at a
later cleanup. Proposed examples must stay clearly separate from runnable exports.

| Guide/surface | Required maintenance |
| --- | --- |
| `CONTRIBUTING.md` | Shared-component ownership, typed injection, isolated test workflow and documentation completion gate. |
| `MODULE_AUTHORING.md` | Working class/token examples, scope/portal rules, configured-roll and manual-input examples, async callbacks and migration from existing props. |
| `UI.md` | Core-versus-system theme ownership, modal layering/focus/lifetime, pending/error semantics, preferences and accessibility. |
| `API.md` | Review SDK presentation boundaries against existing authoritative roll, visibility and mutation behavior; document any changed public contract. No invented endpoint. |
| `MODULE_MANIFEST.md` | Check compatibility/entry exports and packaged CSS guidance; no new manifest requirement unless implementation demonstrates one. |
| `architecture.md` | Ownership and portal lifetime; preserve server-only transport and system-owned rule evaluation. |
| SDK source/examples/testing | Keep exported types, injected implementations, mock behavior and compiling consumer examples aligned. Review `theme.css` alongside token changes. |
| Changelog and module guidance | Record actual provided contract changes, optional capability introduction versus required floors, and adoption instructions in each changed repository. |

Core 0.25.0 provides **SDK 3.9.0 → 3.10.0** and
**ui-extension-api 3.7.0 → 3.8.0** for the reconciled types and optional mount type.
Module-api 1.8.0 and roll-engine-api 1.0.0 remain unchanged. C2's optional Dialog
and tokens and C3's configured inputs and shared action feedback all shipped
within that SDK/UI increment. Future unavoidable breaking behavior requires an
adapter or explicit major version migration. Existing modules need no higher
floor merely because an optional component exists; adopting modules set a floor
only for capabilities they actually require.

Core publication is complete. Dependent modules must select a tested supporting
release for their build toolchain; no module release is implied by this audit.

## Security, scope and alternatives

Treat configured labels as text, not trusted HTML. Limit field kinds and validate
values; do not accept executable configuration or inject arbitrary CSS strings as
a token API. Preserve existing sanitized rich content and image handling. Dialog
visibility and manual-input controls are not authorization; the server retains
session, Actor access, world context and roll visibility checks. Test stale context
and rejected mutations without automatic retry.

Keeping class hooks alone cannot solve configured inputs or portal scope. Replacing
all module dialogs at once would mix mechanics migrations with framework work.
Forking a CoC7-specific Core roller would repeat the current coupling. Prefer the
additive, bounded foundation with consumer pilots.

D&D command-flow refinements remain paused in D&D. General Admin cleanup, legacy
offline importer retirement, scene/synthetic actor support, effect scheduling,
additional dice timing preferences and the native D&D runtime experiment remain
deferred. This ADR neither reopens closed migration gates nor replaces the shared
content host, editor, chat or dice engine.

## Verification record

Planning baseline: Core `86a4151b` / local tag `v0.24.0`, branch
`feat/shared-system-ui-contracts`. Source findings above are independently readable
from tracked paths. No service was started, user configuration modified, module
edited or native roll submitted for this audit. Browser reproductions and runtime
acceptance remain future checkpoint work.

### C1 — contract reconciliation, December 8, 2026

Implemented on the supporting branch, not released:

- `SDKComponentsValue` now types every injected component. Loading and confirmation
  implementations import the public interfaces instead of defining competing ones.
  `SDKProvider` checks the complete injected value against that interface.
- Public loading props include the existing visibility, submessage and subtext slot.
  Optional confirmation `isOpen` preserves the previously hidden omitted case.
  Sheet and initiative roller props and callback payloads are unchanged.
- `SharedContentModalProps` retains required legacy data fields; the additive
  `SharedContentModalMountProps` describes optional props for the inert mount.
  Neither prop-free nor old image/journal mounts create another content host.
- Default SDK mocks honor visibility and remain presentation stubs. They do not
  simulate submissions, focus or server results. Consumers can override them.
- The tracked `src/tests/unit/sdk/shared-ui-consumer.fixture.tsx` checks actual
  implementation props, representative existing consumer calls and negative cases.
  It is checked by TypeScript; the runtime test alone is insufficient. The shared
  UI runtime test is included in client tests, which the full unit runner includes.

Validation: full Core TypeScript check, client unit suite, SDK integrity/contract
tests, shared UI rendering test, changed production-file lint and ADR metadata
pass. Existing source checks against the updated SDK pass for CoC7 (24 source
files), D&D (564) and Mörk Borg (61). Shadowdark's 237-file standalone check reports
the same two `style jsx` diagnostics against released and updated SDK sources,
in `GoldRollSection.tsx` and `HPRollSection.tsx`; including the host's existing
`next-env.d.ts` gives zero diagnostics. No module was changed. The standalone
Shadowdark ambient-type dependency remains a module-owned C4 compatibility
observation, not a new SDK regression or completed packaging verification.

Updated CONTRIBUTING, MODULE_AUTHORING, MODULE_MANIFEST, API, UI, architecture,
the ADR index and changelog. Application version and module requirements are
unchanged; the SDK/UI changes are explicitly unreleased. No browser/native roll,
service startup, production connection or package publication was performed.
At the C1 checkpoint, C2–C5 remained open; corrected types alone did not provide
scoped dialog themes, configurable inputs or new async/manual-result behavior.

### C2 — dialog/theme/lifetime foundation, December 8, 2026

Implemented on the supporting branch, not released:

- Optional injected `Dialog` with public `DialogProps`/`DialogTokens`; older
  injection records can omit the capability. New consumers either require UI 3.8
  or guard it. No existing module requirement or application metadata changed.
- Native top-layer dialogs retain local DOM scope. Confirmation uses this frame
  with Cancel as initial focus; `topLayer` remains accepted for compatibility.
  Legacy sheet/initiative layouts and payloads are retained with optional tokens.
- Bounded color/font tokens map only to known UI variables, reject URL/declaration
  content and do not set global styles. Class hooks remain available. The frame
  supplies semantic labels, scrolling, focus containment and close behavior.
- The existing focus/scroll helper handles cleanup; PlayerWorldBoundary supplies
  eligibility without adding a monitor or transport. Loading announces progress
  without focus trapping. Blocked pages cannot leave native dialogs in the top
  layer. World/session replacement removes the old page and its dialogs.
- Temporary reconnect may reopen caller-owned `isOpen` state, with remounted
  dialog content. The host does not reset arbitrary caller state, cancel an
  already submitted mutation or replay it. At C2, async confirmation handling
remained C3.

The tracked `shared-dialogs.browser.mjs` exercises the actual frame, confirmation,
legacy roller and PlayerWorldBoundary with controlled transport providers. It
checks 320/390/820/1440 widths in both Core appearances, paper and character tokens,
settled control colors, module CSS scope, overflow, nested Escape/return focus,
removed invokers, parent-first teardown and StrictMode cleanup. Blocked/reconnected
worlds and replaced world/session identities are tested without submissions.
Rendered paper/mobile and character/desktop captures were visually inspected.
The existing G8 roller fixture passes all eight appearance/viewport cases.
The existing settings fixture also passes dirty-form, keyboard, narrow layout,
forced retirement and scroll restoration checks. Its mocked host now supplies
the active integration (as required by the current settings host), and its
layer assertions follow the native frame rather than the inner semantic panel.
Core TypeScript, client unit tests, SDK integrity, changed production-file lint,
ADR metadata and relative documentation target checks pass. New SDK prop/token
fixtures cover legacy calls, omitted optional injection and rejected token values.

Public CONTRIBUTING, MODULE_AUTHORING (including a guarded example), MODULE_MANIFEST,
API, UI, architecture, SDK theme reference, changelog and ADR index describe the
implemented C2 contract and the then-remaining C3 work. These are isolated browser checks,
not native system roll acceptance. No module source, user configuration, service,
production data, dependency or package version was changed. At C2, C3–C5 remained open.


### C3 — configured inputs and shared submission behavior, December 8, 2026

Implemented on the supporting branch, not released:

- Optional `ConfiguredRollDialog` alongside the existing `RollDialog`; exported
  input, field and manual-policy types. Older injection records can omit it.
  Existing sheet/initiative signatures and payloads are retained, including void
  callback typing, which already permits async consumers.
- Bounded numbers, select lists, radio choices and checkboxes with stable IDs,
  labels, help and associated errors. Invalid schemas cannot submit; no silent
  truncation. The form captures schema/defaults per opening to protect drafts
  from inline-array rerenders. Internal field/mode controls are reused within
  Core; no separate public primitive library is introduced without consumers.
- Explicit disabled/total manual policy. Structured dice results remain system
  content, not a forced scalar. Core returns declared values/visibility/intent;
  modules own rules, combinations, authorization and transport. No roll-engine
  contract, API route, dice queue or system-name exception was added.
- Shared callback guard for configured input, confirmation and legacy sheet/
  initiative rollers: await returned promises, synchronously reject duplicate
  submission, disable user dismissal/controls while pending, show safe inline
  rejection feedback and ignore retired-opening completions. Callers retain
  closing and authoritative result ownership. There is no retry or server abort.
- Manual state resets on legacy sheet reopening; labels are explicitly associated,
  nonfinite totals cannot submit and roll visibility storage is allowlisted and
  exception-safe. `useActorSheet` uses the same safe preference reader. Initiative
  continues to use the host-prescribed audience and formula.
- New dialog controls use scoped accent/focus colors. No global brand/theme change.
  SDK/UI versions remain the single unreleased 3.9→3.10 / 3.7→3.8 increment;
  application metadata remains 0.24.0 and module floors are unchanged.

`configured-roll.browser.mjs` uses real injected components with controlled local
state and intercepted browser requests. Four mechanic families, 320/390/820/1440
widths in light/dark, exact returned input, defaults/reopening, invalid numbers,
manual enabled/disabled, denied storage, duplicate same-tick events, rejection,
forced retirement and late completion are covered. Paper percentile/mobile and
pool/mobile captures were visually inspected. These are presentation fixtures,
not claims of implemented CoC7, pool or roll-under mechanics.

The existing G8 sheet/initiative fixture and settings lifecycle/dirty-form/scroll
matrix pass after the async changes. Type fixtures cover optional capabilities,
legacy calls and invalid schemas; unit validation checks malformed configuration,
nonfinite/ranged/integer inputs and unavailable preferences. Core typing, client
unit suite, SDK integrity, changed production-file lint, ADR metadata and relative
documentation target checks pass, along with the SDK mock-host contract tests.

Updated MODULE_AUTHORING (compilable contract examples, limits, callback/lifetime
semantics), CONTRIBUTING, MODULE_MANIFEST, API, UI, architecture, ADR index and
changelog. SDK theme reference reviewed: C2 token mechanism remains unchanged.
No module migration, native roll acceptance or package publication is implied.
C4 consumer pilots/compatibility and C5 full closeout remain open.


### C4 — consumer pilot and compatibility, December 9, 2026

The user approved an isolated CoC7 branch from its rules-work snapshot `20c0cac`.
Module-owned ADR-0004 records the pilot in `sd-coc7`; the user's working checkout
and other systems remain unchanged. The pilot uses only public SDK runtime hooks:
configured percentile inputs, dossier tokens, manual-result policy and existing
module difficulty/pool interpretation. It keeps the existing authorized roll
endpoint, context revision, visibility and shared dice/chat owners. Only the
existing single additional tens die is offered; counted pools need module rules.

The pilot's rendered paper surface exposed native controls still following Core's
appearance. Optional `DialogTokens.colorScheme` now strictly accepts light/dark,
allowing native radios and number controls to follow the instance surface. Omission
preserves Core appearance. This stays within the same SDK3.10/UI3.8 increment.
Public authoring/UI/theme guidance and token validation tests cover the addition.

The actual dossier and host components pass four isolated browser cases (320/1440,
light/dark), including exact existing wire payload, context header, pending state,
manual limits, safe rejection, reopened defaults, actor retirement, late completion
of a dismissed opening and optional-capability fallback. Paper/mobile and desktop
captures were inspected. The fallback fixture omits the new capability from the
current host; it is not a full old-release native acceptance run.
All four module source suites, 49 release-tool tests, compliance/type checks and
candidate archive packaging pass. The archive retains scoped CSS and the guarded
capability. No package was installed, published or rolled against live Foundry.

Read-only current-source typing passes for D&D, Shadowdark and Mörk Borg with the
host's ambient types. The known standalone Shadowdark style-jsx observation is
unchanged. C2/C3 legacy sheet/initiative, visibility and lifecycle browser regressions
remain the shared-component behavioral evidence; these source checks do not claim
new native gameplay acceptance for the other systems.

The pilot's runtime floors remain Core0.24/moduleAPI1.8/UI3.6/roll1.0. Its optional
new type imports require SDK3.10 for source compilation. The module's CI/release
pins deliberately remain published Core0.24 until a supporting Core release can
be selected; integration/publication of the pilot therefore remains separate.
Do not raise unrelated runtime floors or advertise this source branch as releasable
with its old build toolchain. Core application metadata remains0.24.0.


### C5 — implementation closeout, December 9, 2026

C0–C5's selected implementation is complete on `feat/shared-system-ui-contracts`.
Core checkpoints: `03880011` (C0–C2), `e59dc7b5` (C3), `bf95f111` (C4).
The isolated CoC7 pilot is `7c9d3eb` on `feat/shared-roll-input-pilot` in its owning
repository. No existing module checkout was switched or edited. No remote writes,
application version bump, release tag or publication is part of this closeout.

Validation passed:

- Full Core unit suite, full offline integration suite, full ESLint and TypeScript.
  The final native-control token addition also passes focused client/SDK tests,
  typing/lint and the final isolated production build. Dependencies were copied
  into the build workspace because Turbopack disallows an external dependency
  symlink; this changed no dependency versions or application configuration.
- C2/C3 shared-dialog/configured-form viewport/appearance matrices, existing G8
  roller tests and settings lifecycle/scroll regression fixtures; C4 actual CoC7
  dossier fixture with the final opening guard. Captures are development evidence,
  not public documentation screenshots or native gameplay acceptance.
- Current-source existing-system compatibility checks, CoC7's four source suites,
  49 release-tool tests, module compliance including typing/bundling, and candidate
  packaging. The archive contains scoped CSS and guarded optional SDK usage.
- ADR metadata, whitespace and relative Markdown file-target checks. Public
  CONTRIBUTING, MODULE_AUTHORING, MODULE_MANIFEST, API, UI, architecture and SDK
  theme reference were checked against actual exports and contract constants.
  Authoring/manifest guides distinguish build SDK imports from runtime floors.
  No new endpoints or manifest schema needed documentation changes. README and
  RELEASING retain their existing entry links and version-neutral procedure;
  no public screenshot embeds were changed or left pending.

A separate source-review pass checked the new trust/lifecycle boundaries: labels
render as text; fields, manual totals and preference modes are bounded; token
mapping accepts only known properties with URL/declaration rejection and strict
native-control scheme values. There is no executable form schema, system-name
switch, new network path, authorization bypass or auto-retry. Submitted callbacks
retain caller/server authority; the UI gate is not an authorization mechanism.
Retirement and rejected/duplicate submissions have targeted regression evidence.
This is a source/isolated-test review, not an external security audit.

Release baseline → final contracts: **SDK3.9.0 →3.10.0**, **UI3.7.0 →3.8.0**;
module-api stays1.8.0 and roll-engine-api stays1.0.0. Core application metadata
stays0.24.0. The intended application release number is still an owner decision;
a minor release fits these additive public capabilities. Publish supporting Core
before selecting its released toolchain for the pilot. Do not pre-bump module
versions or unrelated runtime floors. The pilot's existing CI pin cannot compile
its new types; integration and publication wait for that explicit toolchain update.

Remaining review/publication activities are separate from implemented scope:
operator visual review, optional live Foundry roll acceptance, installed-archive
acceptance, remote CI and release. None were performed or inferred from these
fixtures. Existing legacy sheet/initiative consumers need not migrate. Counted
CoC7 pools and other system mechanics remain module work; D&D refinements and
unselected Admin/importer/scene/clock work retain their prior disposition.

### Existing-system visual review — December 9, 2026

After accepting the live CoC7 pilot's appearance, the operator requested existing
system visual regression before PR preparation. The following additional checks
use actual module UI and current Core, with isolated data and controlled requests:

- D&D's maintained responsive workflow passed all nine cases at 390/820/1440px.
  Its sheet, themed manual roller, rest and appearance captures were inspected.
  This harness uses SDK testing providers; it does not establish complete host
  navigation or native roll acceptance.
- Mörk Borg's current 1.1.0 source was packaged in isolation and exercised with
  actual Core confirmation, editor, HUD and shared-content components. All 26
  cases passed after the temporary test copy accounted for intentional initial
  Cancel focus instead of Close. Keyboard containment, Escape, return focus and
  no-write cancellation were retained. Sheet and custom roll captures preserve
  its yellow/black/pink presentation across light/dark and 360–1920px widths.
  The owning repository's older focus assertion has not been modified.
- Shadowdark's actual paper/tabbed sheet and shared Core roller were rendered
  with its existing prepared-actor fixture. Manual input, saved visibility,
  keyboard containment and focus return passed at 390/1440px in light/dark.
  Paper sheet, desktop roller and phone manual-entry captures were pixel-identical
  against the same fixture using released Core `86a4151b` dialog implementations.
  The module still owns its callback mapping and transport.

No module source, runtime floor, live actor or user configuration was changed.
These are rendered integration checks, not live world or installed-host acceptance.
The operator freed the local player account and authorized sandbox world switches,
but returning to Setup requires an unavailable administrator password. Live D&D,
Shadowdark and Mörk Borg world checks remain pending operator switching; PR
preparation stays paused for that gate. Public authoring/UI guidance now states
the confirmation's initial Cancel focus explicitly. Application and contract
versions remain as recorded above.
