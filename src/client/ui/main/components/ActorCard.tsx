import React from 'react';
import { Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useActorCombat } from '@client/ui/context/ActorCombatContext';
import { useConfig } from '@client/ui/context/ConfigContext';
import { ActorCardBlock } from '@shared/sdk';
import type { ActorDto } from '@shared/contracts/actors';
import { ActorCardStatuses } from './ActorCardStatuses';
import { normalizeActorCardStatuses } from '@shared/contracts/actorCardStatus';

interface ActorCardProps {
    actor: ActorDto;
    index: number;
    clickable?: boolean;
    canDelete?: boolean;
    onDelete: (id: string, name: string) => void;
}

export const ActorCard = ({
    actor,
    index,
    clickable = true,
    canDelete = false,
    onDelete
}: ActorCardProps) => {

    const router = useRouter();
    const { actorCards } = useActorCombat();
    const { resolveImageUrl } = useConfig();
    const actorId = actor.id || actor._id || '';
    const actorRecord = actor as Record<string, any>;
    const customData = actorId ? (actorCards[actorId] || {}) : {};
    const statuses = normalizeActorCardStatuses(customData.statuses);
    const sections = [...new Set(statuses.flatMap(status => status.section ? [status.section] : []))];

    const handleClick = () => {
        if (!clickable || !actorId) return;
        // Keep actor drill-ins inside the Next player layout so the shared
        // RealtimeProvider socket is not torn down on every page transition.
        router.push(`/actors/${actorId}`);
    };

    const displayName = customData.name || actor.name || 'Unknown Actor';
    const displayImg = resolveImageUrl(customData.img || actor.img || 'icons/svg/mystery-man.svg');
    const displaySubtext = customData.subtext || actor.type;
    const deleteEnabled = canDelete && Boolean(actorId);

    return (
        <div
            key={actorId || `actor-${index}`}
            onClick={handleClick}
            className={`
          sd-ui-panel backdrop-blur-md p-4 rounded-xl shadow-lg
          ${clickable ? 'hover:-translate-y-1 hover:shadow-2xl cursor-pointer' : 'cursor-default opacity-80'}
          transition-all duration-300 block group animate-in fade-in slide-in-from-bottom-4
        `}
            style={{ animationDelay: `${index * 50}ms`, animationFillMode: 'both' }}
        >
            <div className="flex items-start gap-4">
                <div className="relative">
                    <img
                        src={displayImg}
                        alt={displayName}
                        className="w-16 h-16 rounded-lg sd-ui-inset object-cover transition-colors"

                    />
                    {clickable && (
                        <div className="absolute inset-0 transition-colors rounded-lg"></div>
                    )}
                </div>
                <div className="flex-1 min-w-0 relative">
                    <button
                        onClick={(e) => {
                            e.stopPropagation();
                            if (!deleteEnabled) return;
                            onDelete(actorId, displayName);
                        }}
                        disabled={!deleteEnabled}
                        aria-label="Delete Character"
                        className={`sd-ui-button absolute -top-1 -right-1 p-2 backdrop-blur-md transition-all duration-300 group/delete z-10 ${deleteEnabled
                            ? 'hover:opacity-100'
                            : 'cursor-not-allowed opacity-50'
                        }`}
                        title={deleteEnabled
                            ? 'Delete Character'
                            : 'Foundry requires an Assistant or Gamemaster role to delete characters'
                        }
                    >
                        <Trash2 className="w-4 h-4 transition-transform group-hover/delete:scale-110" />
                    </button>
                    <h3 className={`font-bold text-lg truncate pr-8 sd-ui-accent ${clickable ? 'group-hover:brightness-125' : ''}`}>
                        {displayName}
                    </h3>

                    <p className="opacity-60 text-sm mb-2 capitalize truncate">{displaySubtext}</p>

                    <ActorCardStatuses statuses={statuses.filter(status => !status.section)} resolveImageUrl={resolveImageUrl} />

                    <div className="grid grid-cols-2 gap-2 text-sm">
                        {customData.blocks ? (
                            customData.blocks.map((block: ActorCardBlock, idx: number) => (
                                <div key={idx} className="sd-ui-inset px-3 py-1.5 rounded-lg">
                                    <span className="opacity-50 text-[10px] uppercase tracking-tighter block">{block.title}</span>
                                    <div className="flex items-baseline gap-1">
                                        <span className={`font-mono font-bold ${block.valueClass || ''}`}>
                                            {block.value}
                                        </span>
                                        {block.subValue && (
                                            <span className="opacity-30 text-xs">{block.subValue}</span>
                                        )}
                                    </div>
                                </div>
                            ))
                        ) : (
                            // Fallback rendering
                            <>
                                {(actor.hp || actor.derived?.hp) && (
                                    <div className="sd-ui-inset px-3 py-1.5 rounded-lg">
                                        <span className="opacity-50 text-[10px] uppercase tracking-tighter block">HP</span>
                                        <div className="flex items-baseline gap-1">
                                            <span className="font-mono font-bold sd-ui-success">
                                                {actorRecord.hp?.value ?? actorRecord.derived?.hp?.value ?? '?'}
                                            </span>
                                            <span className="opacity-30 text-xs">/ {actorRecord.hp?.max ?? actorRecord.derived?.hp?.max ?? '?'}</span>
                                        </div>
                                    </div>
                                )}
                                {(actor.ac !== undefined || actor.derived?.ac !== undefined) && (
                                    <div className="sd-ui-inset px-3 py-1.5 rounded-lg">
                                        <span className="opacity-50 text-[10px] uppercase tracking-tighter block">AC</span>
                                        <span className="font-mono font-bold">
                                            {String(actorRecord.ac ?? actorRecord.derived?.ac ?? '?')}
                                        </span>
                                    </div>
                                )}
                            </>
                        )}
                    </div>
                    {sections.map(section => (
                        <div key={section} className="sd-ui-inset px-3 py-1.5 rounded-lg mt-2 text-sm" role="group" aria-label={section}>
                            <span className="opacity-50 text-[10px] uppercase tracking-tighter block">{section}</span>
                            <ActorCardStatuses statuses={statuses.filter(status => status.section === section)} resolveImageUrl={resolveImageUrl} inSection />
                        </div>
                    ))}
                    {!!customData.footer && (
                        <div className="mt-2 text-xs opacity-70 border-t sd-ui-divider pt-2">
                            {String(customData.footer)}
                        </div>
                    )}
                </div>
            </div >
        </div >
    );
};
