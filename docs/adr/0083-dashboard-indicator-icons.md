# ADR-0083: Dashboard indicator icons

**Status:** Implemented — isolated verification and operator visual acceptance; publication pending
**Date:** 2026-12-12

---

## Decision

The D&D operator requested compact dashboard defenses: no Training text block,
no lengthy Defenses text, and colored icons without visible labels. The operator
clarified that the Defenses heading and block must remain as the bottom row. Existing
`ActorCardStatus.display: 'indicator'` already supplies hidden accessible text
and hover labels. Existing icon choices cannot express cold, fire or poison,
and native image elements cannot inherit module SVG fills. Do not weaken native
asset validation or let modules inject CSS/SVG to work around that boundary.

Optional plain-text `section` headings (trimmed, at most 40 characters) group entries
in titled blocks below stats. Ungrouped statuses retain their position near the
name. Normalization applies the global eight-entry budget before grouping, and
headings are escaped text. This addition shares the same unreleased SDK/UI increment.

Add general-purpose named icons and a fixed optional `color` palette to the
existing status contract. Core owns glyph rendering, contrast backing and
allowlists. Modules own meaning, labels and ordering. Preserve `img` precedence;
color affects the fallback glyph, never the image. Existing badges and uncolored
icons retain their presentation. The eight-entry bound, explicit manifest opt-in,
current detailed Actor access and ordinary card refresh path remain unchanged.

The complete icon/color tables and example are in
[Module Authoring](../MODULE_AUTHORING.md#optional-dashboard-status).
No arbitrary colors, CSS expressions, URLs or markup are accepted.
Unknown icons become a circle; unknown colors are discarded. Indicator labels
remain escaped plain text, visible on hover and available to screen readers.

## Compatibility and delivery

Baseline Core 0.25.0: SDK **3.10.0 → 3.11.0**, UI API **3.8.0 → 3.9.0**.
Module-api **1.8.0** and roll-engine-api **1.0.0** are unchanged. Application
release target is 0.26.0; package metadata remains 0.25.0 until release preparation. These optional
contract additions are unreleased. Publish Core before pinning adopting module
builds to its release. Older hosts retain neutral fallback icons and accessible
labels; optional adoption does not itself raise runtime compatibility floors.

D&D adoption is separate module-owned work on its existing feature branch.
Its full sheet defenses/training and condition semantics remain intact. No
sibling module adoption, rule automation or player mutation is included here.

## Verification

Focused Core checks cover accepted icon/color values, rejected CSS/URL/prototype
inputs, existing image allowlisting, eight-entry limits, manifest opt-in, detailed
Actor authorization and revoked access. SDK integrity and explicit Core typing
cover the additive export contract.

An isolated browser renders the actual Core ActorCard and ActorCardStatuses with
D&D prepared fixture projections and current Core CSS at 390/1450px in dark/light
appearance. It checks icon colors, visually hidden labels, no overflow, compact
card heights, absence of Training/verbose defense lists, and the titled Defenses
block positioned below the stat grid. No live session or
world mutation is required; fixture evidence does not establish operator acceptance.

On December 12 the operator separately verified the final dashboard presentation,
including colored icon-only defenses within the titled bottom-row block. This
acceptance is visual; it does not claim additional native rule or lifecycle coverage.

Updated guides: MODULE_AUTHORING, MODULE_MANIFEST, API, UI, CONTRIBUTING and
architecture. README and RELEASING remain applicable; no screenshot embeds or
release-version changes. No new dependency or runtime service.
