# ADR-0084: Structured roll results and recorded dice presentation

**Status:** Completed — published in Core 0.27.0; isolated and local Foundry 14 CoC7 acceptance passed
**Date:** 2026-12-20
**Scope:** Core SDK chat result presentation, percentile dice appearance, configured count inputs
**Baseline:** Core 0.26.0; SDK 3.11.0; module-api 1.8.0; UI 3.9.0; roll-engine-api 1.0.0

---

## Problem and verified findings

CoC7 needs one computed percentile result with a grade while animating a shared
units die and multiple tens dice. `ChatCard` already separates display summaries
from `evaluatedRolls`, but `messageRolls` prefers native totals and renders each
attached Roll as a separate box. `toDicePresentation` correctly animates recorded
faces only, but treats attached d10s as ordinary dice. The actor roll endpoint
determines a label before evaluation; it has no post-evaluation formatting hook.
`ConfiguredRollDialog` has numeric, checkbox, select and choice inputs, but no
compact count markers.

The formula `min(tens1,tens2)+units` cannot represent the requested percentile
selection: each candidate must first map zero to 100, then participate in the
selection. Repeating a dice expression evaluates another die, not a reference to
the original draw. This is a system calculation, not a reason to expand Core's
formula grammar with system-specific conditionals.

## Decision

1. Add optional `ChatCard.result`: one finite computed total, a plain-text label,
   optional outcome label/tone, and a bounded plain-text breakdown whose entries
   may be marked kept or dropped. Explicit valid results supersede native total
   boxes in SheetDelver only. Existing unmarked messages keep their behavior.
2. Preserve evaluated Rolls unchanged as the animation evidence. Optional
   `diceAppearance` entries reference recorded dice by top-level roll index and
   flattened die-result index. The only new roles are percentile tens and units;
   only d10 results may use them. An explicit zero face (1 or 10) supports either
   existing `1d10-1` digit convention or native d10 zero notation. No supplied
   physical outcomes, executable expressions, arbitrary colors or meshes.
3. Reuse the authorized module route sequence: evaluate with `displayChat:false`,
   calculate/grade in module server code, then post one card carrying that result
   and the original Rolls. No additional actor-route callback, socket, retry,
   client-authoritative total endpoint or post-publication grading patch.
4. Add an optional `markers` configured input for a bounded integer count from
   zero through a small maximum. Retain existing fields and manual policies.
   Core owns keyboard/accessible input and theme; modules validate counts again.

Core does not implement CoC7 thresholds, bonus/penalty selection, target success
counts or critical rules. Systems own those calculations, including shared-unit
candidate pairing and `00 + 0 = 100` before selection. Other systems can use the
same result contract for successes, retained pools and graded checks. Manual
results carry no fabricated evaluated Rolls and never invent dice animations.

## Validation and lifecycle

Validate new fields before SDK dispatch and again when reading stored flags.
Malformed stored result metadata falls back to legacy native presentation;
malformed appearance metadata must not invent faces. Existing private/blind/self
rules, live-create-only animation, duplicate suppression, world reset and queue
settlement behavior remain authoritative. Result, grade and breakdown share the
same content visibility boundary. Persist all data in the original message so
history does not depend on current module code or reevaluation.

Foundry may render its own native Roll boxes; this contract governs SheetDelver's
chat UI. Native message acceptance and physical percentile rendering need separate
verification and must not be inferred from server fixtures.

## Checkpoints

- C1: Typed result and validation; single-result chat rendering; legacy, escaped
  text, malformed data and hidden-message regression coverage.
- C2: Referenced percentile dice appearance; bounds, invalid references, both
  zero conventions, shared units and linked-stage regression coverage.
- C3: Module-route grading recipe and executable integration fixture. Cover zero
  candidates before selection, one evaluation and one post, unchanged recorded
  Rolls, manual results and a non-percentile pool. CoC7 repository adoption needs
  separate user authorization; granted December 27 on its existing working branch.
- C4: Optional count markers; keyboard, zero/reset, bounds, pending state and
  compatibility with existing controls. Isolated light/dark/mobile render review.
- C5: Full relevant suites and type checks; public authoring/API/UI/manifest/
  contribution/architecture documentation; record native acceptance separately.

## Compatibility and release

Additive contracts published in Core 0.27.0: SDK 3.11.0 → 3.12.0; module-api 1.8.0 → 1.9.0
(chat card posting fields); UI 3.9.0 → 3.10.0 (rendering and marker inputs).
Roll-engine-api remains 1.0.0: evaluation and parser behavior do not change.
Core 0.27.0 was published on December 28, 2026. Modules requiring the new
presentation can now pin that supporting release and validate their adoption. Older hosts may ignore result/appearance flags and display
native boxes; that is not equivalent percentile UX and must be documented.

Update MODULE_AUTHORING, MODULE_MANIFEST, API, UI, CONTRIBUTING, architecture and
dice-presentation with the implementation. Keep this ADR and test evidence
self-contained; ignored audit notes are not public documentation.

## Core checkpoint — December 20, 2026

C1–C4 Core implementation and C5 isolated checks passed. The public additions are
`ChatCardResult`, `RecordedDieAppearance`, `ChatCard.result`,
`ChatCard.diceAppearance`, and `RollInputField.kind: 'markers'`. SDK serialization
and stored-data rendering share bounded validators; recorded traversal is shared
between reference validation and animation. No new actor-route hook was needed.

Evidence:

- SDK chat-card and [module-route fixtures](../../src/tests/unit/sdk/structured-roll-route.test.ts)
  verify one evaluation/post, normal d100 outcome labels, unchanged Roll payloads,
  percentile zero-before-selection, tied candidates, manual cards and success pools.
- Full Core unit and client suites, SDK integrity, TypeScript and changed-production
  ESLint checks passed. Chat service tests retain private/self/blind recipient
  boundaries with result/grade/breakdown flags present.
- [Structured browser fixture](../../src/tests/acceptance/structured-roll.browser.mjs)
  rendered actual Core cards and marker inputs in light/dark at 390/1000px.
  The real shared 3D renderer settled to units 6 and tens 40/70/50 while the card
  displayed one 46 and a grade. Screenshots were inspected; browsers were closed.
- [Configured input browser suite](../../src/tests/acceptance/configured-roll.browser.mjs)
  passed four mechanic families and eight theme/width cases, including marker
  keyboard navigation, zero/reset, disabled pending input and legacy payloads.
  The initial marker input had only a clipped hit target; a full-size transparent
  native radio now covers each visual marker and passed the repeated test.
- Updated authoring, manifest, API, UI, contribution, architecture and dice guides.
  Reconciled the verified published Core 0.26.0 baseline and ADR-0083 closeout.
  README, CONFIGURATION, SECURITY_OPERATIONS and RELEASING need no change: no deployment,
  permission or release-procedure changes. No existing screenshot embeds change.
  ADR metadata, local documentation file links and diff checks passed.

No Foundry session, world or Actor was changed. Native Foundry message acceptance,
CoC7 application adoption and live grading remain unverified. The fixture grading
examples are not a Core implementation of CoC7 rules. System repositories remain
untouched; their adoption requires separately scoped work. Application version,
commits, push, PR and release preparation are not part of this checkpoint.

## Resumption — December 27, 2026

The Core implementation was committed as d7749396 and the user opened PR #72.
Its failed CI gate was the dependency audit, before type checks or tests ran.
Core 0.26.1 was published through PR #73 and merged into this branch as 01efaf6c;
the only conflict was resolved by retaining both release and unreleased changelog
sections. SDK/API additions and their unreleased status are unchanged. The initial
0.26.0 baseline above remains historical; current package metadata is 0.26.1.
At resumption, CoC7's working branch was separate and unmodified. The user then
authorized adoption and testing on its existing `cursor/coc7-rules-coverage`
checkout, without a new branch or worktree. Native acceptance remains required
before claiming the reported workflow verified end to end.

After that merge, a clean dependency install and full audit reported zero findings.
The full unit/client suites, type check, lint and ADR metadata check passed again.
The isolated structured-roll browser fixture passed light/dark and narrow/wide
layouts, marker keyboard selection, one displayed total and actual recorded
percentile faces. No native Foundry session was used. Authoring and the decision
index now distinguish the 0.26.1 release baseline from these unreleased contracts;
remaining dashboard introduction references correctly identify published 0.26.0.

### CoC7 adoption acceptance — December 27

CoC7 ADR-0005 owns the module implementation, rule choices and compatibility
changes. All dossier percentile checks now use the public request runtime to
evaluate once, grade, and post one result with the original recorded dice.
Manual checks attach no dice; blind non-GM HTTP responses omit the outcome.
Damage/gain remain on their existing route. No CoC7 rules were added to Core.

Module source suites, TypeScript, compliance/bundles, isolated packaging and all
49 release-helper tests passed. Its real route accepts Core evaluator recordings.
The dossier browser fixture passed both host appearances at 320/1440 widths.
Core's structured-roll browser harness now optionally accepts a system fixture
message via `SD_STRUCTURED_ROLL_MESSAGE`; absent it, the original system-neutral
fixture is unchanged. CoC7's actual serialized message passed the one-total,
grade, kept/dropped and physical 3D face checks in both themes and narrow/wide
layouts. No application or Foundry service was started or modified.

These fixtures complete isolated application adoption, not native acceptance.
The local Foundry service was stopped at inspection. Live chat delivery and
visibility through a connected sandbox remain open. CoC7's development toolchain
pin names the supporting Core merge; that commit must be pushed before remote
module CI, and a supporting published Core tag selected before module release.

### Connected sandbox acceptance — December 27

The user started the local CoC7 world and authorized passwordless ptest access.
The isolated review host on 8100/8101 connected only to localhost:30000, Foundry
14.371 / CoC7 9.2. Six non-GM checks passed through the actual sheet, module route,
Core chat service and native persisted messages: public normal, two bonus dice,
two penalty dice, blind, private manual, and self with bonus/penalty cancellation.
One computed total and grade accompanied recorded 3D dice; blind callers received
only acknowledgement and hidden chat without animation; manual input attached
no dice. Module ADR-0005 records the percentile outcomes and independent oracle.

The Actor before/after snapshots matched exactly. Native Foundry readback verified
all six posts and their visibility/recording metadata. Only those six test messages
were deleted, with zero remaining. Both test sessions were logged out, the owned
browser closed, and the review services stopped; the user's Foundry stayed running.
No password was used or set and no production configuration changed. Foundry 13
and other systems were not live-tested in this checkpoint. Publication and remote
CI remain separate; no commit, push, tag or release was performed.

## Publication — December 28, 2026

[PR #72](https://github.com/sheetdelver/sheetdelver/pull/72) was squash-merged as
05f6d8f1 after all five checks passed. The user prepared and published
[Core 0.27.0](https://github.com/sheetdelver/sheetdelver/releases/tag/v0.27.0),
whose tag resolves to bea94315; release workflow 52233517334 succeeded. The feature
branch was removed locally and remotely. Application metadata and changelog match
the release. Earlier unreleased/pending statements above are dated history.

This closes the selected Core scope. CoC7's adoption, published-toolchain pin and
module publication remain separately owned. Foundry 13 and other systems were
not live-tested during this checkpoint; publication does not extend the recorded
acceptance evidence. No rules deferrals are reopened.
