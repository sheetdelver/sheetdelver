import type { RollInputField, RollManualPolicy, RollNumberConstraints } from '@shared/sdk/configured-roll';

const text = (value: unknown, max = 160): value is string => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const bounds = (value: RollNumberConstraints) => Number.isFinite(value.min) && Number.isFinite(value.max)
    && Math.abs(value.min) <= Number.MAX_SAFE_INTEGER && Math.abs(value.max) <= Number.MAX_SAFE_INTEGER
    && value.min <= value.max && (value.integer === undefined || typeof value.integer === 'boolean');
export function numberError(value: unknown, limits: RollNumberConstraints): string | null {
    if ((typeof value !== 'number' && typeof value !== 'string') || (typeof value === 'string' && !value.trim())) return 'Enter a number.';
    const number = Number(value);
    if (!Number.isFinite(number)) return 'Enter a finite number.';
    if (number < limits.min || number > limits.max) return `Enter a value from ${limits.min} to ${limits.max}.`;
    if (limits.integer && !Number.isSafeInteger(number)) return 'Enter a whole number.';
    return null;
}
/** Validate the executable module's presentation data too; never truncate silently. */
export function validRollConfiguration(fields: readonly RollInputField[], manual: RollManualPolicy): boolean {
    if (!Array.isArray(fields) || fields.length > 16 || !manual || typeof manual !== 'object') return false;
    if (manual.kind !== 'disabled' && (manual.kind !== 'total' || !bounds(manual)
        || (manual.label !== undefined && !text(manual.label)))) return false;
    const ids = new Set<string>();
    return fields.every(field => {
        if (!field || typeof field !== 'object' || !text(field.id, 64) || !/^[a-z][a-z0-9_-]*$/.test(field.id)
            || ['constructor', 'prototype'].includes(field.id) || ids.has(field.id) || !text(field.label)
            || (field.help !== undefined && !text(field.help, 500))) return false;
        ids.add(field.id);
        if (field.kind === 'markers') return Number.isInteger(field.max) && field.max >= 1 && field.max <= 12
            && typeof field.defaultValue === 'number' && !numberError(field.defaultValue, { min: 0, max: field.max, integer: true });
        if (field.kind === 'number') return bounds(field) && typeof field.defaultValue === 'number' && !numberError(field.defaultValue, field);
        if (field.kind === 'checkbox') return typeof field.defaultValue === 'boolean';
        if (field.kind !== 'select' && field.kind !== 'choice') return false;
        if (!Array.isArray(field.options) || !field.options.length || field.options.length > 32) return false;
        const options = new Set<string>();
        return field.options.every((option: { value: string; label: string }) => {
            if (!option || !text(option.value, 80) || !text(option.label) || options.has(option.value)) return false;
            options.add(option.value); return true;
        }) && typeof field.defaultValue === 'string' && options.has(field.defaultValue);
    });
}
export function rollFieldError(field: RollInputField, value: unknown): string | null {
    if (field.kind === 'markers') return numberError(value, { min: 0, max: field.max, integer: true });
    if (field.kind === 'number') return numberError(value, field);
    if (field.kind === 'checkbox') return typeof value === 'boolean' ? null : 'Choose an option.';
    return field.options.some(option => option.value === value) ? null : 'Choose an available option.';
}
