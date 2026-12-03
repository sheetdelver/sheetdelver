import type { SystemModuleInfo } from '../core/types';
import { getCoreContractRegistry } from '../security/contractRegistry';
import {
    resolveModuleCompatibility,
    type ModuleContractDiagnostic,
    type ModuleCoreConstraintDiagnostic,
} from './compatibilityResolver';
import { isSafeModuleRelativePath, parseModuleId } from '../../../shared/security/moduleId';
import { parseCombatStatAttributes } from '../../../shared/contracts/combatStatAttributes';
import { validateWorldSettings } from '../../../shared/sdk/world';
import { declaredNativeSystemIds, validateNativeSystemRequirements } from '../../../shared/contracts/systemRequirements';
import { SYSTEM_MANIFEST_API_MINIMUM } from '../../../shared/sdk/contractVersions';
import { validateCompendiumRequirements } from '../../../shared/contracts/compendiumRequirements';

export interface ModuleValidationResult {
    valid: boolean;
    errors: string[];
}

export interface ModuleCompatibilityResult {
    compatible: boolean;
    reason?: string;
    coreVersion: string;
    requiredCoreVersion?: string;
    requiredApiContracts?: Record<string, string>;
    providedApiContracts?: Record<string, string>;
    coreDiagnostics?: ModuleCoreConstraintDiagnostic[];
    contractDiagnostics?: ModuleContractDiagnostic[];
}

function isNonEmptyString(value: unknown): value is string {
    return typeof value === 'string' && value.trim().length > 0;
}

function isStringArray(value: unknown): value is string[] {
    return Array.isArray(value) && value.every((item) => isNonEmptyString(item));
}

function isStringRecord(value: unknown): value is Record<string, string> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    return Object.entries(value).every(([key, entry]) => isNonEmptyString(key) && isNonEmptyString(entry));
}

function isValidTrustTier(value: unknown): boolean {
    return value === 'first-party' || value === 'verified-third-party' || value === 'unverified';
}

export function validateModuleInfoShape(info: unknown): ModuleValidationResult {
    const errors: string[] = [];

    if (!info || typeof info !== 'object') {
        return { valid: false, errors: ['Manifest root must be an object'] };
    }

    const candidate = info as Partial<SystemModuleInfo>;
    if (candidate.dashboardStatus !== undefined && typeof candidate.dashboardStatus !== 'boolean') {
        errors.push('Manifest field "dashboardStatus" must be a boolean when provided');
    }
    errors.push(...validateCompendiumRequirements(candidate.compendiumPacks, candidate.foundry));
    const nativeIds = declaredNativeSystemIds({ ...candidate, id: candidate.id ?? '' });
    errors.push(...validateWorldSettings(candidate.worldSettings, [...new Set([...nativeIds, ...nativeIds.map(id => id.toLowerCase())]) ]));
    if ('migrations' in candidate || 'migration' in candidate) errors.push('Migration maps/entries belong in migration.json, not info.json');

    if (candidate.kind !== undefined && candidate.kind !== 'system') errors.push('Manifest kind must be system; SheetDelver plugins are not supported');
    if (candidate.kind === 'system' && candidate.foundry === undefined) errors.push('System manifests must declare foundry.systems');
    if (candidate.foundry !== undefined) {
        if (candidate.kind !== 'system') errors.push('foundry prerequisites require kind: system');
        errors.push(...validateNativeSystemRequirements(candidate.foundry));
    }
    if (candidate.kind !== undefined || candidate.foundry !== undefined) {
        if (Array.isArray(candidate.dependencies) && candidate.dependencies.length) errors.push('Systems cannot depend on other SheetDelver systems; declare native requirements in foundry.modules');
        const range = candidate.compatibility?.apiContracts?.['module-api'];
        const floor = typeof range === 'string' && range.split(/[\s,]+/).some(token => {
            const match = token.match(/^(>=|>|=)?(\d+\.\d+\.\d+)$/);
            return !!match && resolveModuleCompatibility({ coreVersion: match[2], requiredCoreVersion: `>=${SYSTEM_MANIFEST_API_MINIMUM}`, providedApiContracts: {} }).compatible;
        });
        if (!floor) errors.push(`System manifests require an explicit module-api lower bound of ${SYSTEM_MANIFEST_API_MINIMUM} or later`);
    }

    if (!parseModuleId(candidate.id)) {
        errors.push('Manifest field "id" must be a valid module ID');
    }

    if (!isNonEmptyString(candidate.title)) {
        errors.push('Manifest field "title" must be a non-empty string');
    }

    if (!candidate.manifest || typeof candidate.manifest !== 'object') {
        errors.push('Manifest field "manifest" must be an object');
    } else {
        if (!isSafeModuleRelativePath(candidate.manifest.ui)) {
            errors.push('Manifest field "manifest.ui" must be a confined relative path');
        }
        if (!isSafeModuleRelativePath(candidate.manifest.logic)) {
            errors.push('Manifest field "manifest.logic" must be a confined relative path');
        }
        if (candidate.manifest.server !== undefined && !isSafeModuleRelativePath(candidate.manifest.server)) {
            errors.push('Manifest field "manifest.server" must be a confined relative path when provided');
        }
    }

    if (candidate.aliases !== undefined) {
        if (!Array.isArray(candidate.aliases) || candidate.aliases.some((alias) => !parseModuleId(alias))) {
            errors.push('Manifest field "aliases" must be an array of valid module IDs when provided');
        }
    }

    for (const field of ['dependencies', 'conflicts'] as const) {
        const values = candidate[field];
        if (values !== undefined && (!Array.isArray(values) || values.some((value) => !parseModuleId(value)))) {
            errors.push(`Manifest field "${field}" must be an array of valid module IDs when provided`);
        }
    }

    if (candidate.experimental !== undefined && typeof candidate.experimental !== 'boolean') {
        errors.push('Manifest field "experimental" must be a boolean when provided');
    }

    if (candidate.combatTracking !== undefined) {
        const tracking = candidate.combatTracking;
        if (!tracking || typeof tracking !== 'object' || Array.isArray(tracking)
            || parseCombatStatAttributes(tracking.attributes, 16) === null) {
            errors.push('Manifest field "combatTracking.attributes" must be a bounded list of safe combat-stat descriptors');
        }
    }

    if (candidate.trust !== undefined) {
        if (!candidate.trust || typeof candidate.trust !== 'object') {
            errors.push('Manifest field "trust" must be an object when provided');
        } else if (!isValidTrustTier((candidate.trust as { tier?: unknown }).tier)) {
            errors.push('Manifest field "trust.tier" must be one of: first-party, verified-third-party, unverified');
        }
    }

    if (candidate.permissions !== undefined) {
        if (!candidate.permissions || typeof candidate.permissions !== 'object') {
            errors.push('Manifest field "permissions" must be an object when provided');
        } else {
            const permissions = candidate.permissions;
            if (permissions.network !== undefined) {
                if (!permissions.network || typeof permissions.network !== 'object') {
                    errors.push('Manifest field "permissions.network" must be an object when provided');
                } else {
                    if (permissions.network.outbound !== undefined && typeof permissions.network.outbound !== 'boolean') {
                        errors.push('Manifest field "permissions.network.outbound" must be a boolean when provided');
                    }
                    if (permissions.network.allowHosts !== undefined && !isStringArray(permissions.network.allowHosts)) {
                        errors.push('Manifest field "permissions.network.allowHosts" must be an array of non-empty strings when provided');
                    }
                }
            }

            if (permissions.filesystem !== undefined) {
                if (!permissions.filesystem || typeof permissions.filesystem !== 'object') {
                    errors.push('Manifest field "permissions.filesystem" must be an object when provided');
                } else {
                    if (permissions.filesystem.read !== undefined && !isStringArray(permissions.filesystem.read)) {
                        errors.push('Manifest field "permissions.filesystem.read" must be an array of non-empty strings when provided');
                    }
                    if (permissions.filesystem.write !== undefined && !isStringArray(permissions.filesystem.write)) {
                        errors.push('Manifest field "permissions.filesystem.write" must be an array of non-empty strings when provided');
                    }
                }
            }

            if (permissions.adminRoutes !== undefined && typeof permissions.adminRoutes !== 'boolean') {
                errors.push('Manifest field "permissions.adminRoutes" must be a boolean when provided');
            }

            if (permissions.sensitiveData !== undefined && !isStringArray(permissions.sensitiveData)) {
                errors.push('Manifest field "permissions.sensitiveData" must be an array of non-empty strings when provided');
            }
        }
    }

    if (candidate.compatibility !== undefined) {
        if (!candidate.compatibility || typeof candidate.compatibility !== 'object') {
            errors.push('Manifest field "compatibility" must be an object when provided');
        } else {
            if (candidate.compatibility.coreVersion !== undefined && !isNonEmptyString(candidate.compatibility.coreVersion)) {
                errors.push('Manifest field "compatibility.coreVersion" must be a non-empty string when provided');
            }
            if (
                candidate.compatibility.apiContracts !== undefined
                && !isStringRecord(candidate.compatibility.apiContracts)
            ) {
                errors.push('Manifest field "compatibility.apiContracts" must be a record of non-empty string keys to non-empty version range strings when provided');
            }
        }
    }

    return {
        valid: errors.length === 0,
        errors
    };
}

export function evaluateModuleCompatibility(
    info: SystemModuleInfo,
    coreVersion: string
): ModuleCompatibilityResult {
    const requiredCoreVersion = info.compatibility?.coreVersion;
    const requiredApiContracts = info.compatibility?.apiContracts;
    const providedApiContracts: Record<string, string> = getCoreContractRegistry();
    const resolution = resolveModuleCompatibility({
        coreVersion,
        requiredCoreVersion,
        requiredApiContracts,
        providedApiContracts,
    });

    return {
        compatible: resolution.compatible,
        reason: resolution.reason,
        coreVersion,
        requiredCoreVersion,
        requiredApiContracts,
        providedApiContracts,
        coreDiagnostics: resolution.coreDiagnostics,
        contractDiagnostics: resolution.contractDiagnostics,
    };
}
