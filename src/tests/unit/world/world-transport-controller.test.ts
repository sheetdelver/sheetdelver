import { strict as assert } from 'node:assert';
import { EventEmitter } from 'node:events';
import { WorldTransportController } from '@server/services/world';
import { engagementService, SystemService } from '@server/services/world';
import { mock } from 'node:test';
import { setImmediate as flushTasks } from 'node:timers/promises';
import { worldLifecycleStore } from '@server/core/world/WorldLifecycleStore';
import { worldStateStore } from '@server/core/world/WorldStateStore';

class FakeTransport extends EventEmitter {
    public isConnected = false;
    public isConnectionAttemptInFlight = false;
    public connectCalls = 0;
    public disconnectCalls = 0;
    public setupPayloads: Record<string, unknown>[] = [];
    public setupResponse: unknown = { ok: true };
    public setupError: Error | null = null;
    public onPostSetupAction: (() => void) | null = null;
    public statusResponse = {
        csrfToken: null as string | null,
        isSetupMatch: true,
        pageTitle: 'Setup',
    };
    public delayedStatus: Promise<typeof this.statusResponse> | null = null;

    public async connect(): Promise<void> {
        this.connectCalls += 1;
    }

    public disconnect(): void {
        this.disconnectCalls += 1;
        this.isConnected = false;
    }

    public async checkStatus() {
        return this.delayedStatus ?? this.statusResponse;
    }

    public async postSetupAction(payload: Record<string, unknown>): Promise<unknown> {
        this.setupPayloads.push(payload);
        this.onPostSetupAction?.();
        if (this.setupError) throw this.setupError;
        return this.setupResponse;
    }
}

async function runNativeShutdownRedirectTest() {
    resetWorldState();
    const { controller, transport } = createController(() => true);
    const teardowns: string[] = [];
    transport.on('foundry:runtimeTeardown', (event: { reason: string }) => teardowns.push(event.reason));
    try {
        transport.setupError = new Error('Foundry setup request failed with status 302');
        await assert.rejects(() => controller.shutdownWorld(), /status 302/,
            'a redirect without native shutdown is not proof of success');
        assert.deepEqual(teardowns, []);

        transport.onPostSetupAction = () => transport.emit('foundry:shutdown');
        const shutdown = await controller.shutdownWorld();
        assert.equal(shutdown.accepted, true);
        assert.deepEqual(shutdown.response, { nativeShutdown: true });
        assert.equal(worldLifecycleStore.getState(), 'setup');
        assert.deepEqual(teardowns, ['foundry-shutdown'],
            'native shutdown retires the runtime exactly once');
        assert.equal(transport.disconnectCalls, 1);
    } finally {
        controller.dispose();
        resetWorldState();
    }
}

function resetWorldState(): void {
    worldStateStore.clear('world-transport-controller-test');
    worldLifecycleStore.reset('world-transport-controller-test');
}

function createController(isRuntimeReady: () => boolean = () => false) {
    const transport = new FakeTransport();
    const controller = new WorldTransportController({
        transport: transport as any,
        isRuntimeReady,
    });
    return { controller, transport };
}

async function runWorldControlTests() {
    resetWorldState();
    const { controller, transport } = createController();

    try {
        const launch = await controller.launchWorld('world-1');
        assert.equal(launch.accepted, true);
        assert.deepEqual(transport.setupPayloads[0], { action: 'launchWorld', world: 'world-1' });

        transport.setupError = new Error('Foundry rejected request');
        await assert.rejects(() => controller.launchWorld('world-2'), /Foundry rejected request/);
        assert.deepEqual(transport.setupPayloads[1], { action: 'launchWorld', world: 'world-2' });

        transport.setupError = null;
        const teardownReasons: string[] = [];
        transport.on('foundry:runtimeTeardown', (event: { reason: string }) => {
            teardownReasons.push(event.reason);
        });

        const shutdown = await controller.shutdownWorld();
        assert.equal(shutdown.accepted, true);
        assert.deepEqual(transport.setupPayloads[2], { shutdown: true });
        assert.equal(worldLifecycleStore.getState(), 'setup');
        assert.deepEqual(teardownReasons, ['admin-shutdown']);
        assert.equal(transport.disconnectCalls, 1);
    } finally {
        controller.dispose();
        resetWorldState();
    }
}

async function runTransportFactTests() {
    resetWorldState();
    const { controller, transport } = createController();

    try {
        transport.emit('foundry:worldDiscovered', {
            world: { id: 'world-1', title: 'World One' },
            userCount: 3,
        });
        assert.equal(worldLifecycleStore.getState(), 'startup');
        assert.equal(worldStateStore.getProbeData()?.title, 'World One');
        assert.equal(worldStateStore.getProbeUserCount(), 3);

        transport.emit('foundry:worldActive');
        assert.equal(worldLifecycleStore.getState(), 'startup');
        assert.equal(worldStateStore.getProbeData(), null);

        const teardownReasons: string[] = [];
        transport.on('foundry:runtimeTeardown', (event: { reason: string }) => {
            teardownReasons.push(event.reason);
        });

        transport.emit('foundry:transportDisconnected', { reason: 'transport close' });
        assert.equal(worldLifecycleStore.getState(), 'offline');
        assert.deepEqual(teardownReasons, ['partial-bootstrap-disconnect']);
    } finally {
        controller.dispose();
        resetWorldState();
    }
}

async function runActiveWorldRecoveryTests() {
    resetWorldState();
    worldStateStore.seed({
        world: { id: 'world-1', title: 'World One' },
        system: { id: 'shadowdark' },
    } as any);
    worldLifecycleStore.setState('active', 'test-ready');
    const { controller, transport } = createController(() => true);
    const teardownReasons: string[] = [];
    transport.on('foundry:runtimeTeardown', (event: { reason: string }) => teardownReasons.push(event.reason));

    try {
        transport.emit('foundry:transportDisconnected', { reason: 'transport close' });
        assert.equal(worldLifecycleStore.getState(), 'offline');
        assert.equal(transport.connectCalls, 1, 'controller owns one replacement connection');
        assert.deepEqual(teardownReasons, [], 'transient close preserves the ready runtime');
        assert.equal(worldStateStore.getCurrentWorldId(), 'world-1');

        transport.emit('foundry:setupDetected', { pageTitle: 'Setup' });
        assert.equal(worldLifecycleStore.getState(), 'offline');
        assert.deepEqual(teardownReasons, [], 'one setup report cannot retire sessions');
        transport.emit('foundry:setupDetected', { pageTitle: 'Setup' });
        assert.equal(worldLifecycleStore.getState(), 'setup');
        assert.deepEqual(teardownReasons, ['confirmed-world-setup']);
    } finally {
        controller.dispose();
        resetWorldState();
    }
}

async function runRecoveryFailureRetryTest() {
    resetWorldState();
    worldLifecycleStore.setState('active', 'test-ready');
    const { controller, transport } = createController(() => true);
    try {
        controller.retryAfterRecoveryFailure();
        assert.equal(worldLifecycleStore.getState(), 'offline');
        assert.equal(transport.disconnectCalls, 1);
        assert.ok((controller as any).retryTimer, 'failed reconciliation schedules another connection');
    } finally {
        controller.dispose();
        resetWorldState();
    }
}

async function runSetupFailureRecoveryTest() {
    resetWorldState();
    const { controller, transport } = createController();
    try {
        transport.emit('foundry:setupDetected', { pageTitle: 'Setup' });
        assert.equal(worldLifecycleStore.getState(), 'setup');
        transport.emit('foundry:connectionFailed');
        assert.equal(worldLifecycleStore.getState(), 'setup', 'ambiguous HTTP failure does not replace confirmed Setup');
        assert.ok((controller as any).retryTimer, 'Setup remains monitored after failure');

        transport.emit('foundry:worldTitleDetected', { pageTitle: 'Recovered World' });
        assert.equal(worldLifecycleStore.getState(), 'startup', 'a later launch leaves Setup');
    } finally {
        controller.dispose();
        resetWorldState();
    }
}

async function runSetupHeartbeatClassificationTest() {
    resetWorldState();
    const { controller, transport } = createController();
    try {
        transport.emit('foundry:setupDetected', { pageTitle: 'Setup' });
        controller.stopHeartbeat();
        await (controller as any).runHeartbeat();
        assert.equal(transport.connectCalls, 0,
            'an explicit Setup heartbeat is not a discovered world title');
        assert.equal(worldLifecycleStore.getState(), 'setup');
        assert.ok((controller as any).heartbeatTimer, 'Setup continues on its independent monitor');

        await (controller as any).runHeartbeat();
        assert.equal(transport.connectCalls, 0, 'repeated Setup evidence still does not start world discovery');

        transport.statusResponse = {
            csrfToken: null,
            isSetupMatch: false,
            pageTitle: 'Recovered World',
        };
        await (controller as any).runHeartbeat();
        assert.equal(transport.connectCalls, 1,
            'a later non-Setup world title starts discovery');
    } finally {
        controller.dispose();
        resetWorldState();
    }
}

async function runHeartbeatLifetimeTests() {
    resetWorldState();
    const { controller, transport } = createController();
    try {
        transport.isConnected = true;
        worldLifecycleStore.setState('active', 'heartbeat-lifetime-fixture');
        let releaseOuter!: () => void;
        let releaseInner!: () => void;
        const outer = controller.withHeartbeatPaused(() => new Promise<void>(resolve => { releaseOuter = resolve; }));
        const inner = controller.withHeartbeatPaused(() => new Promise<void>(resolve => { releaseInner = resolve; }));
        await (controller as any).runHeartbeat();
        assert.equal((controller as any).heartbeatTimer, null);
        releaseInner();
        await inner;
        assert.equal((controller as any).heartbeatTimer, null, 'nested pause still suspends monitoring');
        releaseOuter();
        await outer;
        assert.ok((controller as any).heartbeatTimer, 'last pause resumes monitoring');

        let answer!: (response: typeof transport.statusResponse) => void;
        transport.delayedStatus = new Promise(resolve => { answer = resolve; });
        const stale = (controller as any).runHeartbeat();
        controller.startHeartbeat();
        answer({ csrfToken: null, isSetupMatch: true, pageTitle: 'Setup' });
        await stale;
        assert.equal(worldLifecycleStore.getState(), 'active', 'stale Setup cannot replace a newer lifecycle');
        assert.equal(transport.disconnectCalls, 0, 'stale probe cannot disconnect the active transport');
        assert.ok((controller as any).heartbeatTimer, 'replacement monitor remains scheduled');

        let rejectPause!: (error: Error) => void;
        const failedPause = controller.withHeartbeatPaused(() => new Promise<void>((_resolve, reject) => {
            rejectPause = reject;
        }));
        rejectPause(new Error('isolated operation failed'));
        await assert.rejects(failedPause, /isolated operation failed/);
        assert.ok((controller as any).heartbeatTimer, 'failed operation also resumes monitoring');

        transport.emit('foundry:connectionFailed');
        assert.ok((controller as any).retryTimer);
        assert.equal((controller as any).heartbeatTimer, null, 'retry is the only scheduled recovery owner');
        await controller.withHeartbeatPaused(async () => undefined);
        assert.equal((controller as any).heartbeatTimer, null, 'pause completion cannot compete with a scheduled retry');
    } finally {
        controller.dispose();
        resetWorldState();
    }
}

async function runProgressReconnectTests() {
    resetWorldState();
    const { controller, transport } = createController();

    try {
        transport.isConnected = true;
        transport.emit('foundry:progress', {
            data: { action: 'launchWorld', step: 'complete' },
        });

        assert.equal(
            transport.disconnectCalls,
            1,
            'launch completion disconnects the still-connected Setup transport',
        );
        assert.equal(
            transport.connectCalls,
            1,
            'launch completion starts a fresh world connection flow',
        );
    } finally {
        controller.dispose();
        resetWorldState();
    }
}

async function runClosedWorldMonitoringTests() {
    resetWorldState();
    const { controller, transport } = createController();

    try {
        transport.emit('foundry:worldTitleDetected', { pageTitle: 'world-old' });
        transport.emit('foundry:worldDiscovered', {
            world: { id: 'world-old', title: 'Old World' },
            userCount: 1,
        });
        transport.emit('foundry:serviceAccountMissing', {
            username: 'service-user',
            worldTitle: 'Old World',
            availableUsers: ['Gamemaster (role: 4)'],
        });

        assert.equal(worldLifecycleStore.getState(), 'closed');
        assert.ok((controller as any).heartbeatTimer, 'closed state keeps passive monitoring active');

        // Returning the known-bad world must not retry its login/bootstrap loop.
        controller.stopHeartbeat();
        transport.statusResponse = {
            csrfToken: null,
            isSetupMatch: false,
            pageTitle: 'world-old',
        };
        await (controller as any).runHeartbeat();
        assert.equal(transport.connectCalls, 0);

        // Foundry returning to setup is detected even though user sessions remain blocked.
        controller.stopHeartbeat();
        transport.statusResponse = {
            csrfToken: null,
            isSetupMatch: true,
            pageTitle: 'Setup',
        };
        await (controller as any).runHeartbeat();
        assert.equal(worldLifecycleStore.getState(), 'setup');
        assert.ok((controller as any).heartbeatTimer, 'confirmed setup keeps independent monitoring');

        // Setup monitoring then detects and probes a newly started world.
        controller.stopHeartbeat();
        transport.statusResponse = {
            csrfToken: null,
            isSetupMatch: false,
            pageTitle: 'world-new',
        };
        await (controller as any).runHeartbeat();
        assert.equal(transport.connectCalls, 1);
    } finally {
        controller.dispose();
        resetWorldState();
    }
}

async function runBrowserIndependentLifecycleTest() {
    resetWorldState();
    engagementService.setActiveBrowserCount(0);
    mock.timers.enable({ apis: ['setTimeout'] });
    const transport = new FakeTransport();
    let statusChecks = 0;
    let bootstrapCalls = 0;
    transport.checkStatus = async () => { statusChecks += 1; return transport.statusResponse; };
    transport.connect = async () => {
        transport.connectCalls += 1;
        if (transport.statusResponse.isSetupMatch) transport.emit('foundry:setupDetected');
        else {
            transport.isConnected = true;
            transport.emit('foundry:worldTitleDetected', { pageTitle: 'Launched independently' });
            transport.emit('foundry:worldActive');
            transport.emit('connect');
        }
    };
    const service = SystemService.createForTests({
        createSystemClient: () => transport as any,
        attachFoundryEventIngress: () => () => undefined,
        loadSetupCache: async () => ({ worlds: {}, currentWorldId: null }),
        createWorldTransportController: deps => new WorldTransportController(deps),
    });
    // Verify the real SystemService event initiates its existing bootstrap owner;
    // native document/bootstrap details are exercised by the integration suite.
    service.recoverOrBootstrap = async () => { bootstrapCalls += 1; };
    try {
        await service.initialize({ url: 'http://fixture.invalid' });
        for (let cycle = 0; cycle < 361; cycle += 1) {
            mock.timers.tick(5000);
            await flushTasks();
        }
        assert.equal(statusChecks, 361, 'setup is still monitored every five seconds after thirty idle minutes');
        assert.equal(transport.connectCalls, 1, 'setup polling does not repeatedly log in');
        assert.equal(transport.disconnectCalls, 0, 'idle Setup probes do not repeatedly disconnect a retired transport');
        const timer = (service.getWorldTransportController() as any).heartbeatTimer;
        engagementService.setActiveBrowserCount(1);
        engagementService.setActiveBrowserCount(0);
        assert.equal(transport.connectCalls, 1, 'browser presence cannot initiate a connection');
        assert.equal((service.getWorldTransportController() as any).heartbeatTimer, timer, 'browser presence cannot reschedule the monitor');
        transport.statusResponse = { csrfToken: null, isSetupMatch: false, pageTitle: 'Launched independently' };
        mock.timers.tick(5000);
        await flushTasks();
        assert.equal(transport.connectCalls, 2, 'the server monitor discovers an externally launched world');
        assert.equal(bootstrapCalls, 1, 'SystemService begins bootstrap without any client or Admin request');
        const controller = service.getWorldTransportController();
        worldLifecycleStore.setState('active', 'fixture-bootstrap-complete');
        controller.startHeartbeat();
        const activeTimer = (controller as any).heartbeatTimer;
        await controller.connect();
        assert.equal((controller as any).heartbeatTimer, activeTimer, 'a redundant connection request must not cancel monitoring');
        transport.isConnected = false;
        transport.emit('foundry:transportDisconnected', { reason: 'transport close' });
        assert.equal(transport.connectCalls, 3, 'unexpected disconnect recovers without browsers');
        service.stopNormalTransport();
        mock.timers.tick(60000);
        await flushTasks();
        assert.equal(transport.connectCalls, 3, 'stopped controller cannot reconnect');
    } finally {
        service.stopNormalTransport();
        mock.timers.reset();
        engagementService.setActiveBrowserCount(0);
        resetWorldState();
    }
}

export async function run() {
    await runBrowserIndependentLifecycleTest();
    await runWorldControlTests();
    await runNativeShutdownRedirectTest();
    await runTransportFactTests();
    await runActiveWorldRecoveryTests();
    await runRecoveryFailureRetryTest();
    await runSetupFailureRecoveryTest();
    await runSetupHeartbeatClassificationTest();
    await runHeartbeatLifetimeTests();
    await runProgressReconnectTests();
    await runClosedWorldMonitoringTests();
    worldWorkGate.release('service-identity');
}

if (import.meta.url === `file://${process.argv[1]}`) {
    run()
        .then(() => console.log('world-transport-controller.test.ts passed'))
        .catch((error) => {
            console.error(error);
            process.exit(1);
        });
}
import { worldWorkGate } from '@server/core/world/WorldWorkGate';
