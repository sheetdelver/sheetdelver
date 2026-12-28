# Contributing to SheetDelver

Welcome to **SheetDelver**! We appreciate your interest in contributing to this extensible character sheet manager.

## Getting Started

Dashboard presentation extensions follow [ADR-0083](adr/0083-dashboard-indicator-icons.md):
systems select meanings and ordering; Core owns bounded glyphs/colors and accessible
rendering. SDK 3.11 / UI 3.9 additions shipped in Core 0.26.0. Preserve the existing
manifest opt-in, authorization and safe fallback; update the
[authoring reference](MODULE_AUTHORING.md#optional-dashboard-status) with changes.

### Prerequisites
- Node.js 22.12+
- A running instance of Foundry VTT generation 13 or 14
- A dedicated Foundry service account with the full **Gamemaster** role in each
  target world; Assistant Gamemaster is insufficient for Core.

The connection-wide role gate shipped in Core 0.19.0 (absent from 0.18.1).
See [configuration and recovery](CONFIGURATION.md#service-account-role-and-recovery).
Player/Assistant test subjects remain separate accounts; their permissions are
not raised to match Core's service account.

### Installation

1.  **Clone the repository:**
    ```bash
    git clone git@github.com:sheetdelver/sheetdelver.git
    cd sheetdelver
    ```

2.  **Install dependencies:**
    ```bash
    npm install
    ```

3.  **Configure connection:**
    Follow the [setup guide](GETTING_STARTED.md) to create your configuration and
    supply external credentials. `security.service-token` is optional unless
    you use trusted server-to-server privileged bearer flows.

4.  **Run the development server:**
    ```bash
    npm run dev
    ```
    Open the application URL printed by the manager, then use the configured Admin origin to enable your integration. Do not assume the port from another checkout.

### Live setup and system integration review

Use a separate data directory and local Foundry endpoint for development; the
root configuration may point to production. Core starts discovery without a
browser, imports no offline world database during setup, and seeds live Stores
before serving player requests. The configured full-GM service account and
ordinary player sessions remain separate. Test a fresh data directory as well as
warm-cache recovery; a seeded legacy world list can hide startup regressions.

Integrations are explicitly enabled in Admin → Systems. Their manifest declares
native systems, required/optional Foundry modules and the finite content packs
Core may read. Only a matching enabled integration serves the active world;
unrelated lifecycle changes update inventory without restarting world services.
Package installation and activation in Foundry can reload the world, after which
normal recovery observes new content. Missing optional providers degrade only the
relevant supplemental content. Admin selections are world/integration-scoped;
modules consume the current SDK readers, not their own copies of host preferences.

Test native identity with mixed-case IDs as well as lowercase ones. SheetDelver
package slugs and native Foundry system IDs are different contracts: preserve the
native spelling through bootstrap, settings, preparation and API projections.
Case-insensitive integration selection must not grant a lowercase setting alias.
Include refresh/reconnect and existing-cache checks when changing these paths.

Review contracts and examples in [Module Authoring](MODULE_AUTHORING.md),
[Module Manifest](MODULE_MANIFEST.md) and [UI](UI.md). This branch's SDK changes
include optional dashboard status, direct/awaited rich-text editing, explicit
effect IDs, stored world-clock snapshots and linked dice stages. Their individual
contracts and compatibility floors are documented in those guides and [API](API.md).
Do not infer timer automation or complete Foundry dependency graphs from these APIs.

Before publication, verify the release baseline against the contract constants,
run the owning module's checks against the supporting Core version, and update
public guides in the same change. A temporary candidate version used for local
review is not a published release or permission to lower requirements.

### Clean-checkout configuration generation

The ignored `.managed/` directory contains generated TypeScript aliases, the
module UI registry and PostCSS configuration. Run `npm run managed:generate`
before standalone type checks or tests in a clean checkout; CI does this after
installing dependencies. `npm run build` also generates these files. During
`npm run dev`, the manager refreshes only the module UI registry when local entry
paths change. Directory removal, renaming and restoration therefore recover
without restarting Core; normal source edits use Next's existing HMR. This monitor
stops during shutdown or supervised service replacement and is absent in production.

These two commands must not import runtime maintenance recovery before aliases
exist, restore pending migration jobs or start services. Recovery is loaded only
by runtime startup, before Core/Next launch. The managed-bootstrap regression
executes the real generator in a temporary workspace without `.managed/` and
verifies that an existing migration journal remains untouched.

### Next development synchronization correction

For pinned Next 16.4.6, `npm run dev` prepares the dependency before starting
either service. [ADR-0062](adr/0062-observed-player-issues.md) records a framework
defect where a new browser's HMR handshake can reload an existing browser after
compilation. The tracked patch sends initial synchronization only to the joining
HMR connection; normal compilation broadcasts and reconnect checks remain.

Preparation checks the Next version and complete target checksum, accepts only
the original or already-corrected file, and is idempotent. A clean dependency
install restores the original file; the next development startup reapplies the
correction. Unexpected contents or versions stop development startup before
Core or Next is launched. Build, production start and managed-config generation
do not apply the patch. No additional package dependency is required.

When launching Next directly for an isolated test, prepare it first from the
project root:

```sh
npx tsx src/scripts/tools/development/prepare-next-dev.ts
```

For a copied Next installation, add `--next-package=/absolute/path/to/next/package.json`.
To restore the exact original file, stop the development server and run:

```sh
npx tsx src/scripts/tools/development/prepare-next-dev.ts --restore
```

The next `npm run dev` reapplies the correction. Remove the manifest in
`patches/`, preparation helper, manager call and associated regression only
after verifying a supported Next release fixes this behavior. Restore or
reinstall the dependency before that upgrade, then repeat the ADR's browser
and HMR/restart checks. Do not relax checksums to accommodate an unknown file.

### Isolated lifecycle service acceptance

`node --import tsx src/tests/acceptance/adr0064-supervised.test.ts --run-isolated --local-switch`
runs real Core/Next processes on temporary ports against a fake Foundry upstream.
It covers cacheless discovery without client requests, Admin authentication/CSRF,
unrelated rescan/forget without restart and approved source replacement. It copies
the workspace and uses disposable settings, module intent and world data; existing
instances are not used. Requests pass through the normal shell proxy. See the
[lifecycle closeout](adr/0079-module-installation-and-world-activation.md#closeout--2026-12-02)
for coverage limits.

## Project Structure

SheetDelver follows a **Decoupled Core/Shell** architecture to ensure stability and separation of concerns.

- `src/server/core`: Server-only Foundry transports, world/document Stores and cache primitives.
- `src/shared`: Common TypeScript **Interfaces and Types** shared between backend and frontend.
- `src/server`: The **Core Service**. Express API that wraps the Core logic and provides REST endpoints (App API and Admin API).
- `src/app`: The **Frontend Shell**. Next.js application containing the UI. API requests are forwarded to the Core Service via Next.js rewrite rules.
- `src/client`: Browser UI, contexts and hooks; no server transports or Node imports.
- `src/modules`: Module registry, lifecycle, distribution, and loading infrastructure.
- `src/scripts/tools`: Local development, packaging and administrative maintenance tools; not the runtime bootstrap path.
- `src/scripts`: Tooling, build scripts, and the unified startup manager.
- `src/tests`: Automated unit and integration tests.

## Documentation and Decision Records

For maintenance work, use [the lifecycle/owner inventory](MAINTENANCE_RUNTIME.md)
and ADR-0064's C64-A–H gates. Normal request gating is not runtime shutdown.
The tracked `src/tests/acceptance/adr0064-supervised.test.ts --run-isolated`
harness creates its own copied workspace/data and fake loopback upstream; it
never authorizes native testing. `--complete-matrix --inventory=30,30` covers
the reproduced world, `--inventory=60,40 --recover-writes` covers a larger
interrupted run. Archive install/upgrade, no-op, source-switch and restored-source
options are documented in the ADR. Browser tools are external to runtime
dependencies. Inspect listeners first; do not reuse root production settings.

Tracked documentation must be understandable from a clean checkout. Include an
audit's relevant findings, rationale, decisions and verification limits directly
in its ADR or guide; do not rely on ignored local reports, screenshots or
machine-specific paths as references. Link to tracked tests or public primary
sources for supporting detail. Temporary command examples are fine when they
describe a file the reader creates, rather than unavailable historical evidence.

Each system module owns its `AGENTS.md`, `CLAUDE.md` and ignored
`temp/AGENT-HANDOFF.md`. Module workflow/test commands belong in `AGENTS.md`,
technical reference in `docs/architecture.md`, decisions in `docs/adr/`, and
durable audit evidence in `docs/audits/`. The handoff names the module's active
work; Core's handoff and audit queue do not substitute for it. Keep module-only
plans in the module repository and report Core dependencies explicitly.

## Module Architecture

Each RPG system is a **self-contained external module** discovered at runtime from the data directory. Modules live in `<DATA_DIR>/local/modules/<id>/` (local dev, Mode A source) or `<DATA_DIR>/modules/<id>/` (managed install, Mode B artifact). The data directory defaults to `./data/` and is configured via `--data-dir=<path>` or the `SHEET_DELVER_DATA` environment variable.

The registry (`src/modules/registry/core/server.ts`) scans these directories at startup — no manual registration is needed.

*   **SDK import surface**: All platform APIs are accessed via the `@sheet-delver/sdk` entry-point family. Use `@sheet-delver/sdk` for shared adapter/types/utilities, `@sheet-delver/sdk/react` for client hooks, and `@sheet-delver/sdk/server` for route/runtime types. Do not import from `@core/*`, `@server/*`, `@client/*`, or `@modules/*` internal aliases.
*   **Isolation**: Do not import code from other system modules.
*   **Adapter contract**: Extend `BaseSystemAdapter` from `@sheet-delver/sdk`. Override only the methods you need — defaults are provided for everything.
*   **Prepared Actors**: Put deterministic, user-invariant Actor rules in `prepareActorData(actor, context)`. Preload stable dependencies in `initialize(runtime)`; never perform request/session work during shared preparation.
*   **Context injection**: The platform wraps every module component in `SDKProvider`, which injects contexts and shared components via `useSDK()` and `useSDKComponents()` from `@sheet-delver/sdk/react`.
*   **Shared components**: Access platform UI components (`PageHeader`, `LoadingModal`, `RollDialog`, `ConfirmationModal`, `RichTextEditor`, plus optional `Dialog`/`ConfiguredRollDialog`) via `useSDKComponents()` — do not import them from `@client/ui/components/` directly. `SharedContentModal` is a compatibility shim; Core's persistent layout owns the overlay.

All injected shared components use their exported SDK prop contracts; changes to
the implementation must keep the public interfaces and mock host aligned. The
`shared-ui-consumer.fixture.tsx` type fixture covers legacy calls and rejects
unsupported props. Run `tsc --noEmit` as well as the shared UI runtime tests;
transpilation alone cannot enforce that fixture.

The current sheet roller has fixed bonus/advantage controls. The
[shared system UI decision](adr/0082-shared-system-ui-contracts.md) covers typed
components, scoped dialog themes and system-configured inputs. Contract
reconciliation, optional native `Dialog`/instance tokens and optional
`ConfiguredRollDialog` shipped in Core 0.25.0 (SDK 3.10 / UI 3.8). Keep
configured fields bounded and text-only; Core validates presentation shape while
systems validate and execute rules. Returned promises use one shared pending/error
guard; do not add automatic retries or another roll transport. Reuse `useModalFocus`
and the body-scroll lock rather than adding another focus manager. The native
dialog stays in its owning DOM scope; no body portal or global theme mutation is
needed. Preserve the player boundary's interaction gate and server authorization.
Keep rules in the system. Run the isolated `shared-dialogs.browser.mjs`,
`configured-roll.browser.mjs`, and existing roller/settings regressions for shared dialog changes; they use
controlled providers, not a live Core or Foundry connection.

See `docs/MODULE_MANIFEST.md` for the full authoring reference including SDK surface, module runtime services, compendium pack configuration, and build setup.
For the shorter end-to-end workflow, see [Module Authoring Guide](MODULE_AUTHORING.md).

## SDK and Contract Versioning

For structured roll presentation (ADR-0084), keep module-computed totals/grades
separate from recorded dice. The shared chat validator and SDK mock must agree;
the client revalidates persisted metadata. Test native/unmarked fallbacks, hidden
results, manual cards, malformed references and one-evaluation/one-post module
routes. Percentile pairing and grades belong in the module. Never re-evaluate
chat formulas or derive authoritative values from browser physics. Run
`structured-roll.browser.mjs` for actual percentile faces and responsive cards,
and `configured-roll.browser.mjs` for marker keyboard/pending behavior and legacy
dialogs. Both use isolated fixtures and local assets, not Foundry sessions.

Sheet Delver maintains four independent version domains:

- The root `package.json` version is the Sheet Delver application release.
- A module's `info.json.version` is that module's release.
- `SDK_VERSION` identifies the aggregate public SDK surface.
- Each entry in `API_CONTRACT_VERSIONS` identifies one named compatibility
  surface: `module-api`, `ui-extension-api`, or `roll-engine-api`.

`src/shared/sdk/contractVersions.ts` is the sole runtime authority for SDK and
named contract versions. The public `@sheet-delver/sdk` barrel re-exports those
values, and the module lifecycle registry consumes the same object. Do not add
version literals to registry or runtime code. Test fixtures and documentation
examples may contain versions, but they are not authoritative.

Use semantic versioning for each affected surface:

- Patch: implementation corrections that preserve the public contract.
- Minor: backward-compatible additions.
- Major: removals, incompatible signatures, or changed required behavior.

Only advance contracts affected by a change. For example, adding a React SDK
navigation method advances `ui-extension-api`, but does not advance
`module-api` or `roll-engine-api`. Advance `SDK_VERSION` whenever the
aggregate public SDK changes.

When changing a contract:

For example, notification lifecycle methods on `useSDK()` advance only the
`ui-extension-api` contract and aggregate SDK version, not `module-api` or
`roll-engine-api`. Keep shared signatures in `src/shared/sdk/notifications.ts`;
the host and SDK mock implement them without a second production queue. See
[Notifications and Chat](NOTIFICATIONS.md).

1. Update `src/shared/sdk/contractVersions.ts`.
2. Update the minimum range in every module that adopts the new surface.
3. Update module-facing documentation and scaffold defaults when the baseline
   for newly generated modules changes.
4. Run SDK integrity, compatibility, module checker, and package/build tests.
5. Do not derive SDK versions from the root application `package.json`.

## Adding a New System

Use the scaffolded module workflow:

```bash
npm run module:init my-system "My System"
npm run module:check my-system
```

Pass `--data-dir` when working outside the default `./data` directory. The generated module is discovered automatically from `<DATA_DIR>/local/modules/<module-id>/`; no registry edits are required.

The scaffold also creates module validation and separately confirmed publication
workflows. Validation pins to the SheetDelver release matching the root package
version; publication reuses its verified artifact without a rebuild. Use
`--core-ref <ref>` only when intentionally testing a pushed development ref,
and replace that ref with a stable Sheet Delver release tag before publishing
the module.

The [Module Authoring Guide](MODULE_AUTHORING.md) covers the end-to-end development path. The manifest reference in `MODULE_MANIFEST.md` remains the authoritative contract for metadata, entry points, SDK hooks, compendium packs, and server routes.

## Packaging a Module for Distribution

Once the module passes `module:check`, create a distributable artifact with:

```bash
npm run module:package <module-id>
```

Use `-- --data-dir <path>` when packaging from a non-default data directory. The packaging tool writes its archive and integrity hash under the configured data directory; the authoring guide covers the expected workflow in more detail.

The packaging command does not create tags or GitHub Releases. Generated module
release tooling owns those repository mutations. A tag push validates; publication
requires the separate confirmation/manual dispatch described in RELEASING.md.

## Module API & Server-Side Logic

Modules can define server-side API handlers that are automatically routed via `/api/modules/<systemId>/<route>`.
For details on implementing module APIs, see [docs/API.md](API.md).

## Data Persistence & Caching

SheetDelver uses a persistent cache to store metadata and improve resolution reliability.

*   **Live World and Users**: The native world snapshot seeds `WorldStateStore` and `UserStore`. Core resolves its service account from the live join probe before seeding; player identities resolve through `UserStore` or a fresh discovery probe. No imported user map is required.
*   **Legacy Imported World List**: `SetupManager` retains offline world/user metadata under the configured persistent cache (`core/worlds`). Admin world listing and cache inspection still read it. It is not current user authority, world readiness, or application configuration. Preserve these consumers before deleting the importer or cache.
*   **Session Credentials**: Player session restoration uses the separate encrypted Foundry session store, validates the current world, and verifies the upstream user ID. Never replace these records with imported user metadata.
*   **Compendium Pack Rows**: Module-declared packs are indexed or hydrated locally before module initialization. Hydrated pack rows are the normal source for compendium `fetchByUuid` reads.
*   **Primary Documents**: Long-lived Foundry primary document caches live under `src/server/core/documents/primary/`. Actor caching is implemented by `ActorStore` and seeded by `seedDocumentCache()` during bootstrap. New primary document types should follow that structure instead of adding one-off socket-local caches.
*   **Prepared Actors**: `PreparedActorStore` is a derived, revisioned read model. Source authorization and writes remain in `ActorStore`; routes consume prepared data only after source visibility checks.

### High-Reliability Resolution: `fetchByUuid`

To ensure system-critical data (like spell descriptions) loads from predictable platform-owned sources:

1.  **Compendium Pack Rows**: Declared compendium packs are indexed or hydrated during bootstrap. A compendium UUID read requires a declared pack with `hydrate: true`.
2.  **Cache-Required Misses**: If a compendium document is not present in declared hydrated pack rows, `fetchByUuid` returns `null` and logs a warning. Fix the module's `compendiumPacks` declaration instead of depending on a live Foundry lookup.
3.  **Diagnostic Fallback**: Operators may temporarily enable `foundry.allow-live-compendium-uuid-fallback` or `APP_ALLOW_LIVE_COMPENDIUM_UUID_FALLBACK=true` to permit a live pack-document fetch. Do not rely on this in module code or tests.
4.  **Actor Cache**: Actor API routes should read hydrated actors from `ActorStore`; use UUID fetches only for linked references that are not already embedded in the actor.

## Logging & Debugging

SheetDelver employs a centralized logging system to maintain clean output across both the server and the browser console.

### Log Levels
Use the appropriate level for your messages:
*   **ERROR** (1): Critical failures that require attention (e.g., connection loss, API errors).
*   **WARN** (2): Non-critical issues or deprecated usage.
*   **INFO** (3): Standard operational events (e.g., "Connected to World", "User Logged In").
*   **DEBUG** (4): Verbose dev info (e.g., socket payloads, state transitions).

### Configuration
The log level is set in `settings.yaml`:
```yaml
debug:
    enabled: true
    level: 3  # 0=None, 1=Error, 2=Warn, 3=Info, 4=Debug
    file-level: 3  # Plain-text server file output; default 3
```
The backend and frontend respect `debug.level`; the frontend receives that
console threshold via `/api/status`.
`debug.level` defaults to error-only for Core. `debug.file-level` is a separate
server-only threshold for the same logger messages. Level 4 can include
sensitive diagnostics; keep file access restricted. File lines have ISO UTC
timestamps; external service logging owns rotation. See
[Configuration](CONFIGURATION.md#debug-settings).

### Backend Usage
Use the platform logger:
```typescript
import { logger } from '@shared/utils/logger';

logger.info('System initializing...');
logger.debug('Payload received:', payload);
```

### Frontend Usage
**Do not use `console.log` directly.** Use the shared logger in host UI code:
```typescript
import { logger } from '@shared/utils/logger';

logger.info('Component mounted');
logger.debug('State updated:', newState);
```
Logs below the configured level will be suppressed in the browser console.

## Development Workflow

Release maintainers should follow the [Release Process](RELEASING.md) for
versioning, changelog preparation, verification, and tag publication.

1.  **Refactoring Components**: When refactoring, split large components into smaller files near their feature area.
2.  **Styling**: Use Tailwind CSS for styling.
3.  **Testing**: Verify your changes against a live Foundry instance running the target system.
    Compatibility changes must retain the v13 `userid` login fixture and the
    v14 build 366+ `username` plus `userId` fixture.
4.  **Common Utilities**: Use shared SDK or platform utilities instead of duplicating image, HTML, dice, or document helpers.

### Asset Resolution

To ensure assets (images, icons) load correctly from the Foundry server, do not use direct path concatenation or hardcoded URLs.

1.  **Host UI**: Use existing host URL helpers rather than string concatenation.
2.  **Module UI**: Use `useSDK().resolveImageUrl()` for Foundry images and `useSDK().assetUrl()` for module assets:
    ```tsx
    const { resolveImageUrl, assetUrl } = useSDK();

    <img src={resolveImageUrl(actor.img)} />
    <img src={assetUrl('images/icon.png')} />
    ```
3.  **Avoid Manual Resolve**: Do not manually pass `foundryUrl` around inside React surfaces.

## Reusable UI Components

We provide several core UI components (RichTextEditor, Toast, Modal, DiceTray) to ensure a consistent UI.
For detailed documentation and usage examples, see [docs/UI.md](UI.md).

## License

This project is licensed under the MIT License - see the [LICENSE](../LICENSE) file for details.

## Documentation completion checklist

Complete documentation alongside the change, before requesting implementation
closeout. Use [AGENTS.md](../AGENTS.md) for the repository workflow.

- Check public guides against the code: SDK/API changes require review of
  MODULE_AUTHORING, MODULE_MANIFEST, API, UI and architecture; operator behavior
  also needs the configuration, security or setup guide as applicable.
- Record required contract floors separately from current provided versions.
  Keep working examples, permissions and lifecycle behavior accurate.
- For shared UI changes, update contributing, module-authoring and SDK guidance at
  each implementation checkpoint. Compile consumer examples against actual
  injected props; document theme scope, async submission and manual-input policy.
  Review d20, percentile and dice-pool use cases rather than assuming one mechanic.
  Label proposed capabilities separately from shipped exports.
- Keep README concise. Verify affected screenshots against the current UI or
  remove stale embeds while retaining assets needed by existing links.
- Reconcile current ADR status and release summaries after publication, without
  converting an unperformed operator/native check into a pass. Keep version-specific
  plans out of the release procedure.
- Check local links/anchors and `git diff --check`. After ADR header/closeout edits,
  run `npx tsx src/tests/unit/docs/adr-metadata.test.ts`.
- State the reviewed/updated guides, check results and remaining documentation
  work in the handoff. Unrelated deferred features stay deferred.

When testing native versions, include single-, two- and multi-part values, optional
`v`/`V` prefixes and unsupported labels. Preserve Foundry's extra-component ordering
(`1.2.0 > 1.2`) and verify application/SDK SemVer validation remains separate. See
[the native-version policy](MODULE_MANIFEST.md#native-version-comparison).
