import type { ChatMessageDto } from '@shared/contracts/chat';
import { allowsDicePresentation, defaultDiceBehavior, type DiceBehavior } from './behavior';
import { LiveDiceInbox, toDicePresentation, type DicePresentation } from './presentation';

export interface QueuedDice extends DicePresentation {
    sequence: number;
    held: boolean;
    waiting?: boolean;
    settled?: boolean;
    /** Recorded whole-message identity, retained across per-stage notation. */
    messageSignature?: string;
}
const signature = (roll: DicePresentation) => JSON.stringify([roll.notation, roll.stages]);

/** One admission decision controls both animation and visible chat. No message bodies are retained. */
export class DicePresentationQueue {
    private static readonly maxVisibleDice = 96;
    private inbox = new LiveDiceInbox();
    private observed = new Set<string>();
    private sequence = 0;
    private active = false;
    private behavior = defaultDiceBehavior;
    private userId: string | null = null;
    private queue: QueuedDice[] = [];

    snapshot(): readonly QueuedDice[] { return this.queue; }

    configure(active: boolean, behavior: DiceBehavior, userId: string | null) {
        this.active = active;
        this.behavior = behavior;
        this.userId = userId;
        if (!active) this.inbox.reset();
        this.queue = this.queue.filter(roll => active && allowsDicePresentation(roll, behavior, userId))
            .map(roll => behavior.showResultsImmediately && roll.held ? { ...roll, held: false } : roll);
    }

    created(id: string, now = Date.now()) {
        // A late hint must never re-hide an already displayed history/read result.
        if (this.active && !this.observed.has(id)) this.inbox.created(id, now);
    }

    read(messages: readonly ChatMessageDto[], now = Date.now()) {
        const ids = new Set(messages.map(message => message._id ?? message.id ?? ''));
        this.queue = this.queue.filter(roll => {
            const current = toDicePresentation(messages.find(message => (message._id ?? message.id) === roll.id));
            return current && signature(current) === roll.messageSignature && current.authorId === roll.authorId && current.privateRoll === roll.privateRoll;
        });
        let visibleDice = this.queue.reduce((total, roll) => total + (roll.physicalDiceCount ?? 0), 0);
        for (const roll of this.inbox.consume(messages, now)) {
            const count = roll.physicalDiceCount;
            // A skipped/overflow roll remains visible in chat immediately. In
            // particular, never hold a result behind another throw's linger.
            if (!this.active || !Number.isInteger(count) || !count
                || visibleDice + count > DicePresentationQueue.maxVisibleDice
                || !allowsDicePresentation(roll, this.behavior, this.userId)) continue;
            const stages = roll.stages ?? [roll];
            this.queue = [...this.queue, ...stages.map((stage, index) => ({ ...roll, ...stage, stages: undefined,
                sequence: ++this.sequence, held: !this.behavior.showResultsImmediately,
                waiting: index > 0, settled: false, messageSignature: signature(roll) }))];
            visibleDice += count;
        }
        this.observed = ids;
    }

    settled(sequence: number) {
        const current = this.queue.find(roll => roll.sequence === sequence);
        if (!current || current.waiting || current.settled) return;
        const next = this.queue.find(roll => roll.id === current.id && roll.waiting);
        this.queue = this.queue.map(roll => roll.sequence === sequence ? { ...roll, held: false, settled: true }
            : roll === next ? { ...roll, waiting: false } : roll);
    }

    done(sequence: number) {
        const current = this.queue.find(roll => roll.sequence === sequence);
        if (!current || current.waiting) return;
        // A failed/timed-out stage releases its whole message; never strand later stages.
        this.queue = this.queue.filter(roll => current.settled ? roll.sequence !== sequence : roll.id !== current.id);
    }

    invalidated(id: string) {
        this.inbox.invalidated(id);
        this.queue = this.queue.filter(roll => roll.id !== id);
    }

    reset() {
        this.inbox.reset();
        this.queue = [];
        this.observed.clear();
        // Sequence numbers survive resets so late renderer callbacks cannot match new work.
    }
}
