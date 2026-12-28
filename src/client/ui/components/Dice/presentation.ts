import { record, readDiceAppearance } from '@shared/contracts/rollPresentation';
import { readRecordedDice, validDiceReferences } from '@shared/contracts/recordedDice';
import { LiveChatInbox } from '../../context/liveChatInbox';

export interface DicePresentation {
    id: string;
    notation: string;
    physicalDiceCount?: number;
    authorId?: string;
    privateRoll?: boolean;
    /** Explicitly linked top-level recorded Rolls; nested dice stay together. */
    stages?: DicePresentationStage[];
}
export interface DicePresentationStage { notation: string; physicalDiceCount: number }

function recordedStage(dice: string[], results: number[]): DicePresentationStage {
    // The renderer merges same-type sets. Forced faces must follow that order.
    const grouped = new Map<string, number[]>();
    dice.forEach((die, index) => {
        if (!grouped.has(die)) grouped.set(die, []);
        grouped.get(die)!.push(results[index]);
    });
    const groups = [...grouped];
    return { physicalDiceCount: results.length,
        notation: `${groups.flatMap(([die, faces]) => faces.map(() => die)).join('+')}@${groups.flatMap(([, faces]) => faces).join(',')}` };
}

/** Display recorded faces only. Never interpret a formula or evaluate a new roll. */
export function toDicePresentation(value: unknown): DicePresentation | null {
    const message = record(value);
    const id = message?._id ?? message?.id;
    if (!message || typeof id !== 'string' || message.isContentVisible === false
        || (message.blind !== undefined && typeof message.blind !== 'boolean')
        || (message.blind && message.isContentVisible !== true)) return null;
    if (!message.blind && typeof message.author === 'string' && Array.isArray(message.whisper)
        && message.whisper.length > 0 && message.whisper.every(id => id === message.author)) return null;
    const recorded = readRecordedDice(message.rolls);
    if (!recorded?.length) return null;
    const flags = record(record(message.flags)?.sheetDelver);
    const appearance = flags?.diceAppearance === undefined ? [] : readDiceAppearance(flags.diceAppearance);
    // Unsupported or corrupt hints fall back to original recorded dice, never supplied faces.
    const hints = appearance && validDiceReferences(appearance, recorded) ? appearance : [];
    const dice: string[] = [];
    const results: number[] = [];
    const stages: DicePresentationStage[] = [];
    let stageStart = 0;
    for (let index = 0; index < recorded.length; index++) {
        const die = recorded[index];
        const hint = hints.find(entry => entry.rollIndex === die.rollIndex && entry.dieIndex === die.dieIndex);
        if (hint) {
            const digit = (die.value - hint.zeroFace + 10) % 10;
            dice.push(hint.kind === 'percentile-tens' ? '1d100' : '1d10');
            results.push(hint.kind === 'percentile-tens' ? digit * 10 || 100 : digit || 10);
        } else if (die.faces === 100) {
            dice.push('1d100', '1d10');
            results.push(Math.floor((die.value % 100) / 10) * 10 || 100, die.value % 10 || 10);
        } else {
            dice.push(`1d${die.faces}`);
            results.push(die.value);
        }
        if (recorded[index + 1]?.rollIndex !== die.rollIndex) {
            stages.push(recordedStage(dice.slice(stageStart), results.slice(stageStart)));
            stageStart = dice.length;
        }
    }
    return {
        id, ...recordedStage(dice, results),
        ...(flags?.diceSequence === 'linked' && stages.length > 1 ? { stages } : {}),
        ...(typeof message.author === 'string' ? { authorId: message.author } : {}),
        ...(message.blind || (Array.isArray(message.whisper) && message.whisper.length) ? { privateRoll: true } : {}),
    };
}

/** Only live create hints may become animations, never an initial history read. */
export class LiveDiceInbox {
    private inbox = new LiveChatInbox<unknown>();
    created(id: string, now = Date.now()) { this.inbox.created(id, now); }
    consume(messages: readonly unknown[], now = Date.now()): DicePresentation[] {
        return this.inbox.consume(messages, now).map(toDicePresentation)
            .filter((roll): roll is DicePresentation => roll !== null);
    }
    invalidated(id: string) { this.inbox.invalidated(id); }
    reset() { this.inbox.reset(); }
}
