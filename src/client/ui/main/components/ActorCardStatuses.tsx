import React, { useState } from 'react';
import { Circle, Heart, Skull, Shield, Sparkles, TriangleAlert, Clock, Snowflake, Droplet, Flame, Zap, Sun, Brain, Waves, Hammer, Swords, ArrowUpRight, Orbit, FlaskConical, type LucideIcon } from 'lucide-react';
import type { ActorCardStatus } from '@shared/sdk';
import { normalizeActorCardStatuses } from '@shared/contracts/actorCardStatus';

const icons: Record<NonNullable<ActorCardStatus['icon']>, LucideIcon> = {
    circle: Circle, heart: Heart, skull: Skull, shield: Shield, sparkles: Sparkles, warning: TriangleAlert, clock: Clock,
    snowflake: Snowflake, droplet: Droplet, flame: Flame, zap: Zap, sun: Sun, brain: Brain, waves: Waves,
    hammer: Hammer, swords: Swords, 'arrow-up-right': ArrowUpRight, orbit: Orbit, flask: FlaskConical,
};
const colors: Record<NonNullable<ActorCardStatus['color']>, string> = {
    blue: '#60a5fa', purple: '#c084fc', red: '#f87171', green: '#4ade80', yellow: '#facc15',
    cyan: '#22d3ee', gray: '#cbd5e1', pink: '#f472b6', orange: '#fb923c',
};
const tones = { neutral: '', success: 'sd-ui-success', attention: 'sd-ui-accent', danger: 'sd-ui-danger' };

function StatusImage({ src, fallback }: { src: string; fallback: React.ReactNode }) {
    const [failed, setFailed] = useState(false);
    // Native SVG icons commonly default to white; a dark backing also works in
    // the light theme without rewriting the asset or injecting its SVG markup.
    return failed ? fallback : <img src={src} alt="" aria-hidden="true" width={16} height={16}
        className="w-4 h-4 shrink-0 object-contain rounded-sm bg-slate-700 p-px" onError={() => setFailed(true)} />;
}

/** Core owns rendering; systems provide only bounded text and supported presentation choices. */
export function ActorCardStatuses({ statuses, resolveImageUrl, inSection = false }: { statuses?: unknown; resolveImageUrl?: (path: string) => string; inSection?: boolean }) {
    const rows = normalizeActorCardStatuses(statuses);
    if (!rows.length) return null;
    return <ul aria-label="Character status" className={`flex flex-wrap gap-1.5 text-xs ${inSection ? 'mt-1' : 'mb-2'}`}>
        {rows.map(row => {
            const Icon = icons[row.icon ?? 'circle'];
            const fallback = <Icon aria-hidden="true" className={`shrink-0 ${row.color ? 'w-4 h-4 bg-slate-800 rounded-sm' : 'w-3.5 h-3.5'}`}
                style={row.color ? { color: colors[row.color] } : undefined} />;
            const src = row.img && resolveImageUrl?.(row.img);
            return <li key={row.id} title={row.label}
                className={`sd-ui-inset flex items-center gap-1 rounded-md px-2 py-1 min-w-0 ${tones[row.tone ?? 'neutral']}`}>
                {src ? <StatusImage key={src} src={src} fallback={fallback} /> : fallback}
                <span className={row.display === 'indicator' ? 'sr-only' : 'break-words min-w-0'}>{row.label}</span>
            </li>;
        })}
    </ul>;
}
