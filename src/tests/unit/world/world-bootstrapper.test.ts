import { worldWorkGate } from '@server/core/world/WorldWorkGate';
import { bootstrapTimings } from '@server/services/world/bootstrapTimings';
import { strict as assert } from 'node:assert';
import {
    UnsupportedFoundryVersionError,
    WorldBootstrapper as HostWorldBootstrapper,
} from '@server/services/world';
import type { SystemAdapter } from '@modules/registry/types';
import type { ModuleRuntime } from '@shared/sdk/runtime';
import { logger } from '@shared/utils/logger';
import { actorStore } from '@server/core/documents/primary/actors/ActorStore';
import { userPresence } from '@server/core/documents/primary/users/UserPresence';
import { moduleWorldContext } from '@server/services/world/ModuleWorldContextService';
import type { WorldBootstrapperDeps } from '@server/services/world/WorldBootstrapper';
import { settingStore } from '@server/core/documents/primary/settings/SettingStore';
import type { WorldSettingDeclaration } from '@shared/sdk/world';

// These pre-existing tests isolate bootstrap ordering. Role/catalog policy has
// separate production-boundary regressions; do not infer native authority here.
class WorldBootstrapper extends HostWorldBootstrapper {
    constructor(deps: WorldBootstrapperDeps = {}) {
        super({ verifyServiceAccount: () => {}, checkDataCompatibility: async (_id, prepare) => prepare(),
            getBootstrapSnapshot: async transport => transport.getBootstrapSnapshot ? transport.getBootstrapSnapshot() : createBootstrapSnapshot(),
            configureWorldContext: (snapshot, _info, epoch) => moduleWorldContext.configure('http://offline.invalid', {
                worldId: snapshot.gameData.world?.id ?? 'fixture', systemId: snapshot.gameData.system?.id ?? 'fixture',
                systemVersion: snapshot.gameData.system?.version ?? '1.0.0', foundryGeneration: 14, foundryBuild: '367', runtimeEpoch: epoch,
            }), ...deps });
    }
}

function adapter(id: string): SystemAdapter {
    return {
        systemId: id,
        normalizeActorData: (actor) => ({ ...actor, systemId: id } as any),
        match: () => true,
        validateUpdate: () => true,
    };
}

const markLifecycleActive = () => undefined;
const MISSING_GENERATION = Symbol('missing-generation');

function deferred(): { promise: Promise<void>; resolve(): void } {
    let resolve!: () => void;
    const promise = new Promise<void>((done) => {
        resolve = done;
    });
    return { promise, resolve };
}

function createBootstrapSnapshot(generation: unknown = 13): any {
    const release = generation === MISSING_GENERATION ? {} : { generation };

    return {
        gameData: {
            world: { id: 'world-1', title: 'Synthetic World' },
            system: { id: 'SyntheticSystem' },
            release,
            userId: 'gm-user',
            users: [{ _id: 'user-1', name: 'Player', role: 1, active: true }],
            activeUsers: ['user-1'],
        },
        sceneData: {
            scene1: { background: { src: 'worlds/synthetic/scene.webp' } },
        },
    };
}

function createCompatibilityBootstrapper(
    getGeneration: () => unknown,
    events: string[],
): WorldBootstrapper {
    let currentSystem: { id?: string } | null = null;

    return new WorldBootstrapper({
        getBootstrapSnapshot: async () => {
            const generation = getGeneration();
            events.push(`snapshot:${String(generation)}`);
            return createBootstrapSnapshot(generation);
        },
        seedWorldSnapshot: (snapshot) => {
            events.push(`seed-world:${snapshot.gameData.system?.id}`);
            currentSystem = { id: snapshot.gameData.system?.id };
        },
        seedUserSnapshot: async (snapshot) => {
            const count = Array.isArray(snapshot.gameData.users) ? snapshot.gameData.users.length : 0;
            events.push(`seed-users:${count}`);
        },
        createCompendiumService: () => ({
            seedPackMetadataFromGameData: () => undefined,
            hydratePacks: async () => ({ manifest: { systemId: '', _instanceId: '', packs: {} }, hydrated: 0, skipped: 0, missing: 0 }),
            getPackEntries: async () => [],
        }) as any,
        seedPackMetadata: () => {
            events.push('seed-metadata');
        },
        getSystem: () => currentSystem,
        getRegisteredModules: () => [],
        loadAdapter: async (systemId) => {
            events.push(`load-adapter:${systemId}`);
            return null;
        },
        seedDocuments: async () => {
            events.push('seed-docs');
        },
        markLifecycleActive: (systemId) => {
            events.push(`active:${systemId}`);
        },
        markLifecycleClosed: (reason) => {
            events.push(`closed:${reason}`);
        },
        now: () => 123456,
    });
}

async function runActiveAdapterLoadAndReuse() {
    const calls: string[] = [];
    const shadowdark = adapter('shadowdark');
    const bootstrapper = new WorldBootstrapper({
        loadAdapter: async (systemId) => {
            calls.push(systemId);
            return shadowdark;
        },
    });

    assert.equal(await bootstrapper.loadActiveAdapter(' Shadowdark '), shadowdark);
    assert.equal(await bootstrapper.loadActiveAdapter('shadowdark'), shadowdark);
    assert.deepEqual(calls, ['Shadowdark']);
    assert.equal(bootstrapper.getActiveAdapter(), shadowdark);
    assert.equal(bootstrapper.getActiveSystemId(), 'Shadowdark');
}

async function runActiveAdapterClearAndReload() {
    const calls: string[] = [];
    const bootstrapper = new WorldBootstrapper({
        loadAdapter: async (systemId) => {
            calls.push(systemId);
            return adapter(systemId);
        },
    });

    const first = await bootstrapper.loadActiveAdapter('system-a');
    bootstrapper.clearActiveAdapter('test-clear');
    const second = await bootstrapper.loadActiveAdapter('system-a');

    assert.notEqual(first, second);
    assert.deepEqual(calls, ['system-a', 'system-a']);
}

async function runLoadFailureLeavesNoActiveAdapter() {
    const bootstrapper = new WorldBootstrapper({
        loadAdapter: async () => {
            throw new Error('adapter load failed');
        },
    });

    assert.equal(await bootstrapper.loadActiveAdapter('broken-system'), null);
    assert.equal(bootstrapper.getActiveAdapter(), null);
    assert.equal(bootstrapper.getActiveSystemId(), 'broken-system');

    bootstrapper.clearActiveAdapter('test-cleanup');
    assert.equal(bootstrapper.getActiveSystemId(), null);
}

async function runBootstrapOrderingAndReadyCallback() {
    const order: string[] = [];
    let packsHydrated = false;
    let initializeCalls = 0;
    const initializingAdapter: SystemAdapter = {
        ...adapter('syntheticsystem'),
        initialize: async () => {
            assert.equal(packsHydrated, true, 'adapter initialization must observe hydrated compendium packs');
            initializeCalls++;
            order.push('adapter-initialize');
        },
    };

    const bootstrapper = new WorldBootstrapper({
        getBootstrapSnapshot: async () => createBootstrapSnapshot(),
        seedWorldSnapshot: () => undefined,
        seedUserSnapshot: async () => undefined,
        createCompendiumService: () => ({
            seedPackMetadataFromGameData: () => undefined,
            hydratePacks: async () => ({ manifest: { systemId: '', _instanceId: '', packs: {} }, hydrated: 0, skipped: 0, missing: 0 }),
            getPackEntries: async () => [],
        }) as any,
        seedPackMetadata: () => {
            order.push('seed-metadata');
        },
        getSystem: () => ({ id: 'SyntheticSystem', version: '5.2.0' }),
        getRegisteredModules: () => [{
            id: 'syntheticsystem',
            version: '1.3.0',
            compendiumPacks: { packs: [] },
        } as any],
        loadAdapter: async (systemId) => {
            order.push(`load-adapter:${systemId}`);
            return initializingAdapter;
        },
        hydrateCompendiumPacks: async (systemId) => {
            order.push(`sync:${systemId}`);
            packsHydrated = true;
        },
        seedDocuments: async () => {
            order.push('seed');
        },
        createModuleRuntime: async (systemId) => {
            order.push(`context:${systemId}`);
            return {} as ModuleRuntime;
        },
        prepareActors: (activeAdapter, context) => {
            assert.equal(activeAdapter, initializingAdapter);
            assert.deepEqual(context, {
                world: moduleWorldContext.snapshot(),
                contextRevision: moduleWorldContext.snapshot().identity.contextRevision,
                worldEpoch: 0,
                systemId: 'SyntheticSystem',
                systemVersion: '5.2.0',
                moduleId: 'syntheticsystem',
                moduleVersion: '1.3.0',
            });
            order.push('prepare-actors');
            return { prepared: 2, failed: 0 };
        },
        markLifecycleActive,
    });

    const result = await bootstrapper.bootstrap({} as any, {
        onReady: ({ systemId }) => {
            order.push(`ready:${systemId}`);
        },
    });

    assert.deepEqual(order, [
        'seed-metadata',
        'sync:SyntheticSystem',
        'seed',
        'load-adapter:SyntheticSystem',
        'context:syntheticsystem',
        'adapter-initialize',
        'prepare-actors',
        'ready:SyntheticSystem',
    ]);
    assert.deepEqual(result, { ready: true, systemId: 'SyntheticSystem' });
    assert.equal(initializeCalls, 1, 'adapter initializes exactly once per world epoch');
    assert.equal(bootstrapper.isReady(), true);
    assert.equal(bootstrapper.getActiveAdapter(), initializingAdapter);

    const completedOrder = [...order];
    const repeatedResult = await bootstrapper.bootstrap({} as any);
    assert.deepEqual(order, completedOrder, 'ready-world requests perform no seeds, preparation or migration checks');
    assert.deepEqual(repeatedResult, { ready: true, systemId: 'SyntheticSystem' });
    assert.equal(initializeCalls, 1, 'idempotent bootstrap must not reinitialize the active adapter');
}

async function runBootstrapAcceptsSnapshotBeforeServiceWork() {
    const order: string[] = [];
    let currentSystem: { id?: string } | null = null;

    const bootstrapper = new WorldBootstrapper({
        getBootstrapSnapshot: async () => {
            order.push('snapshot');
            return createBootstrapSnapshot(13);
        },
        seedWorldSnapshot: (snapshot) => {
            order.push(`seed-world:${snapshot.gameData.system?.id}`);
            currentSystem = { id: snapshot.gameData.system?.id };
        },
        seedUserSnapshot: async (snapshot) => {
            const count = Array.isArray(snapshot.gameData.users) ? snapshot.gameData.users.length : 0;
            order.push(`seed-users:${count}`);
        },
        createCompendiumService: () => ({
            seedPackMetadataFromGameData: () => undefined,
            hydratePacks: async () => ({ manifest: { systemId: '', _instanceId: '', packs: {} }, hydrated: 0, skipped: 0, missing: 0 }),
            getPackEntries: async () => [],
        }) as any,
        seedPackMetadata: () => {
            order.push('seed-metadata');
        },
        getSystem: () => currentSystem,
        getRegisteredModules: () => [],
        loadAdapter: async (systemId) => {
            order.push(`load-adapter:${systemId}`);
            return null;
        },
        seedDocuments: async () => {
            order.push('seed-docs');
        },
        markLifecycleActive: (systemId) => {
            order.push(`active:${systemId}`);
        },
    });

    await bootstrapper.bootstrap({} as any, {
        onReady: ({ systemId }) => {
            order.push(`ready:${systemId}`);
        },
    });

    assert.deepEqual(order, [
        'snapshot',
        'seed-world:SyntheticSystem',
        'seed-users:1',
        'seed-metadata',
        'seed-docs',
        'load-adapter:SyntheticSystem',
        'active:SyntheticSystem',
        'ready:SyntheticSystem',
    ]);
}

async function runBootstrapRejectsUnsupportedGenerationBeforeStoreSeeding() {
    let generation: unknown = 12;
    const order: string[] = [];
    const bootstrapper = createCompatibilityBootstrapper(() => generation, order);

    await assert.rejects(
        () => bootstrapper.bootstrap({} as any),
        (error) => {
            assert.ok(error instanceof UnsupportedFoundryVersionError);
            assert.equal(error.compatibility.status, 'unsupported');
            assert.equal(error.compatibility.generation, 12);
            return true;
        },
    );

    assert.deepEqual(order, [
        'snapshot:12',
        'closed:unsupported-foundry-generation:12:min-13',
    ]);
    assert.equal(bootstrapper.isReady(), false);
    const rejectedCompatibility = bootstrapper.getFoundryCompatibility();
    assert.equal(rejectedCompatibility?.status, 'unsupported');
    assert.equal(rejectedCompatibility?.generation, 12);
    assert.equal(rejectedCompatibility?.checkedAt, 123456);

    // The rejected run must not poison later retries.
    order.length = 0;
    generation = 13;
    await bootstrapper.bootstrap({} as any);

    assert.deepEqual(order, [
        'snapshot:13',
        'seed-world:SyntheticSystem',
        'seed-users:1',
        'seed-metadata',
        'seed-docs',
        'load-adapter:SyntheticSystem',
        'active:SyntheticSystem',
    ]);
    assert.equal(bootstrapper.isReady(), true);
    assert.equal(bootstrapper.getFoundryCompatibility()?.status, 'supported');
}

async function runBootstrapWarnsAndProceedsForNewerAndUnknownGeneration() {
    const warnings: string[] = [];
    const originalWarn = logger.warn;

    try {
        logger.warn = ((message: string, ...args: unknown[]) => {
            warnings.push([message, ...args.map(String)].join(' '));
        }) as typeof logger.warn;

        // Generation 14 is part of the supported window and must bootstrap
        // without the newer-version warning formerly emitted for it.
        const supportedOrder: string[] = [];
        const supported = createCompatibilityBootstrapper(() => 14, supportedOrder);
        await supported.bootstrap({} as any);

        assert.equal(supported.isReady(), true);
        assert.equal(supported.getFoundryCompatibility()?.status, 'supported');
        assert.deepEqual(supportedOrder.slice(0, 3), [
            'snapshot:14',
            'seed-world:SyntheticSystem',
            'seed-users:1',
        ]);

        const newerOrder: string[] = [];
        const newer = createCompatibilityBootstrapper(() => 15, newerOrder);
        await newer.bootstrap({} as any);

        assert.equal(newer.isReady(), true);
        assert.equal(newer.getFoundryCompatibility()?.status, 'newer-untested');
        assert.deepEqual(newerOrder.slice(0, 3), [
            'snapshot:15',
            'seed-world:SyntheticSystem',
            'seed-users:1',
        ]);
        assert.equal(
            warnings.some((entry) => entry.includes('generation 15') && entry.includes('newer than known maximum')),
            true,
        );

        const unknownOrder: string[] = [];
        const unknown = createCompatibilityBootstrapper(() => MISSING_GENERATION, unknownOrder);
        await unknown.bootstrap({} as any);

        assert.equal(unknown.isReady(), true);
        assert.equal(unknown.getFoundryCompatibility()?.status, 'unknown');
        assert.deepEqual(unknownOrder.slice(0, 3), [
            `snapshot:${String(MISSING_GENERATION)}`,
            'seed-world:SyntheticSystem',
            'seed-users:1',
        ]);
        assert.equal(
            warnings.some((entry) => entry.includes('generation is unavailable or invalid')),
            true,
        );
    } finally {
        logger.warn = originalWarn;
    }
}

async function runBootstrapSharesConcurrentPromise() {
    let releaseDiscover: (() => void) | undefined;
    const discoverGate = new Promise<void>((resolve) => {
        releaseDiscover = resolve;
    });
    let discoverCalls = 0;
    let readyCalls = 0;

    const bootstrapper = new WorldBootstrapper({
        getBootstrapSnapshot: async () => createBootstrapSnapshot(),
        seedWorldSnapshot: () => undefined,
        seedUserSnapshot: async () => undefined,
        createCompendiumService: () => ({
            seedPackMetadataFromGameData: () => undefined,
            hydratePacks: async () => ({ manifest: { systemId: '', _instanceId: '', packs: {} }, hydrated: 0, skipped: 0, missing: 0 }),
            getPackEntries: async () => [],
        }) as any,
        seedPackMetadata: () => {
            discoverCalls += 1;
        },
        getSystem: () => ({ id: 'synthetic' }),
        getRegisteredModules: () => [],
        loadAdapter: async () => {
            await discoverGate;
            return null;
        },
        seedDocuments: async () => undefined,
        markLifecycleActive,
    });

    const options = {
        onReady: () => {
            readyCalls += 1;
        },
    };
    const firstBootstrap = bootstrapper.bootstrap({} as any, options);
    const secondBootstrap = bootstrapper.bootstrap({} as any, options);

    assert.equal(firstBootstrap, secondBootstrap);
    // Wait long enough for the snapshot/user/seed-metadata awaits to drain
    // before the gated loadAdapter halts progress.
    for (let i = 0; i < 5; i++) await Promise.resolve();
    assert.equal(discoverCalls, 1);
    releaseDiscover?.();

    await firstBootstrap;
    assert.equal(readyCalls, 1);
    assert.equal(bootstrapper.isReady(), true);

    await bootstrapper.bootstrap({} as any, options);
    assert.equal(readyCalls, 1);
    assert.equal(discoverCalls, 1);
}

async function runBootstrapFailureResetsForRetry() {
    let seedAttempts = 0;
    let readyCalls = 0;
    const teardownReasons: string[] = [];
    const bootstrapper = new WorldBootstrapper({
        createCompendiumService: () => ({
            seedPackMetadataFromGameData: () => undefined,
            hydratePacks: async () => ({ manifest: { systemId: '', _instanceId: '', packs: {} }, hydrated: 0, skipped: 0, missing: 0 }),
            getPackEntries: async () => [],
        }) as any,
        seedPackMetadata: () => undefined,
        getSystem: () => ({ id: 'synthetic' }),
        getRegisteredModules: () => [],
        loadAdapter: async () => null,
        seedDocuments: async () => {
            seedAttempts += 1;
            if (seedAttempts === 1) throw new Error('seed failed');
        },
        clearWorldRuntimeState: (reason) => {
            teardownReasons.push(reason);
        },
        markLifecycleActive,
    });

    await assert.rejects(
        () => bootstrapper.bootstrap({} as any, {
            onReady: () => {
                readyCalls += 1;
            },
        }),
        /seed failed/,
    );

    assert.equal(bootstrapper.isReady(), false);
    assert.equal(readyCalls, 0);
    assert.deepEqual(teardownReasons, ['world-bootstrap-failed']);
    assert.equal(bootstrapper.getBootstrapDiagnostic()?.phase, 'primary-documents');
    assert.equal(bootstrapper.getBootstrapDiagnostic()?.reason, 'seed failed');

    await bootstrapper.bootstrap({} as any, {
        onReady: () => {
            readyCalls += 1;
        },
    });

    assert.equal(bootstrapper.getBootstrapDiagnostic(), null, 'successful retry clears failed status');
    assert.equal(seedAttempts, 2);
    assert.equal(readyCalls, 1);
    assert.equal(bootstrapper.isReady(), true);
}

async function runTeardownSerializesReplacementBootstrap() {
    const firstSeedGate = deferred();
    const events: string[] = [];
    let snapshotNumber = 0;
    let currentSystemId: string | null = null;

    const bootstrapper = new WorldBootstrapper({
        getBootstrapSnapshot: async () => {
            snapshotNumber += 1;
            const systemId = snapshotNumber === 1 ? 'world-a-system' : 'world-b-system';
            events.push(`snapshot:${systemId}`);
            return {
                gameData: {
                    ...createBootstrapSnapshot().gameData,
                    world: { id: `world-${snapshotNumber}`, title: `World ${snapshotNumber}` },
                    system: { id: systemId },
                },
            };
        },
        seedWorldSnapshot: (snapshot) => {
            currentSystemId = snapshot.gameData.system?.id || null;
            events.push(`seed-world:${currentSystemId}`);
        },
        seedUserSnapshot: async () => undefined,
        createCompendiumService: () => ({
            seedPackMetadataFromGameData: () => undefined,
            hydratePacks: async () => ({ manifest: { systemId: '', _instanceId: '', packs: {} }, hydrated: 0, skipped: 0, missing: 0 }),
            getPackEntries: async () => [],
        }) as any,
        seedPackMetadata: () => undefined,
        getSystem: () => currentSystemId ? { id: currentSystemId } : null,
        getRegisteredModules: () => [],
        loadAdapter: async () => null,
        seedDocuments: async () => {
            if (currentSystemId === 'world-a-system') {
                events.push('seed-docs:world-a-start');
                await firstSeedGate.promise;
                events.push('seed-docs:world-a-finish');
                return;
            }
            events.push('seed-docs:world-b');
        },
        clearWorldRuntimeState: (reason) => {
            events.push(`teardown:${reason}`);
            currentSystemId = null;
        },
        markLifecycleActive: (systemId) => {
            events.push(`active:${systemId}`);
        },
    });

    const first = bootstrapper.bootstrap({} as any);
    while (!events.includes('seed-docs:world-a-start')) await Promise.resolve();

    bootstrapper.reset('world-a-departed');
    const second = bootstrapper.bootstrap({} as any);

    // The replacement cannot seed until the invalidated run has stopped.
    await Promise.resolve();
    assert.equal(snapshotNumber, 1);
    firstSeedGate.resolve();

    await assert.rejects(first, /superseded by a runtime teardown/);
    assert.equal(bootstrapper.getBootstrapDiagnostic(), null, 'retired bootstrap failure cannot replace current world status');
    const result = await second;

    assert.deepEqual(result, { ready: true, systemId: 'world-b-system' });
    assert.equal(bootstrapper.isReady(), true);
    assert.deepEqual(events, [
        'snapshot:world-a-system',
        'seed-world:world-a-system',
        'seed-docs:world-a-start',
        'teardown:world-a-departed',
        'seed-docs:world-a-finish',
        'snapshot:world-b-system',
        'seed-world:world-b-system',
        'seed-docs:world-b',
        'active:world-b-system',
    ]);
}

async function runResetClearsReadinessAndAdapter() {
    const activeAdapter = adapter('synthetic');
    const bootstrapper = new WorldBootstrapper({
        createCompendiumService: () => ({
            seedPackMetadataFromGameData: () => undefined,
            hydratePacks: async () => ({ manifest: { systemId: '', _instanceId: '', packs: {} }, hydrated: 0, skipped: 0, missing: 0 }),
            getPackEntries: async () => [],
        }) as any,
        seedPackMetadata: () => undefined,
        getSystem: () => ({ id: 'synthetic' }),
        getRegisteredModules: () => [],
        loadAdapter: async () => activeAdapter,
        seedDocuments: async () => undefined,
        markLifecycleActive,
    });

    await bootstrapper.bootstrap({} as any);

    assert.equal(bootstrapper.isReady(), true);
    assert.equal(bootstrapper.getActiveAdapter(), activeAdapter);

    bootstrapper.reset('unit-test-reset');

    assert.equal(bootstrapper.isReady(), false);
    assert.equal(bootstrapper.getActiveAdapter(), null);
    assert.equal(bootstrapper.getActiveSystemId(), null);
}

// ADR-0027 decision 22: clearing the active adapter calls the courtesy
// `adapter.dispose(runtime)` once, with the same runtime instance initialize received.
async function runDisposeCalledOnClear() {
    let disposedWith: ModuleRuntime | null = null;
    const runtime = { moduleId: 'syntheticsystem' } as unknown as ModuleRuntime;
    const disposingAdapter: SystemAdapter = {
        ...adapter('syntheticsystem'),
        initialize: async () => undefined,
        dispose: (rt) => { disposedWith = rt; },
    };

    const bootstrapper = new WorldBootstrapper({
        getBootstrapSnapshot: async () => createBootstrapSnapshot(),
        seedWorldSnapshot: () => undefined,
        seedUserSnapshot: async () => undefined,
        createCompendiumService: () => ({
            seedPackMetadataFromGameData: () => undefined,
            hydratePacks: async () => ({ manifest: { systemId: '', _instanceId: '', packs: {} }, hydrated: 0, skipped: 0, missing: 0 }),
            getPackEntries: async () => [],
        }) as any,
        seedPackMetadata: () => undefined,
        getSystem: () => ({ id: 'SyntheticSystem' }),
        getRegisteredModules: () => [{ id: 'syntheticsystem', compendiumPacks: { packs: [] } } as any],
        loadAdapter: async () => disposingAdapter,
        hydrateCompendiumPacks: async () => undefined,
        seedDocuments: async () => undefined,
        createModuleRuntime: async () => runtime,
        markLifecycleActive,
    });

    await bootstrapper.bootstrap({} as any);
    assert.equal(disposedWith, null, 'dispose not called before teardown');

    bootstrapper.reset('unit-test-dispose');
    // Fire-and-forget: dispose runs synchronously here since the handler is sync.
    assert.equal(disposedWith, runtime, 'dispose called with the initialize runtime on teardown');
}

async function runSameWorldRecoveryAndReplacement() {
    const events: string[] = [];
    let snapshot = createBootstrapSnapshot();
    let currentWorldId: string | null = null;
    let currentSystemId: string | null = null;
    let adapterInitializations = 0;
    let sawDisconnectBaseline = false;
    const runtime = { moduleId: 'syntheticsystem' } as ModuleRuntime;
    const activeAdapter: SystemAdapter = {
        ...adapter('syntheticsystem'),
        initialize: async () => { adapterInitializations += 1; },
    };
    const bootstrapper = new WorldBootstrapper({
        getBootstrapSnapshot: async () => snapshot,
        seedWorldSnapshot: (next) => {
            currentWorldId = next.gameData.world?.id ?? null;
            currentSystemId = next.gameData.system?.id ?? null;
        },
        getCurrentWorldId: () => currentWorldId,
        getSystem: () => currentSystemId ? { id: currentSystemId } : null,
        seedUserSnapshot: async () => undefined,
        seedPackMetadata: () => undefined,
        createCompendiumService: () => ({}) as any,
        getRegisteredModules: () => [],
        loadAdapter: async () => activeAdapter,
        seedDocuments: async () => { events.push('initial-seed'); },
        reconcileDocuments: async (_transport, baseline) => {
            events.push('reconcile-read');
            assert.equal(userPresence.isActive('user-1'), true,
                'recovered presence is accepted before document reads');
            userPresence.setActive('user-1', false);
            if (baseline) {
                assert.equal(baseline.get('Actor')?.get('actor-before')?.serialized,
                    JSON.stringify({ _id: 'actor-before', name: 'Before' }));
                assert.equal(baseline.get('Actor')?.has('actor-after'), false,
                    'reconciliation begins from the browser-visible pre-disconnect state');
                sawDisconnectBaseline = true;
            }
            return () => events.push('publish-after-ready');
        },
        prepareActors: () => ({ prepared: 1, failed: 0 }),
        rebuildPreparedActors: () => {
            events.push('reprepare');
            return { prepared: 1, failed: 0 };
        },
        createModuleRuntime: async () => runtime,
        markLifecycleActive: () => { events.push('active'); },
        markLifecycleSetup: () => { events.push('setup-world-changed'); },
        clearWorldRuntimeState: () => {
            currentWorldId = null;
            currentSystemId = null;
            events.push('clear-runtime');
        },
    });
    const transport = { isConnected: true } as any;
    await bootstrapper.bootstrap(transport);
    assert.equal(adapterInitializations, 1);
    events.length = 0;

    actorStore.clear('recovery-test');
    actorStore.upsert({ _id: 'actor-before', name: 'Before' } as any);
    bootstrapper.captureRecoveryBaseline();
    actorStore.upsert({ _id: 'actor-after', name: 'After' } as any);
    await bootstrapper.recover(transport, { onReady: () => { events.push('world-ready'); } });
    actorStore.clear('recovery-test');
    assert.equal(sawDisconnectBaseline, true);
    assert.equal(userPresence.isActive('user-1'), false,
        'live presence changes during reconciliation survive');
    userPresence.clear();
    assert.equal(bootstrapper.getActiveAdapter(), activeAdapter);
    assert.equal(adapterInitializations, 1, 'same-world recovery does not reinitialize the adapter');
    assert.deepEqual(events, ['reconcile-read', 'reprepare', 'active', 'world-ready', 'publish-after-ready']);

    events.length = 0;
    snapshot = createBootstrapSnapshot();
    snapshot.gameData.world.id = 'world-2';
    await bootstrapper.recover(transport);
    assert.ok(events.indexOf('setup-world-changed') < events.indexOf('clear-runtime'),
        'session-invalidating world departure precedes replacement bootstrap');
    assert.equal(events.filter(event => event === 'clear-runtime').length, 1);
    assert.equal(events.filter(event => event === 'initial-seed').length, 1);
    assert.equal(adapterInitializations, 2, 'replacement world initializes a new adapter runtime');
    const epoch = bootstrapper.getRuntimeEpoch();
    bootstrapper.reset('first-departure');
    bootstrapper.reset('duplicate-departure');
    assert.equal(bootstrapper.getRuntimeEpoch(), epoch + 1, 'duplicate departure does not advance epoch twice');
    worldWorkGate.release('runtime-retired'); // Retire only this fixture's departure block.

}

async function runCompendiumRefreshFailureAndPackScope() {
    let fail=true, initialized=0;
    const hydrated:string[][]=[];
    const bootstrapper=new WorldBootstrapper({
        getSystem:()=>({id:'syntheticsystem'}),
        getRegisteredModules:()=>[{id:'syntheticsystem',version:'1.0.0',compendiumPacks:{packs:[
            {id:'synthetic.items',type:'Item',hydrate:true},
            {id:'synthetic.other',type:'Item',hydrate:true},
        ]}} as any],
        seedPackMetadata:()=>{},seedWorldSnapshot:()=>{},seedUserSnapshot:async()=>{},seedDocuments:async()=>{},
        hydrateCompendiumPacks:async(_id,config)=>{
            hydrated.push(config.packs.map(p=>p.id));
            if(fail)throw new Error('Compendium refresh failed: synthetic.items');
        },
        loadAdapter:async()=>({...adapter('syntheticsystem'),initialize:async()=>{initialized++;},onWorldContextChanged:async()=>{}}),
        createModuleRuntime:async()=>({} as ModuleRuntime),
        clearWorldRuntimeState:()=>{},markLifecycleActive,
    });
    try{
        await assert.rejects(bootstrapper.bootstrap({} as any),/Compendium refresh failed/);
        assert.equal(bootstrapper.isReady(),false);
        assert.equal(initialized,0,'stale packs cannot reach adapter initialization');
        assert.equal(bootstrapper.getBootstrapDiagnostic()?.phase,'compendiums');
        fail=false;await bootstrapper.bootstrap({} as any);
        assert.equal(bootstrapper.isReady(),true);
        assert.equal(initialized,1);
        await bootstrapper.refreshWorldContext('synthetic.items');
        assert.deepEqual(hydrated.at(-1),['synthetic.items'],'a live pack event reads only that declared pack');
    }finally{bootstrapper.reset('compendium-test-complete');}
}

async function runDeclaredNativeIdentity() {
    const snapshot = createBootstrapSnapshot(14);
    snapshot.gameData.system.version = '1.0.0'; snapshot.gameData.modules = [];
    let runtimeOwner = '';
    const custom = { ...adapter('syntheticsystem'), initialize: async () => {} };
    const host = new WorldBootstrapper({
        getBootstrapSnapshot: async () => snapshot, seedWorldSnapshot: () => {}, seedUserSnapshot: async () => {},
        seedPackMetadata: () => {}, seedDocuments: async () => {}, getSystem: () => snapshot.gameData.system,
        getRegisteredModules: () => [{ id: 'sd-synthetic', title: 'Synthetic', kind: 'system',
            foundry: { systems: [{ id: 'SyntheticSystem' }] }, manifest: { ui: 'ui.js', logic: 'logic.js' } }],
        createCompendiumService: () => ({}) as any, loadAdapter: async () => custom,
        createModuleRuntime: async id => { runtimeOwner = id; return {} as ModuleRuntime; },
        prepareActors: () => ({ prepared: 0, failed: 0 }), markLifecycleActive,
    });
    try { assert.equal((await host.bootstrap({} as any)).ready, true); assert.equal(runtimeOwner, 'sd-synthetic'); }
    finally { host.reset('test-complete'); }
}

async function runNativeSettingIdentityThroughBootstrap() {
    for (const nativeId of ['CoC7', 'Mixed_System-2', 'dnd5e']) {
        const snapshot = createBootstrapSnapshot(14);
        snapshot.gameData.system = { id: nativeId, version: '9.2' };
        snapshot.gameData.modules = [];
        const key = `${nativeId}.developmentEnabled`;
        const declaration: WorldSettingDeclaration = { key, scope: 'world', systemVersion: '>=9.2 <10',
            schema: { type: 'boolean' }, affectsPreparation: true, exposure: 'authenticated',
            default: { value: false, source: 'synthetic native registration fixture', systemVersion: '>=9.2 <10' } };
        let preparedId = '';
        let initialized = 0;
        const host = new WorldBootstrapper({
            // Exercise the production configure callback, not the test wrapper's substitute.
            configureWorldContext: undefined,
            getFoundryUrl: () => 'http://offline.invalid',
            getBootstrapSnapshot: async () => snapshot, seedWorldSnapshot: () => {}, seedUserSnapshot: async () => {},
            seedPackMetadata: () => {}, seedDocuments: async () => {
                await settingStore.seed(async () => [{ _id: 'native', key, value: 'false' },
                    { _id: 'wrong-owner', key: 'other.developmentEnabled', value: 'true' }]);
            },
            getSystem: () => snapshot.gameData.system, getCurrentWorldId: () => snapshot.gameData.world.id,
            getRegisteredModules: () => [{ id: 'sd-fixture', title: 'Fixture', kind: 'system',
                foundry: { systems: [{ id: nativeId }] }, worldSettings: [declaration], manifest: { ui: 'ui.js', logic: 'logic.js' } }],
            createCompendiumService: () => ({}) as any,
            loadAdapter: async id => { assert.equal(id, nativeId); return { ...adapter(id), initialize: async () => { initialized++; } }; },
            createModuleRuntime: async id => { assert.equal(id, 'sd-fixture'); return {} as ModuleRuntime; },
            prepareActors: (_adapter, context) => { preparedId = context.systemId; return { prepared: 0, failed: 0 }; },
            rebuildPreparedActors: () => ({ prepared: 0, failed: 0 }),
            reconcileDocuments: async () => () => {}, markLifecycleActive,
        });
        try {
            const transport = { isConnected: true } as any;
            assert.equal((await host.bootstrap(transport)).ready, true);
            assert.equal(host.getActiveSystemId(), nativeId);
            assert.equal(preparedId, nativeId);
            const handle = moduleWorldContext.handle();
            assert.equal(handle.snapshot().identity.systemId, nativeId);
            assert.deepEqual(handle.settings.get(key), { status: 'world', value: false });
            assert.deepEqual(moduleWorldContext.project(1).settings[key], { status: 'world', value: false });
            assert.deepEqual(handle.settings.get('other.developmentEnabled'), { status: 'unavailable', reason: 'undeclared' });
            if (nativeId !== nativeId.toLowerCase()) {
                assert.deepEqual(handle.settings.get(key.toLowerCase()), { status: 'unavailable', reason: 'undeclared' });
                settingStore.upsert({ _id: 'wrong-case', key: `${nativeId.toLowerCase()}.developmentEnabled`, value: 'true' });
                assert.deepEqual(moduleWorldContext.refresh().changedKeys, [], 'a lowercase lookalike cannot replace a native setting');
            }
            const revision = handle.snapshot().identity.contextRevision;
            settingStore.upsert({ _id: 'native', key, value: 'true' });
            assert.deepEqual(moduleWorldContext.refresh(), { changedKeys: [key], affectsPreparation: true, dependenciesChanged: false });
            assert.deepEqual(handle.settings.get(key), { status: 'world', value: true });
            assert.throws(() => handle.assertRevision(revision), /changed/);
            assert.equal((await host.recover(transport)).ready, true);
            assert.equal(initialized, 1, 'same native world recovery retains its adapter');
            assert.equal(handle.snapshot().identity.systemId, nativeId);
        } finally { host.reset('native-setting-test'); settingStore.clear('native-setting-test'); }
    }
}

export async function run() {
    await runNativeSettingIdentityThroughBootstrap();
    await runDeclaredNativeIdentity();
    await runCompendiumRefreshFailureAndPackScope();
    let clock = 0; const timingLogs: string[] = [];
    const timing = bootstrapTimings('Bootstrap', 'snapshot', () => clock, row => timingLogs.push(row));
    clock = 12.5; timing.phase('primary-documents');
    clock = 20; timing.phase('preparation');
    clock = 23; timing.finish('failed'); timing.finish('complete');
    assert.deepEqual(timingLogs, [
        'WorldBootstrapper | Bootstrap phase snapshot: 12.5ms',
        'WorldBootstrapper | Bootstrap phase primary-documents: 7.5ms',
        'WorldBootstrapper | Bootstrap phase preparation: 3.0ms',
        'WorldBootstrapper | Bootstrap failed in 23.0ms (snapshot=12.5ms, primary-documents=7.5ms, preparation=3.0ms)',
    ]);
    const recoveryTiming = bootstrapTimings('Recovery', 'snapshot', () => clock, row => timingLogs.push(row));
    clock = 40; recoveryTiming.finish('complete');
    assert.match(timingLogs.at(-1)!, /Recovery complete in 17.0ms/);

    await runActiveAdapterLoadAndReuse();
    await runActiveAdapterClearAndReload();
    await runLoadFailureLeavesNoActiveAdapter();
    await runBootstrapOrderingAndReadyCallback();
    await runBootstrapAcceptsSnapshotBeforeServiceWork();
    await runBootstrapRejectsUnsupportedGenerationBeforeStoreSeeding();
    await runBootstrapWarnsAndProceedsForNewerAndUnknownGeneration();
    await runBootstrapSharesConcurrentPromise();
    await runBootstrapFailureResetsForRetry();
    await runTeardownSerializesReplacementBootstrap();
    await runResetClearsReadinessAndAdapter();
    await runDisposeCalledOnClear();
    await runSameWorldRecoveryAndReplacement();
    console.log('  - WorldBootstrapper: all checks passed');
}

if (import.meta.url === `file://${process.argv[1]}`) {
    run()
        .then(() => console.log('world-bootstrapper.test.ts passed'))
        .catch((error) => {
            console.error(error);
            process.exit(1);
        });
}
