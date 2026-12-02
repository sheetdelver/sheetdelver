import { readModuleStore, writeModuleStore } from '../persistence/jsonStore';
import path from 'node:path';
import { getModulesDataDir } from '@core/paths';
import { LegacyModuleSourceCategory, ModuleLifecycleStatus, ModuleSourceCategory } from '@shared/types/modules';
import type { ModuleContractDiagnostic, ModuleCoreConstraintDiagnostic } from './compatibilityResolver';
import { parseModuleId, requireModuleId } from '@shared/security/moduleId';

export type { ModuleLifecycleStatus };

/** Admin-visible packaged-artifact diagnostic from the managed install audit. */
export interface ModuleArtifactHealthDiagnostic {
    code: string;
    message: string;
    severity: 'warning' | 'error';
}

/**
 * Validation is stored both on the active lifecycle record and per source.
 * Artifact diagnostics live here so the admin can compare local vs managed state.
 */
export interface ModuleLifecycleValidation {
    manifestValid: boolean;
    validationErrors?: string[];
    compatible: boolean;
    coreVersion: string;
    requiredCoreVersion?: string;
    requiredApiContracts?: Record<string, string>;
    providedApiContracts?: Record<string, string>;
    coreDiagnostics?: ModuleCoreConstraintDiagnostic[];
    contractDiagnostics?: ModuleContractDiagnostic[];
    /** Warning-only drift stays loadable; error diagnostics block enable/switch. */
    artifactDiagnostics?: ModuleArtifactHealthDiagnostic[];
}

export interface ModuleSourceState {
    status: ModuleLifecycleStatus;
    enabled: boolean;
    reason?: string;
    validation?: ModuleLifecycleValidation;
    health?: {
        errorCount: number;
        lastError: string;
        lastErrorAt: number;
    };
}

export interface ModuleLifecycleRecord {
    moduleId: string;
    title: string;
    directory: string;
    /** Which source is currently active: ModuleSourceCategory.Managed = managed install, ModuleSourceCategory.Local = dev source. */
    activeSource?: ModuleSourceCategory;
    /** Path to the local dev version, if one exists alongside a managed install. */
    localDirectory?: string;
    /** Persisted enabled state for each source — preserved when switching between them. */
    localEnabled?: boolean;
    managedEnabled?: boolean;
    status: ModuleLifecycleStatus;
    enabled: boolean;
    trust?: { tier: string };
    reason?: string;
    validation?: ModuleLifecycleValidation;
    health?: {
        errorCount: number;
        lastError: string;
        lastErrorAt: number;
    };
    sourceStates?: Partial<Record<ModuleSourceCategory, ModuleSourceState>>;
    firstSeenAt: number;
    lastSeenAt: number;
    updatedAt: number;
}

export interface ModuleLifecycleStore {
    version: 1;
    modules: Record<string, ModuleLifecycleRecord>;
}

export interface DiscoveredModuleInput {
    moduleId: string;
    title: string;
    directory: string;
}

export function createEmptyLifecycleStore(): ModuleLifecycleStore {
    return {
        version: 1,
        modules: {}
    };
}

export function getDefaultLifecycleStateFilePath(): string {
    return path.join(getModulesDataDir(), 'state.json');
}

function isValidStatus(value: unknown): value is ModuleLifecycleStatus {
    return value === 'discovered'
    || value === 'installed'
        || value === 'validated'
        || value === 'enabled'
        || value === 'disabled'
        || value === 'incompatible'
    || value === 'errored'
    || value === 'upgrading'
    || value === 'uninstalling'
    || value === 'removed';
}

function isValidRecord(value: unknown): value is ModuleLifecycleRecord {
    if (!value || typeof value !== 'object') return false;

    const record = value as Partial<ModuleLifecycleRecord>;
    return parseModuleId(record.moduleId) !== null
        && typeof record.title === 'string'
        && typeof record.directory === 'string'
        && isValidStatus(record.status)
        && typeof record.enabled === 'boolean'
        && (record.localEnabled === undefined || typeof record.localEnabled === 'boolean')
        && (record.managedEnabled === undefined || typeof record.managedEnabled === 'boolean')
        && (record.localDirectory === undefined || typeof record.localDirectory === 'string')
        && (record.activeSource === undefined || ['local', 'managed', 'data', 'built-in'].includes(record.activeSource))
        && (record.sourceStates === undefined || (record.sourceStates !== null && typeof record.sourceStates === 'object' && !Array.isArray(record.sourceStates)
            && Object.values(record.sourceStates).every(state => state && isValidStatus(state.status) && typeof state.enabled === 'boolean')))
        && (record.trust === undefined || (typeof record.trust === 'object' && typeof record.trust.tier === 'string'))
        && (
            record.health === undefined
            || (
                typeof record.health === 'object'
                && record.health !== null
                && typeof record.health.errorCount === 'number'
                && typeof record.health.lastError === 'string'
                && typeof record.health.lastErrorAt === 'number'
            )
        )
        && typeof record.firstSeenAt === 'number'
        && typeof record.lastSeenAt === 'number'
        && typeof record.updatedAt === 'number';
}

function normalizeSourceCategory(value: unknown): ModuleSourceCategory | undefined {
    if (value === ModuleSourceCategory.Local) return ModuleSourceCategory.Local;
    if (value === ModuleSourceCategory.Managed || value === LegacyModuleSourceCategory.ManagedData) {
        return ModuleSourceCategory.Managed;
    }
    // "built-in" was an old registry source that no longer maps to a runtime module location.
    return undefined;
}

function normalizeSourceStates(
    sourceStates: ModuleLifecycleRecord['sourceStates'] | Record<string, ModuleSourceState> | undefined,
): ModuleLifecycleRecord['sourceStates'] | undefined {
    if (!sourceStates) return undefined;

    const normalized: Partial<Record<ModuleSourceCategory, ModuleSourceState>> = {};
    const localState = sourceStates[ModuleSourceCategory.Local];
    const managedState = sourceStates[ModuleSourceCategory.Managed]
        ?? (sourceStates as Record<string, ModuleSourceState | undefined>)[LegacyModuleSourceCategory.ManagedData];

    if (localState) normalized[ModuleSourceCategory.Local] = localState;
    if (managedState) normalized[ModuleSourceCategory.Managed] = managedState;

    return Object.keys(normalized).length > 0 ? normalized : undefined;
}

function normalizeLifecycleRecord(record: ModuleLifecycleRecord): ModuleLifecycleRecord {
    return {
        ...record,
        activeSource: normalizeSourceCategory(record.activeSource),
        sourceStates: normalizeSourceStates(record.sourceStates),
    };
}

export interface ModuleLifecycleClassificationInput {
    status: ModuleLifecycleStatus;
    enabled: boolean;
    reason?: string;
    manifestValid: boolean;
    validationErrors?: string[];
    compatible: boolean;
    coreVersion: string;
    requiredCoreVersion?: string;
    requiredApiContracts?: Record<string, string>;
    providedApiContracts?: Record<string, string>;
    coreDiagnostics?: ModuleCoreConstraintDiagnostic[];
    contractDiagnostics?: ModuleContractDiagnostic[];
    artifactDiagnostics?: ModuleArtifactHealthDiagnostic[];
    activeSource?: ModuleSourceCategory;
    clearHealth?: boolean;
    /** Classification can block execution without changing operator preference. */
    preserveIntent?: boolean;
}

export function decodeLifecycleStore(value: unknown): ModuleLifecycleStore {
    const parsed = value as Partial<ModuleLifecycleStore> | null;
    if (!parsed || parsed.version !== 1 || !parsed.modules || typeof parsed.modules !== 'object' || Array.isArray(parsed.modules)) {
        throw new Error('Invalid lifecycle store');
    }
    const modules: Record<string, ModuleLifecycleRecord> = {};
    for (const [id, record] of Object.entries(parsed.modules)) {
        const canonicalKey = parseModuleId(id);
        if (!canonicalKey || !isValidRecord(record) || canonicalKey !== parseModuleId(record.moduleId)) {
            throw new Error('Invalid lifecycle record');
        }
        modules[canonicalKey] = normalizeLifecycleRecord({ ...record, moduleId: canonicalKey });
    }
    return { version: 1, modules };
}

export function loadLifecycleStore(stateFilePath = getDefaultLifecycleStateFilePath()): ModuleLifecycleStore {
    return readModuleStore(stateFilePath, createEmptyLifecycleStore, decodeLifecycleStore);
}

export function saveLifecycleStore(store: ModuleLifecycleStore, stateFilePath = getDefaultLifecycleStateFilePath()): void {
    writeModuleStore(stateFilePath, store);
}

export function upsertDiscoveredModule(
    store: ModuleLifecycleStore,
    discovered: DiscoveredModuleInput,
    now = Date.now()
): ModuleLifecycleRecord {
    const moduleId = requireModuleId(discovered.moduleId);
    const existing = store.modules[moduleId];

    if (existing) {
        const next: ModuleLifecycleRecord = {
            ...existing,
            title: discovered.title,
            directory: discovered.directory,
            lastSeenAt: now,
            updatedAt: now
        };
        store.modules[moduleId] = next;
        return next;
    }

    const created: ModuleLifecycleRecord = {
        moduleId,
        title: discovered.title,
        directory: discovered.directory,
        status: ModuleLifecycleStatus.Discovered,
        enabled: false,
        firstSeenAt: now,
        lastSeenAt: now,
        updatedAt: now
    };

    store.modules[moduleId] = created;
    return created;
}

export { ModuleSourceCategory };

export function applyLifecycleClassification(
    store: ModuleLifecycleStore,
    moduleId: string,
    source: ModuleSourceCategory,
    classification: ModuleLifecycleClassificationInput,
    now = Date.now()
): ModuleLifecycleRecord | null {
    const id = parseModuleId(moduleId);
    if (!id) return null;
    const existing = store.modules[id];
    if (!existing) return null;

    const sourceStates = existing.sourceStates || {};
    const existingSourceState = sourceStates[source] || ({} as Partial<ModuleSourceState>);

    const newSourceState: ModuleSourceState = {
        status: classification.status,
        enabled: classification.enabled,
        reason: classification.reason,
        validation: {
            manifestValid: classification.manifestValid,
            validationErrors: classification.validationErrors,
            compatible: classification.compatible,
            coreVersion: classification.coreVersion,
            requiredCoreVersion: classification.requiredCoreVersion,
            requiredApiContracts: classification.requiredApiContracts,
            providedApiContracts: classification.providedApiContracts,
            coreDiagnostics: classification.coreDiagnostics,
            contractDiagnostics: classification.contractDiagnostics,
            artifactDiagnostics: classification.artifactDiagnostics,
        },
        health: classification.clearHealth ? undefined : existingSourceState.health
    };

    const nextSourceStates = {
        ...sourceStates,
        [source]: newSourceState
    };

    const next: ModuleLifecycleRecord = {
        ...existing,
        sourceStates: nextSourceStates,
        updatedAt: now
    };

    // Keep the compatibility flags synchronized with the source-specific state.
    // Bootstrap and the admin UI both consume these fields while old lifecycle
    // records are migrated in place.
    const preserveIntent = classification.preserveIntent ?? classification.status === ModuleLifecycleStatus.Incompatible;
    if (source === ModuleSourceCategory.Local) next.localEnabled = preserveIntent
        ? existing.localEnabled ?? existing.enabled : classification.enabled;
    else if (source === ModuleSourceCategory.Managed) next.managedEnabled = preserveIntent
        ? existing.managedEnabled ?? existing.enabled : classification.enabled;

    const activeSource = classification.activeSource ?? existing.activeSource ?? source;
    next.activeSource = activeSource;

    if (source === activeSource) {
        next.status = classification.status;
        next.enabled = classification.enabled;
        next.reason = classification.reason;
        next.validation = newSourceState.validation;
        if (classification.clearHealth) {
            next.health = undefined;
        }
    }

    store.modules[id] = next;
    return next;
}

export function getLifecycleRecords(store: ModuleLifecycleStore): ModuleLifecycleRecord[] {
    return Object.values(store.modules).sort((a, b) => a.moduleId.localeCompare(b.moduleId));
}

/** Browser diagnostics never change operator enablement or executable health. */
export function recordLifecycleUiDiagnostic(
    store: ModuleLifecycleStore, moduleId: string, message: string, now = Date.now(),
): ModuleLifecycleRecord | null {
    const id = parseModuleId(moduleId);
    const existing = id ? store.modules[id] : undefined;
    if (!existing?.enabled || !existing.activeSource) return null;
    const source = existing.sourceStates?.[existing.activeSource];
    const health = {
        errorCount: (source?.health?.errorCount ?? existing.health?.errorCount ?? 0) + 1,
        lastError: message,
        lastErrorAt: now,
    };
    const next = { ...existing, health, updatedAt: now,
        sourceStates: { ...existing.sourceStates, [existing.activeSource]: {
            ...(source ?? { status: existing.status, enabled: existing.enabled }), health,
        } },
    };
    store.modules[id!] = next;
    return next;
}

export function recordLifecycleRuntimeFailure(
    store: ModuleLifecycleStore,
    moduleId: string,
    errorMessage: string,
    now = Date.now()
): ModuleLifecycleRecord | null {
    const id = parseModuleId(moduleId);
    if (!id) return null;
    const existing = store.modules[id];
    if (!existing) return null;

    const activeSourceState = existing.activeSource
        ? existing.sourceStates?.[existing.activeSource]
        : undefined;
    // Once source-specific state exists, its counter is authoritative and must
    // not inherit failures from a previously active local or managed source.
    const previousErrorCount = activeSourceState
        ? activeSourceState.health?.errorCount || 0
        : existing.health?.errorCount || 0;
    const newHealth = {
        errorCount: previousErrorCount + 1,
        lastError: errorMessage,
        lastErrorAt: now,
    };

    if (existing.activeSource === ModuleSourceCategory.Local) {
        const sourceStates = existing.sourceStates || {};
        const existingSourceState = sourceStates[ModuleSourceCategory.Local];
        const next: ModuleLifecycleRecord = {
            ...existing,
            // Local source is a live development workspace. Runtime failures are
            // diagnostics for the developer and never override operator enablement.
            health: newHealth,
            updatedAt: now,
            sourceStates: {
                ...sourceStates,
                [ModuleSourceCategory.Local]: {
                    ...(existingSourceState || {
                        status: existing.status,
                        enabled: existing.enabled,
                    }),
                    health: newHealth,
                },
            },
        };

        store.modules[id] = next;
        return next;
    }

    const next: ModuleLifecycleRecord = {
        ...existing,
        status: 'errored',
        enabled: false,
        reason: `Runtime failure: ${errorMessage}`,
        health: newHealth,
        updatedAt: now,
    };

    // A runtime failure disables only the source that actually failed. Keeping
    // this flag aligned prevents a restart from reviving or mislabelling it.
    if (existing.activeSource === ModuleSourceCategory.Managed) next.managedEnabled = false;

    if (existing.activeSource) {
        const sourceStates = next.sourceStates || {};
        const existingSourceState = sourceStates[existing.activeSource] || {
            status: 'errored',
            enabled: false,
        };
        next.sourceStates = {
            ...sourceStates,
            [existing.activeSource]: {
                ...existingSourceState,
                status: 'errored',
                enabled: false,
                reason: `Runtime failure: ${errorMessage}`,
                health: newHealth
            }
        };
    }

    store.modules[id] = next;
    return next;
}
