import type { FoundryPackageDescriptor, FoundryPackageSnapshot } from '../sdk/packages';

/** Foundry prerequisites, never dependencies on other SheetDelver integrations. */
export interface NativePackageRequirement {
    id: string;
    minimumVersion?: string;
    purpose?: string;
    referenceURL?: string;
}

export interface NativeSystemRequirements {
    /** Alternatives: exactly one must match the running world's native system. */
    systems: NativePackageRequirement[];
    modules?: { required?: NativePackageRequirement[]; optional?: NativePackageRequirement[] };
}

export interface SystemIdentityDeclaration {
    id: string;
    aliases?: string[];
    foundry?: NativeSystemRequirements;
}

export type NativeRequirementState = 'available' | 'missing' | 'disabled' | 'below-minimum' | 'unknown';
export interface NativeRequirementDiagnostic {
    kind: 'system' | 'module';
    requirement: NativePackageRequirement;
    required: boolean;
    state: NativeRequirementState;
    observedVersion: string | null;
    remediation: string | null;
}
export interface NativeRequirementsResult {
    status: 'ready' | 'unavailable' | 'unrelated-world';
    diagnostics: NativeRequirementDiagnostic[];
}

const record = (value: unknown): value is Record<string, unknown> =>
    !!value && typeof value === 'object' && !Array.isArray(value);

/** Native IDs are case-sensitive package identifiers, not filesystem paths. */
export function isNativePackageId(value: unknown): value is string {
    return typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(value);
}

// Foundry packages also use two-part numeric releases. Unordered custom labels
// remain unknown; they must never be guessed newer than a declared minimum.
function versionParts(value: unknown): number[] | null {
    if (typeof value !== 'string' || !/^\d+(?:\.\d+){0,3}$/.test(value)) return null;
    const parts = value.split('.').map(Number);
    return parts.every(Number.isSafeInteger) ? parts : null;
}

function safeReference(value: unknown): boolean {
    if (typeof value !== 'string' || value.length > 2048 || value.trim() !== value || /[\x00-\x20\x7f]/.test(value)) return false;
    try {
        const url = new URL(value);
        return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password;
    } catch { return false; }
}

/** Strict, bounded declarations so typos cannot silently weaken prerequisites. */
export function validateNativeSystemRequirements(value: unknown): string[] {
    if (!record(value)) return ['foundry must be an object'];
    const errors: string[] = [];
    const keys = (obj: Record<string, unknown>, allowed: string[], field: string) => {
        for (const key of Object.keys(obj)) if (!allowed.includes(key)) errors.push(`${field}.${key} is not supported`);
    };
    keys(value, ['systems', 'modules'], 'foundry');
    const validateList = (list: unknown, field: string, minimum: number, seen: Set<string>) => {
        if (!Array.isArray(list) || list.length < minimum || list.length > 64) {
            errors.push(`${field} must contain ${minimum}–64 package declarations`); return;
        }
        for (const [index, entry] of list.entries()) {
            const path = `${field}[${index}]`;
            if (!record(entry)) { errors.push(`${path} must be an object`); continue; }
            keys(entry, ['id', 'minimumVersion', 'purpose', 'referenceURL'], path);
            if (!isNativePackageId(entry.id)) errors.push(`${path}.id must be a valid native package ID`);
            else if (seen.has(field === 'foundry.systems' ? entry.id.toLowerCase() : entry.id)) errors.push(`${path}.id duplicates ${entry.id}`);
            else seen.add(field === 'foundry.systems' ? entry.id.toLowerCase() : entry.id);
            if (entry.minimumVersion !== undefined && !versionParts(entry.minimumVersion)) errors.push(`${path}.minimumVersion must be a numeric release, such as 4.1.2`);
            if (entry.purpose !== undefined && (typeof entry.purpose !== 'string' || !entry.purpose.trim() || entry.purpose.length > 512 || /[\x00-\x1f\x7f]/.test(entry.purpose))) errors.push(`${path}.purpose must be nonempty plain text up to 512 characters`);
            if (entry.referenceURL !== undefined && !safeReference(entry.referenceURL)) errors.push(`${path}.referenceURL must be an HTTP(S) reference without credentials`);
        }
    };
    validateList(value.systems, 'foundry.systems', 1, new Set());
    if (value.modules !== undefined) {
        if (!record(value.modules)) errors.push('foundry.modules must be an object');
        else {
            keys(value.modules, ['required', 'optional'], 'foundry.modules');
            const seen = new Set<string>();
            for (const field of ['required', 'optional']) {
                if (value.modules[field] !== undefined) validateList(value.modules[field], `foundry.modules.${field}`, 0, seen);
            }
        }
    }
    return errors;
}

export function declaredNativeSystemIds(info: SystemIdentityDeclaration): string[] {
    // The presence of an explicit declaration is authoritative, even if malformed.
    // Validation reports the problem; resolution must never widen it to aliases.
    if (info.foundry !== undefined) {
        return Array.isArray(info.foundry?.systems)
            ? info.foundry.systems.map(row => row?.id).filter(isNativePackageId) : [];
    }
    return [info.id, ...(Array.isArray(info.aliases) ? info.aliases : [])]
        .filter(isNativePackageId);
}

export function matchesNativeSystem(info: SystemIdentityDeclaration, systemId: unknown): boolean {
    if (!isNativePackageId(systemId)) return false;
    return declaredNativeSystemIds(info).some(id => id.toLowerCase() === systemId.toLowerCase());
}

export function selectSystemIntegration<T extends SystemIdentityDeclaration>(entries: readonly T[], systemId: unknown):
    { status: 'selected'; integration: T } | { status: 'none' } | { status: 'ambiguous'; ids: string[] } {
    const matches = entries.filter(info => matchesNativeSystem(info, systemId));
    if (!matches.length) return { status: 'none' };
    if (matches.length > 1) return { status: 'ambiguous', ids: matches.map(info => info.id).sort() };
    return { status: 'selected', integration: matches[0] };
}

function inspectRequirement(requirement: NativePackageRequirement, kind: 'system' | 'module', required: boolean,
    observed: FoundryPackageDescriptor | undefined, inventoryKnown: boolean): NativeRequirementDiagnostic {
    let state: NativeRequirementState = !inventoryKnown ? 'unknown' : !observed ? 'missing'
        : observed.enabled === false ? 'disabled' : observed.enabled !== true ? 'unknown' : 'available';
    if (state === 'available' && requirement.minimumVersion) {
        const minimum = versionParts(requirement.minimumVersion);
        const actual = versionParts(observed?.version);
        if (!minimum || !actual) state = 'unknown';
        else {
            for (let i = 0; i < Math.max(minimum.length, actual.length); i++) {
                if ((actual[i] ?? 0) === (minimum[i] ?? 0)) continue;
                if ((actual[i] ?? 0) < (minimum[i] ?? 0)) state = 'below-minimum';
                break;
            }
        }
    }
    const remediation = state === 'missing' ? `Install ${requirement.id} in Foundry, enable it for this world if needed, then recheck.`
        : state === 'disabled' ? `Enable ${requirement.id} in Foundry for this world, then recheck.`
            : state === 'below-minimum' ? `Update ${requirement.id} in Foundry to ${requirement.minimumVersion} or later, then recheck.`
                : state === 'unknown' ? `Verify ${requirement.id} and its version in Foundry, then refresh world data to recheck.` : null;
    return { kind, requirement, required, state, observedVersion: observed?.version ?? null, remediation };
}

/** Pure read of the existing package snapshot; no transport, registry or cache. */
export function evaluateNativeRequirements(info: SystemIdentityDeclaration, snapshot: FoundryPackageSnapshot): NativeRequirementsResult {
    if (!info.foundry) return { status: 'ready', diagnostics: [] };
    if (snapshot.status === 'ready' && !matchesNativeSystem(info, snapshot.system.id)) return { status: 'unrelated-world', diagnostics: [] };
    const known = snapshot.status === 'ready';
    const selected = known ? info.foundry.systems.find(row => row.id.toLowerCase() === snapshot.system.id.toLowerCase()) : undefined;
    const diagnostics = (selected ? [selected] : info.foundry.systems)
        .map(row => inspectRequirement(row, 'system', true, known ? snapshot.system : undefined, known));
    for (const category of ['required', 'optional'] as const) {
        for (const requirement of info.foundry.modules?.[category] ?? []) {
            diagnostics.push(inspectRequirement(requirement, 'module', category === 'required',
                known ? snapshot.modules.find(row => row.id === requirement.id) : undefined, known));
        }
    }
    return { status: diagnostics.some(row => row.required && row.state !== 'available') ? 'unavailable' : 'ready', diagnostics };
}
