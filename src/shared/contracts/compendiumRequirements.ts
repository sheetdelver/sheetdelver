import type { CompendiumPackDeclaration } from '../sdk/interfaces';
import type { NativeRequirementsResult, NativeSystemRequirements } from './systemRequirements';
import { isNativePackageId } from './systemRequirements';
import { validateCompendiumCategories } from './compendiumSelections';
import type { CompendiumPackConfig } from '../sdk/interfaces';

export interface CompendiumAvailabilityDiagnostic {
    id: string;
    provider?: CompendiumPackDeclaration['provider'];
    availability: 'essential' | 'supplemental' | 'legacy';
    purpose?: string;
    state: string;
}

const record = (value: unknown): value is Record<string, unknown> =>
    !!value && typeof value === 'object' && !Array.isArray(value);
const documentTypes = ['Item', 'Actor', 'JournalEntry', 'Macro', 'Scene', 'RollTable'];

/** Validate the new policy without reinterpreting existing legacy declarations. */
export function validateCompendiumRequirements(value: unknown, foundry?: NativeSystemRequirements): string[] {
    if (value === undefined) return [];
    if (!record(value) || !Array.isArray(value.packs)) return ['compendiumPacks.packs must be an array'];
    const errors: string[] = [];
    if (value.packs.length > 512) errors.push('compendiumPacks.packs must contain at most 512 entries');
    const seen = new Set<string>();
    for (const [index, row] of value.packs.entries()) {
        const path = `compendiumPacks.packs[${index}]`;
        if (!record(row)) { errors.push(`${path} must be an object`); continue; }
        if (typeof row.id !== 'string' || row.id.length > 256 || !/^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)+$/.test(row.id)) errors.push(`${path}.id must be a qualified pack ID`);
        else if (seen.has(row.id)) errors.push(`${path}.id duplicates ${row.id}`);
        else seen.add(row.id);
        if (!documentTypes.includes(String(row.type))) errors.push(`${path}.type must be a supported compendium document type`);
        if (typeof row.hydrate !== 'boolean') errors.push(`${path}.hydrate must be a boolean`);
        if (row.fields !== undefined && (!Array.isArray(row.fields) || row.fields.length > 128 || row.fields.some(field => typeof field !== 'string' || field.length > 256 || !/^[A-Za-z0-9_]+(?:\.[A-Za-z0-9_-]+)*$/.test(field) || field.split('.').some(part => ['__proto__', 'constructor', 'prototype'].includes(part))))) errors.push(`${path}.fields must be bounded safe field paths`);
        if (row.provider === undefined && row.availability === undefined && row.purpose === undefined) continue;
        if (!foundry) errors.push(`${path} content policy requires explicit foundry prerequisites`);
        if (row.availability !== 'essential' && row.availability !== 'supplemental') errors.push(`${path}.availability must be essential or supplemental`);
        if (row.purpose !== undefined && (typeof row.purpose !== 'string' || !row.purpose.trim() || row.purpose.length > 512 || /[\x00-\x1f\x7f]/.test(row.purpose))) errors.push(`${path}.purpose must be nonempty plain text up to 512 characters`);
        if (!record(row.provider) || !['system', 'module'].includes(String(row.provider.kind)) || !isNativePackageId(row.provider.id) || Object.keys(row.provider).some(key => !['kind', 'id'].includes(key))) {
            errors.push(`${path}.provider must identify a declared native system or module`); continue;
        }
        const providerRef = row.provider;
        const list = (value: unknown): Array<{ id: string }> => Array.isArray(value) ? value.filter(row => record(row) && typeof row.id === 'string') : [];
        const providers = providerRef.kind === 'system' ? list(foundry?.systems) : [...list(foundry?.modules?.required), ...list(foundry?.modules?.optional)];
        if (!providers?.some(provider => providerRef.kind === 'system' ? provider.id.toLowerCase() === String(providerRef.id).toLowerCase() : provider.id === providerRef.id)) errors.push(`${path}.provider is not declared in foundry prerequisites`);
        if (typeof row.id === 'string' && row.id.split('.')[0].toLowerCase() !== String(row.provider.id).toLowerCase()) errors.push(`${path}.id must belong to its declared provider`);
    }
    if (!errors.length) errors.push(...validateCompendiumCategories(value.categories, value as unknown as CompendiumPackConfig));
    return errors;
}

export function compendiumProviderState(pack: CompendiumPackDeclaration, native?: NativeRequirementsResult) {
    if (!pack.provider) return 'available' as const;
    const provider = pack.provider;
    return native?.diagnostics.find(row => row.kind === provider.kind &&
        (provider.kind === 'system' ? row.requirement.id.toLowerCase() === provider.id.toLowerCase() : row.requirement.id === provider.id))?.state ?? 'unknown';
}
