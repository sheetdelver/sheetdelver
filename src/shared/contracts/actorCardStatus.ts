import type { ActorCardStatus } from '../sdk/interfaces';
import { isSafeModuleRelativePath } from '../security/moduleId';

const icons: NonNullable<ActorCardStatus['icon']>[] = ['circle', 'heart', 'skull', 'shield', 'sparkles', 'warning', 'clock',
    'snowflake', 'droplet', 'flame', 'zap', 'sun', 'brain', 'waves', 'hammer', 'swords', 'arrow-up-right', 'orbit', 'flask'];
const colors: NonNullable<ActorCardStatus['color']>[] = ['blue', 'purple', 'red', 'green', 'yellow', 'cyan', 'gray', 'pink', 'orange'];

/** Static native assets only: no remote URLs, encoding, query strings or traversal. */
function statusImage(value: unknown): string | undefined {
    return typeof value === 'string' && value.length <= 512 && isSafeModuleRelativePath(value)
        && /^(?:icons|systems|modules)\/[A-Za-z0-9_./-]+\.(?:svg|png|webp|jpe?g|gif|avif)$/i.test(value)
        ? value : undefined;
}

/** Bound optional presentation data; unknown fields, HTML and CSS are never interpreted. */
export function normalizeActorCardStatuses(value: unknown): ActorCardStatus[] {
    if (!Array.isArray(value)) return [];
    const seen = new Set<string>(), result: ActorCardStatus[] = [];
    for (const row of value.slice(0, 32)) {
        if (!row || typeof row !== 'object' || typeof row.id !== 'string'
            || !/^[a-zA-Z0-9_-]{1,64}$/.test(row.id) || seen.has(row.id)
            || typeof row.label !== 'string' || !row.label.trim() || row.label.length > 80) continue;
        seen.add(row.id);
        const img = statusImage(row.img);
        const section = typeof row.section === 'string' && row.section.trim().length <= 40 ? row.section.trim() : '';
        result.push({ id: row.id, label: row.label.trim(),
            ...(section ? { section } : {}),
            ...(img ? { img } : {}),
            icon: icons.includes(row.icon) ? row.icon : 'circle',
            ...(colors.includes(row.color) ? { color: row.color } : {}),
            tone: ['neutral', 'success', 'attention', 'danger'].includes(row.tone) ? row.tone : 'neutral',
            display: row.display === 'indicator' ? 'indicator' : 'badge' });
        if (result.length === 8) break;
    }
    return result;
}
