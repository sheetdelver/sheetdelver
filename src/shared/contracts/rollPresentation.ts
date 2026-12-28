import type { ChatCardResult, RecordedDieAppearance } from '../sdk/roll-presentation';

export const record = (value: unknown): Record<string, unknown> | null =>
    value !== null && typeof value === 'object' && !Array.isArray(value)
        ? value as Record<string, unknown> : null;
const text = (value: unknown, max: number): value is string =>
    typeof value === 'string' && !!value.trim() && value.length <= max;

/** Return only bounded presentation fields; callers choose rejection or legacy fallback. */
export function readChatCardResult(value: unknown): ChatCardResult | null {
    const data = record(value);
    if (!data || !text(data.label, 160) || typeof data.total !== 'number'
        || !Number.isFinite(data.total) || Math.abs(data.total) > Number.MAX_SAFE_INTEGER) return null;
    const result: ChatCardResult = { label: data.label, total: data.total };
    if (data.outcome !== undefined) {
        const outcome = record(data.outcome);
        if (!outcome || !text(outcome.label, 80) || (outcome.tone !== undefined
            && !['neutral', 'success', 'failure'].includes(outcome.tone as string))) return null;
        result.outcome = { label: outcome.label, ...(outcome.tone === undefined ? {} : { tone: outcome.tone as 'neutral' | 'success' | 'failure' }) };
    }
    if (data.breakdown !== undefined) {
        if (!Array.isArray(data.breakdown) || data.breakdown.length > 24) return null;
        const entries: NonNullable<ChatCardResult['breakdown']>[number][] = [];
        for (const value of data.breakdown) {
            const entry = record(value);
            if (!entry || !text(entry.label, 80) || !text(entry.value, 160)
                || (entry.state !== undefined && entry.state !== 'kept' && entry.state !== 'dropped')) return null;
            entries.push({ label: entry.label, value: entry.value,
                ...(entry.state === undefined ? {} : { state: entry.state }) });
        }
        result.breakdown = entries;
    }
    return result;
}

export function readDiceAppearance(value: unknown): RecordedDieAppearance[] | null {
    if (!Array.isArray(value) || value.length > 24) return null;
    const entries: RecordedDieAppearance[] = [];
    const seen = new Set<string>();
    for (const raw of value) {
        const entry = record(raw);
        if (!entry || !Number.isInteger(entry.rollIndex) || (entry.rollIndex as number) < 0 || (entry.rollIndex as number) >= 10
            || !Number.isInteger(entry.dieIndex) || (entry.dieIndex as number) < 0 || (entry.dieIndex as number) >= 24
            || (entry.kind !== 'percentile-tens' && entry.kind !== 'percentile-units')
            || (entry.zeroFace !== 1 && entry.zeroFace !== 10)) return null;
        const key = `${entry.rollIndex}:${entry.dieIndex}`;
        if (seen.has(key)) return null;
        seen.add(key);
        entries.push({ rollIndex: entry.rollIndex as number, dieIndex: entry.dieIndex as number,
            kind: entry.kind, zeroFace: entry.zeroFace });
    }
    return entries;
}
