import React, { useState } from 'react';
import { Circle, Heart, Skull, Shield, Sparkles, TriangleAlert, Clock } from 'lucide-react';
import { normalizeActorCardStatuses } from '@shared/contracts/actorCardStatus';

const icons = { circle: Circle, heart: Heart, skull: Skull, shield: Shield, sparkles: Sparkles, warning: TriangleAlert, clock: Clock };
const tones = { neutral: '', success: 'sd-ui-success', attention: 'sd-ui-accent', danger: 'sd-ui-danger' };

function StatusImage({ src, fallback }: { src: string; fallback: React.ReactNode }) {
    const [failed, setFailed] = useState(false);
    // Native SVG icons commonly default to white; a dark backing also works in
    // the light theme without rewriting the asset or injecting its SVG markup.
    return failed ? fallback : <img src={src} alt="" aria-hidden="true" width={16} height={16}
        className="w-4 h-4 shrink-0 object-contain rounded-sm bg-slate-700 p-px" onError={() => setFailed(true)} />;
}

/** Core owns rendering; systems provide only bounded text and supported presentation choices. */
export function ActorCardStatuses({ statuses, resolveImageUrl }: { statuses?: unknown; resolveImageUrl?: (path: string) => string }) {
    const rows = normalizeActorCardStatuses(statuses);
    if (!rows.length) return null;
    return <ul aria-label="Character status" className="flex flex-wrap gap-1.5 mb-2 text-xs">
        {rows.map(row => {
            const Icon = icons[row.icon ?? 'circle'];
            const fallback = <Icon aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />;
            const src = row.img && resolveImageUrl?.(row.img);
            return <li key={row.id} title={row.label}
                className={`sd-ui-inset flex items-center gap-1 rounded-md px-2 py-1 min-w-0 ${tones[row.tone ?? 'neutral']}`}>
                {src ? <StatusImage key={src} src={src} fallback={fallback} /> : fallback}
                <span className={row.display === 'indicator' ? 'sr-only' : 'break-words min-w-0'}>{row.label}</span>
            </li>;
        })}
    </ul>;
}
