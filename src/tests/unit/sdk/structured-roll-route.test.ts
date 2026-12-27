import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { createChatRuntime, createRollRuntime } from '@server/shared/utils/moduleDocumentServices';
import { toDicePresentation } from '@client/ui/components/Dice/presentation';
import { messageRolls, messageResult } from '@client/ui/components/Chat/chatMessage';
import type { ChatCard, RecordedDieAppearance } from '@sheet-delver/sdk';

/** Example module rule, deliberately confined to a consumer fixture, not Core production. */
function percentile(digits: number[], penalty: boolean) {
    const [units, ...tens] = digits.map(face => face - 1);
    const candidates = tens.map(tens => tens * 10 + units || 100);
    const total = (penalty ? Math.max : Math.min)(...candidates);
    const kept = candidates.indexOf(total);
    return { total, candidates, kept };
}

export async function run() {
    // A module may attach any of its graded outcomes after a plain native d100.
    for (const [total, label] of [[1, 'Critical'], [10, 'Extreme'], [25, 'Hard'],
        [50, 'Regular'], [80, 'Failure'], [100, 'Fumble']] as const) {
        let evaluations = 0, posts = 0;
        const evaluated = { class: 'Roll', evaluated: true, formula: '1d100', total,
            terms: [{ class: 'Die', faces: 100, results: [{ result: total }] }] };
        const client = { userId: 'player',
            async roll(_formula: string, _label: string, options: { displayChat: boolean }) {
                evaluations++; assert.equal(options.displayChat, false); return { rolls: [JSON.stringify(evaluated)] };
            },
            async createChatMessage(message: Record<string, unknown>) { posts++; return message; },
        };
        const draw = await createRollRuntime(client as never, async () => {}).roll('1d100');
        const message = await createChatRuntime(client as never, async () => {}).card({ evaluatedRolls: draw.rolls,
            result: { label: 'Skill', total: draw.total, outcome: { label } } }) as Record<string, unknown>;
        assert.equal(messageResult(message)?.outcome?.label, label);
        assert.deepEqual(messageRolls(message), [{ formula: 'Skill', total }]);
        assert.equal(toDicePresentation({ ...message, _id: 'graded', rolls: [evaluated] })?.physicalDiceCount, 2);
        assert.equal(evaluations, 1); assert.equal(posts, 1);
    }
    for (const test of [
        { faces: [1, 1, 5], penalty: false, total: 40, kept: 1 },
        { faces: [1, 1, 5], penalty: true, total: 100, kept: 0 },
        { faces: [1, 1, 1], penalty: false, total: 100, kept: 0 },
        { faces: [7, 5, 8, 6], penalty: false, total: 46, kept: 0 },
        { faces: [7, 5, 8, 6], penalty: true, total: 76, kept: 1 },
    ]) {
        const formula = `${test.faces.length}d10`;
        const evaluated = { class: 'Roll', evaluated: true, formula,
            total: test.faces.reduce((a, b) => a + b), terms: [{ class: 'Die', faces: 10,
                results: test.faces.map(result => ({ result, active: true })) }] };
        const original = JSON.stringify(evaluated);
        let evaluations = 0;
        const posts: Record<string, unknown>[] = [];
        const client = {
            userId: 'player',
            async roll(request: string, _label: string, options: { displayChat: boolean }) {
                evaluations++;
                assert.equal(request, formula);
                assert.equal(options.displayChat, false, 'no preliminary native message');
                return { rolls: [original] };
            },
            async createChatMessage(message: Record<string, unknown>) { posts.push(message); return message; },
        };
        const runtime = { rolls: createRollRuntime(client as never, async () => {}),
            chat: createChatRuntime(client as never, async () => {}) };
        const rolled = await runtime.rolls.roll(formula);
        const faces = JSON.parse(rolled.rolls![0]).terms[0].results.map((die: { result: number }) => die.result);
        const selected = percentile(faces, test.penalty);
        assert.equal(selected.total, test.total);
        assert.equal(selected.kept, test.kept);
        const card: ChatCard = { evaluatedRolls: rolled.rolls, result: {
            label: 'Percentile check', total: selected.total,
            outcome: { label: selected.total <= 50 ? 'Regular success' : 'Failure' },
            breakdown: selected.candidates.map((value, index) => ({ label: `Candidate ${index + 1}`,
                value: String(value), state: index === selected.kept ? 'kept' : 'dropped' })),
        }, diceAppearance: faces.map((_: number, dieIndex: number): RecordedDieAppearance => ({
            rollIndex: 0, dieIndex, kind: dieIndex === 0 ? 'percentile-units' : 'percentile-tens', zeroFace: 1,
        })) };
        await runtime.chat.card(card, { rollMode: 'publicroll', speaker: { actor: 'owned', alias: 'Investigator' } });
        assert.equal(evaluations, 1);
        assert.equal(posts.length, 1);
        assert.deepEqual(posts[0].rolls, [original], 'metadata does not alter original recorded Rolls');
        assert.equal(posts[0].author, 'player');
        assert.deepEqual(posts[0].speaker, { actor: 'owned', alias: 'Investigator' });
        const dto = { ...posts[0], _id: 'posted', rolls: [evaluated], isContentVisible: true };
        assert.deepEqual(messageRolls(dto), [{ formula: 'Percentile check', total: test.total }]);
        assert.equal(toDicePresentation(dto)?.physicalDiceCount, test.faces.length);
        assert.equal(messageResult(dto)?.breakdown?.filter(entry => entry.state === 'kept').length, 1);
        assert.deepEqual(messageRolls({ ...dto, isContentVisible: false }), []);
        assert.equal(toDicePresentation({ ...dto, isContentVisible: false }), null);
    }
    // Other systems keep native dice and replace the sum with a success count.
    const pool = { class: 'Roll', evaluated: true, formula: '3d6', total: 13,
        terms: [{ class: 'Die', faces: 6, results: [2, 5, 6].map(result => ({ result })) }] };
    const { createChatCardMessage } = await import('@shared/sdk/chatCard');
    const message = createChatCardMessage({ evaluatedRolls: [JSON.stringify(pool)],
        result: { label: 'Successes', total: 2, outcome: { label: 'Success' } } });
    assert.deepEqual(messageRolls(message), [{ formula: 'Successes', total: 2 }]);
    assert.equal(toDicePresentation({ ...message, _id: 'pool', rolls: [pool] })?.notation, '1d6+1d6+1d6@2,5,6');
    const manual = createChatCardMessage({ result: { label: 'Manual result', total: 46 } });
    assert.equal(toDicePresentation({ ...manual, _id: 'manual' }), null);
    assert.deepEqual(messageRolls(manual), [{ formula: 'Manual result', total: 46 }]);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    run().then(() => console.log('Structured module roll route fixtures passed')).catch(error => { console.error(error); process.exitCode = 1; });
}
