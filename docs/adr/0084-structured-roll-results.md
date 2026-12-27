# ADR-0084: Structured roll results and recorded dice presentation

**Status:** Implemented — Core isolated verification passed; module adoption and native acceptance pending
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
  Rolls, manual results and a non-percentile pool. CoC7 repository adoption is a
  separate scoped branch approval; do not alter the user's working checkout.
- C4: Optional count markers; keyboard, zero/reset, bounds, pending state and
  compatibility with existing controls. Isolated light/dark/mobile render review.
- C5: Full relevant suites and type checks; public authoring/API/UI/manifest/
  contribution/architecture documentation; record native acceptance separately.

## Compatibility and release

Additive implemented contracts (unreleased): SDK 3.11.0 → 3.12.0; module-api 1.8.0 → 1.9.0
(chat card posting fields); UI 3.9.0 → 3.10.0 (rendering and marker inputs).
Roll-engine-api remains 1.0.0: evaluation and parser behavior do not change.
Application metadata stays 0.26.0 until separately authorized release preparation;
the next application release is not selected. Publish Core before modules require
the new presentation. Older hosts may ignore result/appearance flags and display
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
