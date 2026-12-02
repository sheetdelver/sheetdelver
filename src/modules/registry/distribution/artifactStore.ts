import { readModuleStore, writeModuleStore } from '../persistence/jsonStore';
import path from 'node:path';
import { getModulesDataDir } from '@core/paths';
import type { ModuleArtifactMetadata } from '../core/manager';
import type { ArtifactVerificationOutcome } from '../security/artifactVerification';

export interface ModuleArtifactStore {
    version: 1;
    artifacts: Record<string, ModuleArtifactMetadata>;
    verifications: Record<string, ArtifactVerificationOutcome>;
}

export function getDefaultArtifactStoreFilePath(): string {
    return path.join(getModulesDataDir(), 'artifacts.json');
}

function createEmptyArtifactStore(): ModuleArtifactStore {
    return { version: 1, artifacts: {}, verifications: {} };
}

function isValidArtifact(value: unknown): value is ModuleArtifactMetadata {
    if (!value || typeof value !== 'object') return false;
    const a = value as Partial<ModuleArtifactMetadata>;
    const permissions = a.permissions as Record<string, unknown> | undefined;
    const updatePolicy = a.updatePolicy;
    return (
        typeof a.moduleId === 'string' &&
        typeof a.version === 'string' &&
        typeof a.source === 'string' &&
        typeof a.installedAt === 'number' &&
        (
            a.sourceProfileId === undefined
            || (typeof a.sourceProfileId === 'string' && a.sourceProfileId.length > 0)
        ) &&
        (
            updatePolicy === undefined
            || (
                typeof updatePolicy === 'object'
                && typeof updatePolicy.locked === 'boolean'
                && (
                    updatePolicy.pinnedVersion === undefined
                    || typeof updatePolicy.pinnedVersion === 'string'
                )
            )
        ) &&
        (
            permissions === undefined
            || typeof permissions === 'object'
        )
    );
}

function isValidVerification(value: unknown): value is ArtifactVerificationOutcome {
    if (!value || typeof value !== 'object') return false;
    const v = value as Partial<ArtifactVerificationOutcome>;
    return (
        typeof v.moduleId === 'string'
        && (v.operation === 'install' || v.operation === 'upgrade')
        && (v.status === 'verified' || v.status === 'failed' || v.status === 'skipped')
        && typeof v.verified === 'boolean'
        && typeof v.source === 'string'
        && typeof v.checkedAt === 'number'
        && (v.reason === undefined || typeof v.reason === 'string')
        && (v.integrity === undefined || typeof v.integrity === 'string')
        && (v.signature === undefined || typeof v.signature === 'string')
    );
}

export function decodeArtifactStore(value: unknown): ModuleArtifactStore {
    const parsed = value as Partial<ModuleArtifactStore> | null;
    if (!parsed || parsed.version !== 1 || !parsed.artifacts || typeof parsed.artifacts !== 'object' || Array.isArray(parsed.artifacts)) {
        throw new Error('Invalid artifact store');
    }
    for (const [id, artifact] of Object.entries(parsed.artifacts)) {
        if (!isValidArtifact(artifact) || artifact.moduleId !== id) throw new Error('Invalid artifact record');
    }
    const verifications = parsed.verifications === undefined ? {} : parsed.verifications;
    if (typeof verifications !== 'object' || !verifications || Array.isArray(verifications)) throw new Error('Invalid verifications');
    for (const [id, verification] of Object.entries(verifications)) {
        if (!isValidVerification(verification) || verification.moduleId !== id) throw new Error('Invalid verification');
    }
    return { version: 1, artifacts: parsed.artifacts, verifications };
}

export function loadArtifactStore(filePath = getDefaultArtifactStoreFilePath()): ModuleArtifactStore {
    return readModuleStore(filePath, createEmptyArtifactStore, decodeArtifactStore);
}

export function saveArtifactStore(store: ModuleArtifactStore, filePath = getDefaultArtifactStoreFilePath()): void {
    writeModuleStore(filePath, store);
}

export function upsertArtifact(
    store: ModuleArtifactStore,
    artifact: ModuleArtifactMetadata
): void {
    store.artifacts[artifact.moduleId] = artifact;
}

export function removeArtifact(store: ModuleArtifactStore, moduleId: string): void {
    delete store.artifacts[moduleId];
}

export function getArtifact(
    store: ModuleArtifactStore,
    moduleId: string
): ModuleArtifactMetadata | undefined {
    return store.artifacts[moduleId];
}

export function upsertArtifactVerification(
    store: ModuleArtifactStore,
    outcome: ArtifactVerificationOutcome
): void {
    store.verifications[outcome.moduleId] = outcome;
}

export function getArtifactVerification(
    store: ModuleArtifactStore,
    moduleId: string
): ArtifactVerificationOutcome | undefined {
    return store.verifications[moduleId];
}
