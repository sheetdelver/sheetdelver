import assert from 'node:assert/strict';
import type { RollInputField, RollManualPolicy } from '../../../shared/sdk/configured-roll';
import { validRollConfiguration, numberError, rollFieldError } from '../../../client/ui/components/configuredRollValidation';
import { isRollMode, readRollMode, writeRollMode } from '../../../shared/sdk/roll-mode-preference';

export function run() {
    const fields: RollInputField[] = [
        { id: 'dice', label: 'Dice', kind: 'number', min: 0, max: 5, integer: true, defaultValue: 1 },
        { id: 'difficulty', label: 'Difficulty', kind: 'choice', options: [{ value: 'hard', label: 'Hard' }], defaultValue: 'hard' },
        { id: 'push', label: 'Push', kind: 'checkbox', defaultValue: false },
    ];
    assert.ok(validRollConfiguration(fields, { kind: 'disabled' }));
    const markers: RollInputField = { kind: 'markers', id: 'bonus', label: 'Bonus dice', max: 2, defaultValue: 0 };
    assert.ok(validRollConfiguration([markers], { kind: 'disabled' }));
    for (const value of [0, 1, 2, '2']) assert.equal(rollFieldError(markers, value), null);
    for (const value of [-1, 3, 1.5, '', false, Infinity]) assert.ok(rollFieldError(markers, value));
    for (const bad of [{ ...markers, max: 13 }, { ...markers, max: 0 }, { ...markers, max: 1.5 },
        { ...markers, defaultValue: 3 }, { ...markers, defaultValue: '0' }]) {
        assert.equal(validRollConfiguration([bad] as RollInputField[], { kind: 'disabled' }), false);
    }
    assert.ok(validRollConfiguration([], { kind: 'total', min: -10, max: 100, integer: true }));
    for (const value of ['', ' ', 'NaN', 'Infinity', '-1', '1.5', '6', false, null]) assert.ok(numberError(value, fields[0] as Extract<RollInputField, { kind: 'number' }>), String(value));
    assert.equal(numberError('0', { min: 0, max: 5 }), null);
    assert.equal(numberError('-0.5', { min: -1, max: 1 }), null);
    assert.ok(rollFieldError(fields[1], 'extreme'));
    assert.ok(rollFieldError(fields[2], 'false'));
    for (const malformed of [null, {}, Array(17).fill(fields[0]), [fields[0], fields[0]], [{ ...fields[0], id: '__proto__' }],
        [{ ...fields[0], min: Infinity }], [{ ...fields[0], min: 10 }], [{ ...fields[0], defaultValue: 99 }],
        [{ ...fields[1], defaultValue: 'no' }], [{ ...fields[1], options: [] }], [{ ...fields[1], options: Array(33).fill({ value: 'x', label: 'X' }) }],
        [{ ...fields[1], options: [{ value: 'x', label: 'X' }, { value: 'x', label: 'Other' }] }], [{ ...fields[0], kind: 'html' }]]) {
        assert.equal(validRollConfiguration(malformed as RollInputField[], { kind: 'disabled' }), false);
    }
    for (const manual of [undefined, {}, { kind: 'total', min: 0, max: Infinity }, { kind: 'script' }])
        assert.equal(validRollConfiguration(fields, manual as RollManualPolicy), false);
    assert.ok(isRollMode('blindroll')); assert.equal(isRollMode('public'), false);
    // No window, corrupt preferences and unavailable storage all have deterministic fallback.
    assert.equal(readRollMode(), 'publicroll'); writeRollMode('gmroll');
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
    let saved = 'broken';
    try {
        Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage: { getItem: () => saved, setItem: (_: string, value: string) => { saved = value; } } } });
        assert.equal(readRollMode(), 'publicroll'); writeRollMode('selfroll'); assert.equal(readRollMode(), 'selfroll');
        Object.defineProperty(globalThis, 'window', { configurable: true, get: () => { throw Error('blocked'); } });
        assert.equal(readRollMode(), 'publicroll'); writeRollMode('gmroll');
    } finally {
        if (descriptor) Object.defineProperty(globalThis, 'window', descriptor);
        else Reflect.deleteProperty(globalThis, 'window');
    }
    console.log('Configured roll validation and safe visibility preference tests passed');
}
if (import.meta.url === `file://${process.argv[1]}`) run();
