import assert from 'node:assert/strict';
import { SettingStore } from '@server/core/documents/primary/settings/SettingStore';
import { ModuleWorldContextService } from '@server/services/world/ModuleWorldContextService';
import { isSdkError } from '@shared/sdk/errors';
import { createMockModuleRuntime } from '@shared/sdk/testing';

export async function run() {
    const store = new SettingStore(), context = new ModuleWorldContextService(store);
    const identity = { worldId: 'clock-test', systemId: 'fixture', systemVersion: '1.0.0',
        foundryGeneration: 14, foundryBuild: '371', runtimeEpoch: 1 };
    const configure = () => context.configure('http://offline.invalid', identity);
    configure();
    const handle = context.handle(), clock = handle.clock;
    const hasCode = (code: string) => (error: unknown) => isSdkError(error) && error.code === code;
    assert.deepEqual(clock.snapshot(), { status: 'unavailable', reason: 'not-ready' });
    await store.seed(async () => [{ _id: 'user-time', key: 'core.time', user: 'player', value: '50' }]);
    context.refresh(); // Establish ordinary store readiness before measuring clock-only updates.
    assert.deepEqual(clock.snapshot(), { status: 'unavailable', reason: 'not-observed' });
    assert.throws(() => clock.assertRevision('anything'), hasCode('not_ready'));
    store.upsert({ _id: 'time', key: 'core.time', value: '0' });
    const initial = clock.snapshot(); assert.equal(initial.status, 'ready');
    if (initial.status !== 'ready') throw new Error('Missing fixture time');
    assert.equal(initial.seconds, 0); assert(Object.isFrozen(initial));
    const ruleRevision = handle.snapshot().identity.contextRevision;
    store.upsert({ _id: 'other', key: 'core.other', value: 'true' });
    clock.assertRevision(initial.revision);
    store.patch('time', { value: '6' });
    assert.throws(() => clock.assertRevision(initial.revision), hasCode('conflict'));
    store.patch('time', { value: '0' });
    assert.throws(() => clock.assertRevision(initial.revision), hasCode('conflict'), 'change/revert retires clock tokens');
    assert.equal(initial.seconds, 0, 'old snapshots stay immutable');
    assert.deepEqual(context.refresh(), { changedKeys: [], affectsPreparation: false, dependenciesChanged: false });
    assert.equal(handle.snapshot().identity.contextRevision, ruleRevision, 'time does not change preparation context');
    store.patch('time', { value: '-30' });
    assert.equal((clock.snapshot() as {seconds: number}).seconds, -30, 'backward time remains native data');
    for (const value of ['null', '"30"', '1.5', '1e100']) {
        store.patch('time', { value });
        assert.deepEqual(clock.snapshot(), { status: 'unavailable', reason: 'invalid-value' });
    }
    store.patch('time', { value: '30' });
    const beforeSuspend = clock.snapshot(); assert.equal(beforeSuspend.status, 'ready');
    context.markUnavailable();
    assert.deepEqual(clock.snapshot(), { status: 'unavailable', reason: 'not-ready' });
    configure();
    if (beforeSuspend.status === 'ready') assert.throws(() => clock.assertRevision(beforeSuspend.revision), hasCode('conflict'));
    store.markStale('unknown-setting');
    assert.deepEqual(clock.snapshot(), { status: 'unavailable', reason: 'not-ready' });
    await store.seed(async () => [{ _id: 'time', key: 'core.time', value: '30' }]);
    assert.equal(clock.snapshot().status, 'ready');
    context.clear();
    assert.throws(() => clock.snapshot(), hasCode('conflict'), 'retired handle cannot read next world');
    configure(); store.clear();
    assert.deepEqual(context.handle().clock.snapshot(), { status: 'unavailable', reason: 'not-ready' });
    const mock = createMockModuleRuntime({worldTime: 0}).world!.clock;
    const mocked = mock.snapshot(); assert.equal(mocked.status, 'ready');
    if (mocked.status === 'ready') mock.assertRevision(mocked.revision);
    assert.throws(() => mock.assertRevision('stale'), hasCode('conflict'));
    assert.deepEqual(createMockModuleRuntime().world!.clock.snapshot(), { status: 'unavailable', reason: 'not-observed' });
    context.clear();
    console.log('  - World clock: stored values, unknowns, independent revisions, retirement and mock passed');
}
