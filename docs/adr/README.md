# Core decision and completion index

## Structured roll closeout — December 28, 2026

[ADR-0084: Structured roll results](0084-structured-roll-results.md) separates
module-computed chat totals/grades from recorded dice animation, adds bounded
percentile appearance references and optional count markers. SDK 3.11 → 3.12,
module-api 1.8 → 1.9 and UI 3.9 → 3.10 shipped in
[Core 0.27.0](https://github.com/sheetdelver/sheetdelver/releases/tag/v0.27.0);
roll-engine-api remains 1.0. PR #72 squash 05f6d8f1, release tag bea94315 and
successful publication workflow are verified. CoC7 adoption and local Foundry 14
acceptance passed; module publication remains separate.
Module ADR-0005 owns its rules and detailed evidence; other systems were not live-tested.

## Dashboard closeout — December 20, 2026

[ADR-0083](0083-dashboard-indicator-icons.md) shipped in
[Core 0.26.0](https://github.com/sheetdelver/sheetdelver/releases/tag/v0.26.0),
following PR #71. Release publication, local tag and squash c2ae224c verified.
SDK 3.10 → 3.11 and UI 3.8 → 3.9 add dashboard glyphs/colors/sections.
Operator visual acceptance and isolated evidence are retained; D&D adoption is
separate module work, not a remaining Core implementation gate.

## Current closeout — December 9, 2026

Core [0.25.0 is published](https://github.com/sheetdelver/sheetdelver/releases/tag/v0.25.0).
[ADR-0082: Shared system UI contracts](0082-shared-system-ui-contracts.md) is
Completed and published for its selected implementation (C0–C5).
SDK3.9→3.10 and UI3.7→3.8 add scoped dialogs and configurable roll inputs while
preserving legacy contracts; module-api1.8 and roll-engine-api1.0 are unchanged.
PR70 passed remote CI before merging. Existing-system rendered regression checks
and the operator's CoC7 appearance review are recorded separately from unperformed
live D&D/Shadowdark/Mörk Borg and installed-host acceptance. The CoC7 pilot can now
select Core `v0.25.0` as its supporting build toolchain; module integration and
publication remain separate, and its optional runtime fallback retains older floors.

## Historical disposition — December 2, 2026

Core 0.23.0 is published. SDK/API version authority remains
[contractVersions.ts](../../src/shared/sdk/contractVersions.ts); current authoring
requirements are explained in [Module Authoring](../MODULE_AUTHORING.md).
The table reconciles the recent release scopes that previously retained pending
publication summaries. It is not a proposal for another release.

| Decision | Release containing the scope | Disposition |
| --- | --- | --- |
| [0064](0064-module-world-context-and-data-migrations.md) | 0.19.7 | Completed — selected maintenance/bootstrap corrections released; W1/W2 remain separate |
| [0065](0065-player-startup-and-module-styles.md) | 0.19.6 | Completed — startup/style fixes operator accepted and released |
| [0066](0066-reuse-release-validation.md) | 0.19.8 | Implemented — published; dedicated hosted reuse observation remains qualified |
| [0067](0067-foundry-package-context-and-artwork.md) | 0.20.0 | Completed — selected package/artwork scope released |
| [0068](0068-optional-compendium-reference-views.md) | 0.20.0 | Completed — selected reference-view scope released |
| [0069](0069-compact-combat-manager.md) | 0.20.0 | Completed — accepted combat-manager scope released |
| [0070](0070-module-tool-backgrounds.md) | 0.20.1 | Completed — operator-accepted page backgrounds released |
| [0071](0071-gm-dashboard-tools.md) | 0.21.0 | Implemented — published; isolated verification retained, full operator review not recorded |
| [0072](0072-module-settings-tabs.md) | 0.21.0 | Implemented — published; isolated verification retained, full operator review not recorded |
| [0073](0073-shared-module-page-header.md) | 0.22.0 | Completed — operator-accepted page header released |
| [0074](0074-migration-setting-dependencies.md) | 0.22.1 | Completed — startup correction verified and released |
| [0075](0075-compendium-content-freshness.md) | 0.22.2 | Completed — compendium freshness correction verified and released |
| [0076](0076-sdk-workspace-event-lifetime.md) | 0.22.3 | Completed — SDK event lifetime verified and released |

GitHub release records and local release tags/changelog were checked. Published
artifacts establish publication, not exhaustive native or operator acceptance.
Each ADR retains its test evidence and exclusions. ADR-0066's dedicated hosted
reuse-path observation and ADR-0071/0072's full operator review are explicitly
qualified rather than silently marked passed.

Older numbered ADRs retain their dated decisions. Superseding amendments take
precedence: for example, ADR-0075 replaces ADR-0017/0021's old ID/name-based warm
cache shortcut. Deferred follow-up dice timing, W1/W2 bootstrap proposals and the
parked D&D experiment are not implementation tasks created by this cleanup.

- [ADR-0077: Native system admission and recovery guidance](0077-native-system-admission-and-recovery.md) — completed with automated and operator production verification; published in Core 0.22.4.
- [ADR-0078: Core authentication and admin network hardening](0078-core-authentication-and-admin-network-hardening.md) — completed in Core0.22.5; operator reported release completion.
- [ADR-0079: Module installation and world activation](0079-module-installation-and-world-activation.md) — released in Core 0.23.0; operator feedback, isolated service/security verification and final PR checks passed.
- [ADR-0080: Browser-independent world monitoring](0080-browser-independent-world-monitoring.md) — released in Core 0.23.0; cacheless full-service discovery without clients; native verification remains separately qualified.

- [ADR-0081: System contracts, SDK capabilities and administration](0081-system-contracts-sdk-and-administration.md) — Core scope published in 0.24.0; local release tag verified and user reported publication. Earlier pending-publication wording is dated closeout history. C0–C7 and selected operator acceptance include provider recovery, editing, dice, dashboard status and DMG item addition. Module publication and system-specific rules remain separately owned; this does not claim new native verification.
