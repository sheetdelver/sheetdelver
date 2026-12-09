import type { RollMode } from './interfaces';

const key = 'sheetdelver_roll_mode';
export const rollModes = ['publicroll', 'gmroll', 'blindroll', 'selfroll'] as const;
export function isRollMode(value: unknown): value is RollMode {
    return rollModes.some(mode => mode === value);
}
/** Storage is a convenience, never a prerequisite or an authorization source. */
export function readRollMode(): RollMode {
    try {
        const value = window.localStorage.getItem(key);
        return isRollMode(value) ? value : 'publicroll';
    } catch { return 'publicroll'; }
}
export function writeRollMode(mode: RollMode): void {
    if (!isRollMode(mode)) return;
    try { window.localStorage.setItem(key, mode); } catch { /* Keep the in-memory choice. */ }
}
