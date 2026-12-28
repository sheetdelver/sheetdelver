# Module Authoring Guide

This guide is the happy path for building a SheetDelver system module. For the full contract reference, see [Module Manifest](MODULE_MANIFEST.md).

Current integrations are **systems** in Admin. New manifests declare `kind: "system"`
and the native `foundry.systems` alternatives, with module-api `>=1.8.0 <2.0.0`.
Native required/optional add-ons belong in `foundry.modules`; they are not
SheetDelver system dependencies. See [native prerequisites](MODULE_MANIFEST.md#native-system-prerequisites).
Scaffolding verifies the default release tag supports the new manifest. On an
unreleased feature checkout, pass `--core-ref` for a verified development ref;
replace that pin with the published supporting Core tag before system publication.
The SDK package name, `ModuleInfo` type, `module:*` CLI, `/api/modules` routes and
storage directories retain their existing names. Legacy manifests remain supported.

## Contract baseline and compatibility

The release baseline is Core **0.27.0**, which includes shared system UI,
dashboard indicator sections, structured roll results and configured marker inputs.
ADR-0084 records the structured-roll contracts and their acceptance evidence.

An optional runtime fallback does not make new exported types available to an old
compiler toolchain. Build an adopting module against an SDK containing its imports,
then test the packaged fallback against the intended older host. Pin CI/release to
a published supporting Core tag before publishing the module; its runtime floor
can remain lower when the fallback is verified. Keep these two decisions separate.

| Contract | Previous Core 0.26.1 | Core 0.27.0 |
| --- | --- | --- |
| SDK | 3.11.0 | 3.12.0 |
| `module-api` | 1.8.0 | 1.9.0 |
| `ui-extension-api` | 3.9.0 | 3.10.0 |
| `roll-engine-api` | 1.0.0 | 1.0.0 |

Verify against [package.json](../package.json) and the canonical
[contract constants](../src/shared/sdk/contractVersions.ts) when updating this guide.
These are provided versions, not a requirement that every module adopt the newest
floor. Declare the released Core and API ranges needed by the capabilities you
actually use, preserve higher existing requirements, and pin CI to a tested
released Core tag. Optional features need a working older-host fallback; never
lower a manifest requirement merely to make a development fixture load.

Server orchestration uses the public request runtime; browser code uses the SDK
React/components entry points. Do not import Core internals or open a Foundry
transport from a module. Core owns authorization, world/session lifecycle, shared
chat, dice and notifications. Modules own system rules, presentation and their
scope-aware data invalidation. See [architecture](architecture.md) and
[event lifetime](#event-subscriptions-across-module-page-navigation).

## Page headers (SDK 3.8 / UI API 3.6)

Use Core's `PageHeader` from `useSDKComponents()` once at each module page
boundary. Sheets supply navigation only; tools also supply `heading`. Reuse a
small module wrapper for consistent theme/content defaults across all pages.
Do not author another navigation strip or duplicate Core's layout. Actor identity
and stats remain sheet content; card/dialog headers are separate.

```tsx
import { useSDKComponents } from '@sheet-delver/sdk/react';

function ToolHeader({ onLeave }: { onLeave: () => void }) {
  const { PageHeader } = useSDKComponents();
  return <PageHeader context="Creating a character" onBack={onLeave}
    theme={{ background: '#171717', foreground: '#fff', muted: '#a3a3a3', accent: '#f59e0b' }}
    heading={{ title: 'Character Creator', subtitle: 'My System' }} />;
}
// Sheet: <PageHeader context={actor.name} /> (no heading).
```

`onBack` is optional; the default uses SDK navigation to `/` in the current tab.
An override can open the shared confirmation modal; navigation occurs only when
that flow confirms. This protects this Back action, not every shell/browser exit.
`heading.icon` is decorative; `heading.actions` contains labeled tool controls.
Theme tokens cover background, foreground, muted text, border, accent, icon
background and body/heading fonts. Omitted tokens follow Core appearance. Core
owns structure, responsive spacing and keyboard focus; settings panels continue
to use Core settings styling, not module page themes.

Require `ui-extension-api: >=3.6.0 <4.0.0` when adopting this component.
It shipped in Core 0.22.0; required adoption needs that Core floor or a higher
existing minimum. A development checkout alone is not proof
of released support. See [ADR-0073](adr/0073-shared-module-page-header.md).

## Overview

Modules are developed as local source modules first, then checked and packaged for distribution.

Typical flow:

```bash
git clone git@github.com:sheetdelver/sheetdelver.git
cd sheetdelver
npm ci
npm run setup
npm run module:init my-system "My System"
npm run dev
```

The generated module lives at:

```text
<DATA_DIR>/local/modules/my-system/
```

`<DATA_DIR>` defaults to `./data`, but it may be changed with `--data-dir=<path>` or the `SHEET_DELVER_DATA` environment variable. Pass the same data directory to module tools when you are not using the default:

```bash
npm run module:init my-system "My System" -- --data-dir ./my-data
npm run module:check my-system -- --data-dir ./my-data
npm run module:package my-system -- --data-dir ./my-data
```

The generated workflows pin SheetDelver to the release matching the root
`package.json` version. When intentionally scaffolding from an unreleased but
pushed development branch, override that ref explicitly:

```bash
npm run module:init my-system "My System" -- --core-ref manifest-module-distribution
```

Before publishing the module, replace a development branch ref with the tested
SheetDelver release tag. CI and releases must not silently follow a moving core
branch.

During local development, the module can use TypeScript and TSX source files directly. The platform discovers local modules from `<DATA_DIR>/local/modules/<moduleId>` and loads their manifest entries from `info.json`.

## First-run data and content readiness

Creating or installing an integration does not enable it. Enable it explicitly in
Admin → Systems, then launch a supported world in Foundry. Core discovers users,
loads source documents and hydrates declared packs through its existing connection
and bootstrap owners. Do not instruct users to run a world import or add a second
socket, browser client or bootstrap service to your integration.

Declare native package dependencies separately from consumed packs. A provider
being available does not ingest every pack it ships. Declare essential inputs and
supplemental content deliberately; use supported categories when administrators
may choose among compatible sources. Missing optional content must have a usable
empty/fallback presentation, while unavailable required inputs retain normal gates.
After recovery, invalidate module-owned prepared context through the documented
lifecycle hook and read the current authorized SDK scope. Do not retain excluded
rows or manually copy host selection preferences.

Verify both a fresh instance without the imported-world cache and ordinary live
recovery. Native user identity, authorization and session restoration are Core
responsibilities, not system-specific import maps. See [content availability](MODULE_MANIFEST.md#declared-content-availability).

## Module Shape

The scaffold creates the expected layout:

```text
<DATA_DIR>/local/modules/my-system/
  .github/
    workflows/
      ci-my-system.yaml
      release-my-system.yaml
  assets/
    icon.svg
    styles.css
  info.json
  module/
    logic.ts
    ui.tsx
    server.ts
  src/
    logic/
    ui/
    server/
```

The platform-owned source for this generated tree lives under
`src/scripts/tools/modules/scaffolds/init-module/`.

Local migration checks use the module's declared entry points and their local
dependencies, hooks, configuration and resources. Unreferenced development
output is outside that input set, regardless of folder name or Git ignore rules.
Keep runtime resources under `assets/` or declare them in `package.include`;
literal lazy code imports are followed automatically. The
[local source inspection correction](MODULE_MIGRATIONS.md#local-development-source-checks)
also scopes admin status observation and preserves approval/recovery integrity.

The three entry points are:

| Entry | Purpose |
|---|---|
| `module/logic.ts` | Exports the system adapter. |
| `module/ui.tsx` | Exports the UI manifest. |
| `module/server.ts` | Optionally exports server API routes. |

All module-facing platform APIs come from the `@sheet-delver/sdk` family, split into four subpath entry points so client code never pulls in server code (and vice versa):

| Entry | Use it for |
|---|---|
| `@sheet-delver/sdk` | Shared, environment-agnostic surface: `BaseSystemAdapter`, the actor/document/card types, and pure utils (`resolveImage`, `parseRollResult`, `buildModuleAssetUrl`, `getErrorMessage`). Safe in any file. |
| `@sheet-delver/sdk/react` | UI surface (client only): `useSDK`, `useSDKComponents`, `useActorSheet`, `useDocument`, `useDocumentMutation`, `useModuleSettings`, `createActorPage`, and the prop interfaces (`ActorSheetProps`, `RichTextEditorProps`, …). |
| `@sheet-delver/sdk/server` | Route surface (server only): the `json()` / `error()` response helpers and the route + runtime types (`ModuleServerRequest`, `ModuleRouteHandler`, `ModuleRequestRuntime`, …). |
| `@sheet-delver/sdk/testing` | A mock host for unit-testing a module against the public contract (`createMockModuleRuntime`, `MockSDKProvider`, …). |

```ts
import { BaseSystemAdapter, resolveImage } from '@sheet-delver/sdk';
import { useSDK, useSDKComponents, useActorSheet } from '@sheet-delver/sdk/react';
import { json, error } from '@sheet-delver/sdk/server';
```

The checker rejects `@sheet-delver/sdk/server` imports from UI (`.tsx`) source — server helpers must not reach the client bundle.
Managed module UI runs as native browser ESM outside the host Next.js build. Module source must not import `next` or `next/*`; use React, browser APIs, or `@sheet-delver/sdk/react` instead. `module:check` rejects this host-framework coupling before packaging.

ADR-0062 moves shared image/journal presentation to Core's persistent player
layout. Its SDK `SharedContentModal` export remains callable and renders
nothing when that host is present, so existing module mounts do not duplicate
the overlay. A module removing its mount must require the Core release that
provides the host; older Core releases still depend on the module mount on
sheet pages. A system's current minimum and retained compatibility mounts belong
in its own manifest and authoring documentation. Validate companion modules with
the pinned release and an isolated data directory, not only Core's root check:
the root `data/` exclusion can omit module-only logic/tests from typechecking.

Do not import from SheetDelver internals such as `@shared/*`, `@client/*`, `@server/*`, `@core/*`, or `@modules/*`. If a module needs something that is not in the SDK, treat that as either a missing SDK surface or module-specific code that should live inside the module.

### Shared component contracts

Starting with Core 0.25.0 (SDK 3.10 / UI 3.8),
`useSDKComponents()` checks all injected components against their exported prop
interfaces. Implementations and testing helpers use those same interfaces.
Existing supported calls and class themes retain their behavior; stricter types
now reject unsupported props rather than accepting them through `any`.

| Component | Compatibility behavior |
| --- | --- |
| `LoadingModal` | Optional `message`, `submessage`, `visible` (default true) and `theme.subtext` match existing rendering. `visible={false}` renders nothing. |
| `ConfirmationModal` | Pass `isOpen` to display it. Omitted/false `isOpen` stays hidden. It now always uses the native top layer, retaining local CSS ancestry; `topLayer` remains an accepted compatibility flag. Class hooks remain supported. |
| `RollDialog` | Existing sheet and initiative prop variants are checked separately; their controls and callback payloads are unchanged. |
| `ConfiguredRollDialog` | Optional system-defined input form; no fixed bonus/advantage fields or roll transport. |
| `Dialog` | Optional injected capability for module content; Core owns its native top layer, focus, scroll lock and blocked-world visibility. |
| `SharedContentModal` | Both prop-free and legacy image/journal-prop mounts remain valid and inert. Core owns the actual shared-content host. |

`SharedContentModalProps` retains its required legacy data fields, so code that
reads them remains valid. The new `SharedContentModalMountProps` type describes
the optional props accepted by the inert mount; it does not replace that data type.

For example, existing callers can continue using:

```tsx
const { LoadingModal, ConfirmationModal } = useSDKComponents();
return <>
  <LoadingModal message="Loading rules" submessage="Please wait" visible={loading}
    theme={{ text: 'module-title', subtext: 'module-muted' }} />
  <ConfirmationModal isOpen={confirmOpen} title="Remove item?" message="Remove this item?"
    onConfirm={removeItem} onCancel={() => setConfirmOpen(false)} />
</>;
```

Shared confirmation and both legacy rollers await returned promises, disable
controls/dismissal while pending, reject duplicate submissions and show a safe
inline error on rejection. Confirmations initially focus Cancel; keyboard tests
should verify containment and return focus rather than expect initial Close focus.
Return the actual persistence/roll promise; starting
background work and returning `void` cannot convey completion or failure. The
caller still owns closing, including after success. Existing synchronous callbacks
and roll payloads remain supported. Rejections preserve inputs; there is no retry
or assumption that a rejected request made no change. A late completion cannot
update a retired opening's shared UI. Callers must still guard their own asynchronous
state/mutations with the existing SDK/world lifetime mechanisms.

SDK default component mocks are visibility-aware presentation stubs, not focus,
submission or rule simulators. Override them for interaction tests and run
TypeScript as well as runtime tests: `tsx` alone does not check prop compatibility.

The corrected C1 fields describe behavior already present in Core 0.24.0; existing
modules need no manifest floor change just for continuing to use it. The optional
`Dialog` and `DialogTokens` shipped in Core 0.25.0 with SDK 3.10 / UI 3.8.
The configured input form below uses the same introduction versions. Pin an
adopting module's build toolchain to `v0.25.0` or a tested later release; its
runtime floor can remain lower when the older-host fallback is verified.

### Shared dialog styling and lifetime

The `SystemComponentStyles` class hooks accept ordinary CSS class names, not only
utility classes. A sepia or other custom palette can use module-packaged CSS and
CSS variables; hexadecimal utility classes are not required. Ensure the variables
are defined on an ancestor of the actual dialog, not only on a sibling sheet.
Account for the packaged module CSS scope as well as the local development build.

The new shared `Dialog` and confirmation render a native `<dialog>` in their
owning DOM tree. Native top-layer placement preserves the module's CSS ancestry;
there is no body portal or copying of arbitrary ancestor styles. This replaces
Core 0.24.0's confirmation portal. Mount the dialog under the same module/instance
wrapper that defines its variables. Omitted tokens follow Core's light/dark
appearance. Settings panels remain Core-themed; do not wrap them in sheet themes.

`DialogProps` and `DialogTokens` are exported from `@sheet-delver/sdk/react`.
The optional `tokens` prop also works on the existing sheet/initiative roller,
confirmation and loading components. Tokens are bounded values, not arbitrary
style declarations: surface, foreground, muted, border, accent,
accentForeground, control, focus and fontFamily. Optional `colorScheme: 'light' | 'dark'`
selects native control appearance when the dialog differs from Core. Plain CSS values and `var(...)`
references work; URL values, declaration delimiters and oversized strings are
ignored. Existing class slots still control layout and may override colors.

```tsx
import { useSDKComponents } from '@sheet-delver/sdk/react';
import type { DialogTokens } from '@sheet-delver/sdk/react';

const paper: DialogTokens = {
  surface: 'var(--investigator-paper)', foreground: '#30251c',
  muted: '#67523e', border: '#94734d', accent: '#764b24',
  accentForeground: '#fff8e8', control: '#fff8e8', focus: '#764b24',
  fontFamily: 'Georgia, serif', colorScheme: 'light',
};

function Options({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { Dialog } = useSDKComponents();
  // An older host or injected test double may omit this optional capability.
  if (!Dialog) return <p>This view requires shared dialog support.</p>;
  return <Dialog isOpen={open} title="Check options" onClose={onClose} tokens={paper}>
    <p>Place system-owned, labeled controls here.</p>
  </Dialog>;
}
```

A module requiring this capability declares UI API 3.8; a module supporting older
hosts guards the optional component and supplies a usable fallback. Do not raise
unrelated module floors. Core's SDK mock includes a visibility-aware Dialog stub;
it renders children/footer but does not simulate focus or submissions.

The caller owns open state, rules and mutations. `onClose` handles Escape, Close
and (by default) backdrop dismissal; `closeOnBackdrop={false}` disables only the
backdrop. `initialFocusRef` optionally selects an element inside the panel. The
`closeDisabled` suppresses all user dismissal during submitted work. The
frame labels itself from `title` and optional `description`, traps focus, restores
the connected invoker and releases scroll locks on unmount. Dialog content is
unmounted when closed or the player page becomes noninteractive. If the caller
keeps `isOpen` true, it can reopen after a temporary reconnect; caller-owned draft
state is not automatically erased. World/session replacement retires the page.
These UI guards do not cancel submitted work or replace server authorization.
Loading overlays announce progress without trapping focus; prefer inline progress
for an ordinary action. Neither component retries mutations.

<a id="configured-roll-inputs-sdk-310--ui-api-38-unreleased"></a>

### Configured roll inputs (SDK 3.10 / UI API 3.8)

Use optional `useSDKComponents().ConfiguredRollDialog` for a system-defined form.
The existing `RollDialog` still offers ability/item/talent and advantage controls;
its shape and sheet/initiative callback payloads are unchanged. Do not relabel
advantage as percentile bonus dice and expect Core to interpret those rules.

The new component accepts `fields`, an explicit `manual` policy, `onConfirm` and
`onClose`, plus the shared dialog's title/description/theme/tokens. Optional
`submitLabel` defaults to “Roll”. It supplies the existing visibility preference
(`publicroll`, `gmroll`, `blindroll`, `selfroll`), with safe public fallback for
missing, invalid or inaccessible storage. An in-memory selection still works when
storage writes fail. The legacy sheet roller and `useActorSheet` also use this
validated preference reader; initiative retains Core's prescribed audience.

```tsx
import { useSDKComponents } from '@sheet-delver/sdk/react';
import type { ConfiguredRollInput, RollInputField } from '@sheet-delver/sdk/react';

const fields: RollInputField[] = [
  { kind: 'number', id: 'target', label: 'Skill target', min: 1, max: 100,
    integer: true, defaultValue: 50 },
  { kind: 'select', id: 'difficulty', label: 'Difficulty', defaultValue: 'regular',
    options: [
      { value: 'regular', label: 'Regular' },
      { value: 'hard', label: 'Hard' },
      { value: 'extreme', label: 'Extreme' },
    ] },
  { kind: 'number', id: 'bonus', label: 'Bonus dice', min: 0, max: 2,
    integer: true, defaultValue: 0 },
  { kind: 'number', id: 'penalty', label: 'Penalty dice', min: 0, max: 2,
    integer: true, defaultValue: 0 },
];

// submit belongs to the module: validate combinations and call its authorized API.
function SkillCheck({ open, close, submit }: {
  open: boolean; close: () => void;
  submit: (input: ConfiguredRollInput) => Promise<void>;
}) {
  const { ConfiguredRollDialog } = useSDKComponents();
  if (!ConfiguredRollDialog) return <p>This view requires configured roll support.</p>;
  return <ConfiguredRollDialog isOpen={open} title="Skill check" fields={fields}
    manual={{ kind: 'disabled' }} onClose={close}
    onConfirm={async input => { await submit(input); close(); }} />;
}
```

Declare UI API 3.8 when requiring this form, or guard it and provide an older-host
workflow. This is a presentation example, not implemented CoC7 rules or a transport
payload. Publish the supporting Core release before a dependent system release.

The exported contracts are `ConfiguredRollDialogProps`, `ConfiguredRollInput`,
`RollInputField`, `RollInputValues`, `RollManualPolicy` and `RollNumberConstraints`.
`fields` is a maximum of 16 unique named fields. IDs are lowercase ASCII starting
with a letter, followed by letters/digits/underscore/hyphen, at most 64 characters;
`constructor` and `prototype` are rejected. Labels are at most 160 characters and
optional help at most 500. Core renders text, never HTML or executable schemas.

- `number`: required finite `min`, `max` and numeric `defaultValue`; optional
  `integer`. Bounds must fit JavaScript's safe integer magnitude. Empty, nonfinite,
  out-of-range and (when requested) fractional values cannot be submitted.
- `select` / `choice`: select list / radio group with 1–32 unique options and a
  matching `defaultValue`. Values are nonempty strings up to 80 characters;
  option labels follow the label limit.
- `checkbox`: boolean `defaultValue`.
- `markers` (SDK 3.12 / UI 3.10, Core 0.27.0): integer `max` from 1–12 and numeric
  integer `defaultValue` from 0–max. Renders cumulative pips with a zero/reset
  choice. Native radios support arrow keys and announce the selected count.
  Submits a number, shares the pending/disabled state and accepts scoped tokens.
  Example: `{ kind: 'markers', id: 'bonus', label: 'Bonus dice', max: 2, defaultValue: 0 }`.
  Older hosts do not support this field kind; retain a number/choice fallback or
  require the supporting UI API after publication.

Invalid configuration displays an unavailable message without a submit button;
Core does not truncate options or invent defaults. Labels, help and validation
errors are associated with controls; pending state disables the form. Field/option
validation is only presentation validation. Systems must validate supplied values,
combinations, caller permissions, world identity and resources on the server.

A successful form submission passes `{ kind: 'roll', values, rollingMode }`.
`values` contains only declared IDs with number/string/boolean values. No formula,
dice interpretation, target resolution or success judgment is added. For manual
input explicitly use `manual={{ kind: 'total', min: 1, max: 100, integer: true }}`
(optionally `label`); the submission is `{ kind: 'manual', total, values,
rollingMode }`. This scalar policy is appropriate only when the module can
adjudicate a total. Use `manual={{ kind: 'disabled' }}` and module content in
`Dialog` for structured dice-pool/tens-units results. Core does not discard dice
structure or add a new roll-engine contract.

Schema/defaults are snapshotted on opening, so inline arrays on rerender do not
erase drafts. Close/reopen or remount with a new key to change configuration.
Opening resets values, manual mode, errors and pending presentation; visibility
uses the current preference. A blocked player page unmounts the configured form;
reconnecting can reopen it from defaults if its owner retained `isOpen`. No action
is replayed, and already submitted work is not cancelled. The legacy sheet roller
also clears manual mode/value on opening, preserving its existing defaults-change
reset behavior. System UI remains responsible for its own stored drafts and results.


## Metadata

`info.json` identifies the module and points the platform at the module entry files:

```json
{
  "id": "my-system",
  "kind": "system",
  "foundry": { "systems": [{ "id": "native-system" }] },
  "version": "0.1.0",
  "title": "My System",
  "manifest": {
    "logic": "module/logic.ts",
    "ui": "module/ui.tsx",
    "server": "module/server.ts"
  },
  "compatibility": {
    "coreVersion": ">=0.24.0",
    "apiContracts": {
      "module-api": ">=1.8.0 <2.0.0",
      "ui-extension-api": ">=3.0.0 <4.0.0",
      "roll-engine-api": ">=1.0.0 <2.0.0"
    }
  },
  "trust": {
    "tier": "first-party"
  }
}
```

`id` identifies the SheetDelver integration; `foundry.systems` identifies the native
system(s) it supports. They need not be identical. Manifest paths are relative to
the integration root; directory names do not override manifest identity.

The module `version` and API contract ranges describe different things.
`version` is the module's own release. Each
`compatibility.apiContracts` entry declares which host contract versions the
module can consume. Declare only ranges the module actually supports, and raise
the minimum version when adopting a newly added SDK method.

Contract versions follow semantic versioning: patches preserve the public
shape, minors add backward-compatible behavior, and majors may break existing
consumers. They are independent of the SheetDelver application version and the
module version. The host's canonical values are maintained in
`src/shared/sdk/contractVersions.ts` and exposed publicly through
`SDK_VERSION` and `API_CONTRACT_VERSIONS` from `@sheet-delver/sdk`;
modules must not import the host's internal source file.

## Shared UI Themes

SDK 1.5.0 / `ui-extension-api` 1.3.0 adds optional `theme` and
`componentStyles` to the UI manifest. Export presentation there, not from the
server adapter: callbacks such as `msgContainer`, `rollModeBtn` and `advBtn`
cannot survive JSON status transport. The active UI manifest owns these
callbacks, and Core applies the module's CSS scope to shared chat, previews and
dice trays. Keep server imports out of this client entry.

```ts
const uiManifest: UIModuleManifest = {
    info,
    componentStyles: myTheme,
    sheet: () => import('../src/ui/Sheet'),
};
```

These fields originated in UI contract 1.3.0. SDK 2.2.0 lifecycle behavior requires
`"ui-extension-api": ">=2.1.0 <3.0.0"` and must
pin CI/release tooling to a released Core that supports it. See
[ADR-0044](adr/0044-client-owned-module-presentation.md).

## Core-rendered dashboard actions

SDK 2.0.0 / `ui-extension-api` 2.0.0 gives the dashboard's presentation back
to Core. In `module/ui.tsx`, declare `dashboardActions` with a stable ID,
label, optional description, and either a `toolId` from the manifest's `tools`
map or a lazy dialog component:

```tsx
const uiManifest: UIModuleManifest = {
    info,
    sheet: () => import('../src/ui/Sheet'),
    tools: { generator: () => import('../src/ui/tools/Generator') },
    dashboardActions: [
        { id: 'generator', label: 'Character Generator',
          kind: 'tool', toolId: 'generator' },
        { id: 'importer', label: 'Import Character',
          kind: 'dialog', dialog: () => import('../src/ui/ImportDashboardDialog') },
    ],
};
```

The dialog component accepts `{ onClose(): void }` and may use `useSDK()` to
navigate after completion. Core renders the cards in its own light/dark theme;
the module keeps control of the full tool page and dialog content. Do not use
the removed `dashboardTools`/`dashboardLoading` entries or rely on the old
dashboard `theme`, `token`, and loading setter props. Declare
`"ui-extension-api": ">=2.0.0 <3.0.0"` and a `coreVersion` range beginning
with the first SheetDelver release carrying SDK 2.0.0. See
[Module Manifest Reference](MODULE_MANIFEST.md#dashboard-actions-sdk-200) for
bounds and [ADR-0054](adr/0054-core-rendered-module-dashboard-actions.md)
for the ownership decision.

## Module settings panels

SDK3.7/UI3.5 adds `settingsTabs` to the UI manifest. Register lazy panel components;
Core supplies the modal, tabs and panel styling automatically. Ship semantic
text/fields/buttons and use public SDK hooks; layout utilities are fine, but do
not apply module theme wrappers, fonts/colors or branded control classes. The
settings surface keeps SDK identity without activating module-scoped CSS. See the
[complete authoring example](MODULE_MANIFEST.md#settings-tabs-sdk-370--ui-350)
for registration, lifecycle/dirty props, async saves, validation and scoped reset.

Core caches each loaded panel definition, including pending loads, across tab
visits and dialog reopenings. `load()` is code loading, not a per-opening refresh
hook. Read current settings in the mounted component; each mount gets fresh state
and lifecycle props. Failed imports remain retryable. Module/source and session
changes invalidate the cache.

Choose a real preference with an existing consumer. Label its actual persistence
scope and immediate/staged behavior. The SDK browser store is per world/module,
shared by accounts in that browser; retaining a legacy site-wide store must be an
explicit module decision. Never silently migrate native settings or add a native
Foundry Setting writer. Failed writes must be visible. Done closes rather than
saving every panel. Keep API authorization separate from tab audience.

Essential adoption requires a published Core with UI>=3.5. Optional panels can
retain an older entry point and compatibility floor; older hosts ignore the new
registration. Check the packaged ESM and CSS as well as local source. Current
packaging defers panel initialization inside one ESM bundle, without separate
network chunks. Application/module release versions are independent of SDK/UI
contract versions.

## Adapter

The logic entry exports an adapter class. Override only the methods the system needs.

```ts
import {
    BaseSystemAdapter,
    type ActorPreparationContext,
    type FoundryActor,
    type PreparedActorData,
} from '@sheet-delver/sdk';

export class Adapter extends BaseSystemAdapter {
    systemId = 'my-system';

    match(actor: FoundryActor): boolean {
        return actor._stats?.systemId === this.systemId;
    }

    prepareActorData(
        actor: FoundryActor,
        context: Readonly<ActorPreparationContext>,
    ): PreparedActorData {
        const prepared = super.prepareActorData(actor, context);
        return {
            ...prepared,
            derived: {
                ...prepared.derived,
                itemCount: prepared.items.length,
            },
        };
    }
}

export default Adapter;
```

If the adapter needs setup, implement `initialize?(runtime: ModuleRuntime)`. Core calls it exactly once per active-world epoch, after declared compendium packs are hydrated and primary document Stores are seeded. Registry discovery and adapter resolution never initialize module code. The `ModuleRuntime` is a flat, module-scoped handle (no `platform` wrapper): `runtime.logger`, `runtime.foundryUrl`, `runtime.dataStore` (durable backend persistence), `runtime.compendium` (read surface for declared packs), and `runtime.documents` (read-only `get`/`list`/`fetchByUuid`). Use those fields instead of importing platform services directly. An optional `dispose?(runtime)` is called on world teardown with the same runtime instance.

Changes to the source serving the retained world, or its dependencies, use a supervised application restart so the next adapter enters through the complete bootstrap sequence. Unrelated package changes and inactive source updates do not restart the application. If changed code was previously imported, Core requests a restart when it next activates. Newly discovered modules stay disabled until an Admin enables them. The dev manager refreshes generated UI imports after local directory changes, while Next handles source edits; server adapter changes still require a fresh process. See [Module lifecycle](MODULE_LIFECYCLE.md).

`prepareActorData(actor, context)` is the canonical Actor preparation hook. Core
calls it synchronously once per source Actor revision, after adapter initialization,
and shares that prepared revision with actor lists, cards, sheets, rolls, and combat
initiative. The input is a defensive source clone and the context is immutable.
Preparation must be deterministic and user-invariant: do not perform transport,
filesystem, clock, random, session, or request-specific work in this hook.

Load compendium/configuration dependencies during `initialize(runtime)` and retain
stable module state for preparation. `runtime.documents` remains explicitly
source-shaped; it does not expose Foundry client-prepared documents. Authorization
and LIMITED/OBSERVER/OWNER projection remain host concerns outside preparation.

`BaseSystemAdapter.prepareActorData` provides the SDK 1.x compatibility bridge by
composing `normalizeActorData`, `computeActorData`, and `categorizeItems`.
Existing modules may inherit that bridge, but new module logic should treat
`prepareActorData` as the single rules-preparation entry point. Card and roll hooks
receive the resulting prepared Actor. `getActorCardData` may return only
system-specific subtext, stat blocks, and footer content: Core fills omitted
`name` and `img` from the same prepared revision so targeted realtime card
refreshes do not depend on stale list data. Explicit name/image presentation
overrides remain supported. Build full image URLs with
`resolveImage(img, runtime.foundryUrl)` when a module owns image projection.

For the Core GM Combat Manager, declare optional `combatTracking.attributes`
in `info.json` when the module has useful combat-stat defaults. Descriptors
name bounded, read-only `system.*` or `derived.*` prepared Actor paths; the GM
may override their selection for the current world. They are independent of
dashboard card blocks and of Foundry's one configured tracker resource. Use
optional `showInRoster: true` only for concise defaults worth showing beside
every combatant name; the GM can change that placement. See
[Module Manifest](MODULE_MANIFEST.md#infojson-schema) and ADR-0049.

Use `fetchByUuid` or compendium lookups only for exceptional linked references that are not already embedded in the actor. Compendium UUID reads are cache-required by default: add the pack to `info.json` under `compendiumPacks.packs` with `hydrate: true` when module code needs full documents. Missing or non-hydrated pack rows return `null` and log a warning. The `foundry.allow-live-compendium-uuid-fallback` / `APP_ALLOW_LIVE_COMPENDIUM_UUID_FALLBACK` setting is a diagnostic operator escape hatch, not a module contract.

### Optional dashboard status

Set `"dashboardStatus": true` in `info.json` to opt in (SDK 3.9 / UI 3.7), and return
`statuses?: ActorCardStatus[]` from the existing `getActorCardData` hook. Missing or
false opt-in, no hook, and empty output produce no status UI. This optional addition
does not require raising an integration's floor when older hosts may omit it.

Each entry has a stable `id` (letters, digits, `_`, `-`, up to 64 characters) and a
nonempty plain-text `label` (up to 80 characters). Optional choices:

| Field | Supported values |
| --- | --- |
| `icon` | `circle`, `heart`, `skull`, `shield`, `sparkles`, `warning`, `clock` |
| `img` | Optional Foundry-relative static image path; named `icon` is the fallback |
| `tone` | `neutral`, `success`, `attention`, `danger` |
| `display` | `badge` (visible label, default), `indicator` (compact icon with accessible label) |
| `section` | Optional plain-text heading, up to 40 characters; groups entries in a block below stats (SDK 3.11 / UI 3.9, Core 0.26.0) |

Core 0.26.0 shipped ADR-0083 with **SDK 3.10.0 → 3.11.0** and
**UI API 3.8.0 → 3.9.0**.
Additional named icons are `snowflake`, `droplet`, `flame`, `zap`, `sun`, `brain`,
`waves`, `hammer`, `swords`, `arrow-up-right`, `orbit` and `flask`.
Optional `color` accepts only `blue`, `purple`, `red`, `green`, `yellow`, `cyan`,
`gray`, `pink` or `orange`. Core colors the named glyph on a neutral dark backing;
native `img` artwork keeps its own colors. Unsupported colors are dropped and
unknown icons fall back to `circle`; arbitrary CSS, hex values and URLs are rejected.

```ts
import type { ActorCardStatus } from '@sheet-delver/sdk';
const status: ActorCardStatus = {
  id: 'cold-resistance', label: 'Cold resistance',
  icon: 'snowflake', color: 'blue', display: 'indicator', section: 'Defenses',
};
```

Entries without `section` keep their existing position near the character name.
Section headings are trimmed, bounded and rendered as escaped text; invalid values
are omitted. The eight-entry limit applies across all sections, not per section.
Indicators have no visible label; their plain-text label remains available to
screen readers and on hover. Keep different meanings in that label even when
they share a glyph. Do not use color alone to communicate meaning. Return the
most useful entries first and account for Core's eight-entry limit. System
integrations decide whether summaries belong on the dashboard or full sheet.
Build adoption against SDK 3.11 types (Core v0.26.0 or later);
older supported hosts may show neutral fallback icons, so optional adoption alone
does not require raising runtime floors.

The integration determines active states and numeric levels, and formats labels
such as `Poisoned` or `Exhaustion 2`. Core renders the supplied presentation; it does
not infer boolean/numeric condition types, rule limits or effect consequences.
This is a read-only status contract, not a shared counter or condition editor.

Return entries in display order; Core keeps at most eight unique valid IDs. It
ignores unknown presentation fields and uses safe defaults for unsupported choices.
Core owns theme, markup and accessibility. Optional `img` (SDK 3.9 / UI 3.7)
accepts paths under `icons/`, `systems/` or `modules/`, up to 512 characters, with
ASCII letters, digits, `_`, `-`, `.`, `/` and a static image extension
(`svg`, `png`, `webp`, `jpg`, `jpeg`, `gif`, `avif`). Empty/dot/traversal segments,
absolute/remote/data URLs, encoding, query strings and fragments are rejected.
Core resolves the path against configured Foundry, uses an image element rather
than inline SVG, and falls back to `icon` if loading fails. The label remains
accessible. No custom HTML or CSS is accepted. Older hosts may omit artwork; this
optional addition does not raise existing integration floors.

Derive statuses from substantiated system rules. Do not equate zero HP with death,
or treat disabled/suppressed effects as active merely because they exist in source.
Core shows statuses only to current OBSERVER-or-higher viewers of the Actor; LIMITED
cards omit them. Labels must be suitable for those viewers. Existing actor-card
invalidations refresh applied/removed statuses; no new status polling or write API
exists. Preparation remains user-invariant and Core retains authorization ownership.

## UI

The UI entry exports a `UIModuleManifest`.

```tsx
import type { ModuleInfo, UIModuleManifest } from '@sheet-delver/sdk';
import infoJson from '../info.json';

const info = infoJson as ModuleInfo;

const manifest: UIModuleManifest = {
    info,
    sheet: () => import('../src/ui/Sheet'),
    stylesheet: 'assets/styles.css',
};

export default manifest;
```

`info` is synchronous metadata. Component entries are lazy `() => import(...)` thunks, and each imported component module must provide a default React component export.

A bare `sheet` is enough: the platform wraps it in a default actor page that supplies load / roll / field-update (via `useActorSheet`), shared-content, and an error/loading boundary. Only declare a custom `actorPage: () => import('../src/ui/ActorPage')` when the system needs page-level behavior the default host can't express (e.g. a system-specific roll engine rather than the generic platform roll) — see Mörk Borg for an example.

Inside React components, use the SDK hooks from `@sheet-delver/sdk/react`:

```tsx
import { useSDK, useSDKComponents, useActorSheet } from '@sheet-delver/sdk/react';
import type { ActorSheetProps } from '@sheet-delver/sdk/react';

export default function Sheet({ actor, onRoll, onUpdate }: ActorSheetProps) {
    const { fetchWithAuth, resolveImageUrl, addNotification, assetUrl } = useSDK();
    const { RollDialog, RichTextEditor } = useSDKComponents();

    return null;
}
```

A presentational sheet receives `ActorSheetProps` from the host; its `actor` is
the authorization-bounded projection of the current `PreparedActorData` revision.
A custom `actorPage` instead calls `useActorSheet(actorId)` itself to drive the
same prepared read plus roll / update through the host-owned cache.

### Assets

Reference static assets (images, extra CSS) by URL — do **not** `import logo from './logo.png'`. The bundler ships no binary-asset loader, and the same URL must resolve identically in local dev and packaged builds. Put the file under the module's `assets/` directory and build the URL with the host:

```tsx
const { assetUrl } = useSDK();
<div style={{ backgroundImage: `url(${assetUrl('grunge.png')})` }} />
```

`assetUrl(path)` is bound to the current module's id; outside a component, `buildModuleAssetUrl(moduleId, path)` from `@sheet-delver/sdk` produces the same `/api/modules/<id>/assets/<path>` URL. The module's declared `stylesheet` is injected by the platform via that same route. Core serves assets from the registry-selected source, so local development cannot accidentally borrow files from an older managed package. Author CSS scoped under the surface root (`.sdk-module--<id>`); the checker fails on global selector leaks, remote runtime CSS/font dependencies, and missing or escaping asset references. Self-host runtime CSS dependencies beneath `assets/`.

Module asset URLs are mutable and revalidate before browser reuse. Injected
stylesheet links distinguish the selected source and bypass URLs cached by older
Core releases. Reload or re-resolve the module to pick up an edited standalone
CSS asset; changing CSS alone does not promise Next Fast Refresh. Verify with
ordinary browser caching enabled as well as a fresh packaged load
([ADR-0065](adr/0065-player-startup-and-module-styles.md)).

### Internal navigation

Keep page/tool headers in normal flow beneath the Core combat HUD. Do not
place a competing fixed `top: 0` header, assume a HUD height or inspect Core DOM.
Existing measured footer registration remains the bottom-navigation contract.

Module UI must use the host-owned router for SheetDelver routes. This preserves
the application shell, SDK providers, and realtime connection across navigation:

```tsx
const { navigate, replace } = useSDK();

navigate('/tools/my-system/generator'); // add browser history
replace('/');                            // redirect without a stale back entry
```

Targets must be root-relative paths on the current SheetDelver origin. Use a
normal anchor for an external destination. Do not assign `window.location.href`
or call `window.location.assign()` / `replace()` for internal routes;
`module:check` rejects those hard-navigation forms. Navigation first appeared
in UI contract 1.1.0; modules targeting the current host declare
`ui-extension-api: ">=3.0.0 <4.0.0"` in `info.json` for Core 0.18.0.

### Combat-HUD initiative presentation (SDK 3.0.0)

The optional UI-manifest `rollModal` is now a typed initiative presentation
slot. Its `InitiativeRollModalProps` include Core's resolved formula/source,
allowed roll and advantage modes, manual-final-total availability, effective
audience, display name, open/close state and a bounded `onConfirm` choice.
Resolution is explicit saved GM override → module `getInitiativeFormula` →
Core `1d20`. Clearing the override restores module-first behavior. Core
validates GM expressions before saving and before execution; it does not
reinterpret a module's formula references or invoke the module hook when an
explicit override exists. Module hooks must use their prepared Actor model and
return an executable formula; the modal must display that supplied formula.
Modules must not recalculate or submit a formula, set recipients, or call a
Foundry transport from this modal. Use the injected SDK `RollDialog` with
`type="initiative"` to retain a module theme, or omit `rollModal` for Core's
generic fallback. Sheet-oriented `RollDialog` modes remain available.

The Combat Manager separately owns GM stat/formula configuration: selected
stat counts are not limited by the module's at-most-16 suggestion contract.
Its numeric reference picker uses observed prepared fields; advanced custom
paths are verified by Core without module-specific schema code or transports.
Do not assume that a catalog suggestion is available on every participant.
HUD initiative uses the same typed dialog callback for candidates outside the
turn roster. Stat presentation is separate from source-backed write authority.

SDK3.2.0/module-api1.4.0 adds optional textarea, `contentFormat` (plain/HTML)
and validated detail `layout` to `info.json` suggestions. See the manifest guide
for exact ranges/defaults. Adopt with module-api>=1.4.0 and target Core>=0.18.0
before publication; existing number/text/resource declarations remain valid
without changes. New defaults seed an unconfigured selection or explicit Reset;
GM-saved selections win. Core authorizes, sanitizes and renders static HTML
using its shared boundary; modules must not add private host imports, native
enrichers, transports or text-write behavior for this presentation. Textarea is
detail-only, not health/editable/HUD/pill data. Module adoption and its validation
remain owned by the module repository.

These contracts shipped in Core 0.18.0. HUD initiative presentation requires
`coreVersion >=0.18.0` and `ui-extension-api >=3.0.0 <4.0.0`; preserve higher
requirements imposed by other capabilities. There is no current development-only
exception to those minima. SDK 3.1.0 /
`ui-extension-api` 3.1.0 makes `InitiativeRollChoice`'s `advantageMode`
optional for `kind: "roll"`. Omit it for the default button: Core executes
the displayed resolved formula unchanged, including module-provided
keep-highest/lowest terms. Explicit `normal`, `advantage` and `disadvantage`
remain bounded leading-d20 overrides. Existing 3.x-compatible modules need
no new minimum range merely for this additive choice; wrappers using the
injected Core `RollDialog` inherit the corrected behavior. The HUD uses the
same slot for an eligible owned row during a GM-opened managed initiative
phase (ADR-0061); authorization and transport remain Core-owned.
Reuse the existing sheet roller's presentation: injected `RollDialog` shares
its frame/theme between sheet and initiative modes. A module with its own
sheet modal can register a typed `rollModal` adapter around reusable module
frame/field/button components (Mörk Borg and D&D do this). Do not reuse sheet
rule execution, bonus/formula editing, recipient selection or raw-die manual
math in that adapter: `kind: "manual"` is already the final total. Theme
classes own their surfaces; Core must not add a conflicting skin. No additional
SDK surface is needed for this presentation reuse.

### Player-page backgrounds (SDK host CSS contract)

Core's player layout owns one world-background loader for dashboard, combat
manager, module sheets/tools and future player routes. Pages do not import a
background hook or copy image sizing rules. The common canvas uses viewport-fixed
`cover`, preserving aspect ratio as long content scrolls. New routes beneath
`(player)` inherit the background automatically; `.sd-ui-page` supplies the shared
canvas styling for pages that need their own full-height wrapper.

SDK `SurfaceHost` applies that canvas to `actorPage` and `tools`, including lazy
loading. Keep the module's outer sheet/tool canvas transparent; paper/panel
backgrounds belong on content sections. Dialogs and cards retain their own styles.

Module developers may configure an optional fallback **CSS color** through the
module's declared scoped stylesheet (also documented in `@sheet-delver/sdk/theme.css`):

```css
.sdk-module--example { --sd-module-page-background: #241c29; }
```

Loaded world artwork takes priority, then that module color, then Core's current
light/dark player-theme canvas. Foundry's generic setup image is not substituted.
The existing `theme.bg` class is not this opt-in color. Authors choosing a color
also own contrasting content colors; leave it unset to follow Core automatically.
Core owns `--sd-world-background-image`; modules must not override it or fetch world
status to duplicate this behavior. This is developer CSS configuration, not a new
end-user settings panel, SDK function or module manifest field.

This host CSS contract requires the Core change in
[ADR-0070](adr/0070-module-tool-backgrounds.md), not present in Core0.20.0. Older
hosts ignore the optional color variable; transparent content still inherits its
parent canvas. No private Core imports are needed.

### Player-world lifecycle

Core's player layout owns login, startup, world-close and transient-outage
presentation for home, Actor and module-tool routes. A module page should not
poll `/api/status` or `/api/session/connect`, redirect for world state, or
present its own global “world starting” screen. It may use SDK `isConnected`
to defer or repeat a module-specific resource read, but Core's overlay blocks
interaction during a same-world interruption. Keep last-rendered sheet/tool
content mounted where practical; treat HTTP 503 and network failures as
temporary unavailability, never as proof that an Actor was deleted. Only a
confirmed 404 should show the module's missing-Actor presentation.

SDK `connection:changed` reports transport health. Since UI contract 2.1.0,
`world:teardown` is reserved for confirmed setup/closure or authenticated
world replacement, and `world:ready` announces an established world after
startup or replacement. A same-world socket blip is not world teardown. See
[ADR-0057](adr/0057-core-player-world-state-boundary.md).

### Optional bottom navigation

SDK 2.3.0 / `ui-extension-api` 2.2.0 adds an opt-in clearance contract for a
module-owned fixed footer, retained in SDK/UI 3.1. Import only the public hook and register the bar
element, not a measured number or a private Core selector:

```tsx
import { useRef } from 'react';
import { useBottomNavigation } from '@sheet-delver/sdk/react';

function MobileSections() {
    const bar = useRef<HTMLElement>(null);
    useBottomNavigation(bar);
    return <nav ref={bar} className="fixed bottom-0 left-0 right-0 sm:hidden">
        {/* Module-owned controls, styling and safe-area padding. */}
    </nav>;
}
```

Core measures the connected, visible element only while it meets the viewport
bottom. Its Tools, Chat, Players and player feedback reserve the largest active
bar height. Hidden responsive bars reserve nothing; without a registration,
Core placement stays unchanged. The hook releases on unmount/ref/provider
change, and Core retires registrations with the module/world/user or terminal
UI scope. Mount the hook with the bar (rather than conditionally rendering only
the ref target) so its lifecycle matches the element. Module colors and layout
remain module-owned; do not set Core's internal CSS variable directly.

The imperative `useSDK().registerBottomNavigation(element)` returns an
idempotent disposer; custom consumers must call it on cleanup. Mock SDK hosts
provide an inert registration. Adopting modules require
`"ui-extension-api": ">=2.2.0 <3.0.0"` and a released Core supporting it
(Core 0.17.1 in ADR-0062). HUD modules use the combined UI 3.x contract
(`>=3.0.0 <4.0.0`) and the Core 0.18.0 publication gate above; do not revert
them to UI 2.x merely to retain footer support. Modules not using the addition need no minimum
bump. Before publication, pin CI/packaging to that available release tag and
align the application minimum; never ship a local-development staging minimum
as a substitute for release validation.

## Server Routes

A server entry is optional — generic actor read / field-update / item CRUD are served by the platform `/api/actors` surface, so only export `apiRoutes` for routes that have **no** core equivalent (a system-specific roll engine, table draws, character generation, etc.). `apiRoutes` is a static object keyed by route pattern (`[id]` segments are captured as params); the platform matches and dispatches it.

```ts
import type { ModuleServerRequest, ModuleServerParams } from '@sheet-delver/sdk/server';
import { json, error } from '@sheet-delver/sdk/server';

export const apiRoutes = {
    'actors/[id]/ping': async (req: ModuleServerRequest, { params }: ModuleServerParams) => {
        const { route } = await params;          // ['actors', '<id>', 'ping']
        const body = await req.json<{ note?: string }>().catch(() => ({}));
        const actor = await req.runtime.documents.get('Actor', route[1]);
        if (!actor) return error('not_found', 'Actor not found');
        return json({ ok: true, note: body.note });
    },
};
```

Two things to get right:

- `req.json()` reads the **request body**; it is not a response. Build responses with the `json(payload, status?)` / `error(code, message)` helpers from `@sheet-delver/sdk/server` (the latter maps an `SdkErrorCode` to an HTTP status).
- There is no Foundry client on the request. All host access is through `req.runtime` — the per-request `ModuleRequestRuntime`, which extends the base runtime with the **write** surfaces: `documents` (CRUD + `commit` + `effects` + embedded `items`), `rolls`, `tables`, and `chat`. These are user-bound and default to the caller; pass `{ access }` to act as another subject. Reads/writes are ownership-gated and fail closed.

Routes are exposed under:

```text
/api/modules/<moduleId>/<route>
```

## Checking a Module

Run the SDK/package readiness checker before committing module work:

```bash
npm run module:check my-system
```

The checker validates:

| Check | What it catches |
|---|---|
| Manifest shape | Missing metadata, invalid compatibility, bad package declarations. |
| Entry resolution | Missing logic, UI, or server entry files. |
| Export shape | Missing adapter, UI manifest, or server route exports. |
| SDK boundaries | Internal platform imports that should move to `@sheet-delver/sdk`. |
| Static CSS assets | Remote runtime dependencies and missing, escaping, or non-module asset paths. |
| TypeScript | Type errors in the module source. |
| Dry bundle | Packaging failures before creating an archive. |

For machine-readable output:

```bash
npm run module:check my-system -- --json
```

The extra `--` is npm's argument-forwarding separator. If you invoke the script directly with `npx tsx`, use `--json` without the separator.

## Packaging

After the module passes the checker, create a distributable artifact:

```bash
npm run module:package my-system
```

Packaging compiles the declared entry points, externalizes host-provided dependencies such as React and `@sheet-delver/sdk`, copies package assets, and writes an archive under the configured data directory.

## CI and independent module releases

`module:init` creates module-owned validation/release workflows, a standalone
`scripts/release.mjs`, its tests, a command-only npm manifest, initial changelog
and `docs/RELEASING.md`. The helper has no dependency on Core or another module.
`info.json` remains the only module version authority.

- `ci-<moduleId>.yaml` checks pull requests, `main` pushes, pushed `v*` tags and
  manual runs. It runs the standalone helper tests, then validates/packages the
  module against its pinned Core toolchain in an isolated data directory. Main
  and tag pushes at the same commit reuse one successful validation/artifact.
  Strictly compared `info.json.version`/changelog-only commits can reuse successful
  main checks. Version changes still require packaging to update embedded metadata;
  unchanged packages are retained for changelog-only edits when the changelog is
  not packaged. Other manifest fields, source, dependencies, configuration and
  unknown files run the full checks. Same-repository metadata-only PRs may reuse
  main checks but cannot publish artifacts; fork PRs and manual CI run fully.
  There is no path filter that silently excludes new build inputs.
- `release-<moduleId>.yaml` runs only on an explicitly confirmed workflow dispatch
  at the version tag. Successful push CI for that exact tag/commit is required.
  Module-owned publication scripts verify the retained artifact and publish its
  exact archive bytes; they do not reinstall the toolchain or rebuild.

From the module repository, after preparing the numbered release in its changelog:

```sh
npm run release:tag -- --dry-run
npm run release:tag
npm run test:release
```

An optional version must match that changelog section. The helper prepares the
manifest version and annotated tag, asks to push main/tag, waits for tag CI, and
asks separately to publish. It supports local-only preparation and resuming an
interrupted run without replacing tags. Commit the helper/workflow changes to the
default branch before using it. See the generated release guide for prerequisites
and exact recovery behavior. Ordinary CI and tag pushes do not publish releases
under the new wrappers.

Publication retains the archive, checksum, stable manifest and release history.
The history generator is bundled from CI's tested Core pin and runs at publication
without another dependency installation. The release history retains
each version's compatibility declarations; authors do not maintain it by hand.
Core owns scaffold/platform tests; modules own validation and release runs. No
module or Core version bump is implied by editing release tooling.

## Shared Dice Presentation

3D dice are a host-owned presentation feature, not a module responsibility.
Host evaluation supports the bounded [formula grammar](dice-presentation.md#host-formula-evaluation),
including parentheses, pools and min/max. Invalid input rejects instead of
returning zero or posting fallback chat. Do not duplicate this evaluator in modules.

Continue using the host roll API/SDK components or request-bound
`runtime.rolls` and `runtime.chat`. The player shell animates supported evaluated
terms from authorized, live ChatMessage projections; no module animation call,
renderer import, or raw socket listener is needed.

For a silent `runtime.rolls.roll`, pass its serialized `rolls` to raw
`runtime.chat.send({ rolls: result.rolls, ... })`, or use a structured card:

```ts
const result = await req.runtime.rolls.roll('1d20 + 3', 'Ability check');
await req.runtime.chat.card({
    title: 'Ability check',
    evaluatedRolls: result.rolls,
}, { rollMode: 'publicroll', speaker: { actor: actorId } });
```

`ChatCard.evaluatedRolls` requires `module-api >=1.2.0 <2.0.0` (SDK 1.3.0).
Only adopters need to raise their minimum contract. Do not use
`displayChat: true` and also post the same roll as a card: that creates two
independent messages.

For an intentionally linked attack/damage (or similar) message, add
`diceSequence: 'linked'` to the card alongside its ordered `evaluatedRolls`
(SDK 3.9 / UI 3.7). Raw chat messages use
`flags.sheetDelver.diceSequence: 'linked'`. Without the marker, multiple top-level
Rolls retain one simultaneous throw. Nested advantage/critical terms and percentile
pairs stay within their top-level stage; do not split them into new Rolls just for
animation. A constant-only Roll creates no visual stage.

The next stage starts at settlement, without waiting for linger. The message's card
is held until its final stage settles, unless the viewer selected immediate results.
Other messages remain concurrent. Failed stages release the message and cancel its
remaining visuals. This is optional presentation intent, never a callback on which
server action resolution, resource spending or persistence may depend. Older hosts
may ignore the marker; no rules or recorded faces change.

`ChatCard.rolls` remains display-only formula/total summaries. They stay in
card flags, never native ChatMessage rolls, and cannot animate dice. Native
rolls take display precedence unless an explicit valid `result` is supplied
(see below). Summary-only cards
follow ordinary chat visibility, not native-roll placeholders.

Evaluated rolls require JSON strings with class, formula, finite total,
`evaluated: true`, and a terms array. Invalid card data raises SDK `validation`
before sending. Core never re-evaluates terms or invents faces.
`parseRollResult` normalizes valid transport objects/strings into
`RollResult.rolls`; malformed/summary input supplies no evaluated rolls.
The mock host shares card serialization; its numeric roll stub does not invent
evaluated terms. Self remains chat-only. Blind results animate only for viewers
whose server-projected DTO explicitly permits content visibility. Native recorded
pool, parenthetical and function children use the same bounded host presenter;
modules must not flatten, reroll or implement their own animation hooks.
See [ADR-0042](adr/0042-dice-presentation-followups.md) for supported shapes and limits.
See [ADR-0041](adr/0041-sdk-chat-card-roll-contract.md) for the contract decision.

See [3D Dice Presentation](dice-presentation.md) and
[ADR-0039](adr/0039-client-dice-presentation.md).


### Computed results and post-roll grades

ADR-0084 adds `ChatCard.result` and `diceAppearance` in SDK 3.12 / module-api 1.9 /
UI 3.10 (Core **0.27.0**). Modules can post one computed total and outcome while
retaining original evaluated Rolls for 3D dice. Core does not calculate success,
select percentile candidates or execute callbacks from chat metadata.

`result` has a nonblank `label` (up to 160 characters), finite numeric `total`
within safe-integer magnitude, optional `outcome: { label, tone? }` (label up to
80; tone `neutral`, `success` or `failure`), and optional `breakdown` (up to 24
entries). Each breakdown entry has a nonblank `label` (80), `value` (160), and
optional `state: 'kept' | 'dropped'`. Text is escaped; arbitrary HTML/CSS is not
supported. One valid result replaces native total boxes in SheetDelver chat and
previews. Invalid stored result metadata falls back to legacy rendering. This
does not change Foundry's own chat renderer or native Roll totals.

Use an authorized **module server route** for graded checks:

1. Validate the request and current Actor access, target and system options.
2. Evaluate using `req.runtime.rolls.roll(formula, label, { displayChat: false })`.
3. Inspect that evaluated result and calculate the grade in module code.
4. Post once with `req.runtime.chat.card({ result, evaluatedRolls: draw.rolls },
   { rollMode, speaker })` using the validated visibility/speaker context.
5. Apply visibility to the route's HTTP response as well. For `blindroll` when
   `req.getAccessContext().isGM` is false, return only an acknowledgement (for
   example `{ ok: true, hidden: true }`), without the total, grade, candidate faces
   or outcome-bearing flavor. Chat projection does not redact a module's separate
   JSON response. Use Core's caller context, never a client-supplied GM flag.

The sheet should consume the authorized server grade after submission. Do not
pregrade a blind check into a local badge or notification while waiting for the
response; a hidden acknowledgement should produce only a delivery notice.

For a normal `1d100`, the module's grading function receives `draw.total` and the
validated target/difficulty. It returns the outcome label and optional tone for
the same message. No generic `/api/actors/:id/roll` hook is required; that route
continues to post ordinary rolls with their pre-roll label. Do not post there and
then call the module route too. Never automatically retry a post after an
ambiguous transport failure.

For percentile bonus/penalty, evaluate one shared units die and all tens dice once.
The following module-side example assumes the Actor, penalty selection, roll mode
and speaker were already validated. It demonstrates one extra tens die, using
the `1d10-1` digit convention; `grade` is the system's own function.

```ts
import type { RecordedDieAppearance } from '@sheet-delver/sdk';

const draw = await req.runtime.rolls.roll('3d10', 'Skill check', { displayChat: false });
if (draw.rolls?.length !== 1) throw new Error('Recorded dice unavailable');
const recorded = JSON.parse(draw.rolls[0]);
const die = recorded.terms?.[0];
if (recorded.terms?.length !== 1 || die?.class !== 'Die' || die.faces !== 10
    || !Array.isArray(die.results) || die.results.length !== 3
    || die.results.some((r: { result: number }) => !Number.isInteger(r.result)
      || r.result < 1 || r.result > 10)) throw new Error('Unexpected recorded dice');
const digits = die.results.map((r: { result: number }) => r.result - 1);
const [units, ...tens] = digits;
const candidates = tens.map((value: number) => value * 10 + units || 100);
const total = (penalty ? Math.max : Math.min)(...candidates);
const kept = candidates.indexOf(total);
const diceAppearance: RecordedDieAppearance[] = digits.map((_: number, dieIndex: number) => ({
  rollIndex: 0, dieIndex, kind: dieIndex === 0 ? 'percentile-units' : 'percentile-tens', zeroFace: 1,
}));
await req.runtime.chat.card({
  evaluatedRolls: draw.rolls, diceAppearance,
  result: {
    label: 'Skill check', total, outcome: grade(total),
    breakdown: candidates.map((value: number, index: number) => ({
      label: `Candidate ${index + 1}`, value: String(value),
      state: index === kept ? 'kept' : 'dropped',
    })),
  },
}, { rollMode, speaker });
```

With units 0 and tens 00/40, candidates are **100 and 40 before selection**.
Repeating an expression rolls another die; formulas do not provide named sampled
variables. Keep this pairing/selection logic in the system, not the Core parser.

`diceAppearance` contains at most 24 unique references. `rollIndex` addresses one
of at most 10 attached evaluated Rolls. `dieIndex` is the zero-based depth-first
index of each recorded die result within that Roll, including dropped/inactive
results: retained `roll.dice` first, then `terms` in order, recursively visiting
recorded child Rolls. A native d100 result counts once before physical splitting.
Only d10 results support `percentile-tens` / `percentile-units`. `zeroFace: 1`
maps face 1 to digit 0 and face 10 to digit 9; `zeroFace: 10` maps face 10 to 0
and leaves 1–9 unchanged. Hints change physical face labels, never the stored Roll.
Never duplicate a shared units die for every candidate.

Malformed SDK results/appearance references reject before dispatch. Invalid stored
appearance hints fall back to original recorded faces. Existing self/blind/private
visibility, history suppression and linked-stage timing apply unchanged. A manual
result omits `evaluatedRolls` and `diceAppearance`: there is no physical roll to
animate. Persist the grade/breakdown with the original message so later history
needs no current module callback or rule recalculation.

These new contracts need a supporting SDK build and, when required, module-api
`>=1.9.0 <2.0.0` and UI `>=3.10.0 <4.0.0`. Core **0.27.0** supplies these contracts; dependent
modules can pin its published tag and validate their adoption. Older hosts
may ignore the result and show separate native totals, so that fallback is not
equivalent percentile presentation. See the executable
[module-route fixture](../src/tests/unit/sdk/structured-roll-route.test.ts).

## Notifications and Chat Feedback

Use `useSDK()` for application feedback. Text is literal by default; opt-in HTML
is sanitized by the host. Do not implement module-owned toast queues or previews.
There is no separate public `useNotifications()` hook.

With SDK 1.4.0 / `ui-extension-api` 1.2.0, notifications support info, success,
warning and error; options include title, html, duration (milliseconds),
permanent and progress (0-1). Retain the returned ID to update or dismiss:

```tsx
const { addNotification, updateNotification, removeNotification } = useSDK();

async function exportCharacter() {
    const id = addNotification('Preparing export', 'info', { title: 'Export', progress: 0 });
    try {
        await saveExport();
        updateNotification(id, { content: 'Export ready', type: 'success', progress: 1 });
    } catch {
        updateNotification(id, { content: 'Export failed', type: 'error', progress: 1 });
    }
    // For cancellation, use removeNotification(id).
}
```

Notification lifecycle first appeared in UI contract 1.2.0. Modules targeting
the current host declare `"ui-extension-api": ">=3.0.0 <4.0.0"`.
Notification IDs are ephemeral;
updates return false after expiry, dismissal or session cleanup. Do not recreate
a notice after a late update fails. Incomplete progress pauses expiry; completion
resumes it unless permanent is true. Only dismiss your own operation's notice.
Host queue clearing, replacement keys and viewport controls are not module APIs.

Tests can inject `createMockNotifications()` from `@sheet-delver/sdk/testing`
via `createMockSdkContext({ overrides: ... })` using its three public methods.
Inspect `getNotifications()` and call `clear()` to simulate cleanup. The fake
records state only, without rendering, sanitization, queue limits or timers.
The default mock SDK also supports IDs, updates and removal.

Post conversations and rolls through the existing request-bound runtime chat
and roll APIs. The host displays authorized ChatMessage documents in the log
and live previews; a notification is not a persisted chat message. Avoid an
additional success toast for a roll already posted to chat. The host's
useActorSheet helper recognizes persisted chat acknowledgements; non-chat
responses and errors retain feedback.

See [Notifications and Chat](NOTIFICATIONS.md) for timing, sanitization and
lifecycle details, and [ADR-0043](adr/0043-sdk-notification-lifecycle.md) for the
contract decision. Notification calls are client-only, never server runtime APIs.

## Native world settings and data maintenance

[Core ADR-0064](adr/0064-module-world-context-and-data-migrations.md) is released
through Core 0.19.1, with SDK 3.4.0/module-api 1.6.0/UI 3.2.0. See
[the authoring contract](MODULE_MIGRATIONS.md) and its
[compatibility requirements](MODULE_MIGRATIONS.md#compatibility-and-adoption).
Bounded `reads.relations` require module-api 1.6; existing catalogs retain their
1.5 introduction floor. Core 0.18.1 lacks these contracts.

The [four-issue G8 correction amendment](adr/0064-module-world-context-and-data-migrations.md#g8-integration-correction-amendment--october-18-2026)
tracks CG-7 pack defaults, CG-9 access-driven refresh, CG-10 managed SDK errors and
CG-5 shared roll-dialog keyboard behavior. They are absent from 0.19.1 and
included in Core 0.19.7. The selected Core implementation, independent/native
acceptance and responsive UI follow-up are closed; there is no publication hold.
Systems adopting these corrections must declare a supporting Core minimum and
align their CI/release toolchain. Preserve historical migration hooks. Do not work
around these findings with advisory required migrations,
privileged reads, polling, message-based error classification or duplicated UI.
CG-5 is not a migration blocker. The prior native Core evidence does not establish
full module acceptance.

The current Core correction preserves existing archives and public contracts.
Subscribe to the existing `world:contextChanged` signal for caller-dependent
collections even when `keys` is empty: retire loaded values and pending responses
before refetching, retaining search/tab intent. Ownership configuration is never
exposed to module UI. Do not use an unrelated setting as a refresh trigger.
Use `isSdkError`, not `instanceof`, across host/module loaders. Recognition uses
the SDK's non-wire brand, actual Error identity and validated code/error status;
arbitrary objects and internal exceptions remain sanitized failures. No module
repackaging, historical-hook rewrite or SDK/API contract bump is needed for these
implementation corrections. Adoption still waits for the supporting Core release;
select its actual application minimum in the later module-owned task.

`useModuleSettings` does not expose native world settings, and
adapter initialization cannot write documents. A registered default is not proof
of an unreadable world's value. The world context updates to a new
immutable revision when a GM changes a declared Foundry setting.

Declare `info.json.worldSettings` with exact native keys, schemas, versioned default
provenance and exposure. Preparation consumes `context.world`; request handlers
use `runtime.world`; UI uses authorized prepared data or `useWorldSetting` from
`@sheet-delver/sdk/react`. Refresh dependencies through `onWorldContextChanged`
before prepared rebuilds, and fence setting-dependent actions with their context
revision. Keep unavailable results distinct from stored and registered defaults.

Preserve the native system ID's case. For example, a package named `coc7` can
declare `foundry.systems: [{ "id": "CoC7" }]` and the setting key
`CoC7.developmentEnabled`. `runtime.world.snapshot().identity.systemId` remains
`CoC7`; do not derive setting keys from the package slug or lowercase the native
ID. Case-insensitive integration selection is separate from exact setting access.

For time-dependent server actions (SDK 3.9 / module-api 1.8), read
`runtime.world?.clock.snapshot()`. Proceed only with a `status: 'ready'` result,
and use its recorded `seconds` according to the system's rules. Retain its opaque
`revision` and call `clock.assertRevision(revision)` after awaited preparation,
before the action's write. A conflict requires fresh review, not automatic replay.
The fence cannot make multiple native writes atomic. Return an unavailable/manual
outcome when time has not been observed; do not substitute zero or `Date.now()`.
Clock changes do not trigger general Actor preparation. Reuse authorized Combat
reads for encounter context, and existing document signals for encounter changes.
Neither capability runs native timer hooks or proves automatic expiry parity.
The SDK mock accepts `worldTime` to seed recorded seconds; omission is unknown.

Implement `getSystemDataForUser` using its supplied caller-bound runtime. Non-full-GM
`/api/system/data` returns 403 without it. Apply effective pack capabilities to
all collections, indexes and resource routes; do not publish privileged warmed
caches or infer access from pack hydration. Preserve canonical UUIDs and use
authorized `referenceLabels` only for display.

For migrations, authors maintain a separate root `migration.json` catalog,
version directories with `definition.json`, and pure check/plan/verify hooks such
as `actor-migrations.ts`. Keys denote native game-system versions, not SheetDelver
module or Foundry platform versions. Definitions constrain affected targets/paths
and dependencies; hooks handle edge cases and return operations for Core execution.
The packager compiles referenced logic and validates all entries. Do not put the
migration catalog or logic paths in `info.json` or duplicate it in release metadata.
Already-packaged managed hooks are copied, not recompiled for same-version repair.
Core binds reference membership/content as well as target source to the approval;
declare every dependency rather than relying on undeclared caches. Declared read
packs are content-fenced by Core as soon as accepted ingress arrives, including
before adapter initialization; listing them in ordinary `compendiumPacks` is not
required for this migration fence. A retired snapshot cannot authorize obsolete
writes, and changed dependencies require fresh admin review. Dependency hooks
must settle after errors/timeouts: the host cannot cancel their JavaScript and will
hold subsequent preparation until settlement or a Core restart.

Core's corrective workflow persists maintenance and stops normal workers first,
then reviews the complete authoritative plan and backup-warning acknowledgement.
An online preview is advisory, not write approval. Core handles
transport, progress, restart recovery and activation. Every bootstrap/reconciliation
checks required postconditions against fresh source; an externally restored world
can require admin repair even when the local journal says completed. Modules get
no privileged write runtime, sheet repair fallback or native user lockout control.
SheetDelver supplies no world backup/restore or migration undo in this scope.

Keep historical steps needed for supported skipped-version upgrades and test
restored/mixed/custom data. First install, source switch and later world activation
also require checks. Ordinary startup cannot authorize new repairs. The settings/
reference refresh contract is required for same-world recovery, which does
not rerun adapter initialization. Each system owns its adoption and verification;
the historical G8 Core publication hold is closed.

Core's configured Foundry service account must be full **Gamemaster** in each world.
ADR-0064 G0a requires connection/reconnect/demotion checks before module readiness;
that enforcement shipped in 0.19.0. Modules must not handle this with
privileged fallbacks or apply the service-account rule to human Assistant users.
See [operator configuration](CONFIGURATION.md#service-account-role-and-recovery).

## Discover installed native packages and optional art

Use `runtime.packages?.snapshot()` for native system/module ID, version, enabled
state and declared capabilities. An unavailable snapshot or null enabled state
is unknown, not absent/disabled. This describes the observed world envelope, not
every package on a server. In browser code, `useFoundryPackages()` from SDK/react
handles caller/world/connection retirement; subscribe to `world:packagesChanged`
when maintaining an artwork consumer. Package presence never grants content access
or promises native browser-hook compatibility.

After reading an authorized source, call
`await runtime.artwork?.resolve('Compendium.package.pack.Actor.id', 'image')`.
Only a resolved result can replace a view image. Preserve custom/source artwork,
retain an original-image fallback, and display supplied credit. Do not persist the
replacement onto the Actor or Token. Handle none/unavailable/older-host absence
without blocking ordinary sheet workflows. No package-specific fetch/cache or
private Core import is needed.

These are SDK3.5.0/module-api1.7.0 and UI3.3.0 additions. Required use declares the
new minimum; optional structural feature detection may retain an older minimum.
`createMockRuntime` accepts `packages` and canonical-UUID-keyed `artwork` fixtures.
See [ADR-0067](adr/0067-foundry-package-context-and-artwork.md).

### Let Core surfaces use module-owned display artwork

Implement the optional `SystemAdapter.resolveDisplayArtwork(context, runtime)`
method to opt in. There is no system-name switch, mandatory package list or
separate manifest flag. A missing hook or `null` result preserves the existing
image. `capabilities.supports('display-artwork')` describes host support, not
whether a particular module implements a hook or whether artwork is installed.
This is part of the additive SDK3.5.0/module-api1.7.0 contract.

**This hook and the compendium-art resolver have different jobs.** The hook
contains your system's policy: which images are defaults, whether a token override
must win, which source identity is trustworthy, and which artwork source to use.
`runtime.artwork.resolve` is one optional implementation mechanism for Foundry's
compendium-art mappings. A module can instead return its own packaged asset via
`buildModuleAssetUrl`, or use another supported public read contract. Do not assume
that every system provides compendium mappings or that matching names establish
identity. Do not import Core internals or open native sockets to implement a hook.

#### Inputs, result and ownership

| Input | Contract |
| --- | --- |
| `context.actor` | Immutable, current source Actor already readable by this caller; not a host-prepared Actor or a synthetic Token Actor |
| `context.purpose` | `combat-portrait`, `combat-token`, or `actor-card` |
| `context.currentImage` | The current native image path (possibly null), before Core expands it to a URL |
| `context.compendiumSourceUuid` | Optional exact Actor UUID verified from an encounter-owned copy; independent of native `_stats`, and not a pack-access grant |
| `context.imageSource` | `actor`, `token`, or `combatant`; use this to preserve explicit overrides |
| `context.token` | Optional minimal `{id, actorLink, img}` display metadata; no Scene data or ActorDelta payload |
| `runtime` | Caller-bound `world`, `packages`, `artwork`, `access`, `compendium`, read-only `documents`, and `signal` |
| Result | `{src, credit?}` or `null`; return only an optional display replacement |

Use **the runtime argument**, never the privileged runtime retained from
`initialize()`. The supplied object has no document writers, rolls, chat or
DataStore. It is a narrowed contract, not a sandbox for trusted module JavaScript.
The hook must be read-only, side-effect-free and cooperative with `signal`.
Preparation remains synchronous/deterministic and independent of this hook.

Core checks the caller, Actor, combat visibility, world revision, source image and
Token display inputs again after the asynchronous result. Merely seeing a combat
row does not grant access to its underlying Actor. If that Actor is not readable,
Core keeps the existing combat image and does not invoke the hook. Hidden and
unstarted combat redaction still applies; manager requests require GM/Assistant.

Core permits returned HTTP(S) URLs under the configured Foundry origin/route
prefix or `/api/modules/<active-module>/assets/...`. It rejects credentials,
queries, fragments, traversal, script/data URLs and other origins. Return plain
credit text, not HTML. Core thumbnails expose that credit as the image title;
a module requiring fuller attribution must also provide an appropriate visible
credit surface and comply with its asset license.

#### Example: opt in to exact compendium mappings

The following is an example policy; replace the Actor type and placeholder path
with defaults verified for your system. Its `_stats` lookup deliberately declines
unknown origins; it does not search for a same-name document. Core encounter
copies can have no native `_stats.compendiumSource`: use the supplied
`compendiumSourceUuid` before native origin fields. Core verifies the copy marker,
encounter registration and folder; modules must not parse private Core flags.
This works for existing copies without writing or repairing their sources.

```ts
import {
    BaseSystemAdapter,
    type DisplayArtworkContext,
    type DisplayArtworkRuntime,
    type DisplayArtworkResult,
} from '@sheet-delver/sdk';

export class ExampleAdapter extends BaseSystemAdapter {
    systemId = 'example';

    async resolveDisplayArtwork(
        context: Readonly<DisplayArtworkContext>,
        runtime: DisplayArtworkRuntime,
    ): Promise<DisplayArtworkResult | null> {
        if (runtime.signal.aborted || context.actor.type !== 'npc') return null;
        if (context.currentImage !== 'systems/example/default-monster.webp') return null;

        const stats = context.actor._stats;
        const origin = context.compendiumSourceUuid ?? (stats && typeof stats === 'object'
            ? (stats as Record<string, unknown>).compendiumSource : undefined);
        if (typeof origin !== 'string' || !runtime.artwork) return null;

        const kind = context.purpose === 'combat-token'
            && context.imageSource !== 'actor' ? 'token' : 'image';
        const result = await runtime.artwork.resolve(origin, kind);
        if (runtime.signal.aborted || result.status !== 'resolved') return null;
        return { src: result.src, credit: result.credit };
    }
}
```

For module-owned artwork, the selected branch may instead return
`{src: buildModuleAssetUrl('example', 'portraits/monster.webp')}`. Selection and
licensing remain the module's responsibility; no compendium-art package is needed
for that alternative. Preserve custom Actor, Token and Combatant images unless
an explicitly documented module policy says otherwise. Never persist the result
onto `img` or `prototypeToken`.

#### Actual host coverage and lifecycle

| Surface | Current integration |
| --- | --- |
| Combat manager participant roster | Calls the hook with `combat-portrait`; existing Actor-first image preference remains |
| Combat HUD current/next/owned/expanded portraits | Calls with `combat-token`; existing combatant→Token→Actor precedence remains |
| Dashboard cards | Existing `getActorCardData` remains unchanged; dashboard mounting has not adopted this hook |
| Module-owned sheets, bestiary, other cards | Module chooses its integration; no automatic rewriting of module UI |

The authenticated `/api/display-artwork` read also supports `actor-card` with an
exact Actor ID for future/explicit consumers. This does not mean every Core card
already calls it. Combat targets use exact encounter and combatant IDs, not a
browser-supplied Actor or image. Core reconstructs authorized inputs server-side.

Original images render immediately. The optional request runs separately from
combat projection, bootstrap and rules preparation; its 3-second deadline or a
throw leaves the original image visible. The host abort signal cannot preempt a
CPU-bound JavaScript loop: avoid blocking work. Requests retire on user/role/world,
source, connection and relevant package/context changes; ordinary React renders
do not refetch. A replacement image load failure falls back once to the original,
then to the existing icon if both fail, with no retry loop or blocked combat UI.
Do not keep caller-specific artwork results in an adapter-wide cache.

An optional module hook can retain an older compatibility floor with structural
types and a functioning original-image path; older hosts simply do not call it.
New code importing these types requires SDK3.5.0 for compilation. Declare
module-api `>=1.7.0 <2.0.0` if the feature is mandatory. Do not raise the roll API
or change application versions solely to adopt an optional presentation hook.

#### Verification required for adoption

Cover omitted/declined hooks, alternate asset mechanisms, exact origins,
installed/absent/disabled art providers, public Compendium-copy creation and existing
copies after restart, custom Actor/Token/Combatant images,
missing documents, inaccessible packs and hidden combatants. Exercise changed
permissions/source/world while a request is pending; prove the old result never
appears. Verify timeout, malformed URL, broken replacement and broken original,
reconnect and package-preference refresh without a loading gate or repeat loop.
Compare the selected artwork against native references independently of your
hook; passing a fixture generated by the same policy is insufficient.

Use `src/tests/unit/world/display-artwork.test.ts` for Core contract/access cases,
`src/tests/acceptance/display-artwork.browser.mjs` for the mounted Core consumer,
and installed development/production checks for the actual packaged module.
Shadowdark's `community-artwork.test.ts` and `installed-consumers.core.ts
--artwork-only` demonstrate module-owned policy and real host integration.
All browser tooling remains development-only. See
[ADR-0067](adr/0067-foundry-package-context-and-artwork.md) for reference identities
and qualified limits.

### Optional compendium reference viewers

[ADR-0068](adr/0068-optional-compendium-reference-views.md) defines an optional,
informational view of an **original compendium Actor or Item**. Core's combat
manager is the first consumer. No provider, declined source, unknown origin,
missing document or denied access means **no View reference link**. Item support
is exported for future consumers; no Item links are added to other Core surfaces.

Register both the server projection and the lazy UI content. Example:

```ts
// SystemAdapter: Core supplies a frozen, caller-readable original source.
async prepareReferenceView(context: CompendiumReferenceContext,
    runtime: CompendiumReferenceRuntime): Promise<CompendiumReferenceModel | null> {
    if (context.documentType !== 'Actor' || context.document.type !== 'npc') return null;
    if (runtime.signal.aborted) return null;
    return { title: String(context.document.name), model: buildReferenceCard(context.document) };
}

// UIModuleManifest (module/ui.tsx)
referenceViews: {
    Actor: { load: () => import('../src/ui/NpcReference') },
    Item: { load: () => import('../src/ui/ItemReference') },
}
// Viewer default export receives { reference: { uuid, documentType }, model }.
// Export these types from @sheet-delver/sdk; the model is module-owned JSON.
```

A `CompendiumReferenceViewer` has `load` and optional `dialog` classes using the
existing `SystemComponentStyles['rollDialog']` shape. Return **content only**, not
another modal. Core supplies SurfaceHost, module CSS scope/SDK context, the shared
frame, close button, focus containment, Escape, scrolling and focus restoration.
A failed UI load/render has an accessible fallback inside that frame. The module
must sanitize rich text and render inline rolls and document-action controls as
informational text. No cast, roll, use, edit, import, spawn or other mutation belongs
in this view. Do not mount a sheet/action controller with its buttons merely hidden.

`CompendiumReferenceContext` includes canonical `uuid`, `documentType` and the
original `document`. It never contains the encounter copy or live participant
state. Core resolves verified encounter-copy provenance and native imported
origins; modules must not inspect private encounter flags or match names.
`CompendiumReferenceRuntime` provides only caller-bound read services: world,
packages, artwork, access, compendium, read-only documents and an AbortSignal.
Do not maintain caller-specific global caches. Return null for unsupported sources.

The server bounds source reads plus module preparation to three seconds, freezes
inputs, checks source identity/type/access and rereads the source before returning.
The model must serialize to JSON within 512 KiB; title is nonempty and at most256
characters. CPU-bound module code cannot be preempted by an AbortSignal. Keep work
bounded. Availability omits the model; opening always performs a fresh authorized
read. Neither path holds bootstrap or combat readiness. The browser retires open
content on caller/world/selection/provider/connection and relevant document,
package or setting invalidation; pending old responses cannot reopen it.

Capability `compendium-reference-views` reports host support, not source availability.
Types shipped with Core 0.20.0 / SDK3.5.0 / module-api1.7.0 / UI3.3.0 alongside
ADR-0067. Required adoption declares Core>=0.20.0, module-api>=1.7.0 and
ui-extension-api>=3.3.0 within supported major ranges. Optional adoption may keep
an older verified floor with structural types and usable existing surfaces; older
hosts ignore both hooks. The hooks and native art-package installation remain
optional at runtime. A particular module's current requirements live in its own
manifest, not this guide.

This uses trusted module UI, just like sheets/tools. SurfaceHost is an error and
styling boundary, **not a JavaScript sandbox**. No arbitrary Foundry-package code
is loaded. Server permission checks remain authoritative.

Verify exact Actor and Item sources, actual public encounter copies and copies
after restart, changed instance HP vs original reference data, omitted providers,
missing/denied sources, late reads, revocation/restoration, world/user/selection
changes, disconnect, load failure, mobile bounds and keyboard focus. Check zero
viewer writes. Core tests: `src/tests/unit/world/compendium-reference.test.ts` and
`src/tests/acceptance/compendium-reference.browser.mjs`. Shadowdark's maintained
`reference-view.test.ts` and `installed-consumers.core.ts --artwork-only
--reference-views` exercise module and managed-host adoption without native writes.


### Publication and contract authority

Package, artwork and reference-view contracts shipped in Core 0.20.0. Their
introduction versions remain useful compatibility floors, while the provided
versions are listed at the top of this guide. Application releases, SDK versions
and each named API contract have separate authorities. Do not duplicate module
release plans here or raise requirements merely to reflect a newer host.

### Event subscriptions across module-page navigation

Core 0.22.3 (ADR-0076) keeps `SDK.events` stable across module surface navigation within
one authenticated workspace (GM or player). A cache scoped to that event identity
can retain invalidation listeners while its page is closed. Component-owned
subscriptions should still return the disposer from their effect; longer-lived
module caches must keep their own cleanup and invalidation policy. User, role,
world or authenticated-session changes retire the host owner and supply a distinct
event identity. Cache keys must still include caller/world scope, and delayed
responses from an older scope must be discarded.

The public facade remains `events.on(...)`; modules cannot attach, detach or
dispose its socket. Event audiences and server authorization do not change.
This corrects Core behavior without a new SDK/API signature or module version
floor; on older hosts, consumers must safely tolerate per-surface event identities.

### Native system version policy

Native Foundry version checks use the [numeric native-version policy](MODULE_MANIFEST.md#native-version-comparison),
not SheetDelver's release SemVer validator. Settings/defaults, prerequisites and
migrations accept variable numeric components, retain exact observed metadata and
leave unsupported labels unavailable. Application/SDK version contracts are unchanged.

Use minimum-only native `systemVersion` and `dataReadVersion` declarations for
current admission. Keep exact versions in verification records, not as expiry
dates for world settings or defaults. Validate actual source shapes and operation
prerequisites. Preserve published migration steps; give changed steps new IDs.
Core still enforces existing package ranges. This policy does not relax SDK/Core
API compatibility ranges or Foundry-generation requirements. See
[ADR-0077](adr/0077-native-system-admission-and-recovery.md).

### Installation is separate from activation

Core can install a migration-bearing package while another system is running.
Package governance and immutable migration-step history are still checked; native
world checks run on relevant activation. Do not depend on installation importing
or initializing your adapter. WorldBootstrapper retains initialization ownership.
[Module lifecycle](MODULE_LIFECYCLE.md) describes source recovery and scoped
restarts. This host behavior adds no SDK exports or required compatibility floor.

### Optional content providers

For SDK 3.9.0 / module-api 1.8.0 explicit systems, associate each optional content
pack with its declared native provider and choose `availability: "supplemental"`.
Use `essential` only when the integration cannot prepare correctly without those
rows. Keep base behavior usable when a supplemental query returns no rows. See
[manifest content availability](MODULE_MANIFEST.md#declared-content-availability).
Do not use persisted rows, a fully qualified UUID or browser-side fetch to bypass
an exclusion. Package presence is not a promise that native scripts are running.

To offer world-specific content choices, declare supported categories under
`compendiumPacks.categories` ([schema and limits](MODULE_MANIFEST.md#supported-content-categories)).
Keep each candidate supplemental and provide structural checks for your consumers.
Admin selections affect hydration and the existing `runtime.compendium.findAll`,
`findOne` and bare-ID query scope; long-lived runtime handles observe new choices.
Use these readers instead of copying category defaults into private pack lists.
Request runtimes still filter by current native pack permission. Fully qualified
UUIDs keep their original identity and cannot bypass an exclusion.
Core derives missing `uuid` and `pack` fields from the cached pack context before
query matching. A UUID returned by `findAll` can therefore be used with `getById`
or `findOne({ uuid })` without requiring those derived fields in native stored
documents. Cached source rows are not modified.

Handle empty/failed optional content and use `onWorldContextChanged` to rebuild any
module-owned prepared context after recovery. Do not keep stale rows as a fallback.
Core owns preference persistence and recovery; modules must not write the preference
file or start a second refresh service. Modules without categories need no changes.

### Shared rich-text editing

Require `ui-extension-api: >=3.7.0 <4.0.0` when using direct editing or awaited saves.
`useSDKComponents().RichTextEditor` and exported `RichTextEditorProps` now share one
checked contract. Set `initialEditing` when an existing Edit action opens your modal;
leave it unset for preview-first behavior. Return the persistence Promise from
`onSave` and let failures reject. Core disables editing while pending and retains
the draft for retry on failure. Do not catch-and-discard that rejection in a wrapper.
`onCancel` can close your surrounding modal. Remount with a document key when changing
the target. Unmodified HTML, including Secret wrappers, is passed through unchanged.

The legacy advertised `onChange` prop is a save-callback alias when `onSave` is absent;
it is not a keystroke persistence hook. `placeholder`, `className`, `minHeight`,
`editButtonText` and `theme: RichTextTheme` are supported. External content changes
never silently overwrite a dirty draft; cancellation loads the latest supplied value.

### Canonical effect identifiers

Use `documents.effects.create(parent, { _id: canonicalId, ...effect }, { keepId: true })`
only when the system defines a stable16-character alphanumeric ID and the parent has
complete current effect data. This is SDK3.9/module-api1.8 opt-in. Handle an existing
ID as conflict and refresh; choose an explicit update separately when your system's
rules require one. Default creation continues to let Foundry allocate an ID. Return
the mutation Promise and never retry automatically after uncertain acknowledgement.
The mock host keeps sibling-ID collisions and separate parent namespaces; it does
not simulate native ownership or replace the native acceptance requirement.
