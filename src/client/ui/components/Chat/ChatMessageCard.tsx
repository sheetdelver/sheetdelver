'use client';

import type { ReactNode, MouseEvent } from 'react';
import type { ChatMessageDto } from '@shared/contracts/chat';
import type { RollMode } from '@shared/sdk';
import { sanitizeRichHtml } from '@shared/security/safeHtml';
import { SafeHtmlContent } from '../SafeHtmlContent';
import { defaultChatStyles } from './chatStyles';
import { formatChatContent, messageAuthor, messageId, messageRolls, messageResult } from './chatMessage';

export interface ChatActions {
    onSend?: (message: string, options?: { rollMode?: RollMode; speaker?: string }) => void;
    onRoll?: (type: string, key: string, options?: { rollMode?: RollMode; speaker?: string }) => void;
    speaker?: string;
}
export function ChatMessageCard({ message, foundryUrl, styles, actions, controls }: {
    message: ChatMessageDto;
    foundryUrl?: string;
    styles?: Partial<typeof defaultChatStyles>;
    actions?: ChatActions;
    controls?: ReactNode;
}) {
    const s = { ...defaultChatStyles, ...styles };
    const rolls = messageRolls(message);
    const result = messageResult(message);
    const hidden = message.isContentVisible === false;
    const click = (event: MouseEvent<HTMLDivElement>) => {
        if (hidden) return;
        const button = (event.target as HTMLElement).closest('button[data-action]');
        if (!button || !event.currentTarget.contains(button)) return;
        if (button.getAttribute('data-action') === 'roll-formula') {
            const formula = button.getAttribute('data-formula');
            if (formula) actions?.onSend?.('/roll ' + formula, { speaker: actions.speaker });
        } else if (button.getAttribute('data-action') === 'roll-check') {
            const stat = button.getAttribute('data-stat');
            if (stat) actions?.onRoll?.('ability', stat, { speaker: actions.speaker });
        }
    };
    return <article data-chat-message-id={messageId(message)}
        className={s.msgContainer(!!message.isRoll) + ' min-w-0 !mx-0 !rounded-md [overflow-wrap:anywhere]'}
        style={{ letterSpacing: 0 }}>
        <header className="flex items-center gap-2 border-b sd-ui-divider pb-1 mb-2">
            <span className={s.user + ' min-w-0 flex-1 !tracking-normal'}>{messageAuthor(message)}</span>
            {typeof message.timestamp === 'number' && Number.isFinite(message.timestamp) && <time className={s.time} dateTime={new Date(message.timestamp).toISOString()}>
                {new Date(message.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </time>}
            {controls}
        </header>
        {hidden ? <div className="text-center"><p className={s.flavor}>Privately rolled dice.</p><div className={s.rollTotal}>???</div></div> : <>
            {message.flavor && <SafeHtmlContent className={s.flavor} html={sanitizeRichHtml(message.flavor, { foundryBaseUrl: foundryUrl })} />}
            <SafeHtmlContent onClick={click}
                className={s.content + (s.content === defaultChatStyles.content ? ' sd-ui-chat-content' : '') + ' !text-sm !font-normal [&_img]:max-w-full [&_img]:max-h-40 [&_img]:object-contain [&_button]:border [&_button]:rounded [&_button]:px-2 ' + (rolls.length ? '[&_.dice-roll]:hidden [&_.dice-tooltip]:hidden' : '')}
                html={formatChatContent(rolls.length === 1 && message.content?.trim() === String(rolls[0].total) ? '' : message.content || '', foundryUrl, { roll: !!actions?.onSend, check: !!actions?.onRoll })} />
            {rolls.map((roll, index) => <div key={index} className={s.rollResult}>
                <div className={s.rollFormula + ' !tracking-normal'}>{roll.formula}</div>
                <div className={s.rollTotal}>{!result && index === 0 && message.isCritical ? 'Critical Success! ' : !result && index === 0 && message.isFumble ? 'Critical Failure! ' : ''}{roll.total}</div>
            </div>)}
            {result?.outcome && <p className={'text-center font-semibold ' + (result.outcome.tone === 'success'
                ? 'sd-ui-success' : result.outcome.tone === 'failure' ? 'sd-ui-danger' : 'sd-ui-muted')}>
                {result.outcome.label}
            </p>}
            {!!result?.breakdown?.length && <details className="mt-2 text-sm">
                <summary className="cursor-pointer">Roll breakdown</summary>
                <ul className="mt-1 space-y-1">{result.breakdown.map((entry, index) => <li key={index}
                    className={entry.state === 'dropped' ? 'sd-ui-muted' : undefined}>
                    <span>{entry.label}: </span><span className={entry.state === 'dropped' ? 'line-through' : undefined}>{entry.value}</span>
                    {entry.state && <span> · {entry.state === 'kept' ? 'Kept' : 'Dropped'}</span>}
                </li>)}</ul>
            </details>}
        </>}
    </article>;
}
