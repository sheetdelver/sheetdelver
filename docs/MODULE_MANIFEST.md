# Module Manifest Reference

For current provided SDK/API versions and how to choose module requirements, see
[the contract baseline](MODULE_AUTHORING.md#contract-baseline-and-compatibility).
The canonical versions live in [contractVersions.ts](../src/shared/sdk/contractVersions.ts);
feature introduction versions below are historical minima, not the host's current versions.

This document is the authoritative contract for building a SheetDelver system
module. A module provides system-specific actor projection, React UI surfaces,
optional server-side API routes, static assets, and optional module-owned data.

This reference lives under `docs/` because it is authoring documentation, not a
runtime source file. Module source should live under the data directory paths
described below.

The [shared component contract reconciliation](MODULE_AUTHORING.md#shared-component-contracts)
shipped in Core 0.25.0 (ADR-0082) changes no manifest schema, asset scope or runtime requirement
for existing supported calls. Do not raise module floors solely to match the host's
new provided SDK version. Optional `Dialog`, `ConfiguredRollDialog` and instance tokens are introduced in
SDK 3.10 / UI API 3.8; require that capability only when adopting it
without an older-host fallback. New type imports still require the supporting SDK
in the authoring/CI toolchain; a guarded runtime fallback does not change that.
Use Core `v0.25.0` or a tested later release for that toolchain. Packaged CSS retains its module scope because
the native dialog remains in the owning DOM tree. No new CSS entry or manifest
field is needed. See the [configured input contract](MODULE_AUTHORING.md#configured-roll-inputs-sdk-310--ui-api-38); systems retain rule execution and server validation.

---

## Native system prerequisites

SDK **3.9.0 / module-api 1.8.0** adds explicit system declarations:

```json
{
  "id": "my-integration",
  "kind": "system",
  "foundry": {
    "systems": [{ "id": "native-system", "minimumVersion": "4.1.2" }],
    "modules": {
      "required": [{ "id": "rules-provider", "purpose": "Required rules content" }],
      "optional": [{ "id": "art-provider", "purpose": "Additional portraits", "referenceURL": "https://example.org/art" }]
    }
  },
  "compatibility": {
    "coreVersion": ">=0.24.0",
    "apiContracts": { "module-api": ">=1.8.0 <2.0.0" }
  }
}
```

This fragment complements the required title and entry points. New scaffolds use
`kind: "system"`; review the native ID rather than assuming it equals your package
ID. `foundry.systems` is a nonempty list of alternatives. Only the active matching
system is checked. Explicit declarations replace `id`/`aliases` for native matching;
legacy manifests without these fields keep ID/alias matching. Native system matching
is case-insensitive for integration selection. Native IDs in world/package
snapshots, preparation context and setting keys retain their original case.
Native module IDs preserve their exact package identity.

Each list is bounded to 64 entries and rejects duplicates; a native module cannot
be both required and optional. Entries accept `id`, optional `minimumVersion`,
`purpose` (up to 512 characters) and `referenceURL` (HTTP/S without credentials).
The minimum is a string of numeric components, such as `1`, `2.3`, `4.1.2`, or
`1.2.3.4.5`; an optional `v`/`V` prefix is accepted. There is no upper version cap.
Unknown/custom versions cannot satisfy an explicit minimum;
without a minimum, a known enabled package does not need version ordering.
Reference URLs are operator guidance, never automatic fetch/install instructions.

### Native version comparison

Foundry's [system manifest guide](https://foundryvtt.com/article/system-development/)
allows numeric or string versions; it does not require three-part SemVer.
Core compares the numeric subset using period-separated parts, consistent with
Foundry's [comparison API](https://foundryvtt.com/api/functions/foundry.utils.isNewerVersion.html).
Extra parts are significant: `1.2.0` is newer than `1.2`, not equal. A `v`/`V`
prefix is a Core comparison convenience; observed metadata is never rewritten.

Native prerequisites, world-setting/default ranges and migration milestones/ranges
share this comparison. Versions are bounded to 128 characters and 32 nonnegative,
safe-integer components. Ranges use whitespace-separated `=`, `>`, `>=`, `<` or
`<=` comparisons (a bare version means equality), at most 32 comparisons and 1024
characters. For example, `>=9.2 <9.3` includes `9.2` and `9.2.1`.
Wildcards, OR, caret/tilde ranges and opaque/prerelease labels are unsupported;
unknown observed versions do not satisfy a declared minimum or range. This is a
bounded compatibility policy, not an implementation of every ordering Foundry
permits for arbitrary strings. SheetDelver application and SDK/API compatibility
continue to use their separate three-part release contracts.

Installing or enabling an integration in Setup or an unrelated world is allowed.
Runtime use requires a matching native system and available required packages.
Missing, disabled, below-minimum and unknown prerequisites have distinct Admin
messages. Core's generic support remains available when prerequisites prevent the
custom integration from running; existing approved maintenance is never waived.
Optional absence does not block base support. Package changes are observed through
the existing world connection/recovery lifecycle, not another poller. No additional
packs are ingested merely because a provider is declared.

One enabled integration may own a native system. Enable preflight reports overlap;
ambiguous persisted state uses Core fallback rather than choosing the first entry.
Native prerequisites do not auto-enable integrations or install native packages.
Activation uses live Foundry data; imported offline world/user metadata is not a
prerequisite. Core seeds user identity and document Stores, hydrates declared
content and invokes the adapter through the existing bootstrap owner. Authoring
must not add a parallel importer or native transport to perform that work.
New declarations require an explicit module-api lower bound of **1.8.0** or later
so older hosts reject the package instead of ignoring its prerequisites. Other
optional SDK features do not require this floor on unchanged legacy manifests.

Nonempty `dependencies` is a deprecated legacy SheetDelver-package relationship;
it is rejected for `kind: "system"`. Do not place native package IDs in that array.
`conflicts` still names incompatible SheetDelver packages. Plugin kind/execution is
not supported. Existing URLs, CLI names, package IDs and storage paths are unchanged.


## Declared content availability

Keep `compendiumPacks.packs` as the single explicit hydration list. Native package
requirements do not load their packs automatically. New system manifests can link
a pack to a declared provider and choose its availability policy:

```json
{
  "id": "shadowdark-community-content.items",
  "type": "Item",
  "hydrate": true,
  "provider": { "kind": "module", "id": "shadowdark-community-content" },
  "availability": "supplemental",
  "purpose": "Additional treasure choices"
}
```

The provider must appear in `foundry.systems` or `foundry.modules`, and the pack's
namespace must match that provider. `essential` stops preparation if its provider,
pack, document type or fresh read is unavailable. `supplemental` excludes the pack
and allows base preparation to continue. A required provider may have supplemental
packs; an optional provider can contain a pack essential to a particular integration.
Choose deliberately: an essential pack is not made optional by its provider label.

Omitting the new fields preserves the legacy policy: absent packs are skipped;
failed reads of present packs stop preparation. New policy fields require the
explicit system contract (module-api 1.8.0). Declarations are bounded and validated;
duplicate packs, undeclared providers and unsafe field paths fail validation.

Excluded content cannot appear in cached queries, discovery, qualified UUID reads
or live UUID fallback. Restoration requires a successful fresh read; persisted rows
are never proof of availability. Foundry permissions still control each caller's
access. Admin shows provider/content diagnostics and can recheck the selected
world through normal recovery, without a process restart or new migration approval.
Package installation/enablement remains a Foundry operation. This does not grant
entitlements, execute provider scripts, ingest undeclared content, or offer arbitrary
Admin pack substitution.

### Supported content categories

SDK 3.9.0 / module-api 1.8.0 adds optional `compendiumPacks.categories`. A category
names finite candidate packs from the same `packs` declaration, with a label,
document type, defaults and a structural schema. Every candidate must be fully
hydrated, provider-linked and `supplemental`; a pack can belong to only one category.
Essential and legacy packs cannot be substituted or disabled through these choices.
Providers still need their explicit `foundry` declaration. For example, after
declaring both supported Item packs, a category could be:

```json
{
  "id": "gear",
  "label": "Equipment",
  "type": "Item",
  "mode": "alternative",
  "packs": ["your-system.gear", "your-content.gear"],
  "defaults": ["your-system.gear"],
  "schema": {
    "documentTypes": ["equipment", "weapon"],
    "requiredFields": [
      { "path": "name", "type": "string" },
      { "path": "system", "type": "object" }
    ]
  }
}
```

Use native subtype names and field shapes appropriate to your system; this example
does not establish compatibility with an arbitrary pack. `additional` unions choices
with defaults; `alternative` replaces category defaults and allows an empty choice.
An absent override uses defaults. Candidates not selected are excluded until selected
and freshly hydrated. Each fresh document must satisfy all required paths/types and
the optional `documentTypes` list before any rows are published. One bad row excludes
the whole supplemental pack; an empty pack is valid. This checks structure, not
native hooks or equivalent game rules. Canonical UUIDs are never rewritten.

Limits: 32 categories; 128 unique candidates per category; 1–32 required fields;
optional 1–64 native subtypes. Field types are `string`, finite `number`, `boolean`,
non-null `object` or `array`. Prototype paths and unknown category/schema properties
are rejected. Labels are plain text, up to 80 characters. Pack declaration limits
still apply. No categories means existing pack behavior is unchanged.

Admin choices are separate Core preferences scoped to instance/world/integration.
Removed saved candidates exclude the affected optional category and prompt review;
they never waive essential inputs or silently select an unrelated replacement.
Only current, supported categories are submitted when an Admin saves reviewed choices.


## Operating Modes

The UI manifest can export optional `theme` and `componentStyles` with SDK
1.5.0 / `ui-extension-api` 1.3.0. These are client presentation objects, including
style callbacks; they are not serialized manifest JSON or server configuration.
Core scopes shared chat, previews and dice trays to the selected module. Current
hosts provide a 3.x UI contract; declare a compatible range whose lower bound
covers the module's required capabilities. Earlier 2.x dashboard action ranges
describe historical hosts and are incompatible with the current 3.x contract. See
[Shared UI Themes](MODULE_AUTHORING.md#shared-ui-themes) and
[ADR-0044](adr/0044-client-owned-module-presentation.md).

Modules run in one of two source categories.

**Mode A - Local dev source**

- Directory: `<DATA_DIR>/local/modules/<moduleId>/`
- Manifest entries usually point to TypeScript / TSX source, for example
  `module/logic`, `module/ui`, and optional `module/server`.
- Server logic and server routes are imported by the host runtime during
  development.
- UI source is bundled through the generated `.managed/module-ui-registry.ts`
  before `next dev` / `next build`.
- Lifecycle install, upgrade, and uninstall operations do not modify this tree.

**Mode B - Managed artifact**

- Directory: `<DATA_DIR>/modules/<moduleId>/`
- Manifest entries point to compiled JavaScript / ESM artifacts, usually
  `dist/logic.js`, `dist/ui.js`, and optional `dist/server.js`.
- The lifecycle chain owns this tree: install, validate, enable, disable,
  upgrade, and uninstall.
- Managed UI artifacts are not bundled into the Next build. The browser loads
  them at runtime through `GET /api/modules/:id/ui`, which rewrites bare SDK and
  React imports to host-provided globals.

Both modes use the same `info.json` schema. Local development is checked by
`module:check`; packaging also runs `module:check` before producing an artifact.
Installed artifacts may be older than the current SDK. The registry performs a
lightweight managed-artifact health check: fatal load problems become blocking
errors, while survivable SDK drift becomes an admin-visible warning.

## Release Artifacts

`npm run module:package <moduleId>` reads only the local development tree and
writes release output under `<DATA_DIR>/dist/modules`. It never writes to
`<DATA_DIR>/local/modules` or installs the resulting package.

For a module named `my-system` at version `1.2.0`, packaging emits:

```text
my-system-1.2.0.tgz
my-system-1.2.0.manifest.json
my-system-1.2.0.sha256
```

The JSON file uses schema `sheet-delver-release.v1`. Compatibility,
permissions, system kind/native prerequisites, dependencies, and conflicts are generated from `info.json`; the
release manifest intentionally contains no self-asserted trust tier. Its
`artifact.url` is the sibling archive filename and its `artifact.integrity`
contains the SHA-256 digest:

```json
{
  "schemaVersion": "sheet-delver-release.v1",
  "publishedAt": 1788739200000,
  "module": {
    "id": "my-system",
    "title": "My System Name",
    "version": "1.2.0",
    "compatibility": {
      "apiContracts": {
        "module-api": ">=1.1.0 <2.0.0"
      }
    }
  },
  "artifact": {
    "url": "my-system-1.2.0.tgz",
    "size": 24576,
    "integrity": "sha256:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
  }
}
```

The reusable release workflow publishes the manifest under the fixed asset name
`sheet-delver-manifest.json`. A catalog can therefore use this stable URL:

```text
https://github.com/<owner>/<repository>/releases/latest/download/sheet-delver-manifest.json
```

GitHub redirects that URL to the selected version-specific release. The sibling
archive reference is resolved against the final URL, keeping each selected
artifact immutable.

The reusable release workflow also publishes `sheet-delver-releases.json` next
to the stable manifest. It uses schema `sheet-delver-release-history.v1` and
points each version to its immutable release manifest:

```json
{
  "schemaVersion": "sheet-delver-release-history.v1",
  "moduleId": "my-system",
  "generatedAt": 1788739200000,
  "releases": [
    {
      "version": "1.2.0",
      "manifest": "https://github.com/example/my-system/releases/download/v1.2.0/sheet-delver-manifest.json",
      "compatibility": {
        "coreVersion": ">=0.9.0 <1.0.0",
        "apiContracts": {
          "module-api": ">=1.1.0 <2.0.0"
        }
      }
    }
  ]
}
```

Compatibility is copied from each version's release manifest so SheetDelver
can omit unsupported versions before offering installation. History contains at
most 100 unique versions and public HTTPS manifest URLs. Module authors should
not edit it manually.

`module:init` generates a tag-triggered caller for this workflow alongside the
module's validation workflow. Both pin the same explicit SheetDelver core ref;
the module tag without its leading `v` must match `info.json` `version`.

See [MODULE_CATALOG.md](MODULE_CATALOG.md) for the static discovery schema.
Catalogs point to this stable manifest URL but do not duplicate release facts or
assign trust.

Operators can validate and install a packaged archive without copying it into a
runtime directory manually:

```bash
npm run module:archive -- dry-run-install /path/to/my-system-1.2.0.tgz
npm run module:archive -- install /path/to/my-system-1.2.0.tgz --approve-trust-override
```

The transaction validates archive structure, `info.json`, packaged entry
points, compatibility, trust, permissions, dependencies, and conflicts before
atomically promoting the package to `<DATA_DIR>/modules/<moduleId>`. It never
writes to `<DATA_DIR>/local/modules`; a same-ID development source remains
physically separate and keeps its current source selection.

---

## Public SDK Entry Points

Use the public SDK entry points only:

```ts
import {
    BaseSystemAdapter,
    type ActorSheetData,
    type FoundryActor,
    type ModuleInfo,
    type UIModuleManifest,
    getErrorMessage,
    resolveImage,
    processHtmlContent,
    simulateRoll,
} from '@sheet-delver/sdk';

import {
    useSDK,
    useSDKComponents,
    useActorSheet,
    useDocument,
    useDocumentMutation,
    useModuleSettings,
} from '@sheet-delver/sdk/react';

import {
    json,
    error,
    type ModuleRuntime,
    type ModuleRouteTable,
    type ModuleServerRequest,
    type ModuleServerParams,
} from '@sheet-delver/sdk/server';
```

The shared barrel, `@sheet-delver/sdk`, contains environment-agnostic types,
adapter contracts, logger helpers, and pure utilities. Client hooks live under
`@sheet-delver/sdk/react`. Server runtime and route helpers live under
`@sheet-delver/sdk/server`.

Modules must not import internal platform aliases such as `@shared/`, `@client/`,
`@server/`, `@core/`, `@modules/`, or `@/`.

Modules must also avoid direct `console.*` calls. Use `runtime.logger` in adapter
and server-runtime code, `useSDK().logger` in React UI, or `logger` /
`createModuleLogger()` from `@sheet-delver/sdk` in shared helper files.

---

## Directory Layout

```text
my-system/
  assets/
    styles.css              # optional static CSS, images, fonts, and other files
  info.json                 # required module metadata and manifest paths
  module/
    logic.ts                # required: exports Adapter
    ui.tsx                  # required: exports UIModuleManifest
    server.ts               # optional: exports apiRoutes
  src/
    styles/
      tailwind.css          # optional author-owned Tailwind entry
    ...                     # implementation files
```

`assets/` is served as static content. `src/styles/tailwind.css`, when present,
is compiled by `module:package` into the reserved artifact
`assets/<moduleId>.tailwind.css`; authors do not set that output path manually.

---

## `info.json` Schema

```json
{
  "id": "my-system",
  "version": "1.0.0",
  "title": "My System Name",
  "experimental": false,
  "manifest": {
    "ui": "module/ui",
    "logic": "module/logic",
    "server": "module/server"
  },
  "compatibility": {
    "coreVersion": ">=1.0.0",
    "apiContracts": {
      "module-api": ">=1.3.0 <2.0.0",
      "ui-extension-api": ">=3.0.0 <4.0.0",
      "roll-engine-api": ">=1.0.0 <2.0.0"
    }
  },
  "compendiumPacks": {
    "packs": [
      { "id": "my-system.items", "type": "Item", "hydrate": true },
      { "id": "my-system.spells", "type": "Item", "hydrate": false }
    ]
  },
  "settings": [
    {
      "key": "sheetDensity",
      "type": "select",
      "default": "comfortable",
      "label": "Sheet density",
      "options": [
        { "value": "comfortable", "label": "Comfortable" },
        { "value": "compact", "label": "Compact" }
      ]
    }
  ],
  "combatTracking": {
    "attributes": [
      { "key": "hp", "label": "HP", "path": "system.attributes.hp", "kind": "resource", "showInRoster": true },
      { "key": "ac", "label": "AC", "path": "derived.ac", "kind": "number" }
    ]
  },
  "trust": { "tier": "unverified" },
  "permissions": {
    "network": { "outbound": false },
    "adminRoutes": false
  },
  "aliases": ["my-sys"],
  "dependencies": [],
  "conflicts": [],
  "package": {
    "include": []
  }
}
```

`version` is the module release and is independent from
`compatibility.coreVersion` and the named API contract ranges. Contract
versions use semantic versioning per surface: patch releases preserve the
contract, minor releases add backward-compatible capabilities, and major
releases may break consumers. A module that adopts a new capability must raise
the corresponding minimum range. The host keeps one authoritative contract map
in `src/shared/sdk/contractVersions.ts`, re-exported by
`@sheet-delver/sdk`; module manifests declare compatible ranges rather than
copying the host's current version as an exact requirement.

For example, adopting `ChatCard.evaluatedRolls` requires
`compatibility.apiContracts["module-api"]: ">=1.2.0 <2.0.0"`.
Existing modules and scaffolds that do not use that field retain their current
minimums. See [Shared Dice Presentation](MODULE_AUTHORING.md#shared-dice-presentation)
for posting recorded rolls without changing the display-summary contract.

ADR-0084 introduces optional `ChatCard.result` and `diceAppearance` in SDK 3.12,
module-api 1.9 and UI 3.10 (Core 0.27.0). Required adoption needs the corresponding
`module-api` and `ui-extension-api` minimum ranges, plus a supporting published
Core release/build pin (Core 0.27.0 supplies these contracts). Optional
`markers` configured inputs require UI 3.10 or a number/choice fallback. Existing
modules do not need to raise floors. These contracts add no manifest capability,
permission, system-specific parser or roll-engine version change. See
[computed results](MODULE_AUTHORING.md#computed-results-and-post-roll-grades).

| Field | Required | Description |
|---|---|---|
| `id` | Yes | Lowercase SheetDelver package identifier. Declare the native system separately in `foundry.systems`; its ID may differ and contain uppercase letters. |
| `title` | Yes | Human-readable display name. |
| `kind` | New manifests | `system`; absent retains legacy behavior. Plugins are unsupported. |
| `foundry` | With `kind` | Native system alternatives and required/optional modules; see above. |
| `version` | No | Module version string. |
| `experimental` | No | Marks the module as experimental for registry tooling. |
| `manifest.ui` | Yes | UI manifest entry path relative to the module root. |
| `manifest.logic` | Yes | Adapter entry path relative to the module root. |
| `manifest.server` | No | Server route entry path relative to the module root. |
| `compatibility.coreVersion` | No | SemVer range for the SheetDelver host version. |
| `compatibility.apiContracts` | No | SemVer ranges for named SDK contract versions. |
| `compendiumPacks.packs` | No | Compendium packs the host should index, optionally hydrate, and expose through `runtime.compendium`. |
| `compendiumPacks.categories` | No | Supported optional pack choices with defaults and structural checks; module-api 1.8.0. |
| `settings` | No | Client setting declarations consumed by `useModuleSettings()`. |
| `combatTracking.attributes` | No | Suggested read-only GM Combat Manager stats from prepared Actor paths. GM world/module selection overrides these defaults. |
| `dashboardStatus` | No | `true` enables optional status entries (including validated native artwork paths) from `getActorCardData`. Absent/false produces no status UI. Optional named-icon colors in SDK 3.11 / UI 3.9 (Core 0.26.0) use the same opt-in; see [authoring](MODULE_AUTHORING.md#optional-dashboard-status). |
| `trust.tier` | No | `first-party`, `verified-third-party`, or `unverified`. |
| `permissions` | No | Operator-facing declarations for requested capabilities. These do not grant privileges. |
| `aliases` | No | Legacy native matching aliases, ignored when `foundry.systems` is explicit. |
| `dependencies` | No | Deprecated legacy package dependencies; nonempty values are forbidden for explicit systems. |
| `conflicts` | No | Module ids this module cannot run alongside. |
| `package.include` | No | Extra files or directories to include in packaged artifacts. |
| `compiledStyles` | No | Reserved packager output. Authors must not set this in source manifests. |

Core matches native system IDs against explicit `foundry.systems`, or legacy
`id`/`aliases` when that declaration is absent, using case-insensitive comparison. This does not rewrite native identity or setting keys. Titles and directory names do not supply
undeclared aliases. Local UI generation uses `manifest.ui`, including documented
extensionless resolution; it does not guess an entry from conventional filenames.
Missing required fields or entries fail validation.

Combat-stat descriptors have a unique key, label (up to 32 characters), path
under `system.*` or `derived.*`, kind `number`, `text`, `textarea`, or `resource` (a numeric
`value` with optional numeric `max`), and optional `actorTypes`. Up to 16
suggestions may be declared. GM display selections have no fixed field-count
cap; module metadata limits, observed-catalog discovery bounds and compact HUD
presentation are separate. Ordinary request/preference-file byte safeguards
still apply. These are read-only presentation hints, not writable Foundry resource
paths or dashboard Actor-card blocks. Optional `showInRoster: true` suggests a
compact pill beside each combatant name; absent/false keeps the stat in detail
only. A module adopting this new manifest field requires
`"module-api": ">=1.3.0 <2.0.0"`; this field was introduced in SDK 2.2.0
and remains available in SDK 3.0.0.
Older modules without the field require no version change. The original
number/text/resource suggestion contract remains backward-compatible.

**SDK 3.2.0 / module-api 1.4.0 (ADR-0061 N5)** adds `kind: "textarea"`, optional
textarea `contentFormat: "plain" | "html"` (absent means plain), and optional
`layout: { columnSpan, rowSpan, textRows }`. When supplied, all three layout
members must be integers: columns 1–3, grid rows 1–6, visible text rows 1–12.
These bound Core's three-column detail grid/viewport, not GM selection counts.
Absent layout retains one cell/four text rows; narrow screens stack spans.
HTML means host-sanitized static detail, not executable Foundry enrichment;
plain mode preserves literal text/newlines. Textarea requires a string, stays
out of HUD/roster pills, and cannot grant write/health capability. Core and module
descriptors share presentation validation. Defaults/explicit Reset never
replace saved GM choices automatically.

Modules adopting textarea, layout or format must declare
`"module-api": ">=1.4.0 <2.0.0"` and target **Core >=0.18.0** for publication,
after that host is released. Existing declarations need no compatibility bump.
No local system module has adopted new fields or changed versions in this pass.
Example (verify the real Actor string path for your system):

```json
{ "key": "description", "label": "Description", "path": "system.description",
  "kind": "textarea", "contentFormat": "html",
  "layout": { "columnSpan": 3, "rowSpan": 2, "textRows": 6 } }
```

`permissions` is a declaration, not an authorization bypass. Foundry ownership and
the SheetDelver request runtime still gate document reads and writes. Module
server routes must perform user work through `req.runtime`; they must not use a
core socket, service token, or system user path to impersonate the caller.

---

## `module/logic.ts` - Adapter

Export a class named `Adapter` that extends `BaseSystemAdapter`.

```ts
import {
    BaseSystemAdapter,
    type ActorPreparationContext,
    type FoundryActor,
    type PreparedActorData,
} from '@sheet-delver/sdk';
import type { ModuleRuntime } from '@sheet-delver/sdk/server';

export class Adapter extends BaseSystemAdapter {
    systemId = 'my-system';

    match(actor: FoundryActor): boolean {
        return actor._stats?.systemId === this.systemId;
    }

    prepareActorData(
        actor: FoundryActor,
        context: Readonly<ActorPreparationContext>,
    ): PreparedActorData {
        return super.prepareActorData(actor, context);
    }

    async initialize(runtime: ModuleRuntime): Promise<void> {
        await super.initialize(runtime);

        runtime.logger.info('My System adapter initialized');

        const cached = await runtime.dataStore.get<{ value: number }>('configKey');
        if (!cached) {
            await runtime.dataStore.set('configKey', { value: 42 });
        }
    }
}

export default Adapter;
```

**Methods the platform calls:**

| Method | When called | Default |
|---|---|---|
| `match(actor)` | Actor dispatch | Returns `false`. |
| `prepareActorData(actor, context)` | Bootstrap and each source Actor revision | Composes the SDK 1.x compatibility hooks. |
| `normalizeActorData(actor)` | Compatibility preparation stage | Raw passthrough with image resolution. |
| `initialize(runtime)` | Adapter activation | Stores the runtime and wires the SDK logger sink. |
| `dispose(runtime)` | World teardown or adapter clear | No-op. |
| `getSystemData(options?)` | `/system/data` route | Returns `{}`. |
| `getCompendiumPackConfig()` | World-ready sync | Returns empty pack list. |
| `getActorCardData(actor)` | Dashboard card projection from prepared Actor | Core supplies omitted name/image. Optional `statuses` require `dashboardStatus: true`; see [authoring](MODULE_AUTHORING.md#optional-dashboard-status). |
| `computeActorData(actor)` | SDK 1.x compatibility preparation | Returns `{}`. |
| `categorizeItems(actor)` | SDK 1.x compatibility preparation | Returns `{ all: actor.items }`. |
| `getRollData(actor, type, key, options?)` | Roll dispatch from prepared Actor | Returns `null`. |
| `getInitiativeFormula(actor)` | Combat initiative from prepared Actor | Returns `'1d20'`. |
| `validateUpdate(path, value)` | Client update validation | Returns `true`. |

`prepareActorData` is synchronous, deterministic, and user-invariant. It receives
a defensive source clone and immutable revision/epoch context. Use
`initialize(runtime)` to preload stable dependencies; do not perform runtime reads,
transport, clock, random, or session-specific work during preparation.
`BaseSystemAdapter` retains `normalizeActorData`, `computeActorData`, and
`categorizeItems` only as a bounded SDK 1.x compatibility composition.

The removed broad client surface is not available:
`ModuleFoundryClient`, adapter `client` parameters, `performAutomatedSequence`,
and `resolveActorNames` are not module APIs. Automated workflows belong in
module-authored server routes over `req.runtime`.

### Runtime Services

`initialize(runtime)` receives a long-lived, module-scoped `ModuleRuntime`:

| Service | Description |
|---|---|
| `runtime.moduleId` | Active module id. |
| `runtime.logger` | Namespaced platform logger. |
| `runtime.foundryUrl` | Connected Foundry server URL, useful for image resolution. |
| `runtime.dataStore` | Durable module-scoped key/value store. |
| `runtime.compendium` | Read surface for declared compendium pack rows. |
| `runtime.documents` | Read-only world document surface: `list`, `get`, and `fetchByUuid`. |

Declared compendium packs are indexed before `initialize()` is called. Packs with
`hydrate: true` can be read through `runtime.compendium` and are also available
to compendium UUID reads. Missing, undeclared, or non-hydrated pack rows fail
closed rather than live-fetching from Foundry as normal module behavior.

---

## `module/ui.tsx` - UI Manifest

Export a `UIModuleManifest` as the default export.

```tsx
import type { ModuleInfo, UIModuleManifest } from '@sheet-delver/sdk';
import infoJson from '../info.json';

const info = infoJson as ModuleInfo;

const manifest: UIModuleManifest = {
    info,
    sheet: () => import('../src/ui/MySheet'),
    rollModal: () => import('../src/ui/MyRollDialog'),
    actorPage: () => import('../src/ui/pages/ActorPage'),
    tools: {
        generator: () => import('../src/ui/tools/Generator'),
    },
    dashboardActions: [
        { id: 'generator', label: 'Character Generator',
          description: 'Create a new character', kind: 'tool', toolId: 'generator' },
        { id: 'importer', label: 'Import Character', kind: 'dialog',
          dialog: () => import('../src/ui/ImportDashboardDialog') },
    ],
    stylesheet: 'assets/styles.css',
};

export default manifest;
```

Component entries are lazy `() => import(...)` thunks. Each imported module must
default-export a React component. `stylesheet` is optional and must point at CSS
under `assets/`. The packager-managed Tailwind artifact is loaded separately via
`compiledStyles`; do not add it to source `info.json`.

### Combat-HUD `rollModal` (SDK 3.0.0 / UI contract 3.0.0)

This optional lazy component receives `InitiativeRollModalProps` from
`@sheet-delver/sdk/react`. Core supplies the resolved `formula` and `source`,
`rollAvailable`, `advantageAvailable`, `manualAvailable`, `audience`,
`combatantName`, `isOpen`, `onClose` and `onConfirm`. The callback accepts only
`{ kind: 'roll', advantageMode }` or `{ kind: 'manual', total }`, with a finite
numeric final total. Core owns authorization, chat, dice and Combat writes;
the module owns presentation only. The injected SDK `RollDialog` supports
`type="initiative"` and explicit `theme` without changing sheet-roll modes.
If `rollModal` is absent, Core shows that shared dialog. Modules adopting
this breaking slot declare `coreVersion >=0.18.0` and
`ui-extension-api >=3.0.0 <4.0.0`. Publish Core 0.18.0 first.
The override is used only where the HUD projects an eligible ordinary Combat
initiative action; it does not grant a module or player a managed-Combat
command. Core may decline or reject an action when ownership, visibility or
the observed initiative changed after the dialog opened. Module UI should
call `onConfirm(choice)` and let Core handle the result, notification and refetch;
it must not retry a stale choice itself.

### Dashboard placement (SDK 3.6.0 / UI 3.4.0)

Optional `section: 'gm'` places a tool or dialog beside Combat Manager in **GM
Tools**, visible to GMs and Assistants. Omit it or use `'tools'` for the general
Tools section. Unknown values are rejected. This is navigation placement only;
module APIs and tools must still enforce their caller permissions.

```ts
{ id: 'bestiary', label: 'Bestiary', kind: 'tool', toolId: 'bestiary', section: 'gm' }
```

Require `ui-extension-api >=3.4.0 <4.0.0` when placement is required. For optional
adoption on older supported hosts, old Core ignores placement and displays the
card in Tools. Define the action as a separately typed constant to remain
structurally compatible with older SDK types; do not mistake this fallback for
GM-only access. Core still owns both sections and their palette. See [ADR-0071](adr/0071-gm-dashboard-tools.md).

### Settings tabs (SDK 3.7.0 / UI 3.5.0)

`UIModuleManifest.settingsTabs?: ModuleSettingsTab[]` registers module-owned inline
panels in the HUD Settings dialog. Core owns the modal, tab strip, navigation,
loading/error/retry boundaries, accessibility and panel presentation. Modules own
content, layout, semantic fields and actions. Core automatically styles headings,
text, labels, buttons, inputs, selects and textareas in its active theme.
Settings retain SDK identity but omit the module stylesheet scope; do not add
module theme providers, paper wrappers or branded color/font/control classes. No private Core imports or replacement settings modal are needed.

```ts
export interface ModuleSettingsTabProps {
    signal: AbortSignal;
    onDirtyChange: (dirty: boolean) => void;
}
export interface ModuleSettingsTab {
    id: string;
    label: string;
    audience?: 'all' | 'gm';
    load: () => Promise<{ default: ComponentType<ModuleSettingsTabProps> }>;
}
```

Only the selected system contributes. Core examines the first eight registrations,
rejecting invalid entries independently: unique IDs matching
`[a-z][a-z0-9_-]{0,63}`, trimmed nonempty labels of at most 80 characters,
function loaders, and audience `all` (default) or `gm` (roles >=3, including
Assistants). Audience controls visibility; authenticated APIs retain authorization.
Core tabs stay first, followed by module tabs in declaration order. Use the module
name for a single tab; Core omits its redundant group caption. For multiple tabs,
Core shows the module title above their descriptive labels. Arrow keys/Home/End move focus; Enter/Space selects. The strip scrolls on
narrow screens. Identity includes module ID, so a module cannot replace Core tabs.

```tsx
// module/ui.tsx
import type { ModuleInfo, UIModuleManifest } from '@sheet-delver/sdk';
import infoJson from '../info.json';
const ui: UIModuleManifest = {
    info: infoJson as ModuleInfo,
    sheet: () => import('../src/ui/Sheet'),
    stylesheet: 'assets/settings.css',
    settingsTabs: [
        { id: 'sheet', label: 'Sheet', load: () => import('../src/ui/settings/SheetSettings') },
        // Additional panels can declare audience: 'gm'.
    ],
};
export default ui;
```

The following example assumes an **existing, consumed** boolean preference declared
in `info.json.settings`: `{ "key": "compactInventory", "type": "boolean",
"default": false }`. Registration alone does not implement its sheet behavior.

```tsx
// src/ui/settings/SheetSettings.tsx
import { useState } from 'react';
import type { ModuleInfo, ModuleSettingsTabProps } from '@sheet-delver/sdk';
import { useModuleSettings } from '@sheet-delver/sdk/react';
import infoJson from '../../../info.json';

export default function SheetSettings({ signal }: ModuleSettingsTabProps) {
    const settings = useModuleSettings((infoJson as ModuleInfo).settings);
    const [error, setError] = useState('');
    const mutate = (operation: () => void) => {
        if (signal.aborted) return;
        try { operation(); setError(''); }
        catch (cause) { setError(cause instanceof Error ? cause.message : 'Preference could not be saved.'); }
    };
    return <section>
        <h3>Sheet display</h3>
        <p>Changes save immediately in this browser for this world.</p>
        <label><input type="checkbox" checked={settings.get<boolean>('compactInventory', false)}
            onChange={event => mutate(() => settings.set('compactInventory', event.target.checked))} />
            Compact inventory</label>
        <button type="button" onClick={() => mutate(() => settings.reset(['compactInventory']))}>Reset display</button>
        {(error || settings.error) && <p role="alert">{error || settings.error?.message}</p>}
    </section>;
}
```

Only the selected panel mounts under `SurfaceHost`, keeping SDK context and
module identity while using the Core `.sd-settings-content` root instead of the
module CSS scope. Semantic text and controls are themed automatically; no panel
stylesheet or styling prop is needed. Imports and panel errors show inline Retry;
retry creates a fresh lazy component and boundary. Source builds retain
framework dynamic imports. The existing packager emits one `dist/ui.js` ESM bundle:
the loader defers panel initialization/mount, **not a separate network download**.

Core aborts `signal` on deselection, retry, error, close and forced retirement.
Check it before starting writes and after awaited work. It cannot undo an already
dispatched write. Logout/account/world/module changes or unload close settings;
role demotion removes an ineligible panel and returns to Chat & Rolls. Late
callbacks/imports cannot revive a retired panel. Forced changes discard local drafts.

For staged forms, call `onDirtyChange(true)` after edits and `false` only after a
confirmed save or explicit discard. The panel supplies Save/Discard, validation and
pending state. Failed saves stay dirty. Core guards tab selection, Done, Close and
Escape with the shared confirmation: Continue editing retains the mounted draft;
Discard performs the requested navigation. Done closes; it does not save globally.
For example, a panel's existing module-API save handler should follow this pattern:

```tsx
async function save() {
    if (signal.aborted || pending) return;
    setPending(true);
    try {
        const response = await fetchWithAuth(moduleOwnedSaveUrl, {
            method: 'PUT', signal, headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(draft),
        });
        if (signal.aborted) return;
        if (!response.ok) throw new Error('Changes could not be saved.');
        onDirtyChange(false);
    } catch (cause) {
        if (!signal.aborted) setError(cause instanceof Error ? cause.message : 'Save failed.');
    } finally { if (!signal.aborted) setPending(false); }
}
```

Use the injected `ConfirmationModal` with `topLayer: true` for a panel-owned
confirmation above this native dialog. Core's dirty guard already does this.

`useModuleSettings(schema?)` keeps the existing
`sheetdelver:settings:<worldId or global>:<moduleId or unknown>:<key>` keys and
same-browser account sharing. `get`/`all` merge defaults and stored overrides.
Schema-backed `set` requires a declared key and boolean/string/finite-number/select
value; select values must match `options`. Optional inclusive numeric `min`/`max`
and string `minLength`/`maxLength` bounds are enforced. Omitted bounds preserve
unbounded values. Invalid stored overrides fall back to valid defaults without
rewriting storage. Schema-less legacy get/set remains supported.

`reset(keys?: readonly string[]): void` removes overrides for this schema's keys
only (all declared keys when omitted). It refuses absent schemas or undeclared
explicit keys before removing anything. Defaults become visible; unknown keys,
other panels' unselected keys and other namespaces survive. Successful writes
notify same-namespace consumers and storage events refresh other tabs. Mutations
throw on storage failure and `settings.error: Error | null` exposes read/storage
errors for inline display. Failed writes never publish proposed values. Partial
reset failure publishes the removals that succeeded, retains other overrides and
throws. There is no Core reset-all action or native Foundry Setting writer.

Require UI `>=3.5.0 <4.0.0` when the panel/reset contract is essential, after the
supporting Core release is published. Older Core ignores unknown registrations.
Optional adoption may retain an existing entry point and older compatible floor,
using a structurally typed manifest extension when compiling against older SDKs.
Shadowdark's pilot retains its existing sheet-view button and site-wide
`shadowdark_view_mode` key; it deliberately does not migrate that preference into
the SDK's world/module store. See [ADR-0072](adr/0072-module-settings-tabs.md).

### Dashboard actions (SDK 2.0.0)

`dashboardActions` is optional. When present, Core renders the dashboard's
section, cards, typography, focus states, and dark/light colors. Modules supply
only action content and destination. `kind: 'tool'` references a tool ID already
registered in the same `tools` map; Core builds the internal tool URL. A
`kind: 'dialog'` action supplies a lazy component with an `onClose(): void`
prop. Core owns its launcher/open state and mounts the dialog under the SDK
provider and module CSS scope only while open. The dialog can use `useSDK()`
for navigation and authenticated operations. There are at most 12 actions;
IDs are 1–64 lowercase letters, digits, underscores or hyphens beginning
with a letter, tool IDs follow the same safe segment form, labels are at most
80 characters, and descriptions at most 160. Invalid entries are ignored by
the host. An absent or empty array produces no module dashboard cards.

The former `dashboardTools`/`dashboardLoading` component contract and its
Core-provided `theme`, `token`, and loading setter props are removed. Modules
must not draw dashboard chrome or assume their page theme governs Core cards.
Module sheets, full tool pages, and dialog content still own their presentation;
explicit `componentStyles` and SDK component overrides remain available.
Modules adopting this contract require `ui-extension-api >=2.0.0 <3.0.0` and
the minimum SheetDelver release that first ships SDK 2.0.0. See
[ADR-0054](adr/0054-core-rendered-module-dashboard-actions.md).

Use client hooks from `@sheet-delver/sdk/react`:

```tsx
import { useEffect } from 'react';
import {
    useSDK,
    useSDKComponents,
    useActorSheet,
    useDocumentMutation,
} from '@sheet-delver/sdk/react';

export default function MySheet({ actorId }: { actorId: string }) {
    const {
        currentUser,
        moduleId,
        worldId,
        foundryUrl,
        resolveImageUrl,
        assetUrl,
        addNotification,
        events,
        logger,
    } = useSDK();

    const { LoadingModal, RollDialog } = useSDKComponents();
    const sheet = useActorSheet(actorId);
    const actors = useDocumentMutation('Actor');

    useEffect(() => {
        return events.on('document:changed', payload => {
            if (payload.type === 'Actor' && payload.id === actorId) {
                logger.debug('Actor changed', payload);
                sheet.refresh();
            }
        });
    }, [actorId, events, logger, sheet]);

    // Render the system-specific sheet...
    return null;
}
```

Notification feedback also flows through `useSDK()`: `addNotification` returns
an ephemeral ID, `updateNotification(id, patch)` updates it, and
`removeNotification(id)` dismisses it. Lifecycle methods, warning severity and
title/duration/permanent/progress options first appeared in UI contract 1.2.0
(SDK 1.4.0). Modules using only notification lifecycle methods may declare
`compatibility.apiContracts["ui-extension-api"]` of `">=2.0.0 <3.0.0"`;
modules relying on the corrected world-lifecycle signals require `">=2.1.0 <3.0.0"`.
Server `module-api` and `roll-engine-api` requirements do not change for this UI feature.
See [Notifications and Chat](NOTIFICATIONS.md) and the
[module authoring example](MODULE_AUTHORING.md#notifications-and-chat-feedback).

`useSDK().events` replaces the older actor-only `onActorChanged` callback. The
stable signals are `world:ready`, `world:teardown`, `connection:changed`,
`module:initialized`, `module:disposed`, `document:changed`,
`document:listInvalidated`, and `content:shared`.
With SDK 2.1.0 / `ui-extension-api` 2.1.0, `connection:changed` is the
transport-health/status signal. `world:teardown` is reserved for confirmed
setup/closure or authenticated world replacement; a same-world disconnect
does not emit it. `world:ready` announces an established world after startup
or replacement, not every socket reconnect. Public-room status alone does
not assert authenticated world identity.

Use the host-owned document hooks instead of hand-rolled fetch/update loops when
possible:

| Hook | Purpose |
|---|---|
| `useDocument(type, id)` | Subscribe to one host-cached document. |
| `useDocumentMutation(type)` | Create, patch, delete, commit, and embedded mutations through host APIs. |
| `useActorSheet(actorId)` | Actor-focused read, refresh, roll, and patch controller. |
| `useModuleSettings(schema?)` | Read/persist validated browser preferences; reset declared overrides and inspect storage errors. |
| `createActorPage(Component)` | Wrap a sheet component in the standard actor-page shell. |

`ActorSheetProps`, `UseActorSheetResult`, `useActorSheet`, and `createActorPage`
default their Actor type to `PreparedActorData`. The host authorizes against the
source Actor before caching this prepared projection. Generic document hooks and
`runtime.documents` remain source-shaped unless their endpoint explicitly states
otherwise.

---

## `module/server.ts` - Server API Routes

Export a static `apiRoutes` table as a named or default export.

```ts
import { getErrorMessage } from '@sheet-delver/sdk';
import {
    error,
    json,
    type ModuleRouteTable,
    type ModuleServerParams,
    type ModuleServerRequest,
} from '@sheet-delver/sdk/server';

async function handleLevelUp(req: ModuleServerRequest, params: ModuleServerParams) {
    try {
        const { route } = await params.params;
        const actorId = route[1];
        const body = await req.json<{ targetLevel: number }>();

        const actor = await req.runtime.documents.get('Actor', actorId);
        if (!actor) return error('not_found', 'Actor not found');

        await req.runtime.documents.patch('Actor', actorId, {
            'system.level.value': body.targetLevel,
        });

        return json({ success: true });
    } catch (err) {
        return error('internal', getErrorMessage(err));
    }
}

export const apiRoutes: ModuleRouteTable = {
    'actor/[id]/level-up': handleLevelUp,
};
```

Routes are matched by pattern. `[segment]` matches any single path segment.

`ModuleServerRequest` provides:

| Property | Description |
|---|---|
| `req.json<T>()` | Parse the request body. |
| `req.method` | HTTP method. |
| `req.url` | Full request URL. |
| `req.headers` | Request headers. |
| `req.userSession` | Requesting Foundry user session, when authenticated. |
| `req.runtime` | Per-request runtime services. |
| `req.getAccessContext()` | Access context for explicit read checks. |

`req.runtime` extends `ModuleRuntime` with user-bound write services:

| Service | Description |
|---|---|
| `documents` | Full document store: `create`, `patch`, `upsert`, `delete`, `commit`, `effects`, and `items`. |
| `rolls` | Dice evaluation via `rolls.roll(formula, label?, options?)`. |
| `tables` | RollTable draws via `tables.draw(uuid, options?)`. |
| `chat` | User-bound chat helpers: `send`, `card`, and `useItem`. |

Document writes default to the request's bound Foundry user. Passing an access
context does not let a route write as some other user; write subject and transport
identity must match the request user. This is the server-side rule that preserves
Foundry permission enforcement.

---

## Utility Functions

The shared SDK exports pure utilities:

```ts
import {
    getErrorMessage,
    resolveImage,
    processHtmlContent,
    getSafeDescription,
    simulateRoll,
    simulateTableDraw,
    parseRollResult,
    buildModuleAssetUrl,
} from '@sheet-delver/sdk';
```

| Function | Description |
|---|---|
| `getErrorMessage(error)` | Safe error message extraction for catch blocks. |
| `resolveImage(path, baseUrl?)` | Resolve Foundry-relative image paths. |
| `processHtmlContent(html, baseUrl?)` | Fix relative `src=` attributes in Foundry-enriched HTML. |
| `getSafeDescription(system)` | Extract a description string from common Foundry system shapes. |
| `simulateRoll(formula, rollOverride?)` | Local dice simulation for simple formulas. |
| `simulateTableDraw(table, options?)` | Simulate a draw from a fetched RollTable document. |
| `parseRollResult(result)` | Normalize roll output for chat-card rendering. |
| `buildModuleAssetUrl(moduleId, assetPath)` | Build a platform module asset URL. |

---

## Packaging

Use the built-in packaging command:

```sh
npm run module:package <moduleId>
```

The packager:

1. Runs `module:check` first. A non-conforming local module is not packageable.
2. Compiles `logic`, `ui`, and optional `server` entries with esbuild using the
   shared build config from `src/scripts/tools/modules/build-config.ts`.
3. Externalizes the SDK family and React peers. The host provides them at runtime.
4. Writes patched artifact metadata with manifest entries pointing to `dist/*.js`.
5. Compiles `src/styles/tailwind.css`, when present, into
   `assets/<moduleId>.tailwind.css` and records it as `compiledStyles`.
6. Archives `dist/`, `assets/`, `info.json`, optional `LICENSE` / `README.md`,
   and `package.include` entries into `<DATA_DIR>/dist/modules/<id>-<version>.tgz`.

The source directory and source `info.json` are never modified by packaging.

### Static Assets

Static files should live under `assets/`. CSS listed in the UI manifest's
`stylesheet` field must be under `assets/` and is injected when the module mounts.
Core revalidates mutable asset URLs before browser reuse. Injected stylesheet
URLs distinguish the selected source, while server-side registry selection
remains authoritative. Standalone CSS changes take effect on reload/module
resolution; they do not promise automatic Next Fast Refresh. Include warm-cache
navigation in host integration checks, as recorded in
[ADR-0065](adr/0065-player-startup-and-module-styles.md).

For non-standard files or directories, declare them in source `info.json`:

```json
{
  "package": {
    "include": ["data/", "templates/"]
  }
}
```

To include source maps:

```sh
npm run module:package <moduleId> -- --sourcemap
```

---

## Checking

Use the built-in checker before packaging or publishing:

```sh
npm run module:check <moduleId>
```

The checker validates SDK compliance and package readiness for modules under
`<DATA_DIR>/local/modules/`.

It checks:

1. `info.json` shape and compatibility constraints.
2. Manifest entry resolution for `logic`, `ui`, and optional `server`.
3. Export shape: logic exports `Adapter`, UI has a default manifest export, and
   server exports a static `apiRoutes` table.
4. SDK import boundaries. Module code imports public SDK entry points only.
5. Logger discipline. Module code uses SDK/platform loggers instead of `console.*`.
6. TypeScript with the module's `tsconfig.json`, when present.
7. Tailwind setup, CSS scope safety, and packageable static CSS dependencies.
8. Static CSS under `assets/` does not use remote HTTP(S) dependencies and every
   local or module-asset-API reference resolves beneath `assets/`.
9. Dry esbuild bundles using the same externals and loaders as packaging.

When it finds legacy imports, it prints migration hints such as:

- `useSDK()` / `useSDKComponents()` from `@sheet-delver/sdk/react`
- Optional `useBottomNavigation(ref)` from the same React entry (SDK 2.3.0,
  UI API 2.2.0); see [footer clearance](MODULE_AUTHORING.md#optional-bottom-navigation).
- `ModuleServerRequest` and route helpers from `@sheet-delver/sdk/server`
- `req.runtime.documents` / `req.runtime.chat` instead of `req.foundryClient`
- SDK utility exports from `@sheet-delver/sdk`

For CI or tooling, emit structured output:

```sh
npm run module:check <moduleId> -- --json
```

---

## Development Workflow

### Module Locations

| Location | Purpose | Lifecycle owned? |
|---|---|---|
| `<DATA_DIR>/local/modules/` | Local dev source. | No |
| `<DATA_DIR>/modules/` | Installed managed artifacts. | Yes |
| `<DATA_DIR>/dist/modules/` | Packaged `.tgz` outputs. | No |

The data directory defaults to `./data` and can be configured with
`--data-dir=<path>` or `SHEET_DELVER_DATA`. The local dev path can be overridden
with `SHEET_DELVER_LOCAL_MODULES`.

Use `<DATA_DIR>/local/modules/` during development. Use
`<DATA_DIR>/modules/` only for installed artifacts managed by the lifecycle
system.

### UI Source Resolution

Local and managed modules are intentionally loaded differently:

| Source | UI loading path |
|---|---|
| Local dev | Explicit imports in generated `.managed/module-ui-registry.ts`; bundled by Next. |
| Managed install | Runtime ESM served by `GET /api/modules/:id/ui`; not bundled by Next. |
| Generic fallback | Host-owned fallback manifest. |

`getUIModule(systemId)` fetches `GET /api/registry/sources` to learn which source
is active. Local dev source resolves through the generated registry. Managed
artifact source resolves through the runtime ESM route. A failing module UI falls
back to the generic manifest so the platform remains usable.

Client-side UI import or evaluation failures are reported back through
`POST /api/modules/:id/ui-error` so lifecycle health can record the runtime
failure for admin review. These untrusted reports never change managed or local
module enablement/status. Artifact read/rewrite GET failures are logged without
changing lifecycle state; operator actions and independently verified server
runtime failures remain separate.

### Server-Side Hot Reload

In local development, the server-side adapter is reloaded when its source file's
mtime changes. On `getAdapter()`, the registry evicts the cached instance and
imports the adapter with a cache-bust query.

This applies to server-side logic. UI component changes are handled by Next's HMR
for local dev modules.

### Source Switching

Only one source for a module should be active at a time. The lifecycle state keeps
local and managed enablement separately so a managed install and a local dev copy
do not overwrite each other's state.

When the active source changes, the server updates lifecycle state and broadcasts
`moduleSourceChanged`. Browser clients invalidate module-source and manifest
caches, then re-resolve the active UI module.

---

## Managed Artifact Health

`module:check` is strict and gates packaging. Managed artifact health is lighter:
an installed module may be old but still loadable.

Blocking errors include:

- Missing required `manifest.ui` or `manifest.logic` artifacts.
- Manifest paths resolving outside the module root.
- Browser UI imports that the runtime ESM loader cannot resolve.

Warnings include:

- Missing optional server or stylesheet artifacts.
- Deprecated SDK names such as `ModuleFoundryClient`, `req.foundryClient`, old
  hook names, or direct private-import references in non-browser code.
- Other survivable drift where the module can still be loaded.

Runtime load failures are also recorded into lifecycle health. This gives an
admin an actionable signal without rejecting every older artifact that still
works.

---

## Migrating an Existing Module

1. Move source to `<DATA_DIR>/local/modules/<systemId>/`.
2. Replace internal platform imports with public SDK entry points.
3. Extend `BaseSystemAdapter` and implement `match(actor)` plus the canonical
   `prepareActorData(actor, context)` hook.
4. Replace `ModuleContext` with `ModuleRuntime`; use `runtime.dataStore`,
   `runtime.compendium`, and read-only `runtime.documents`.
5. Replace `req.foundryClient` with `req.runtime` services in server routes.
6. Replace `onActorChanged` with `useSDK().events` or the document hooks.
7. Replace direct `console.*` calls with SDK/platform loggers.
8. Use `actor._stats?.systemId` for authoritative system matching.
9. Resolve images with `resolveImage(path, foundryUrl)` or
   `useSDK().resolveImageUrl(path)`.
10. Run `npm run module:check <systemId>` before packaging.
11. Use `useSDK().navigate()` / `replace()` for internal application routes;
    these methods originated in UI contract 1.1.0; modules targeting the
    current host declare `ui-extension-api: ">=3.0.0 <4.0.0"`.

<a id="world-context-and-migration-discovery-unreleased"></a>

## World context and migration discovery

[Core ADR-0064](adr/0064-module-world-context-and-data-migrations.md) implements
`worldSettings` and immutable runtime world context, introduced in Core 0.19.0 /
SDK 3.3.0/module-api 1.5.0. Released Core 0.19.1 provides SDK 3.4.0/module-api
1.6.0 for bounded migration relations; client APIs use ui-extension-api 3.2.0.
See [schemas and complete examples](MODULE_MIGRATIONS.md). Existing `settings` remain browser preferences;
adapter initialization remains read-only.

Setting keys use the exact declared native namespace, including case:
`CoC7.developmentEnabled` belongs to `foundry.systems: [{ "id": "CoC7" }]`.
Neither the lowercase integration ID `coc7` nor a case-folded alias grants access
to that setting namespace. Keep the native spelling in the manifest even though
integration selection also accepts legacy case-insensitive callers.

Migration maps and logic paths belong outside `info.json`. The conventional
root `migration.json` maps native game-system version milestones to directories
containing `definition.json` and separate check/plan/verify logic. Core discovers
that file without activating the module. Definitions express scope/dependencies;
compiled hooks handle conditional and custom data transformations. See the ADR
for layout, source-vs-packaged paths and version distinctions.

`info.json` keeps module identity/version and general compatibility minima. Release
metadata may contain a derived catalog-presence/hash summary; it must not duplicate
the catalog as a second authority. Core validates catalog/definitions, confined
entry packaging, artifact health, release summaries and SDK compatibility together.
Migration packages must declare `module-api: ">=1.5.0 <2.0.0"` (or a stricter
compatible range) so older hosts reject requirements they cannot enforce. Declare
`ui-extension-api: ">=3.2.0 <4.0.0"` when adopting its new client APIs; there is
no separate `sdkVersion` manifest field. See [compatibility and release adoption](MODULE_MIGRATIONS.md#compatibility-and-adoption).
Bootstrap must check actual source even after a completed journal entry; it cannot
initiate writes. Later G8 findings are selected in the [four-issue G8 correction amendment](adr/0064-module-world-context-and-data-migrations.md#g8-integration-correction-amendment--october-18-2026); their Core implementation and acceptance are closed, but the fixes are absent
from released0.19.1. Module adoption waits for the supporting point
release. Do not invent an `sdkVersion` field or alter historical catalogs to
compensate for a Core defect.

The corrective branch preserves these contracts. Ownership-only access changes
can emit the existing `world:contextChanged` signal with an empty `keys` list;
the revision still retires loaded and pending caller-dependent data. Modules must
not require an unrelated setting change or raw Setting access to respond. Shared
sheet/initiative rollers retain their SDK props and module themes while Core owns
keyboard/focus behavior. Typed errors should use `isSdkError`, not constructor
identity: Core validates the SDK's non-wire brand, Error/code and400–599 status
across supported managed JS loaders. Existing archives need no rewriting. These
implementation fixes are not present in releasedCore0.19.1; the actual supporting
point release remains a later, separately approved publication.

### Optional native package/artwork contracts

SDK3.5.0/module-api1.7.0 adds `packages`/`artwork` runtime capabilities;
ui-extension-api3.3.0 adds package discovery hook/event support. Modules requiring
these features declare those minimum API ranges. Optional consumers may retain
their current ranges with feature detection and original-image fallback. No
`info.json` list of premium/art packages is required: native bootstrap discovery
and caller-readable pack metadata supply availability. Presence is not permission
to read content or redistribute assets. See [ADR-0067](adr/0067-foundry-package-context-and-artwork.md).

The same SDK3.5.0/module-api1.7.0 addition includes optional
`SystemAdapter.resolveDisplayArtwork`. Implementation of the method is the
opt-in; there is no new manifest field or mandatory native-art package list.
`display-artwork` capability detection reports host support only. See the
[authoring contract](MODULE_AUTHORING.md#let-core-surfaces-use-module-owned-display-artwork)
for required versus optional compatibility, supported surfaces and examples.


### Optional reference presentation

`UIModuleManifest.referenceViews?: Partial<Record<'Actor' | 'Item',
CompendiumReferenceViewer>>` registers lazy informational content per document
category. Each entry has `load()` returning a default React component accepting
`CompendiumReferenceViewProps`, plus optional shared-dialog theme classes.
`SystemAdapter.prepareReferenceView(context, runtime)` returns `{ title, model }`
or null for a currently authorized original compendium source. Neither entry
belongs in `info.json`; there are no hard-coded native pack or asset dependencies.
Core's `compendium-reference-views` capability reports support, not eligibility.
An absent declaration or declined/unreadable reference creates no combat-manager
link. Item consumers beyond the exported contract are deferred. See
[authoring instructions](MODULE_AUTHORING.md#optional-compendium-reference-viewers)
for exact types, lifecycle, trust boundary and older-host compatibility.


Package/artwork/reference contracts shipped in Core 0.20.0. Required adopters
can declare `coreVersion: ">=0.20.0"`, `module-api: ">=1.7.0 <2.0.0"` and
`ui-extension-api: ">=3.3.0 <4.0.0"`, preserving any higher existing minimum.
Optional consumers may feature-detect under their verified older-host policy.
Each module owns its current manifest and tested toolchain; these introduction
floors are not a release plan or a direction to lower module requirements.

## Shared page header requirement

Modules using `useSDKComponents().PageHeader` require UI API3.6 (SDK3.8).
The component is configured through client props, not an additional manifest
field. Existing manifest surfaces and older modules remain compatible. Declare
`"ui-extension-api": ">=3.6.0 <4.0.0"` and use the supporting Core toolchain;
see [page header authoring](MODULE_AUTHORING.md#page-headers-sdk-38--ui-api-36).

### Native system minima versus API ranges

For native world settings (including their defaults), declare the version where
the capability begins, for example `systemVersion: ">=4.0.6"`. Migration
`dataReadVersion` also uses a minimum for current admission; historical steps may
retain their original ranges alongside forward steps with new IDs. Record the
last tested version separately. Unknown/malformed data still fails its actual
validation. `compatibility.coreVersion` and named SDK/API ranges are separate
contracts and retain their existing semantics. Core does not rewrite old ranges.
