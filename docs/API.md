# API Documentation

For current provided SDK/API versions and how to choose module requirements, see
[the contract baseline](MODULE_AUTHORING.md#contract-baseline-and-compatibility).
The canonical versions live in [contractVersions.ts](../src/shared/sdk/contractVersions.ts);
feature introduction versions below are historical minima, not the host's current versions.

The SheetDelver API exposes Foundry-backed data through the Core Service.
Browser user routes use an HttpOnly player-session cookie. Trusted server-side
callers may use an explicit bearer session credential. Admin routes are
protected by the opaque admin session cookie and CSRF flow.

Examples use abstract ids such as `<moduleId>`, `<actorId>`, and
`example-system`; do not treat them as bundled systems.

---

## Shared component contracts (client SDK)

The optional `ActorCardData.statuses` presentation contract adds named glyphs and
a fixed `color` palette and bounded `section` headings in SDK 3.11 / UI API 3.9 (ADR-0083, Core 0.26.0).
The [dashboard status reference](MODULE_AUTHORING.md#optional-dashboard-status)
lists the accepted values, icon-only display and older-host fallback. Existing
card endpoints, opt-in and current OBSERVER-or-higher authorization are unchanged.

Shared component props are checked through `useSDKComponents()` starting with
Core 0.25.0 (SDK 3.10 / UI 3.8, ADR-0082). See the
[component compatibility reference](MODULE_AUTHORING.md#shared-component-contracts)
for loading/confirmation visibility, legacy content mounts and testing behavior.
The optional client `Dialog`, `DialogProps` and `DialogTokens` provide scoped
presentation and focus handling. Existing roller/loading/confirmation props also
accept instance tokens. Player-world interaction blocking hides shared native
dialogs; world/session replacement retires the owning page. This is not an API
permission check, cancellation or automatic replay of a submitted request.
These additions add no endpoint and change no roll execution,
authorization, visibility or mutation semantics. Optional `ConfiguredRollDialog`
returns typed field values, the selected roll mode and either roll intent or an
explicitly permitted manual total to the module callback. This is not a serialized
API request or a formula language: the module validates rules and uses its existing
authorized APIs. The shared pending/error guard awaits returned callbacks without
retrying, cancelling requests or interpreting rejection as proof of no mutation.
See [configured input authoring](MODULE_AUTHORING.md#configured-roll-inputs-sdk-310--ui-api-38).

## Shared page header (client SDK)

SDK3.8/UI API3.6 supplies typed `PageHeader` through `useSDKComponents()`.
It renders page navigation and an optional tool title/action row. Modules provide
content and named appearance tokens; omitted tokens use Core appearance. This is
client presentation, not a REST endpoint or serialized callback contract. See
[authoring](MODULE_AUTHORING.md#page-headers-sdk-38--ui-api-36) and
[ADR-0073](adr/0073-shared-module-page-header.md).

## Authentication

Every protected `/api` request requires a valid player session or configured
service bearer token, regardless of URL/query contents. Socket.IO uses its own
authenticated gateway at `/socket.io`; it is not an API authentication exception.

Player login throttling counts failed requests per IP, not successful logins.
It is bypassed only in explicit development mode. The default window is one
minute with five failures; a 429 response includes `Retry-After`. Explicit
configuration values remain authoritative. HTTP/socket limits use verified
peer identity and explicit proxy policies, never caller XFF. Without a configured
public proxy, visitors share its observed address bucket. See [Configuration](CONFIGURATION.md#public-client-addresses-and-player-cookies).

Shared UI themes are a client SDK surface, not a REST payload. SDK 1.5.0 /
`ui-extension-api` 1.3.0 loads `theme` and `componentStyles` from the UI manifest
so executable style callbacks never need serialization. See
[Shared UI Themes](MODULE_AUTHORING.md#shared-ui-themes).
SDK 2.0.0 / `ui-extension-api` 2.0.0 replaces module-rendered dashboard tools
with Core-rendered `dashboardActions`; this is also a client manifest contract,
not a REST response. Module-owned pages and dialogs retain their own styling.

Browser login sets the `sheet-delver-session` HttpOnly, SameSite=Strict cookie;
the reusable session credential is never returned to browser JavaScript.
Production cookies default to Secure regardless of an internal HTTP proxy hop;
intentional HTTP deployments use the documented `security.player-cookie-secure`
setting. Failed login attempts preserve the existing player session. A successful
replacement is authenticated and persisted before the old connection is revoked.
Trusted non-browser callers can instead present:

```http
Authorization: Bearer <token>
```

Admin mutation routes require the admin session plus CSRF token handled by the
admin UI client.

Every Core response includes a server-generated `X-Request-ID`. Production
JSON 500 responses use:

```json
{
  "error": "Internal server error",
  "code": "internal-error",
  "requestId": "correlation-uuid"
}
```

Malformed JSON uses `invalid-json`; an oversized request uses
`request-body-too-large`. Intentional 4xx, 501, and 503 endpoint contracts are
not converted to internal errors.

---

## Session And Status

### `GET /api/config/setup-status`

Public. Returns `{ "isConfigured": boolean }` from the same configuration indicator
as `/api/status`. An empty legacy import cache does not make a configured instance
unconfigured. This flag alone does not authorize world requests or establish readiness.

### `GET /api/status`

Auth: try-auth.

Unauthenticated callers receive the public availability projection and a
minimum login roster: display name, active state, and server-decided login
eligibility only. It omits user/world identifiers, roles, actor links, avatars,
Foundry URL, private world content, and debug configuration.

Authenticated callers receive connection, world, current-user, and readiness
status. `isConfigured` reports whether the loaded configuration provides a Foundry
endpoint; it does not inspect imported world metadata or establish authentication.
`initialized: true` means world bootstrap has completed, including
module discovery, compendium indexing/hydration, and primary document cache
seeding.
During startup, `isAuthenticated: false` on this status response is not proof
that a persisted player session was revoked. Player session authority is
checked through the protected session read below.

**Prerequisite since Core 0.19.0 (ADR-0064):** Core's configured Foundry service account must
be full Gamemaster for every world connection. The connection/reconnect/
demotion gate holds readiness and world-backed routes unavailable when that
role cannot be verified. The admin status/recovery projection explains the
required role and correction in Foundry; public/player status must omit the account
identity and role error detail. This does not change ordinary Assistant/player
request permissions. See [configuration recovery](CONFIGURATION.md#service-account-role-and-recovery).
Published Core 0.18.1 does not implement this gate.

```json
{
  "connected": true,
  "isAuthenticated": true,
  "currentUserId": "user-id",
  "initialized": true,
  "users": [
    {
      "_id": "user-id",
      "name": "User",
      "role": 4,
      "isGM": true,
      "active": true,
      "img": "path/or/url"
    }
  ],
  "system": {
    "id": "example-system",
    "status": "active",
    "worldTitle": "Example World"
  },
  "url": "http://foundry.example",
  "appVersion": "0.10.0"
}
```

### `GET /api/session/users`

Auth: required player session (or trusted service bearer). The response is
`Cache-Control: no-store` and contains the authorized user roster plus
`currentUserId`, the authenticated Foundry user ID (`null` for a trusted
service bearer). It never returns the opaque session credential. Player clients
use this protected read to validate the current cookie and compare the user ID
before resuming a retained page after a connection interruption.

An absent, expired, revoked or conclusively invalid player session returns
`401`. A pending or temporarily failed restoration returns `503`; the client
must not treat that as logout. A successful read validates the current cookie,
not continuity with a previous same-user cookie in another tab.
The authenticated roster may mark the resolved service account with
`isServiceAccount: true` for human-participant UI filtering. It remains in the
canonical Foundry user store and retains its authorization semantics.

### `POST /api/login`

Body:

```json
{ "username": "User", "password": "password" }
```

Response:

```json
{ "success": true, "userId": "user-id" }
```

The request body is limited to 8 KiB. Usernames are trimmed and bounded to
1-128 characters; passwords are bounded to 1024 characters.

This browser-facing contract is stable across supported Foundry generations.
Core resolves the user id and negotiates Foundry's upstream `/join` payload:
generation 13 and generation 14 through build 365 use `userid`; generation 14
build 366 and later use `username` plus `userId`. The resolved id and
upstream cookie remain server-side.

### `POST /api/logout`

Auth: protected.

Destroys the current user session and closes the user's upstream Foundry
transport.

### `GET /api/system`

Auth: protected.

Returns basic active-system and world information.

### `GET /api/system/data`

Auth: protected.

Returns system data produced by the active adapter. Adapter data is sourced from
the module runtime, not from a broad module-facing client.

---

## GM Combat Manager

All `/api/combat-manager` routes require an authenticated Foundry Gamemaster
or Assistant (roles 4/3); players, trusted users and banned users receive `403`.
Actor/Combat/Folder operation capability includes Assistant, matching native
Foundry. Compendium access uses the native generation and current role ownership;
Actor copies additionally require `ACTOR_CREATE`, and wildcard token images
require `FILES_BROWSE`. v13 permits explicit revocation; v14 mandates these two
permissions for Assistant/GM. Missing permission state fails closed. Every write
uses the caller's transport and rechecks current authority; no service-account
fallback occurs. SheetDelver administration and world-setting writes retain
their separate policies. The manager lists only
SheetDelver-marked, scene-null Combats. Responses are bounded projections, not
raw Combat, Actor, Folder or compendium documents. Errors return `{ "error":
"..." }`; a write rejected because another change to the same encounter is in
progress returns `409` with `"code": "ENCOUNTER_BUSY"`, which clients should
match instead of the message. Foundry remains the final write-permission
authority. Creation leaves Foundry's global `active` bit off; Begin sets it,
warning only if another Combat is currently active (Foundry deactivates that
Combat). The manager's lifecycle status is stored separately in its Combat
flag. Participant projections include a Foundry-style `isNpc` flag: no non-GM
user owns that world Actor, independent of system Actor type. Combat stats use
the shared GM selection for the active world/system module, stored durably
under the Core data directory's `config/`. A saved empty selection suppresses
module defaults. Stat values may be derived from prepared Actors. A GM may opt
a selected `system.*` numeric or resource field into editing, but the control
appears only where its prepared value matches a source Actor number. Module
suggestions and `derived.*` fields never grant edit access on their own. The
separately configured tracker resource also remains editable when
source-backed. Stat, tracked-resource and initiative number edits commit on
blur or Enter without a per-field Save button. Exactly one editable selected
field may be flagged as default health for the roster Damage action. Its modal
shows current and source max when available, supports direct current editing,
and applies Heal/Damage as plain arithmetic without system-specific rules or
automatic clamping. A GM may also select up to 100 eligible rows for one
guarded Damage/Heal batch; all targets are checked for stale values before
writing, while a later write failure reports how many writes completed. A GM
initiative override formula is stored in the same world/module preference.
Resolution is explicit GM override, then module formula, then Core `1d20`.
Clearing it restores module-first resolution; a broken explicit override fails
closed rather than falling back. Before saving, Core validates the bounded
grammar and safe finite numeric prepared-Actor references against every current
participant in active managed encounters, including hidden/scored rows. Actor
source access and user/world/runtime scope are rechecked after dependency reads.
An attribute formula without participants cannot be certified and returns 400;
invalid inputs leave the saved preference unchanged. Validation parses without
rolling or creating chat. New participants/value changes still require execution
revalidation. Module formulas are not passed through the GM reference resolver.
The manager's searchable numeric picker uses the existing observed field catalog,
including resource leaves such as `.value` and `.max`, to insert references into
the draft. It does not save or evaluate them. GM stat selections have no fixed
field-count cap; path/type/label/key/editability checks remain. Module metadata
still permits at most 16 suggestions, and compact HUD presentation is separate.
The existing 256000-byte preference-file limit is checked before replacement;
an oversized save returns 413 without making the prior file unreadable. Ordinary
HTTP body limits also still apply. Advanced custom fields use a read-only exact
path/type check against authorized prepared world Actors, not catalog sampling.
Missing fields return 404, invalid/mismatched kinds 400; no Actor values or IDs,
document writes, chat, dice or persisted permissions are involved. Existence
on one type does not guarantee every Actor supplies it; missing display values
remain hidden and future edits retain their normal source-backed guards.
Preference changes emit an empty
`combatManagerPreferencesChanged` app-socket event to current Gamemaster and
Assistant sockets, causing other manager pages to refetch. An empty
`combatTrackerPreferencesChanged` event prompts authenticated HUD clients to
refetch their own authorized tracker projection; it never exposes the GM
preferences route or descriptor paths. A selected descriptor's optional
`showInRoster` produces a read-only participant pill, in descriptor order;
other stats remain in the detail panel. See
[ADR-0049](adr/0049-core-gm-combat-manager.md) and the Assistant amendment in
[ADR-0062](adr/0062-observed-player-issues.md).

**Managed queue and display refinements (ADR-0061 N1–N6):** null-scored rows
remain after scored rows in the manager list, but never enter the executable
queue/player turn roster. Begin/navigation require an eligible scored row;
otherwise return 409 without advancing a round. Zero and finite fractions are
scored values. Managed navigation/previews require finite initiative and not
explicitly Skip, mapping identities to full native indexes. Defeat/Hidden alone
do not exclude a managed turn; ordinary Combat setting behavior is unchanged.
Late NPC Combatants default
hidden; scoring does not reveal them. Clearing the current score (including
Reset All) first persists a pause anchor on the Combat and clears `turn`.
`awaitingInitiative`/`canNavigateTurns` are manager-only DTO state. GM Next/
Previous or explicit GM restoration of the anchored row releases the pause;
owner rolls and unrelated scores do not. The saved original score/id prevents
pending regrouping from causing an accidental round wrap. A failed score clear
may leave the encounter safely paused with the old score: refresh, then restore
or navigate explicitly. This is not an atomic multi-document transaction.

GM selections accept `kind: "textarea"` in addition to number/text/resource,
with optional `layout: { columnSpan, rowSpan, textRows }`: integers 1–3, 1–6,
and 1–12 respectively. These are supported detail-grid/viewport dimensions,
not selected-stat count limits. Absent layout uses one cell/four visible text
rows. Textarea requires a string (empty is valid), preserves multiline plain
content, and cannot be editable, health or a roster pill. Invalid layout/kinds
return 400; safe exact-path validation also accepts textarea. The same Add/Edit
editor updates a stable selected key/order in the draft; configuration Save
persists it in the shared world/module file. Save/reset recheck current caller/
world/runtime after system lookup, before persistence. SDK 3.2.0/module-api 1.4.0
also supports textarea/layout/format module suggestions. The row Defeated toggle
uses the existing Combatant PATCH and does not remove Actor dead effects.

Textarea accepts optional `contentFormat: "plain" | "html"` (absent means plain).
Module suggestions and GM selections share presentation validation. In HTML
mode the manager's `stats` row has `multiline: true`, `contentFormat: "html"`
and a sanitized string `value`; plain content is unchanged. Actor authorization/
scope validation precedes server sanitization and Core's client safe-HTML
boundary sanitizes again. This is static detail, not text-write authority,
HUD/pill placement or Foundry enrichment/action execution. Manager list/detail
revalidate caller/world/runtime and current documents after preference reads.

Managed encounter configuration includes default-off **Skip defeated enemies
automatically**, plus one durable per-Combatant **Skip** flag on existing
manager update lanes. With the setting on, an explicit NPC Defeated update also
checks Skip; manual Unskip stays unchecked across reads/restarts, and NPC
Restore clears Skip. Players may be explicitly skipped by the GM/authorized
Assistant but never automatically because defeated. Turning the setting off
does not clear existing flags. Assignment applies only to SheetDelver Defeated
actions, with no backfill, external Foundry observer or writes during reads.
Shared managed navigation/previews use
finite initiative plus not Skip, independent of the global defeated setting;
ordinary Combats remain unchanged. Caller-bound document permissions and stale
scope/identity guards remain mandatory. Manager DTOs include participant `skip`,
encounter `autoSkipDefeatedEnemies`, and optional manager-only `pausedForSkip`.
Skipping the current row first persists a score/id pause anchor with `reason:
"skip"` and clears native turn; GM Next/Previous or explicit eligible Unskip/
NPC Restore resumes. A later flag-write failure can leave it safely paused;
refresh/recover explicitly, never auto-replay. Scored skipped rows remain in
authorized rosters, but cannot be current/next or offer owner End turn. Actor
reassignment/policy/scope changes across the pause await reject before updating
the target. Malformed explicit Skip values are excluded until a GM repairs them.

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/combat-manager` | List marked encounters, including retained completed history. |
| `POST` | `/api/combat-manager` | Create with `{ "label": "Ambush", "keepHistory": false }`, optional boolean `autoSkipDefeatedEnemies` defaults false; returns the encounter. Its Actor Folder is nested under the shared top-level `SheetDelver` Actor Folder. A normalized name already held by a marked encounter returns 409 before any create write. |
| `GET` | `/api/combat-manager/stat-preferences?catalog=1&actorId=...` | Read shared GM selection and module suggestions. `catalog=1` additionally discovers bounded fields from prepared world Actors; optional authorized Actor ID prioritizes its fields. Catalog `observedActorTypes` is a picker hint, not a saved type restriction. |
| `PUT` | `/api/combat-manager/stat-preferences` | Save `{ "attributes": [...] }` for this world/system module, including an intentional empty list. A selected numeric/resource `system.*` descriptor may have `"editable": true`; exactly one editable descriptor may also have `"health": true`. Module suggestions remain display-only until a GM saves those choices. |
| `POST` | `/api/combat-manager/stat-preferences/validate-path` | GM/Assistant read-only `{ "path": "system.attributes.hp.value", "kind": "number" }` check for custom fields. Returns `{ "attribute": { "path", "kind", "observedActorTypes" } }`; 400 unsafe/type mismatch, 404 absent field, 401 retired session, 403 unauthorized role, 503 retired/unavailable world. No configuration or Foundry write. |
| `DELETE` | `/api/combat-manager/stat-preferences` | Remove saved selection and return to module suggestions. |
| `PATCH` | `/api/combat-manager/:id/turn-policy` | Set `{ "autoSkipDefeatedEnemies": true }` for future SheetDelver NPC Defeated actions only; no bulk/read-side updates. GM/Assistant, native-authorized caller transport. |
| `PUT` | `/api/combat-manager/initiative-fallback` | Legacy URL retained: save a GM override such as `{ "formula": "1d20+@system.attributes.init.value" }` only if that numeric path exists on every current managed participant, or clear with `null`. Validate before persistence; 400 invalid/missing-reference/no-participant evidence, 409 unavailable Actor, 401 retired caller, 503 replaced/unavailable world. GM override takes precedence. |
| `GET` | `/api/combat-manager/:id` | Read one marked tokenless encounter. |
| `PATCH` | `/api/combat-manager/:id` | Rename with `{ "label": "..." }` only while active at round zero. Reject duplicate normalized labels and verify the child Actor Folder marker before renaming it. |
| `PATCH` | `/api/combat-manager/:id/player-actions` | GM/Assistant `{ "initiativeOpen"?: boolean, "endTurnEnabled"?: boolean }`. Pre-start phase changes rotate an opaque generation on the Combat; setting `initiativeOpen` after start returns409. Owner End my turn defaults enabled. Begin closes the pre-start switch and permits visible unrolled owners automatically while active; rewind to round zero closes eligibility and rotates the generation (ADR-0069). The encounter DTO includes policy and manager-only eligible/scored counts. |
| `GET` | `/api/combat-manager/world-actors?q=...&sort=...` | Search linkable world Actors (PCs and NPCs), excluding marked encounter-owned compendium copies. Returns all matching Actors in order and a separate `sortFields` catalog discovered from readable Actor source stats. |
| `GET` | `/api/combat-manager/packs` | List available Actor compendiums. |
| `GET` | `/api/combat-manager/packs/:packId/actors?q=...&sort=...` | Search a GM-bound Actor pack index, projecting `system` server-side for a source-stat sort catalog. Returns all matching Actors in order; no Actor source documents cross to the browser. |
| `POST` | `/api/combat-manager/:id/world-actors` | Add `{ "actorId": "..." }` as a world link. Marked encounter-owned copies are rejected even by direct API request. |
| `POST` | `/api/combat-manager/:id/pack-actors` | Add `{ "packId": "...", "actorId": "...", "quantity": 1 }` as 1–20 independent encounter-owned world Actor copies. Partial failures report how many completed; retry is manual. |
| `POST` | `/api/combat-manager/:id/next-turn` and `/previous-turn` | Run SheetDelver-managed turn progression under the GM/Assistant encounter guard. |
| `POST` | `/api/combat-manager/:id/roll-initiative` | Roll available unrolled combatants with `{ "scope": "all" }` or `{ "scope": "npc" }`; NPC means no non-GM owner. Invalid/unresolved override references remain for manual entry. Returns `rolled` and the refreshed encounter. Partial failures report the count already rolled. |
| `POST` | `/api/combat-manager/:id/combatants/:combatantId/roll-initiative` | Roll or reroll one participant through the guarded, user-bound initiative path. Optional `advantageMode` (`normal`, `advantage`, `disadvantage`) applies only to leading d20 formulas. Optional `observed: { initiative: number | null, formula: string }` rejects stale modal context with409 before rolling; malformed observations return400. Manager participant DTOs include native `actorType` and the server-resolved `initiativeRoll.formula`. Returns `rolled: 1` and the refreshed encounter. |
| `POST` | `/api/combat-manager/:id/reset-initiative` | Clear all scored participants in one embedded-document update. First pause a started current turn on the Combat. Returns `cleared` and the refreshed encounter; pending rows cannot become current. GM action resumes it. |
| `PATCH` | `/api/combat-manager/:id/combatants/:combatantId` | Change `initiative`, `hidden`, `defeated` or boolean `skip`. NPC Restore clears Skip; conflicting `defeated: false, skip: true` is rejected. Manual initiative edits may include `expectedInitiative` (number or `null`); a changed mirrored score returns 409. This is a Store preflight, not an atomic Foundry compare-and-set. |
| `PATCH` | `/api/combat-manager/:id/combatants/:combatantId/resource` | Set a source-backed configured resource with `{ "value": 5, "expected": { "actorId": "...", "path": "system.attributes.hp.value", "value": 7 } }`. Returns 409 if the mirrored Actor, resource path or value changed since observation; refetch before retrying. This is a best-effort Store preflight, not an atomic Foundry compare-and-set. |
| `PATCH` | `/api/combat-manager/:id/combatants/:combatantId/stats/:statKey` | Set a GM-selected editable numeric/resource stat with the same `{ "value", "expected": { "actorId", "path", "value" } }` shape. The server re-resolves the current selection and source Actor field, and rejects unselected, derived, missing, transformed or stale values. This is also a best-effort Store preflight. |
| `POST` | `/api/combat-manager/:id/health-batch` | Apply `{ "operation": "damage", "amount": 3, "targets": [{ "combatantId", "statKey", "expected": { "actorId", "path", "value" } }] }` to 1–100 editable Default-health targets in roster order. `heal` is also accepted. A stale, invalid or duplicated target rejects the whole batch before any write; a later write failure reports `Applied N of M`. No automatic replay or clamping. |
| `DELETE` | `/api/combat-manager/:id/combatants/:combatantId` | Remove a participant; never delete its linked world Actor. |
| `POST` | `/api/combat-manager/:id/complete` | Explicitly complete; retain as read-only history or guard-clean verified copies and Folder. |
| `DELETE` | `/api/combat-manager/:id` | Permanently delete a marked encounter before or after completion, after GM confirmation. Deletion bypasses Keep for history, deactivates the Combat, and verifies encounter copies and child Folder before deleting the Combat last. Interrupted cleanup can be retried; linked world Actors and the shared parent Folder remain. Returns `{ "deleted": true }`. |

The optional `sort` query value is URL-encoded JSON, for example
`{"nameDirection":"asc","fields":[{"path":"system.details.level","direction":"desc"}]}`.
At most three distinct `system.*` fields may be selected in priority order;
each must occur in this source's returned `sortFields` catalog (path, contextual
label, number/text kind). Invalid or unavailable sort keys return 400. Missing
values sort last in either direction, then Name and Actor ID break ties. The
catalog is independent of the saved combat-stat display preference. Without
`sort`, results default to Name ascending.

The ordinary `/api/combats/:id/next-turn` endpoint also accepts an owning
player's End my turn for a managed encounter when the started, active, visible
current Actor is theirs and GM policy permits it. It never starts or rewinds
a managed encounter; GM/Assistant Next/Previous remain manager-only. Managed player
initiative requires an open GM phase and a visible owned unrolled row; score
zero counts as rolled. The manager batch route reuses Core's user-bound,
adapter-formula roll path, whispers hidden combatant rolls to GMs, and
preserves current Combatant identity after sorting.
Progression does not claim native Foundry client-hook, system-override,
world-time or effect parity. Unmarked Combat routes retain their existing
audience policy.

### Player/assistant Combat tracker

`GET /api/combats` returns a viewer-specific `CombatTrackerDto[]` rather than
source documents. Hidden Combatants, even owned ones, are absent from player
rows; hidden-only encounters are absent from the player list. The DTO has no
hidden-current marker or raw positional turn index. `currentCombatantId` and
`nextShownCombatantId` refer only to visible rows, or are `null`; the latter
is a visible-order preview, not a guarantee of the next actual Foundry turn.
Rows include bounded read-only owned stats, Actor-sheet capability and the
server-resolved initiative formula/source/allowed modes where authorized.
Unlinked scene Tokens do not project base Actor stats; textarea detail values
never enter owned HUD chips. An open pre-start phase or an active, started managed
encounter with eligible unrolled owners adds `playerInitiative: { open: true, generation }` only to
an authorized player view, including before Begin; pre-Begin rows contain
only that player's visible owned Actors. Managed unrolled rows are in optional
`initiativeCandidates`, not `combatants`: same whitelisted row shape, own
visible targets only and `isCurrent: false`. The compact cue reads this
collection even when the turn roster is empty/collapsed; no other-owner or
hidden pending IDs/counts are projected. Closing the pre-start phase removes candidates.
After Begin, owners may roll automatically without a GM reopening the phase;
inactive, completed or closing encounters admit no owner rolls. The generation
is opaque and changes across Begin/rewind; stale observations remain rejected.
GM/Assistant HUDs retain the full roster, with pending rows excluded from their
next preview. No player pause marker reveals a hidden current row.
This does not activate the Foundry
Combat. Core-generated compendium-copy ordinals are suppressed in player
display when their Combatant provenance marker still matches; GM labels and
authored renames remain unchanged. `canManage` is available to native-authorized
GM/Assistant managers. After asynchronous preference/system/module lookups,
the service rechecks caller/world/runtime scope and projects current,
subject-filtered Combat and Actor data. Removed/banned/replaced callers return
`401`; unavailable or replaced world/transport scope returns `503`, without
an old privileged tracker payload.

The tracker is an authorized projection, not a write grant. Its encounter
fields are `id`, `active`, `started`, `round`, optional `playerInitiative` and
`initiativeCandidates`, visible
`currentCombatantId`/`nextShownCombatantId`, `canAdvanceTurn`,
`canRewindTurn`, `canManage`, and `combatants`. Each visible row carries its
display identity, initiative/defeated/hidden state, `isCurrent`,
`canRollInitiative`, `isOwned`, `canOpenActor`, `statSource`, bounded `stats`,
and optional `initiativeRoll` (`formula`, `source`, `rollAvailable`,
`advantageAvailable`). `statSource: "unlinked-token"` never implies a base
Actor stat read. `initiativeRoll` is `null` when unavailable; the client does
not derive a formula from raw Actor data.

| Viewer | Ordinary Combat HUD | SheetDelver-managed Combat HUD |
| --- | --- | --- |
| Role-4 GM | Full roster; Begin/Next/Previous and eligible initiative | Full roster, view-only; `canManage` links to GM Combat Manager |
| Assistant GM | Full roster; Begin/Next/Previous and eligible initiative | Full roster, view-only HUD controls; `canManage` links to Combat Manager under native document permissions |
| Player | Visible roster; own eligible initiative and End my turn only while active, started and current | Own visible unrolled initiative while GM phase is open, including before Begin; End my turn for current owned Actor by default unless GM disables it; no manager access |

The ordinary action routes independently recheck role, Actor ownership,
visibility and current state. Hidden and missing initiative targets are
indistinguishable (`404`) to a player.

`POST /api/combats/:id/next-turn` and `/previous-turn` require
`{ "observed": { "active": true, "started": true, "round": 2,
"currentCombatantId": "..." } }` using the last tracker view. A changed
state returns `409` before writing; the client refetches and asks for a fresh
action. Player advance additionally requires an active started encounter and
ownership of the visible current Actor; Begin and rewind remain GM/assistant
actions. The initiative endpoint requires an `observed` initiative number or
`null` and effective formula string, plus an optional supported
`advantageMode` or a finite `manualTotal`. Omitting the mode preserves the
displayed resolved formula; explicit `normal` changes a bounded leading
keep-highest/lowest d20 term to `1d20`. Managed player submissions also
require the projected `observed.phaseGeneration`. Client-supplied formulas
are rejected. Hidden and
missing rows are both `404` for a player. These are Core-side preflights and
per-encounter serialization, not atomic native Foundry compare-and-set.
Core chooses public/GM roll audience; the initiative request cannot set it.
Managed owner initiative stays bound to the original Combatant's Actor ID
through reads, rolling, score application and subsequent turn synchronization.
Changing that association rejects a stale request; a change after chat returns
a partial result rather than rerolling or updating the replacement Actor.
Turn-command success is `{ "success": true }`, with no raw turn index.
`ROLL_NOT_APPLIED` means a known post-chat failure; `ROLL_OUTCOME_UNKNOWN`
means a roll or score-write timeout may have applied. Refresh and inspect
chat before any manual recovery, never automatically reroll.

---

## Actors

Actor reads have three stages (ADR-0038):

1. Source Actors authorize the requesting Foundry user.
2. The active adapter prepares one deterministic, user-invariant Actor snapshot per
   source revision.
3. Routes project the authorized prepared revision for the requested surface.

A direct read returns `503` when its prepared revision is unavailable. List reads
omit only the unavailable Actor and retain a bounded server diagnostic. Writes
remain source-shaped and are authorized by Foundry; after Foundry acknowledges a
mutation, Core updates the source Actor and publishes its replacement prepared
revision before notifying realtime clients.

### `GET /api/actors`

Auth: protected.

Returns visible non-NPC Actors partitioned into `ownedActors` and
`readOnlyActors`, with `actors` retained as the owned compatibility alias.
OBSERVER and OWNER entries are authorized from source and projected from the
prepared Store. LIMITED visibility contributes only adapter-produced
`actorCards`. Before world and prepared-state bootstrap completes, the route
returns `503`.

### `GET /api/actors/cards`

Auth: protected.

Returns dashboard card projections for visible Actors. Card hooks receive
the same prepared Actor revision used by detail, roll, and initiative reads.
Core fills omitted `name` and `img` from that revision; adapters may supply
system-specific fields and explicit identity presentation overrides.

### `GET /api/actors/:id/card`

Auth: protected.

Returns one authorization-bounded card projection. The source Actor establishes
visibility; the active adapter receives its matching prepared revision. Core
fills omitted `name` and `img` from that revision, matching the bulk-card response.

### `GET /api/actors/:id`

Auth: protected.

Returns the authorized prepared Actor projection used by module and generic
sheets. The response retains the complete source shape and adds canonical
normalized/derived fields, `foundryUrl`, the active adapter `systemId`, and
the actual `foundrySystemId`. Declared hydrated compendium UUID values are
resolved before projection.

### `POST /api/actors`

Auth: protected.

Creates an Actor through the requesting user's Foundry transport.

### `PATCH /api/actors/:id`

Auth: protected.

Updates Actor-level source data using dot notation through the requesting user's
Foundry transport.

### `DELETE /api/actors/:id`

Auth: protected.

Deletes the Actor through the requesting user's Foundry transport. Foundry is
the authoritative permission check.

### `POST /api/actors/:id/update`

Auth: protected.

Routes hybrid Actor updates, including supported embedded Item and Active Effect
paths.

### `POST /api/actors/:id/items`

### `PUT /api/actors/:id/items`

### `DELETE /api/actors/:id/items?itemId=<itemId>`

Auth: protected.

Creates, updates, or deletes an embedded Item through the requesting user's
Foundry transport. Embedded acknowledgements rebuild the owning Actor's prepared
revision.

Host-evaluated formulas share the bounded [roll grammar](dice-presentation.md#host-formula-evaluation)
across chat commands, actor helpers and the roll SDK. Unsupported formulas fail
without creating fallback chat; invalid `/api/chat/send` formulas return HTTP 400.

### `POST /api/actors/:id/roll`

Auth: protected.

Executes an adapter-supported roll from the current prepared Actor revision.

Example body:

```json
{ "type": "formula", "key": "1d20+5" }
```

---

## Journals And Shared Content

### `GET /api/journals`

Auth: protected.

Returns visible journals and folders.

### `POST /api/journals`

Auth: protected.

Creates a journal entry or folder.

```json
{ "type": "JournalEntry", "data": { "name": "Entry" } }
```

### `GET /api/journals/:id`

Auth: protected.

Returns one visible journal entry with independently authorized pages. Ordinary
HTTP and caller-scoped SDK get/UUID reads exclude unrevealed Secret sections
from non-owner page HTML before transmission. Revealed sections remain; nested
unrevealed Secrets remain excluded. A non-owner receives no alternate Markdown
editor source. Page OWNER (including explicit/inherited ownership) retains raw
source for lossless editing; entry ownership alone does not grant page ownership.
The source Store is never redacted or rewritten by reads. Directory lists remain
metadata-only. Embedded page UUIDs use the same projection, not raw resolver bytes.

### `PATCH /api/journals/:id`

Auth: protected.

Updates a journal entry or folder.

### `DELETE /api/journals/:id`

Auth: protected.

Deletes a journal entry or folder. Pass `type=JournalEntry` or `type=Folder`.

### `GET /api/shared-content`

Auth: protected.

Returns the latest media or journal content shared with the current user.
The snapshot is keyed to the authenticated player session and world, with
`Cache-Control: no-store`; a different user/session or world gets no share.
Trusted service-bearer requests to this player presentation route return `403`.
Selected Foundry shares are received on the recipient's user socket, never
inferred to be public from a service-account receipt. A journal share can carry
`data.pageId` and the native boolean `data.force`; its temporary display uses
the separate read-only view below, not an ordinary journal permission grant.
Image URLs are resolved only for the requesting client.
Image `data.caption` is optional plain text, limited at native ingress to 4096
characters. HTTP and realtime retain the same caption/receipt identity. Missing
or non-string captions are omitted; captions never grant document access.
Receipt listeners live with the authenticated Foundry session, independently of
browser tabs. `streamId` and `sequence` order the latest receipt; HTTP and socket
delivery carry the same values. These are presentation identifiers, not session
credentials. Session/world retirement clears the snapshot. Only the latest
receipt is retained in memory; there is no persistent/offline share history.

### Temporary shared journal views

Auth: protected **player world session only**; all responses are `no-store`.
System/service bearer requests receive `403`.

| Endpoint | Input | Result |
| --- | --- | --- |
| `POST /api/shared-content/journal-view` | JSON `{ streamId, sequence, shareId }` from the latest native journal receipt | `{ viewId, expiresAt }`, a read-only view lease. |
| `GET /api/shared-content/journal-view?viewId=…` | Lease ID plus the same authenticated session | Display-only journal DTO. |
| `DELETE /api/shared-content/journal-view` | JSON `{ viewId }` | Idempotent `{ ok: true }`; no Foundry document mutation. |

The server resolves UUID/page/force exclusively from its recipient-scoped native
receipt. Caller-supplied document/force/recipient fields are rejected. A forced
page returns just that page and its parent display name; a forced entry applies
Observer inheritance without exposing independently restricted pages.
Non-forced shares retain normal read thresholds. Display projections omit
ownership maps, flags and source statistics, and exclude unrevealed Secret
sections unless the requester already owns that page. Revealed sections remain.
Ordinary journal endpoints do not use this lease. Their ownership thresholds
remain independent; ordinary Secret projection is described above (ADR-0063).

Each browser view has an independent lease; the ID alone is not authentication.
Close attempts immediate disposal. Superseding shares or session/world
retirement invalidate old leases; a read renews the 30-minute idle expiry.
There is no periodic polling. At most 16 leases are retained per current receipt;
further opens return `429` until one closes/expires. Malformed receipt input is
`400`, stale/non-recipient/closed/expired/unavailable views are `404`, and an
unready journal cache is `503`. Failed close delivery remains bounded by idle
expiry; already-transmitted content cannot be recalled. Latest-receipt catch-up
allows another authenticated browser to open its own view while that upstream
session remains current. World JournalEntry/Page UUIDs only; no compendium or
privileged live-fetch fallback. See ADR-0062 J1 for native evidence and limits.

---

## Document UUID Resolution

### `GET /api/foundry/document?uuid=<uuid>`

Auth: protected.

Resolves a Foundry UUID through the platform `DocumentResolver`.

- World primary documents resolve from platform stores after bootstrap.
- Compendium UUIDs resolve from declared hydrated compendium pack rows by
  default.
- Undeclared, non-hydrated, or missing compendium rows return `null` with a
  warning.
- Live Foundry compendium fallback is diagnostics-only and must not be required
  by module code.

Malformed UUIDs return400; an authorized but missing document returns404.
Typed `permission_denied` returns403 with a bounded safe message and SDK code,
including revocation during awaited/warm-cache reads. Unexpected upstream/internal
errors remain500 with details logged only server-side. A native transport returning
a record does not bypass caller authorization.

---

## Module UI Serving

### `GET /api/modules/:id/ui`

Auth: none.

Serves a managed module's compiled UI artifact from `<DATA_DIR>/modules/:id` as
browser-compatible ESM. The server reads the artifact manifest, loads the UI
entry, rewrites bare SDK/React imports to host browser globals, and returns
JavaScript with `Cache-Control: no-store`.

This route is for managed artifacts. Local dev UI source under
`<DATA_DIR>/local/modules` is bundled through the generated
`.managed/module-ui-registry.ts`.

Returns `404` when the module or UI artifact is missing.

Module IDs use one canonical lowercase ASCII slug grammar throughout routing,
registry state, runtime lookup, and admin operations. Module and asset files
must be regular files whose lexical and physical paths remain beneath the exact
configured module directory; path-like IDs and symlink escapes are rejected.

These package slugs are distinct from native Foundry system IDs. Native identity
in world/package context and Actor `foundrySystemId` preserves case, such as
`CoC7`. Legacy integration lookup is case-insensitive; native world-setting keys
must match the declared namespace exactly and are never case-folded.

### `POST /api/modules/:id/ui-error`

Auth: valid player session.

Records a browser-side module UI import/evaluation failure into lifecycle health.
This is an operational health signal so the admin can see why a module fell back
to the generic UI. Reports never change module enablement or executable status,
for either managed or local sources. UI-serving GET failures only log diagnostics.

```json
{
  "source": "managed",
  "message": "Failed to load runtime UI manifest"
}
```

The body is limited to 4 KiB. The module must be known, enabled, and active for
the reported `local` or `managed` source. Messages are flattened, stripped of
control characters, bounded to 500 characters, and limited to five reports per
server-side session/module each minute.

### `GET /api/modules/:id/assets/*`

Auth: none.

Serves files from the enabled module's `assets/` directory. Core resolves the
registry-selected source, so local development and managed packages use the same
URL without mixing files between source versions. Disabled or inactive sources
are not used as fallbacks.

---

## Module Registry

These public endpoints are safe to call before user login.

### `GET /api/registry/modules`

Returns manifest metadata for discovered modules.

```json
[
  {
    "id": "example-system",
    "title": "Example System",
    "version": "1.0.0",
    "experimental": false
  }
]
```

### `GET /api/registry/sources`

Returns the active source for each known module.

Source values:

- `"local"`: local dev source under `<DATA_DIR>/local/modules`.
- `"managed"`: installed artifact under `<DATA_DIR>/modules`.

```json
{
  "example-system": "managed"
}
```

The legacy map response remains available. With `?systemId=<native-or-package-id>`,
the endpoint resolves the current enabled integration and returns
`{"moduleId":"my-integration","source":"managed"}` or `null` for Core fallback.
Invalid identifiers return 400. It does not disclose native package inventories.
The browser uses this scoped resolution to choose local bundled UI or the managed
runtime ESM route, keeping the package ID distinct from the native system ID. It is cached until module lifecycle events invalidate
the module source cache.

---

## Module API Routes

Module-authored server routes are mounted under:

```text
/api/modules/:moduleId/*
```

The route table and behavior are defined by the module's `module/server.ts`.
Module handlers receive a `ModuleServerRequest` with `req.runtime` as the only
document, roll, table, and chat surface. `req.runtime.documents` is intentionally
source-shaped and user-authorized; it does not expose the shared prepared Actor
Store. Standard card, detail, roll, and initiative behavior should use the
platform Actor routes and adapter hooks so every consumer receives the same
prepared revision.

Module routes should use SDK response helpers from `@sheet-delver/sdk/server`:

```ts
import { json, error, type ModuleRouteTable } from '@sheet-delver/sdk/server';

export const apiRoutes: ModuleRouteTable = {
    'actors/[id]/action': async (req, params) => {
        const { route } = await params.params;
        const actorId = route[1];
        const actor = await req.runtime.documents.get('Actor', actorId);
        if (!actor) return error('not_found', 'Actor not found');
        return json({ actor });
    },
};
```

Writes through `req.runtime.documents`, `req.runtime.chat`, `req.runtime.rolls`,
and `req.runtime.tables` are bound to the requesting Foundry user.

Structured cards separate display summaries (`ChatCard.rolls`) from native
evaluated Roll JSON strings (`ChatCard.evaluatedRolls`, module-api 1.2.0).
Pass `RollResult.rolls` as `evaluatedRolls` to `req.runtime.chat.card`, or as
`rolls` to raw `req.runtime.chat.send`. Only evaluated rolls become native
ChatMessage rolls; invalid card data fails before dispatch. Author, speaker,
visibility and existing chat delivery remain unchanged. See the
[authoring example](MODULE_AUTHORING.md#shared-dice-presentation).

SDK 3.12 / module-api 1.9 / UI 3.10 (Core 0.27.0, ADR-0084) adds optional
`ChatCard.result` for one module-computed total, outcome and kept/dropped breakdown,
plus validated `diceAppearance` references for percentile tens/units. A valid result
supersedes native boxes in SheetDelver while original evaluated Rolls drive animation.
Modules grade after silent evaluation and before posting one card using the existing
request runtime; the generic actor-roll endpoint gains no callback or new payload.
Invalid SDK fields reject before dispatch; invalid stored flags use legacy display.
See [computed results](MODULE_AUTHORING.md#computed-results-and-post-roll-grades)
for bounds, references, visibility and the server-side recipe. Author/session/world
authorization remains in the existing runtime and chat projection.
Module routes must separately redact their HTTP response for blind non-GM callers;
posting a private card does not make a returned JSON total or grade private.
Resolve this from the request access context, not request-body role flags.

Optional `ChatCard.diceSequence: 'linked'` (SDK 3.9 / UI 3.7) marks ordered top-level
recorded Rolls as presentation stages. It serializes to
`flags.sheetDelver.diceSequence`; raw chat may set the same marker. The browser
advances at settlement and keeps independent messages concurrent. Unmarked messages
remain simultaneous; server execution and authorization never wait for animation.

---

## Admin API

The browser-facing admin UI calls these through the application shell's
`/api/admin/...` proxy. The shell exposes `/admin` and `/api/admin` only when the
request host matches `app.admin-origin`; other hostnames receive `404`. The
backend Core Service mounts the routes at `/admin/...` and independently
requires the configured browser origin and an allowed client network.

Browser login/setup sets the opaque `sheet-delver-admin-session` HttpOnly,
SameSite=Strict cookie scoped to `/api/admin`. Response JSON contains the CSRF
token but never the session credential. Trusted allowed-network CLI clients may
present an opaque active session through `Authorization: Bearer`.

Admin client-network policy uses the shell-observed peer, with explicit trusted
proxy configuration when a reverse proxy supplies the visitor address. Missing
shell stamps on loopback Core requests and invalid configured proxy assertions
are denied. Local HTTP callers should use the shell's `/api/admin/...` route.
See [proxy configuration](CONFIGURATION.md#admin-client-addresses-behind-a-proxy).

### `GET /admin/auth/status`

Returns whether an admin account exists.

### `POST /admin/auth/setup`

Creates the first admin account using `{ bootstrapToken, password }`. Generate
the single-use, 60-minute bootstrap credential locally with
`npm run admin:bootstrap -- --data-dir=<DATA_DIR>`.

Admin setup, login, and recovery request bodies are limited to 16 KiB.
Passwords are bounded to 1024 characters and one-time credentials to 256
characters.

### `POST /admin/auth/login`

Authenticates with `{ password }`, sets the opaque session cookie, and returns
the admin identity, CSRF token, and expiration interval.

### `POST /admin/auth/reset`

Resets the admin password using `{ recoveryToken, newPassword }` and revokes all
active admin sessions. Generate the single-use, 10-minute recovery credential
locally with `npm run admin:recover -- --data-dir=<DATA_DIR>`.

### `POST /admin/auth/logout`

Requires the active cookie and CSRF header, revokes the server-side session,
and expires the browser cookie.

### `GET /admin/auth/me`

Returns the authenticated admin identity and the current CSRF token. It never
returns the opaque session credential.

### `GET /admin/status`

Requires an authenticated Admin session, as well as the Admin network/origin
gates. Returns Core Service and world status with `Cache-Control: no-store`.

### `GET /admin/worlds`

Requires an authenticated Admin session. Returns the selected entry from the legacy imported-world snapshot when present; `no-store`. It is not live discovery of all installed Foundry worlds. An empty list does not mean the current world is unconfigured.

### `GET /admin/cache`

Requires an authenticated Admin session. Returns the retained legacy imported-world snapshot; `no-store`. It is not an
inventory of live primary-document or compendium Stores and is not used to decide
whether players can log in. An empty result is normal on a fresh instance.

Availability for login/setup remains on `/admin/auth/status`, not these
operational endpoints.

### `POST /admin/world/launch`

Launches a world from setup.

```json
{ "worldId": "world-id" }
```

### `POST /admin/world/shutdown`

Shuts down the active world.

### `GET /admin/audit`

Returns recent admin audit events.

---

## Module Lifecycle Admin

### `GET /admin/lifecycle`

Returns administrative inventory from local/managed directories, lifecycle
records and managed artifact records. Incompatible packages remain visible
without entering the executable registry. `status` and `reason` report
effective loadability; `sourceStates` reports each present source's health;
`localEnabled` and `managedEnabled` retain operator preferences where known.
`managed` means there is managed installation evidence, while
`managedDirectoryPresent` states whether its package directory currently
exists. A missing directory or artifact record remains visible but blocks
automatic Install and Upgrade with the same missing-component explanation.
The administrator must inspect and repair that installation state separately.

```json
{
  "success": true,
  "modules": [
    {
      "moduleId": "example-system",
      "title": "Example System",
      "enabled": true,
      "status": "validated",
      "experimental": false,
      "managed": true,
      "managedDirectoryPresent": true,
      "activeSource": "managed",
      "localDirectory": "/path/to/<DATA_DIR>/local/modules/example-system",
      "localEnabled": false,
      "managedEnabled": true,
      "sourceStates": {
        "managed": {
          "status": "validated",
          "enabled": true,
          "validation": {
            "manifestValid": true,
            "diagnostics": []
          }
        }
      },
      "health": {
        "errorCount": 0,
        "lastError": "",
        "lastErrorAt": 0
      },
      "artifact": {
        "version": "1.0.0",
        "source": "index://source-id",
        "installedAt": 1746000000000
      }
    }
  ]
}
```

`localEnabled` and `managedEnabled` preserve independent enablement state when a
module has both local dev source and a managed install. `localDirectory` remains
present even when that source's manifest is incompatible; the corresponding
`sourceStates.local` explains why it cannot load.

### `POST /admin/lifecycle/:moduleId/enable`

Enables a module or a specific source card. Requires admin auth and CSRF.

### `POST /admin/lifecycle/:moduleId/disable`

Disables a module or a specific source card. Requires admin auth and CSRF.

### `POST /admin/lifecycle/:moduleId/switch-source`

Switches between local dev source and managed install when both exist.

```json
{ "source": "managed" }
```

`source` must be `"local"` or `"managed"`.

On success, the server updates lifecycle state, refreshes the registry, and
broadcasts `moduleSourceChanged`.

---

## Module Manager Admin

These routes are authenticated, CSRF-protected, and audited.

### Local archive operations

An administrator can preview or apply a packaged `.tgz` through the same
validation and transaction used by managed modules:

```text
POST /admin/manager/:moduleId/archive/dry-run/install
POST /admin/manager/:moduleId/archive/install
POST /admin/manager/:moduleId/archive/dry-run/upgrade
POST /admin/manager/:moduleId/archive/upgrade
```

Send the archive bytes as `application/gzip`, `application/x-gzip`, or
`application/octet-stream`. Uploads are limited to 64 MiB and are removed from
staging after the request. Optional query parameters are:

- `trustTier=first-party|verified-third-party|unverified`
- `approveTrustOverride=true|false`
- `approvePermissionEscalation=true|false`

The default trust tier for an operator-supplied archive is `unverified`.
Production policy therefore requires an explicit lower-trust override unless
the administrator assigns a tier accepted by local policy. Dry runs return
archive limits, computed SHA-256 integrity, compatibility and governance
results, blockers, and whether a same-ID local development source exists.

Every successful operation installs only to
`<DATA_DIR>/modules/<moduleId>`. Archive operations never write, replace, or
delete `<DATA_DIR>/local/modules`, and they do not switch the active source when
a local development copy is selected.

The equivalent host CLI is:

```bash
npm run module:archive -- dry-run-install /path/to/my-system-1.2.0.tgz
npm run module:archive -- install /path/to/my-system-1.2.0.tgz --approve-trust-override
npm run module:archive -- dry-run-upgrade /path/to/my-system-1.3.0.tgz
npm run module:archive -- upgrade /path/to/my-system-1.3.0.tgz --approve-permission-escalation
```

Use `--data-dir <path>`, `--module-id <id>`, `--manifest <path>`, and
`--trust-tier <tier>` as needed. Supplying a release manifest additionally
requires the uploaded bytes and archive `info.json` to match its digest, size,
module identity, compatibility, permissions, dependencies, and conflicts.

### Public release operations

An administrator can preview or apply a public release manifest:

```text
POST /admin/manager/:moduleId/release/dry-run/install
POST /admin/manager/:moduleId/release/install
POST /admin/manager/:moduleId/release/dry-run/upgrade
POST /admin/manager/:moduleId/release/upgrade
```

Send JSON containing exactly one source:

```json
{
  "manifestUrl": "https://example.org/releases/v1.2.0/sheet-delver-manifest.json",
  "approveTrustOverride": true,
  "approvePermissionEscalation": false,
  "approveDowngrade": false
}
```

Or use a public GitHub repository shortcut:

```json
{
  "repository": "https://github.com/example/my-system"
}
```

The shortcut resolves the conventional
`releases/latest/download/sheet-delver-manifest.json` asset. Direct public
releases default to `unverified`; clients cannot assign their own trust tier.
Every source and redirect host must match
`security.source-governance.host-allowlist`. The client permits HTTPS only,
rejects non-public destination addresses, applies bounded redirects, retries,
timeouts, and response sizes, and verifies archive size and SHA-256 before the
local archive transaction runs.

Successful public release operations install only to
`<DATA_DIR>/modules/<moduleId>`. They never write to
`<DATA_DIR>/local/modules` or silently change an active local source.
Replacing an installed release with an earlier version requires
`approveDowngrade: true`; the server enforces this independently of the admin UI.

### `POST /admin/manager/:moduleId/install`

Installs a discovered local module under manager policy. Public catalog,
release-manifest, and archive installs use their dedicated endpoints above.
Arbitrary `index://` and HTTP(S) inputs remain disabled here.

### `POST /admin/manager/:moduleId/upgrade`

Upgrades a managed module under trust, verification, and permission-escalation
policy.

### `POST /admin/manager/:moduleId/uninstall`

Uninstalls a managed module and removes persisted artifact metadata.

### `POST /admin/manager/:moduleId/validate`

Re-runs manifest, compatibility, and managed artifact health checks.

### Module update policy

```text
GET /admin/manager/:moduleId/update-policy
PUT /admin/manager/:moduleId/update-policy
```

The update body accepts `locked` and/or `pinnedVersion`. Set
`pinnedVersion` to `null` to clear a pin. A pin permits only an upgrade whose
target exactly matches that version. A lock prevents both upgrades and
uninstall. Catalog installs record their `sourceProfileId` in local artifact
metadata; a later upgrade still names its selected source explicitly.

Manager policy errors use structured `errorCode` values, including:

- `trust-policy-blocked`
- `artifact-verification-failed`
- `permission-escalation-requires-approval`
- `update-policy-blocked`
- `validation-failed`
- `module-not-found`

---

## Source Profiles

Source profiles configure credential-free public catalogs:

```text
GET    /admin/sources
POST   /admin/sources
PUT    /admin/sources/:id
DELETE /admin/sources/:id
POST   /admin/sources/:id/test
GET    /admin/sources/:id/modules
GET    /admin/catalog?refresh=true
GET    /admin/sources/:sourceId/modules/:moduleId/release?version=1.2.0
```

Custom source creation accepts `name`, `baseUrl`, optional `enabled`, and
optional non-negative `priority`. The URL must use HTTPS, contain no credentials,
and match the configured host allowlist. Authentication, source kind, and trust
tier are not accepted from clients. Custom catalogs are always `unverified`.
The built-in official source is first-party; its identity and URL cannot be
changed or deleted, though it can be disabled or reprioritized.

Catalog results expose `fresh`, `cached`, `stale`, or `error` source states.
Stale data remains available for discovery after a refresh failure. Duplicate
module IDs include the selected source and all lower-priority alternatives;
source priority never silently rewrites an installed module.

Install or upgrade a specific catalog entry with:

```text
POST /admin/sources/:sourceId/modules/:moduleId/dry-run/install
POST /admin/sources/:sourceId/modules/:moduleId/install
POST /admin/sources/:sourceId/modules/:moduleId/dry-run/upgrade
POST /admin/sources/:sourceId/modules/:moduleId/upgrade
```

The JSON body may contain `version`, `approveTrustOverride`,
`approvePermissionEscalation`, and `approveDowngrade`. The release inspection
response lists only versions compatible with the running SheetDelver core and
SDK contracts. Omitting `version` selects the newest compatible release. The
server resolves the selected immutable manifest from validated module-owned
history; clients cannot substitute an archive URL or trust tier. A missing or
invalid history asset falls back to the compatible latest release only.

The generic manager's `index://` and arbitrary HTTP(S) source references remain
disabled with `remote-module-distribution-disabled`. Public network acquisition
is available only through validated catalogs or the bounded release-manifest
operations above.

---

## Module rescan and runtime impact

Mutations under `/admin/modules`, `/admin/lifecycle`, `/admin/manager` and
`/admin/catalog` share a 30-request/minute budget per verified client address.
Exhaustion returns `429` with `Retry-After`, before authentication or mutation work.
GET/HEAD/OPTIONS are excluded. The global `security.rate-limit.enabled` switch
controls this limit in both development and production; login limits are separate.

`POST /admin/modules/rescan` re-reads module sources and returns `changed` module
IDs and `restartScheduled`. `POST /admin/modules/:moduleId/forget-local` removes
metadata for a missing local directory only; a present directory returns `409`.
Both require the normal Admin account, network/origin, session, CSRF and audit
chain. Neither deletes local files or world migration history.

Module mutation responses expose `restartRequired` and `restartScheduled`.
Unrelated packages and inactive copies do not restart Core/Next. Active source or
dependency changes retain supervised restart. Archive dry-runs include a world
plan only when the affected source is relevant to the retained world; package
checks and historical migration integrity always apply. A background installation
is not world readiness evidence. See [Module lifecycle](MODULE_LIFECYCLE.md).

## Dependencies And Conflicts

New `kind: "system"` manifests declare native prerequisites in `foundry.systems`
and `foundry.modules.required` / `optional` (module-api 1.8.0). These are Foundry
packages, not SheetDelver integrations. See [the manifest contract](MODULE_MANIFEST.md#native-system-prerequisites).
Legacy `dependencies` still names other SheetDelver packages; nonempty dependencies
are rejected for explicit systems. `conflicts` retains its package-ID meaning.
Enable preflight also rejects overlapping enabled native system ownership. Missing
native prerequisites do not prevent installing/enabling an unrelated integration.

Admin lifecycle entries include `supportedSystems` and, for explicit declarations,
`nativeRequirements` with `ready`, `unavailable` or `unrelated-world` status and
per-package diagnostics/remediation. This is observed world evidence, not a native
package installation API. Unavailable optional packages never block base support.


## Chat Presentation and Notifications

Ordinary non-roll whispers follow native v13/v14 author/recipient visibility,
including for GM and Assistant viewers. HTTP history, scoped SDK/UUID reads and
realtime refresh audiences share the ChatMessageStore gate. Unrelated viewers
receive neither a message nor a whisper preview hint. Existing public roll
placeholders and blind/self/GM-roll result handling remain separate (ADR-0063).

`POST /api/chat/send` accepts `message`, optional `rollMode` and `speaker`,
and optional `speakerActorId` for an owned Actor. When an Actor is requested,
Core checks effective OWNER access and uses that Actor's canonical name/ID;
the authenticated Foundry user remains the author. An invalid Actor identifier
returns `400`; an Actor for which the caller lacks OWNER access returns `403`. A sheet page's
speaker context does not grant ownership or alter roll visibility.

ChatMessage remains a primary Foundry document mirrored by Core. The existing
chat endpoint supplies permission-filtered DTOs; realtime chat hints cause
authorized reads, not direct rendering of raw document events. Chat logs,
previews and 3D dice must respect this projection, including private-roll
placeholders and omitted private text. Blind dice presentation requires explicit
`isContentVisible: true`; a client role is not an authorization override. Nested
recorded terms are presentation-only and do not introduce a new endpoint or SDK
contract. See [ADR-0042](adr/0042-dice-presentation-followups.md).

System notifications are browser-local application feedback. They have no
document endpoint, secondary store or automatic broadcast. Dismissing a chat
preview does not delete its source ChatMessage. No new transport or API version
is introduced by ADR-0040. ADR-0043 exposes client-only add/update/remove methods
through `useSDK()` in SDK 1.4.0 / `ui-extension-api` 1.2.0; no REST endpoint or
server contract changes. See [Notifications and Chat](NOTIFICATIONS.md).

<a id="module-world-context-and-maintenance-apis-unreleased"></a>

## Module world-context and maintenance APIs

Native Foundry version checks use the [numeric native-version policy](MODULE_MANIFEST.md#native-version-comparison),
not SheetDelver's release SemVer validator. Settings/defaults, prerequisites and
migrations accept variable numeric components, retain exact observed metadata and
leave unsupported labels unavailable. Application/SDK version contracts are unchanged.

Dashboard Actor card payloads may include `statuses` under the optional
`info.json.dashboardStatus` declaration (SDK 3.9 / UI 3.7). Core bounds and filters
the existing adapter projection, including fresh OBSERVER-level access; omitted
support produces no field or placeholder. Optional `img` contains a validated
Foundry-relative static asset path, never an arbitrary image URL; the named `icon`
remains a load-failure fallback. No new endpoint or condition-write
permission is introduced. See [status fields](MODULE_AUTHORING.md#optional-dashboard-status).

SDK 3.9 / module-api 1.8 adds server-side `runtime.world.clock.snapshot()` and
`runtime.world.clock.assertRevision(revision)`. A ready snapshot contains recorded
native `seconds` and an opaque `revision`; unavailable results identify `not-ready`,
`not-observed` or `invalid-value`. Missing `core.time` is not assumed zero. Only
safe integer world-scoped values are accepted, including backward time changes.
The snapshot is immutable and does not advance with wall-clock time.

Clock assertions reject unavailable data with `not_ready` and changed observations
with `conflict`. World replacement retires existing handles. A separate clock
revision preserves change-and-revert detection without rebuilding all prepared
Actors. It also retires after suspension/reconfiguration or store reconciliation.
This adds no clock write, polling loop, raw Setting route or automatic effect expiry.
It does not add clock values to client world-context projections. Combat remains
available through existing caller-authorized document reads and invalidations;
system integrations determine which encounter is relevant.

[Core ADR-0064](adr/0064-module-world-context-and-data-migrations.md) implements
authorized context projections and an **admin-owned upgrade job**. See
[the complete contract](MODULE_MIGRATIONS.md). Existing request writes remain
caller-bound; modules receive no privileged migration execution API.
Released 0.19.1 supplies SDK 3.4.0/module-api 1.6.0 for bounded migration
relations and the complete-maintenance corrections; UI remains 3.2.0. Core
0.19.0 supplied the initial SDK 3.3/module-api 1.5 contract. See
[compatibility and adoption](MODULE_MIGRATIONS.md#compatibility-and-adoption).
The [four-issue G8 correction amendment](adr/0064-module-world-context-and-data-migrations.md#g8-integration-correction-amendment--october-18-2026)
records four fixes shipped in Core 0.19.2: world-pack lock defaults, ownership-only
collection invalidation, typed SDK error mapping across managed JS boundaries,
and shared dialog keyboard behavior. Fresh authorization remains authoritative.
No routes, payload fields or SDK/API versions changed. See the amendment for the
selected native acceptance and the separate shared-UI qualification.

Pack access-only changes advance the existing world-context revision even when
no declared rule-setting value changed. `worldContextChanged` / SDK
`world:contextChanged` may legitimately contain `keys: []`; consumers must still
retire loaded/pending caller-dependent collections, then refetch. No ownership
map or raw Setting row is disclosed. Prepared data is republished before the
revision hint; reconnect reconciles current access. Identical observed access
inputs do not create another revision.

`isSdkError` recognizes supported ESM/CJS SDK evaluations through a non-wire
`Symbol.for` brand on an actual Error, validated own code/status data, the fixed
SDK taxonomy and integer error status400–599. Custom error statuses and subclasses
are supported; use this helper rather than constructor identity. Ordinary objects,
message matching, malformed errors and unbranded exceptions are not typed errors.
`runtime.world.assertRevision()` reports changed or retired contexts as
`SdkError("conflict", ...)` / HTTP 409, including changes detected after an awaited
operation. An unavailable current context reports `not_ready` / 503. Refresh context
before another action; do not automatically retry a mutation with an uncertain
outcome. Existing pre-request revision headers retain their response codes.

Unknown module-route exceptions return sanitized500/internal while diagnostic
details stay in server logs. Legitimate nonowner404 concealment remains unchanged.

| Surface | Contract |
| --- | --- |
| `GET /api/module-world-context` | Authenticated, initialized, role-filtered immutable context; no raw Settings. |
| `GET /admin/world/service-account` | Admin-only observed/required role and remediation. |
| `GET /admin/module-migrations` | Admin-only, no-store current source/world status projection; metadata/evidence only, no hooks or full inventory scans. Includes optional native system version/Foundry generation and `nextStep` recovery text in source status. Available in restricted maintenance too. |
| `GET /admin/module-upgrades[/:id]` | Owner-only durable job/target outcomes and bounded compatibility/context diagnostics; no-store. The list also includes admin-only `bootstrapDiagnostic` (phase, reason, remediation), or null. |
| `POST /admin/module-upgrades/source/:moduleId/preview` | `{source: "local" or "managed",scopeKey?}`; isolated, read-only world plan; optional exact diagnostic scope checked before/after computation. No serving Store/context mutation. |
| `GET /admin/module-upgrades/source/:moduleId/review?source=...&scopeKey=...` | Load the exact fresh cached advisory; no scan or source selection. Stale/missing/expired evidence returns409. |
| `POST /admin/module-upgrades/source/apply` | Exact `planId`, `backupAcknowledged`; current admin principal; 202 accepted. |
| `POST /admin/module-upgrades/retry-context` | Retry compatibility/preparation after dependency failure; 409 on failure; no new repair authorization. |
| `POST /admin/module-upgrades/:id/resume` | Readback/reconcile the persisted approval, not a fresh repair authorization. |
| `POST /admin/module-upgrades/:id/cancel` | Pre-write package recovery or post-write scheduling stop, never world undo. |
| `POST /admin/module-upgrades/:id/review` | Fresh expiring preview for a stopped job with changed/restored source. |
| `POST /admin/module-upgrades/:id/reapprove` | Exact revised `planId`, `backupAcknowledged`; retains prior approvals/outcomes. |
| `POST /admin/module-upgrades/:id/cleanup` | Completed jobs only; confined retained staging/package cleanup, not world data. |
| `GET /admin/world-cleanup/orphan-tokens` | Admin-only, no-store named orphan Token reviews from current primary Stores; 503 when world preparation/authority is unavailable. No mutation. |
| `POST /admin/world-cleanup/orphan-tokens/delete` | `{tokens:[{sceneId,tokenId,review}],confirmed:true}`; admin authentication, CSRF and audit. Selected Tokens are checked and deleted sequentially with fresh world/source/authority checks and Scene readback for each. Returns `{results:[{sceneId,tokenId,state,reason?}]}`; states are `deleted`, `not-deleted`, `unconfirmed` or `not-attempted`. First unsuccessful outcome stops the remaining selection; confirmed deletions remain. Invalid selection rejects before writes (409). Existing single-token payload remains supported with `{deleted:true}`. No automatic replay. Available only in ordinary prepared Core, not maintenance-only composition. |
| `GET /admin/module-maintenance` | Admin-only durable composition, progress, failure, plain-language `migration` projection and exact review plan when available; no-store. |
| `POST /admin/module-maintenance/enter` | Advisory `{planId}`; persists disruption consent, closes admission/drains/stops normal runtime; **no write approval**. |
| `POST /admin/module-maintenance/plan` | Builds the complete authoritative review after isolation; approved jobs use reviewed recovery, never silent replanning. |
| `POST /admin/module-maintenance/approve` | Exact authoritative `{planId,backupAcknowledged:true}` and authenticated administrator; process-owned job returns 202. |
| `POST /admin/module-maintenance/resume` | Continue persisted unchanged approval after source/readback/lease checks, without expiring an executing job. |
| `POST /admin/module-maintenance/cancel` | Stop scheduling; before writes restore validated prior files, after possible writes retain maintenance/recovery; no undo. |

Review projections include every planned target/path/patch and the exact logical
approval digest; server-internal `operations[].dependencies`/`effects` proofs are
not transmitted. Durable storage layout is private, not a module contract.
The internal `module-migrations` response contains `sources`, `active`,
`maintenance`, `revision` and `generatedAt`. Per-source entries name the module,
local/managed copy, version, actual world and opaque `scopeKey`, with explicit
state/reason/action and known freshness/counts/digests. Recovery/in-progress state
supersedes prior passing evidence. Restricted composition omits normal source
inventory. This diagnostic key is not approval authority, and the endpoint does
not expose this information through public/player status. A GET cannot authorize
writes or switch sources. No SDK/API contract-version change is required.
Cancellation does not bypass an unknown ordinary-send outcome: durable
`drained:true` is required even before native reconnect/planning. Rejected async
cancellation retains the lease and recovery diagnostic;202 is acceptance of work,
not completion. Admin preparation retry uses the normal lifecycle readiness event
and may finish a freshly verified activation, never authorize a new repair.

An admin maintenance record may contain provisional `initialApproval` identity
while the first approval is being published. It is not a bound job or write
authority. Cancellation/startup reconciles joined storage outside an aborted
computation: an unpublished intent remains safely cancellable; an existing
durable approval retains its original identity/history. Missing/corrupt active
jobs remain gated. Poll the durable mode/busy/failure state after202; neither a
provisional ID nor HTTP acknowledgement establishes migration completion.

During maintenance, legacy mutation endpoints above return 503 rather than
bypassing composition isolation. Use the controller routes. Ordinary player,
module, debug, login and non-maintenance admin routes also return 503. Only
admin authentication/status/recovery and generic public status remain available.
The restricted shell is served directly by Core at `/`, `/admin`, `/admin/modules`
on the configured application port: no Next worker is running. It uses direct
`/admin/...` calls with the same network/origin/session/CSRF/audit policy.

Outside maintenance these are direct Core routes. The normal browser uses `/api/admin/...`
same-origin proxy (not `/admin/api/...`). Diagnostics name the failed phase and
admin remediation, including discovery/read/preparation exceptions; public clients
receive only generic maintenance. Source/catalog/recovery reviews show exact world,
artifact, expiry, target paths and exclusions, without exposing those details publicly.

All mutations retain existing network/origin/admin-auth/CSRF/audit controls.
Archive/catalog dry-run results include `migration`; apply carries `planId`,
`idempotencyKey` and `backupAcknowledged`. Uploaded archives carry these in query
parameters (the request body remains archive bytes). Conflicts/stale approval return
409; world maintenance/readiness returns 503. Backup acknowledgement is mandatory.
`X-SheetDelver-Context-Revision` rejects stale rule-dependent dialogs; after an
upgrade `X-SheetDelver-Runtime` is required for mutation by the current client build.
An observed runtime change, including null-to-first token, requests one browser
reload and does not replace old assets' pinned mutation token. A stale header is 409.
Public `maintenance` contains phase/message only; `runtimeToken` is non-secret.

Migration snapshots additionally fence observed content revisions of writable
world packs and declared read packs, independently of metadata or adapter readiness.
Ingress during reads or before dispatch rejects the stale snapshot. Before intent
this sends nothing; after durable intent the job retains conservative uncertain/
possible-write evidence. Changed dependencies require fresh recovery review and
approval, not automatic replanning or replay. These revisions are Core-internal,
not a new client approval token or a native compare-and-swap guarantee.

`GET /api/system/data` uses `getSystemDataForUser` and a caller-bound read runtime
for non-GMs. Opaque legacy bootstrap caches are full-GM-only, never inferred safe
from cache presence. Legacy `/api/system/scenes` inspection is also full-GM-only;
this does not introduce a player Scene/canvas SDK. Actor detail preserves source
UUID strings and returns a separate authorized `referenceLabels` map.

Extend the existing admin preview/apply flow to report package checks separately
from world migration checks. A required stopped/wrong/unavailable world blocks
apply before file promotion; an admin may use the existing launch flow and rerun
preview. Apply must bind an expiring plan ID to the exact artifact/world/revisions,
use an idempotency key and return an accepted job identity, not premature upgrade
completion. Add authenticated job status and scoped resume/cancel/recovery actions
under existing network/origin/admin-session/CSRF policy. Endpoint names/payloads
are listed above.

World-backed HTTP and realtime paths need a consistent maintenance response/gate,
including delayed dispatch and stale clients; ordinary status and admin recovery
remain available across restart. Public/player status exposes only a bounded
phase/message; document-level migration details remain admin-only. Raw Setting/
Scene documents remain outside the general module surface. Implementers must
specify revision/conflict/expiry errors, projections and lifecycle invalidation
alongside the world-setting hook and upgrade coordinator.

The migration catalog is a module-owned `migration.json` plus versioned
definitions/hooks, not new migration fields in `info.json` or a privileged SDK API.
Bootstrap/recovery must check fresh data even when the durable ledger says complete;
failed/unknown required compatibility holds world readiness with an unavailable
client message and admin-only maintenance reason. Job apply includes acknowledgement
that SheetDelver provides no world backup/restore or migration undo and recommends
backing up through Foundry first. Native-user lockout is outside this contract.

## Native packages and artwork

SDK3.5.0/module-api1.7.0 provides optional `runtime.packages.snapshot()` and
`runtime.artwork.resolve(uuid, kind)`; UI3.3.0 provides `useFoundryPackages()` and
`world:packagesChanged`. Authenticated GET `/api/module-packages` returns a ready
world snapshot or an unavailable reason. GET `/api/module-artwork?uuid=<canonical
Compendium UUID>&kind=image|token` returns resolved `{src, packageId, credit?}`,
none, or unavailable with a reason. Invalid argument shapes receive400; existing
authentication/readiness gates apply. Both responses use no-store.

Request/browser pack lists and artwork reads use current caller pack visibility.
No raw manifests/settings, arbitrary URL fetch or filesystem paths are exposed.
Discovery is not content authorization; artwork resolution is not document
existence validation. Read the source through the authorized document API first.
[ADR-0067](adr/0067-foundry-package-context-and-artwork.md) specifies lifecycle,
asset bounds and native compatibility limits.

### Module-owned display artwork

`SystemAdapter.resolveDisplayArtwork(context, runtime)` optionally returns
`{src, credit?}` or null. Core supplies frozen caller-readable source Actor and
current image provenance with a narrowed read-only runtime and abort signal.
This generic policy hook may use the compendium resolver or module-owned assets.
See the typed example and full lifecycle/access contract in
[MODULE_AUTHORING](MODULE_AUTHORING.md#let-core-surfaces-use-module-owned-display-artwork).

Authenticated no-store GET `/api/display-artwork` accepts `purpose=actor-card`
with `actorId`, or `purpose=combat-portrait|combat-token` with `combatId` and
`combatantId`. It accepts no browser-provided image or source document. Invalid
shapes receive400; session middleware and existing readiness apply. Unauthorized,
absent or failed optional artwork returns `{status:'none'}` without disclosing
hidden documents. A resolved response contains `{status:'resolved',src,credit?,
original}`; `original` is the expanded image URL used to reject stale browser rows.
Manager targets require GM/Assistant and readable Actors; HUD targets respect
hidden/unstarted redaction plus Actor read access. Hook results never mutate
native documents. Current consumers: manager roster and HUD; dashboard unchanged.

The display-artwork hook context includes optional `compendiumSourceUuid` for
verified encounter-owned Actor copies. It is derived from current copy-marker,
encounter registration and folder agreement, never a browser-supplied identity.
It does not grant source-pack access or rewrite native Actor metadata. Modules
should prefer it over native origin fields for these copies.


### Optional compendium reference views (ADR-0068)

Authenticated no-store `GET /api/compendium-reference` accepts either
`combatId=<id>&combatantId=<id>` or `uuid=Compendium.<package>.<pack>.Actor|Item.<id>`
(the latter notation means a typed Actor or Item UUID, not a literal pipe).
Combat targets require an authorized GM/Assistant managed encounter and readable
Actor, then resolve the original pack source using verified copy provenance or
native import origin. The source pack/document must remain readable. Root Actor
and Item references only; embedded, untyped and name-based references are rejected.
The native pack's document type must match the UUID type.

Response: `{ status: 'resolved', moduleId, reference: { uuid, documentType },
title, model }` or `{ status: 'none' }`. Optional `availability=1` omits `model`.
No hook, module decline/error/timeout, missing source or denied source returns
`none` without disclosing private content. Invalid target shape is400; retired
session is401. Source reads and optional preparation have a three-second deadline;
source/context/access are checked again before delivery. The endpoint never
writes. Core UI also requires a matching `referenceViews` declaration before
showing a link. See [authoring contract](MODULE_AUTHORING.md#optional-compendium-reference-viewers).

## Dashboard placement (SDK 3.6.0 / UI 3.4.0)

The optional UI-manifest action `section` selects general Tools (default) or
`gm` for the existing GM/Assistant dashboard section. It adds no REST endpoint or
authorization grant. Invalid sections are rejected; tool/API permissions remain
caller-bound. Module and roll API versions are unchanged. See
[authoring guidance](MODULE_MANIFEST.md#dashboard-placement-sdk-360--ui-340).
## Module settings tabs (SDK 3.7.0 / UI 3.5.0)

The client-only `UIModuleManifest.settingsTabs` contract registers module-owned
panels in Core's HUD Settings modal. It adds no REST endpoint or native Setting
writer. See the [complete registration and panel example](MODULE_MANIFEST.md#settings-tabs-sdk-370--ui-350).
Core owns navigation/accessibility/loading/errors; module APIs retain their
existing authorization. Audience `gm` includes Assistants and controls visibility.

Panels receive `{ signal: AbortSignal, onDirtyChange(dirty: boolean): void }`.
Immediate browser writes use `useModuleSettings`. Staged forms own Save/Discard
and remain dirty after failures. Done closes, while dirty tab/close/Escape actions
offer Continue editing/Discard in a shared top-layer confirmation. Scope loss
aborts/unmounts without saving. Check the signal before writes and after awaits;
aborting cannot undo a dispatched server write.

Schema-backed preferences validate declared types, select choices and optional
numeric/string bounds. `reset(keys?)` removes only declared overrides, requires a
schema and preserves unknown keys/other namespaces. The browser world/module key
format and same-browser account sharing are unchanged. Invalid overrides fall
back without migration. Mutations throw on storage failures; `settings.error`
exposes read/storage errors. Failed writes preserve snapshots and partial resets
publish actual successful removals. Server-backed forms keep their module API
and persistence policy. There is no global reset or synchronized-user store.

Essential adoption requires UI>=3.5 after the supporting Core publication.
Older hosts ignore registration; optional adoption must retain an older entry
point, as Shadowdark does for its site-wide sheet-view preference. The existing
packager keeps one UI ESM bundle; lazy initialization does not promise a separate
network chunk. [ADR0072](adr/0072-module-settings-tabs.md) records acceptance limits.

Settings-tab presentation is Core-owned (ADR0072 R72-02): the module supplies
semantic content/widgets and layout, while SurfaceHost retains SDK identity
without mounting module CSS scope. Automatic Core styles cover text and controls
in dark/light themes. Other module surfaces retain their normal module styling.
Single module tabs omit the group caption; their authored label should identify
the module. Multiple tabs retain a module-title caption.

### System content recheck

`POST /admin/lifecycle/:moduleId/recheck-content` (browser proxy: `/api/admin/lifecycle/:moduleId/recheck-content`) accepts `{ "worldId": "…" }`
for the selected integration and currently observed world. It requires Admin
session, CSRF, mutation rate limiting and audit logging. Stale/unrelated selection
returns 409 without restarting or preparing that world. The existing world recovery
owner re-reads native metadata and declared contents; migration and integrity gates
remain in force. A successful response means recovery completed, not that every
supplemental pack is available. Closely spaced rechecks may wait for Foundry’s
world-read cooldown within the existing bounded snapshot timeout; no native write
is retried and no process restart is needed. Refresh lifecycle diagnostics afterward.

The Admin lifecycle response includes `contentWorldId` and `contentAvailability`.
`present` describes native catalog presence, not hydration, script execution or player
entitlement. Unavailable supplemental packs are excluded; essential failures retain
preparation diagnostics. Public discovery and request-bound reads still apply native
caller permissions and current-world fences.

For a selected, available integration with supported categories and a current world
context, lifecycle also returns optional `contentSelections`: an opaque `revision`,
review `issues`, and category labels, modes, defaults, effective `packIds`,
`needsReview` and candidate labels/statuses. This is Admin-only configuration metadata.

`POST /admin/lifecycle/:moduleId/content-selections` (browser proxy prefix `/api/admin`)
accepts `{ "worldId": "…", "revision": "…", "selections": [{ "categoryId": "gear",
"packIds": ["provider.pack"] }] }`. It uses the same Admin session, CSRF, audit and
mutation limiter. Only declared category candidates are accepted. The revision fences
world/runtime, source, context and preference changes; stale or overlapping saves
return 409, and invalid choices return 400. No mutation is automatically replayed.

Successful saves persist world-scoped choices and run existing world recovery without
a process restart. Response `{ "success": true, "saved": true }` means recovery
finished; optional pack/schema failures still appear in lifecycle diagnostics. A 409
with `saved: true` means choices persisted but recovery failed or runtime changed:
refresh diagnostics and recheck content rather than repeating the save. Required
maintenance gates remain owned by their original workflows. No new migration approval
or native package installation is granted.

The shared rich-text UI contract is UI extension3.7 (SDK3.9). No REST route changes
are required: editor callbacks must return their existing authenticated mutation
Promise. Rejected persistence keeps the local draft and does not imply a successful
write or trigger automatic replay.

### Preserving an effect ID on creation

`runtime.documents.effects.create(parent, data, { keepId: true })` (SDK3.9 /
module-api1.8) preserves a supplied16-character alphanumeric `data._id`. This narrow
`EffectCreateOptions` flag applies only to creation; omitted/false keeps native random
ID behavior. Parent ownership is checked before dispatch and after the collision read.
Malformed IDs report validation; existing sibling IDs report conflict. Core forwards
only keepId, not arbitrary native operation options. The native acknowledgement must
contain the requested ID. A mismatched/missing acknowledgement reports conflict with
refresh guidance; the result may be uncertain, so do not automatically retry.
No update/upsert or delete-all-dependent behavior is implied. This capability
shipped in Core 0.24.0. Its disposable local-world acceptance is recorded in
[ADR-0081](adr/0081-system-contracts-sdk-and-administration.md); it does not establish
production or all-system acceptance.
