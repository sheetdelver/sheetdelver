import { logger } from '@shared/utils/logger';
import fs from 'node:fs';
import path from 'node:path';
import { getModulesDataDir } from '@core/paths';
import type { ModulePermissionDeclaration, ModuleTrustDeclaration } from './types';
import {
    type ModuleLifecycleRecord,
    type ModuleLifecycleStatus,
    type ModuleLifecycleStore,
    saveLifecycleStore,
} from '../lifecycle/lifecycle';
import { assertTransition, checkTransition, isTransientStatus } from '../lifecycle/transitions';
import {
    type ModuleArtifactStore,
    saveArtifactStore,
    upsertArtifact,
    removeArtifact,
    getArtifact,
} from '../distribution/artifactStore';
import {
    getRemoteModuleDistributionDenial,
    isRemoteModuleSourceRef,
} from '../security/remoteDistributionPolicy';
import { parseModuleId } from '@shared/security/moduleId';

/**
 * Minimal artifact metadata stored separately from runtime lifecycle state.
 * Tracks what was installed — version, source, and optional integrity hash.
 */
export interface ModuleArtifactMetadata {
    moduleId: string;
    version: string;
    source: string;
    installedAt: number;
    integrity?: string;
    signature?: string;
    permissions?: ModulePermissionDeclaration;
    trust?: ModuleTrustDeclaration;
    sourceProfileId?: string;
    updatePolicy?: ModuleUpdatePolicy;
}

export interface ModuleUpdatePolicy {
    locked: boolean;
    pinnedVersion?: string;
}

export function getUpdatePolicyBlockReason(
    artifact: ModuleArtifactMetadata | undefined,
    targetVersion: string,
): string | undefined {
    if (!artifact) return undefined;
    const policy = artifact?.updatePolicy;
    if (policy?.locked) {
        return `Module "${artifact.moduleId}" is locked and cannot be upgraded`;
    }
    if (policy?.pinnedVersion && policy.pinnedVersion !== targetVersion) {
        return `Module "${artifact.moduleId}" is pinned to v${policy.pinnedVersion}; requested v${targetVersion}`;
    }
    return undefined;
}

/**
 * Result returned from any manager operation.
 */
export interface ManagerOperationResult {
    jobId?: string;
    accepted?: boolean;
    restartRequired?: boolean;
    success: boolean;
    moduleId: string;
    operation: ManagerOperation;
    previousStatus?: ModuleLifecycleStatus;
    newStatus?: ModuleLifecycleStatus;
    errorCode?: ManagerErrorCode;
    error?: string;
}

export type ManagerOperation =
    | 'install'
    | 'uninstall'
    | 'upgrade'
    | 'validate'
    | 'enable'
    | 'disable';

/**
 * Check whether a manager operation can begin on a module.
 * Rejects operations on transient or terminal states.
 */
export function checkOperationPrecondition(
    moduleId: string,
    record: ModuleLifecycleRecord,
    operation: ManagerOperation
): { allowed: boolean; reason?: string } {
    // Block any operation on a module already in a transient (in-flight) state
    if (isTransientStatus(record.status)) {
        return {
            allowed: false,
            reason: `Module "${moduleId}" is currently in "${record.status}" state. Wait for it to complete before retrying.`,
        };
    }

    // Map operations to their required transitions to pre-validate
    const requiredTransition = OPERATION_TRANSITIONS[operation];
    if (!requiredTransition) {
        return { allowed: true };
    }

    const result = checkTransition(record.status, requiredTransition);
    if (!result.allowed) {
        return { allowed: false, reason: result.reason };
    }

    return { allowed: true };
}

/**
 * The "entry" transition each operation initiates.
 * Validate + enable/disable have no single fixed target (context-dependent).
 */
const OPERATION_TRANSITIONS: Partial<Record<ManagerOperation, ModuleLifecycleStatus>> = {
    install: 'installed',
    uninstall: 'uninstalling',
    upgrade: 'upgrading',
};

/**
 * Apply a transition to a lifecycle record and return the updated record.
 * Validates the transition policy before applying.
 * Does NOT persist—caller is responsible for saving the store.
 */
export function applyManagerTransition(
    record: ModuleLifecycleRecord,
    to: ModuleLifecycleStatus,
    reason?: string,
    now = Date.now()
): ModuleLifecycleRecord {
    assertTransition(record.moduleId, record.status, to);

    const enabled = to === 'enabled';
    const disabledOrTerminal =
        to === 'disabled' || to === 'errored' || to === 'uninstalling' || to === 'removed';

    return {
        ...record,
        status: to,
        enabled: enabled ? true : disabledOrTerminal ? false : record.enabled,
        reason,
        updatedAt: now,
    };
}

/**
 * Build a success ManagerOperationResult.
 */
export function operationSuccess(
    moduleId: string,
    operation: ManagerOperation,
    previousStatus: ModuleLifecycleStatus,
    newStatus: ModuleLifecycleStatus
): ManagerOperationResult {
    return { success: true, moduleId, operation, previousStatus, newStatus };
}

/**
 * Build a failure ManagerOperationResult.
 */
export function operationFailure(
    moduleId: string,
    operation: ManagerOperation,
    error: string,
    previousStatus?: ModuleLifecycleStatus,
    errorCode: ManagerErrorCode = 'internal'
): ManagerOperationResult {
    logger.warn(`[ModuleManager] Operation "${operation}" failed for "${moduleId}": ${error}`);
    return { success: false, moduleId, operation, previousStatus, errorCode, error };
}

// ---------------------------------------------------------------------------
// Structured error model
// ---------------------------------------------------------------------------

export type ManagerErrorCode =
    | 'invalid-module-id'
    | 'module-not-found'
    | 'remote-module-distribution-disabled'
    | 'source-resolution-failed'
    | 'precondition-failed'
    | 'transition-rejected'
    | 'trust-policy-blocked'
    | 'artifact-verification-failed'
    | 'permission-escalation-requires-approval'
    | 'update-policy-blocked'
    | 'unmanaged-module-protection'
    | 'artifact-missing'
    | 'validation-failed'
    | 'rollback-applied'
    | 'internal';

export class ManagerOperationError extends Error {
    readonly code: ManagerErrorCode;
    readonly moduleId: string;
    readonly operation: ManagerOperation;
    readonly previousStatus: ModuleLifecycleStatus | undefined;

    constructor(
        code: ManagerErrorCode,
        moduleId: string,
        operation: ManagerOperation,
        message: string,
        previousStatus?: ModuleLifecycleStatus
    ) {
        super(message);
        this.name = 'ManagerOperationError';
        this.code = code;
        this.moduleId = moduleId;
        this.operation = operation;
        this.previousStatus = previousStatus;
    }
}

// ---------------------------------------------------------------------------
// Install operation
// discovered → installed → validated (stub hook)
// Rolls back to 'discovered' on failure.
// ---------------------------------------------------------------------------

export interface InstallModuleInput {
    moduleId: string;
    source: string;
    version: string;
    integrity?: string;
    signature?: string;
    permissions?: ModulePermissionDeclaration;
    trust?: ModuleTrustDeclaration;
    sourceProfileId?: string;
    updatePolicy?: ModuleUpdatePolicy;
    preverifiedArtifact?: boolean;
}

export async function installModule(
    moduleId: string,
    input: InstallModuleInput,
    lifecycleStore: ModuleLifecycleStore,
    artifactStore: ModuleArtifactStore,
    now = Date.now(),
    lifecycleStateFilePath?: string,
    artifactStoreFilePath?: string
): Promise<ManagerOperationResult> {
    const id = parseModuleId(moduleId);
    if (!id) return operationFailure('invalid', 'install', 'Invalid module ID', undefined, 'invalid-module-id');

    // Defense in depth for internal callers: the managed facade normally
    // rejects this source before reaching the transaction boundary.
    if (isRemoteModuleSourceRef(input.source) && !input.preverifiedArtifact) {
        const denial = getRemoteModuleDistributionDenial();
        return operationFailure(id, 'install', denial.message, undefined, denial.code);
    }

    let record = lifecycleStore.modules[id];

    if (!record) {
        // Module is completely new to this system (likely a remote install). Create a default discovered record.
        record = {
            moduleId: id,
            title: id,
            directory: path.join(getModulesDataDir(), id),
            firstSeenAt: now,
            lastSeenAt: now,
            status: 'discovered',
            enabled: false,
            updatedAt: Date.now(),
        } as ModuleLifecycleRecord;
        lifecycleStore.modules[id] = record;
    }

    const pre = checkOperationPrecondition(id, record, 'install');
    if (!pre.allowed) {
        return operationFailure(id, 'install', pre.reason ?? 'Precondition failed', record.status, 'precondition-failed');
    }

    const previousStatus = record.status;

    try {
        // discovered → installed
        const installed = applyManagerTransition(record, 'installed', 'Install initiated', now);
        lifecycleStore.modules[id] = installed;

        upsertArtifact(artifactStore, {
            moduleId: id,
            source: input.source,
            version: input.version,
            installedAt: now,
            integrity: input.integrity,
            signature: input.signature,
            permissions: input.permissions,
            trust: input.trust,
            sourceProfileId: input.sourceProfileId,
            updatePolicy: input.updatePolicy,
        });

        // installed → validated (no-op validate hook; real validation wired in Slice C)
        const validated = applyManagerTransition(installed, 'validated', 'Post-install validation passed', now);
        lifecycleStore.modules[id] = validated;

        saveLifecycleStore(lifecycleStore, lifecycleStateFilePath);
        saveArtifactStore(artifactStore, artifactStoreFilePath);

        logger.info(`[ModuleManager] Installed module "${id}" (v${input.version})`);
        return operationSuccess(id, 'install', previousStatus, validated.status);
    } catch (err) {
        // Rollback: restore prior record and remove any partial artifact
        lifecycleStore.modules[id] = { ...record, updatedAt: now };
        removeArtifact(artifactStore, id);
        saveLifecycleStore(lifecycleStore, lifecycleStateFilePath);
        saveArtifactStore(artifactStore, artifactStoreFilePath);

        const message = err instanceof Error ? err.message : String(err);
        logger.warn(`[ModuleManager] Install rolled back for "${id}": ${message}`);
        return operationFailure(id, 'install', `Install failed (rolled back): ${message}`, previousStatus, 'rollback-applied');
    }
}

// ---------------------------------------------------------------------------
// Uninstall operation
// disabled | installed | validated → uninstalling → removed
// Rolls back to prior status on failure.
// ---------------------------------------------------------------------------

export function uninstallModule(
    moduleId: string,
    lifecycleStore: ModuleLifecycleStore,
    artifactStore: ModuleArtifactStore,
    now = Date.now(),
    lifecycleStateFilePath?: string,
    artifactStoreFilePath?: string
): ManagerOperationResult {
    const id = parseModuleId(moduleId);
    if (!id) return operationFailure('invalid', 'uninstall', 'Invalid module ID', undefined, 'invalid-module-id');
    const record = lifecycleStore.modules[id];

    if (!record) {
        return operationFailure(id, 'uninstall', 'Module record not found in lifecycle store', undefined, 'module-not-found');
    }
    const artifact = getArtifact(artifactStore, id);
    if (artifact?.updatePolicy?.locked) {
        return operationFailure(
            id,
            'uninstall',
            `Module "${id}" is locked and cannot be uninstalled`,
            record.status,
            'update-policy-blocked',
        );
    }

    const pre = checkOperationPrecondition(id, record, 'uninstall');
    if (!pre.allowed) {
        return operationFailure(id, 'uninstall', pre.reason ?? 'Precondition failed', record.status, 'precondition-failed');
    }

    const previousStatus = record.status;

    try {
        const uninstalling = applyManagerTransition(record, 'uninstalling', 'Uninstall initiated', now);
        lifecycleStore.modules[id] = uninstalling;
        saveLifecycleStore(lifecycleStore, lifecycleStateFilePath);

        // Remove artifact metadata
        removeArtifact(artifactStore, id);
        saveArtifactStore(artifactStore, artifactStoreFilePath);

        // Fully purge the record from lifecycle store instead of keeping a 'removed' stub
        delete lifecycleStore.modules[id];
        saveLifecycleStore(lifecycleStore, lifecycleStateFilePath);

        logger.info(`[ModuleManager] Uninstalled and purged module "${id}"`);
        return operationSuccess(id, 'uninstall', previousStatus, 'removed');
    } catch (err) {
        // Restore both halves; never report rollback while losing installation metadata.
        lifecycleStore.modules[id] = { ...record, updatedAt: now };
        if (artifact) upsertArtifact(artifactStore, artifact);
        saveArtifactStore(artifactStore, artifactStoreFilePath);
        saveLifecycleStore(lifecycleStore, lifecycleStateFilePath);

        const message = err instanceof Error ? err.message : String(err);
        logger.warn(`[ModuleManager] Uninstall rolled back for "${id}": ${message}`);
        return operationFailure(id, 'uninstall', `Uninstall failed (rolled back): ${message}`, previousStatus, 'rollback-applied');
    }
}

// ---------------------------------------------------------------------------
// Upgrade operation
// enabled | disabled | validated → upgrading → validated
// Rolls back to prior status + prior artifact on failure.
// ---------------------------------------------------------------------------

export interface UpgradeModuleInput {
    source: string;
    targetVersion: string;
    integrity?: string;
    signature?: string;
    permissions?: ModulePermissionDeclaration;
    trust?: ModuleTrustDeclaration;
    sourceProfileId?: string;
    updatePolicy?: ModuleUpdatePolicy;
    preverifiedArtifact?: boolean;
}

export async function upgradeModule(
    moduleId: string,
    input: UpgradeModuleInput,
    lifecycleStore: ModuleLifecycleStore,
    artifactStore: ModuleArtifactStore,
    now = Date.now(),
    lifecycleStateFilePath?: string,
    artifactStoreFilePath?: string
): Promise<ManagerOperationResult> {
    const id = parseModuleId(moduleId);
    if (!id) return operationFailure('invalid', 'upgrade', 'Invalid module ID', undefined, 'invalid-module-id');

    // Keep direct internal imports from reactivating the dormant fetch path.
    if (isRemoteModuleSourceRef(input.source) && !input.preverifiedArtifact) {
        const denial = getRemoteModuleDistributionDenial();
        return operationFailure(id, 'upgrade', denial.message, undefined, denial.code);
    }

    const record = lifecycleStore.modules[id];

    if (!record) {
        return operationFailure(id, 'upgrade', 'Module record not found in lifecycle store', undefined, 'module-not-found');
    }

    const pre = checkOperationPrecondition(id, record, 'upgrade');
    if (!pre.allowed) {
        return operationFailure(id, 'upgrade', pre.reason ?? 'Precondition failed', record.status, 'precondition-failed');
    }

    const previousStatus = record.status;
    const priorArtifact = getArtifact(artifactStore, id);
    if (record.status === 'incompatible') {
        let installedDirectory = false;
        try { installedDirectory = fs.lstatSync(path.join(getModulesDataDir(), id)).isDirectory(); } catch { /* absent */ }
        if (!priorArtifact || !installedDirectory) {
            return operationFailure(id, 'upgrade', 'Incompatible module needs an installed managed directory and artifact record', previousStatus, 'artifact-missing');
        }
    }
    const policyBlockReason = getUpdatePolicyBlockReason(priorArtifact, input.targetVersion);
    if (policyBlockReason) {
        return operationFailure(id, 'upgrade', policyBlockReason, previousStatus, 'update-policy-blocked');
    }

    try {
        const upgrading = applyManagerTransition(record, 'upgrading', `Upgrading to v${input.targetVersion}`, now);
        lifecycleStore.modules[id] = upgrading;

        // Write new artifact speculatively
        upsertArtifact(artifactStore, {
            moduleId: id,
            source: input.source,
            version: input.targetVersion,
            installedAt: now,
            integrity: input.integrity,
            signature: input.signature,
            permissions: input.permissions,
            trust: input.trust,
            sourceProfileId: input.sourceProfileId ?? priorArtifact?.sourceProfileId,
            updatePolicy: input.updatePolicy ?? priorArtifact?.updatePolicy,
        });

        // upgrading → validated (validation hook wired in Slice C)
        const validated = applyManagerTransition(upgrading, 'validated', `Upgraded to v${input.targetVersion}`, now);
        lifecycleStore.modules[id] = validated;

        saveLifecycleStore(lifecycleStore, lifecycleStateFilePath);
        saveArtifactStore(artifactStore, artifactStoreFilePath);

        logger.info(`[ModuleManager] Upgraded module "${id}" to v${input.targetVersion}`);
        return operationSuccess(id, 'upgrade', previousStatus, validated.status);
    } catch (err) {
        // Rollback: restore prior record and prior artifact
        lifecycleStore.modules[id] = { ...record, updatedAt: now };
        if (priorArtifact) {
            upsertArtifact(artifactStore, priorArtifact);
        } else {
            removeArtifact(artifactStore, id);
        }
        saveLifecycleStore(lifecycleStore, lifecycleStateFilePath);
        saveArtifactStore(artifactStore, artifactStoreFilePath);

        const message = err instanceof Error ? err.message : String(err);
        logger.warn(`[ModuleManager] Upgrade rolled back for "${id}": ${message}`);
        return operationFailure(id, 'upgrade', `Upgrade failed (rolled back): ${message}`, previousStatus, 'rollback-applied');
    }
}
