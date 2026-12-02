import React from 'react';
import { Circle, Heart, Skull, Shield, Sparkles, TriangleAlert, Clock } from 'lucide-react';
import { normalizeActorCardStatuses } from '@shared/contracts/actorCardStatus';

const icons = { circle: Circle, heart: Heart, skull: Skull, shield: Shield, sparkles: Sparkles, warning: TriangleAlert, clock: Clock };
const tones = { neutral: '', success: 'sd-ui-success', attention: 'sd-ui-accent', danger: 'sd-ui-danger' };

/** Core owns rendering; systems provide only bounded text and supported presentation choices. */
export function ActorCardStatuses({ statuses }: { statuses?: unknown }) {
    const rows = normalizeActorCardStatuses(statuses);
    if (!rows.length) return null;
    return <ul aria-label="Character status" className="flex flex-wrap gap-1.5 mb-2 text-xs">
        {rows.map(row => {
            const Icon = icons[row.icon ?? 'circle'];
            return <li key={row.id} title={row.label}
                className={`sd-ui-inset flex items-center gap-1 rounded-md px-2 py-1 min-w-0 ${tones[row.tone ?? 'neutral']}`}>
                <Icon aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                <span className={row.display === 'indicator' ? 'sr-only' : 'break-words min-w-0'}>{row.label}</span>
            </li>;
        })}
    </ul>;
}
