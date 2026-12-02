import type { CompendiumPackConfig, CompendiumPackDocumentType } from '../sdk/interfaces';

/** Author-supported, structurally checked optional content choices. */
export interface CompendiumCategory {
    id: string;
    label: string;
    type: CompendiumPackDocumentType;
    mode: 'additional' | 'alternative';
    /** Explicit author-supported candidates; never all packs belonging to a provider. */
    packs: string[];
    defaults: string[];
    schema: {
        documentTypes?: string[];
        requiredFields: Array<{ path: string; type: 'string' | 'number' | 'boolean' | 'object' | 'array' }>;
    };
}

export interface CompendiumCategorySelection { categoryId: string; packIds: string[] }

export interface CompendiumSelectionReview {
    revision: string;
    issues: string[];
    categories: Array<Pick<CompendiumCategory, 'id' | 'label' | 'mode' | 'defaults'> & {
        packIds: string[];
        needsReview: boolean;
        candidates: Array<{ id: string; label: string; state: string }>;
    }>;
}

const record = (value: unknown): value is Record<string, unknown> =>
    !!value && typeof value === 'object' && !Array.isArray(value);
const id = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(value);
const packId = (value: unknown): value is string => typeof value === 'string' && value.length <= 256 && /^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)+$/.test(value);
const documentSubtype = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$/.test(value);
const fieldPath = (value: unknown): value is string => typeof value === 'string' && value.length <= 256 &&
    /^[A-Za-z0-9_]+(?:\.[A-Za-z0-9_-]+)*$/.test(value) &&
    !value.split('.').some(part => ['__proto__', 'prototype', 'constructor'].includes(part));
const uniqueList = (value: unknown, valid: (item: unknown) => boolean, max: number): value is string[] =>
    Array.isArray(value) && value.length <= max && value.every(valid) && new Set(value).size === value.length;
const unknownKeys = (value: Record<string, unknown>, allowed: string[]) => Object.keys(value).some(key => !allowed.includes(key));

/** Pack declarations must first pass the existing provider/declaration validator. */
export function validateCompendiumCategories(value: unknown, config: CompendiumPackConfig): string[] {
    if (value === undefined) return [];
    if (!Array.isArray(value) || value.length > 32) return ['Compendium categories must be an array of at most 32 entries'];
    const errors: string[] = [], categories = new Set<string>(), claimed = new Set<string>();
    for (const [index, raw] of value.entries()) {
        const prefix = `Compendium category ${index}`;
        if (!record(raw)) { errors.push(`${prefix} must be an object`); continue; }
        if (unknownKeys(raw, ['id', 'label', 'type', 'mode', 'packs', 'defaults', 'schema'])) errors.push(`${prefix} contains an unknown property`);
        if (!id(raw.id) || categories.has(raw.id)) errors.push(`${prefix} needs a unique safe ID`);
        else categories.add(raw.id);
        if (typeof raw.label !== 'string' || !raw.label.trim() || raw.label.length > 80 || /[\x00-\x1f\x7f]/.test(raw.label)) errors.push(`${prefix} needs a plain-text label of 1–80 characters`);
        if (!['Item', 'Actor', 'JournalEntry', 'Scene', 'Macro', 'RollTable'].includes(String(raw.type))) errors.push(`${prefix} has an unsupported document type`);
        if (!['additional', 'alternative'].includes(String(raw.mode))) errors.push(`${prefix} mode must be additional or alternative`);
        if (!uniqueList(raw.packs, packId, 128) || !raw.packs.length) { errors.push(`${prefix} needs 1–128 unique candidate pack IDs`); continue; }
        const candidates = raw.packs;
        if (!uniqueList(raw.defaults, packId, 128) || raw.defaults.some(pack => !candidates.includes(pack))) errors.push(`${prefix} defaults must be unique candidate pack IDs`);
        for (const candidate of candidates) {
            const declaration = config.packs.find(pack => pack.id === candidate);
            if (!declaration || declaration.type !== raw.type || declaration.availability !== 'supplemental' || !declaration.provider || declaration.hydrate !== true) {
                errors.push(`${prefix} candidate ${candidate} must be a declared, provider-linked, fully hydrated supplemental pack of the category type`);
            }
            if (claimed.has(candidate)) errors.push(`${prefix} candidate ${candidate} belongs to more than one category`);
            claimed.add(candidate);
        }
        const schema = raw.schema;
        if (!record(schema) || unknownKeys(schema, ['documentTypes', 'requiredFields']) || !Array.isArray(schema.requiredFields) || schema.requiredFields.length < 1 || schema.requiredFields.length > 32) {
            errors.push(`${prefix} needs a bounded required-field schema`); continue;
        }
        if (schema.documentTypes !== undefined && (!uniqueList(schema.documentTypes, documentSubtype, 64) || !schema.documentTypes.length)) errors.push(`${prefix} schema.documentTypes must contain 1–64 unique native subtype IDs`);
        const fields = new Set<string>();
        for (const field of schema.requiredFields) {
            if (!record(field) || unknownKeys(field, ['path', 'type']) || !fieldPath(field.path) || fields.has(field.path) || !['string', 'number', 'boolean', 'object', 'array'].includes(String(field.type))) {
                errors.push(`${prefix} schema fields must have unique safe paths and supported value types`);
            } else fields.add(field.path);
        }
    }
    return errors;
}

/** Submitted selections are strict. Stale persisted choices need explicit review,
 * not silent coercion to another category or accidental ingestion of every pack. */
export function parseCompendiumSelections(value: unknown, categories: readonly CompendiumCategory[]): CompendiumCategorySelection[] {
    const parsed = parseStoredCompendiumSelections(value);
    for (const row of parsed) {
        const category = categories.find(category => category.id === row.categoryId);
        if (!category || row.packIds.some(pack => !category.packs.includes(pack))) throw new Error('Content selection no longer matches its system category; review the supported packs');
    }
    return parsed;
}

/** Storage validates shape separately so removed categories remain available for review. */
export function parseStoredCompendiumSelections(value: unknown): CompendiumCategorySelection[] {
    if (!Array.isArray(value) || value.length > 32) throw new Error('Content selections must be an array of at most 32 entries');
    const seen = new Set<string>();
    return value.map(raw => {
        if (!record(raw) || unknownKeys(raw, ['categoryId', 'packIds']) || !id(raw.categoryId) || seen.has(raw.categoryId)
            || !uniqueList(raw.packIds, packId, 128)) throw new Error('Content selection is malformed or duplicated');
        seen.add(raw.categoryId);
        return { categoryId: raw.categoryId, packIds: [...raw.packIds] };
    });
}

/** Stale optional intent is quarantined, without blocking required world data. */
export function reconcileCompendiumSelections(config: CompendiumPackConfig, selections: unknown, storageError?: string) {
    const categories = config.categories ?? [];
    const issues: string[] = storageError ? [storageError] : [];
    let parsed: CompendiumCategorySelection[] = [];
    try { parsed = parseStoredCompendiumSelections(selections); }
    catch { issues.push('Saved content selections are malformed. Review and save the choices again.'); }
    const invalid = new Set<string>();
    if (issues.length) categories.forEach(category => invalid.add(category.id));
    for (const row of parsed) {
        const category = categories.find(category => category.id === row.categoryId);
        if (!category) issues.push(`Saved category ${row.categoryId} is no longer supported. Save reviewed choices to remove it.`);
        else if (row.packIds.some(pack => !category.packs.includes(pack))) {
            invalid.add(category.id);
            issues.push(`${category.label} contains a removed candidate. Its content is excluded until reviewed.`);
        }
    }
    const safe = parsed.filter(row => categories.some(category => category.id === row.categoryId) && !invalid.has(row.categoryId));
    const resolved = resolveCompendiumSelections(config, categories, safe);
    const invalidPacks = new Set(categories.filter(category => invalid.has(category.id)).flatMap(category => category.packs));
    resolved.config.packs = resolved.config.packs.filter(pack => !invalidPacks.has(pack.id));
    resolved.excludedPackIds = [...new Set([...resolved.excludedPackIds, ...invalidPacks])];
    resolved.categories = resolved.categories.map(row => invalid.has(row.categoryId) ? { ...row, packIds: [] } : row);
    return { ...resolved, issues, invalidCategoryIds: [...invalid] };
}

/** Pure, deterministic plan; never mutates the manifest, canonical UUIDs or input.
 * Required/legacy packs cannot be category candidates and always remain selected. */
export function resolveCompendiumSelections(config: CompendiumPackConfig, categories: readonly CompendiumCategory[], selections: unknown) {
    const errors = validateCompendiumCategories(categories, config);
    if (errors.length) throw new Error(errors.join('; '));
    const parsed = parseCompendiumSelections(selections, categories);
    const candidates = new Set(categories.flatMap(category => category.packs));
    const selected = new Set<string>();
    const resolved = categories.map(category => {
        const override = parsed.find(row => row.categoryId === category.id);
        const requested = override?.packIds ?? category.defaults;
        const effective = new Set(category.mode === 'additional' ? [...category.defaults, ...requested] : requested);
        const packIds = category.packs.filter(pack => effective.has(pack));
        packIds.forEach(pack => selected.add(pack));
        return { categoryId: category.id, packIds };
    });
    return {
        config: { ...config, packs: config.packs.filter(pack => !candidates.has(pack.id) || selected.has(pack.id)) },
        categories: resolved,
        excludedPackIds: config.packs.filter(pack => candidates.has(pack.id) && !selected.has(pack.id)).map(pack => pack.id),
    };
}

/** Structural compatibility only, not emulation of native system validation/hooks.
 * Check fresh full documents before publishing selected-pack rows to the Store. */
export function compendiumDocumentMatchesCategory(document: unknown, category: CompendiumCategory): boolean {
    if (!record(document) || typeof document._id !== 'string' || !document._id) return false;
    if (category.schema.documentTypes && (typeof document.type !== 'string' || !category.schema.documentTypes.includes(document.type))) return false;
    return category.schema.requiredFields.every(field => {
        let value: unknown = document;
        for (const part of field.path.split('.')) {
            if (!record(value) || !Object.hasOwn(value, part)) return false;
            value = value[part];
        }
        if (field.type === 'array') return Array.isArray(value);
        if (field.type === 'object') return record(value);
        if (field.type === 'number') return typeof value === 'number' && Number.isFinite(value);
        return typeof value === field.type;
    });
}
