/** Numeric native package versions, separate from SheetDelver's SemVer contracts.
 * Foundry compares period-separated parts; additional parts are significant.
 * We also accept the conventional v/V prefix, without rewriting source metadata.
 * Opaque labels stay unknown rather than acquiring guessed migration ordering.
 */
export function nativeVersionParts(value: unknown): number[] | null {
    const text = typeof value === 'number' && Number.isFinite(value) ? String(value)
        : typeof value === 'string' ? value.trim() : '';
    if (!text || text.length > 128 || !/^v?\d+(?:\.\d+)*$/i.test(text)) return null;
    const parts = text.replace(/^v/i, '').split('.').map(Number);
    return parts.length <= 32 && parts.every(Number.isSafeInteger) ? parts : null;
}

export function compareNativeVersions(actual: unknown, expected: unknown): number | null {
    const left = nativeVersionParts(actual), right = nativeVersionParts(expected);
    if (!left || !right) return null;
    for (let i = 0; i < Math.min(left.length, right.length); i++) {
        if (left[i] !== right[i]) return left[i] < right[i] ? -1 : 1;
    }
    return Math.sign(left.length - right.length);
}

function constraints(value: unknown): Array<{ op: string; version: string }> | null {
    if (typeof value !== 'string' || !value.trim() || value.length > 1024) return null;
    const tokens = value.trim().split(/\s+/);
    if (tokens.length > 32) return null;
    const result: Array<{ op: string; version: string }> = [];
    for (const token of tokens) {
        const match = token.match(/^(>=|<=|>|<|=)?(v?\d+(?:\.\d+)*)$/i);
        if (!match || !nativeVersionParts(match[2])) return null;
        result.push({ op: match[1] ?? '=', version: match[2] });
    }
    return result;
}

export function isNativeVersionRange(value: unknown): value is string { return constraints(value) !== null; }

export function matchesNativeVersion(version: unknown, range: unknown): boolean {
    const tokens = constraints(range);
    return !!tokens && tokens.every(({ op, version: bound }) => {
        const compared = compareNativeVersions(version, bound);
        if (compared === null) return false;
        switch (op) {
            case '>=': return compared >= 0;
            case '<=': return compared <= 0;
            case '>': return compared > 0;
            case '<': return compared < 0;
            default: return compared === 0;
        }
    });
}
