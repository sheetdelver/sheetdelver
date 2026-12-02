# System integration installation, activation and recovery

Core manages packages independently of the world they serve. Installing or
updating an unrelated module does not restart the running world or perform its
world-data checks. Package integrity, permissions, trust and compatibility checks
still apply. See [ADR-0079](adr/0079-module-installation-and-world-activation.md).

Newly discovered or installed modules start **disabled**. An Admin must explicitly
choose **Enable** for the intended source. Rescans and restarts preserve saved
enable/disable choices; they do not reset existing modules to the new default.
Disabling the module serving the current world triggers a supervised restart
and prepares Core's generic support. Unrelated modules and inactive copies do
not restart the world. Enabling its module again uses the normal activation path.
An unfinished approved maintenance job still requires its recovery procedure.

## What changes the running service?

| Operation | Runtime behavior |
| --- | --- |
| Install/update an unrelated system | Background package operation |
| Update a managed copy while its local copy is selected | Background package operation; local selection is preserved |
| Change a serving source or its dependency | Coordinated restart; applicable world migration approval remains required |
| Install while no world is active | Package checks only; world checks occur on later activation |
| Rescan unchanged sources | Refresh inventory; preserve loaded adapters |
| Change a source whose code was loaded earlier | Restart when that source next activates, before reusing its code |

A temporary Foundry disconnection does not make a retained world irrelevant.
Explicit Foundry system declarations participate in impact detection; legacy
integrations retain ID/alias matching. Package
commands and world activation are serialized; normal world reads are not put
into maintenance for unrelated package work.

Installed files, selected source/enabled intent, and world readiness are distinct.
An enabled module for another system is not a live runtime. A migration catalog
alone does not mean installation requires maintenance. Explicitly reviewing an
inactive source can still produce a world plan; this does not select or activate
that source. World writes always require the existing exact review and approval.

## Recover local development sources

In **Admin → Systems → Installed**, use **Rescan sources** after moving, restoring
or editing a checkout. **Refresh** only reloads the current inventory/status.

A missing selected source stays unavailable; Core does not silently select its
managed sibling. Restore the directory and rescan, or deliberately select another
valid source. **Forget missing source** removes only the unavailable local record.
It does not delete files, managed installation metadata or migration history.
If forgetting leaves only a managed sibling, that sibling remains disabled until
explicitly enabled. Present invalid directories must be corrected or moved outside
`local/modules` before their discovery records can be forgotten.

In development, the manager checks local UI entry paths every second and updates
the generated client imports after a directory is added, renamed, removed or
restored. Identity and entry paths come from validated `info.json`; missing
required entries or a manifest/directory mismatch are reported and excluded. Next.js recompiles without a Core restart or an Admin-page request.
An in-progress compilation can briefly show an error before reconciliation; a
real source-code/import error still needs correction. Admin **Rescan sources**
remains responsible for backend inventory. Neither operation enables modules.
Production managed modules use runtime artifacts and do not run this monitor.

## Repair managed installations

An existing artifact record with missing package files can be repaired through
**Upgrade** with a verified replacement archive. A directory without an artifact
record uses **Install**. The preview identifies incomplete installation metadata
or files. Existing permission, trust, version-pin and lock policies still apply.
Removing a managed sibling preserves the local checkout and its enabled intent.

Package-only operations retain previous files and both metadata snapshots until
commit. A write-ahead receipt at `<DATA_DIR>/modules/package-transaction.json`
allows discovery to restore an interrupted operation before loading module code.
World-migration jobs keep their separate durable journal and recovery controls;
package rollback does not undo Foundry data writes. Resolved staging directories
may remain after a cleanup error under the configured distribution archive directory.

Lifecycle and artifact metadata use atomic file replacement. Malformed existing
state is reported instead of treated as an empty install. Preserve the damaged
file and restore a verified backup before rescanning; do not delete state to
silence an error, since that would lose source and enabled intent. An unreadable
transaction receipt, a missing previous package, or package files changed after
the interrupted operation requires inspection of the retained recovery files. Core does not claim a rollback it cannot prove.

## Choose the appropriate recovery action

- **Rescan sources / Forget missing source** repairs local inventory, preserving
  files and migration history. It does not erase a live system's world state.
- **Recheck world content** refreshes the selected integration through normal world
  recovery after correcting its Foundry providers. See
  [native prerequisites and content](CONFIGURATION.md#system-integrations-and-native-prerequisites).
- **Clean retained package files** applies to a completed upgrade job. Its confirmation
  removes that job's retained deployment files, preserving the journal and world data.
  This is not a world backup or undo operation.
- **Cache → Refresh** reloads cache information. It does not clear cached documents.

Do not delete archive/staging folders merely because they appear old or unused.
An unfinished transaction or maintenance job may still need them. Use its reviewed
recovery flow; preserve the files when their ownership is unclear. Application
configuration remains in [settings YAML and environment](CONFIGURATION.md), while
native world rules remain in Foundry and player preferences in their settings UI.

## Boundaries

Core owns discovery, package recovery, selection and activation. Modules retain
system rules; the [manifest guide](MODULE_MANIFEST.md) describes native requirements
and the legacy transition. Public `/modules` routes and storage paths retain their
existing names. There is no general
adapter hot reload: Node can retain imported dependency graphs even after a
registry cache clear. Changed previously imported code therefore requires a
supervised restart at relevant activation. Unrelated browser invalidations clear
only the named module's cached manifest and styles.
