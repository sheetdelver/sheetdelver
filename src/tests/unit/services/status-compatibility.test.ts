import { strict as assert } from 'node:assert';
import { systemService, worldBootstrapper } from '@server/services/world';
import { SetupManager } from '@core/world/SetupManager';
import { worldLifecycleStore } from '@server/core/world/WorldLifecycleStore';
import { worldStateStore } from '@server/core/world/WorldStateStore';
import { determineConnectionStep } from '@client/ui/context/foundryConnectionStep';
import { createAdminService } from '@server/services/admin/AdminService';
import { createStatusService, projectPublicStatus } from '@server/services/status/StatusService';
import type {
    FoundryCompatibilityStatus,
    FoundryCompatibilityStatusPayload,
    SystemStatusPayload,
} from '@shared/contracts/status';

function diagnostic(
    status: FoundryCompatibilityStatus,
    generation: number | null,
): FoundryCompatibilityStatusPayload {
    return {
        status,
        generation,
        minGeneration: 13,
        maxGeneration: 14,
        message: `synthetic ${status}`,
        checkedAt: 123456,
    };
}

function createConfig() {
    return {
        app: {
            host: 'localhost',
            port: 3000,
            apiPort: 3000,
            adminOrigin: 'http://localhost:3000',
            protocol: 'http',
            chatHistory: 100,
            version: '0.0.0-test',
            url: 'http://localhost:3000',
        },
        foundry: {
            host: 'foundry.test',
            port: 30000,
            protocol: 'http',
            url: 'http://foundry.test',
        },
        debug: { enabled: false, level: 1, fileLevel: 4 },
    };
}

function patchStatusSingletons() {
    const originalGetSystemClient = systemService.getSystemClient;
    const originalLoadCache = SetupManager.loadCache;

    (systemService as any).getSystemClient = () => ({
        isConnected: true,
        url: 'http://foundry.test',
        userId: 'gm-user',
        isExplicitSession: true,
        discoveredUserId: 'gm-user',
        launchWorld: async () => undefined,
        shutdownWorld: async () => undefined,
    });
    SetupManager.loadCache = async () => ({ worlds: {}, currentWorldId: null });

    return () => {
        (systemService as any).getSystemClient = originalGetSystemClient;
        SetupManager.loadCache = originalLoadCache;
        worldStateStore.clear('status-compatibility-test');
        worldLifecycleStore.reset('status-compatibility-test');
    };
}

async function projectCompatibility(
    compatibility: FoundryCompatibilityStatusPayload | null,
): Promise<SystemStatusPayload> {
    const statusService = createStatusService({
        config: createConfig(),
        foundryUserConnections: { isCacheReady: () => true },
        getFoundryCompatibility: () => compatibility,
    });

    return statusService.getSystemStatusPayload();
}

async function runStatusProjectionTests() {
    const restore = patchStatusSingletons();

    try {
        const cases = [
            diagnostic('supported', 13),
            diagnostic('supported', 14),
            diagnostic('newer-untested', 15),
            diagnostic('unknown', null),
            diagnostic('unsupported', 12),
        ];

        for (const entry of cases) {
            const payload = await projectCompatibility(entry);
            assert.deepEqual(payload.foundryCompatibility, entry);
            assert.deepEqual(payload.debug, { enabled: false, level: 1 }, 'file journal level stays server-only');
        }

        const originalDiagnostic = worldBootstrapper.getBootstrapDiagnostic;
        try {
            worldBootstrapper.getBootstrapDiagnostic = () => ({ phase: 'compatibility', reason: 'Scene.private.Token.secret', remediation: 'private instructions' });
            worldLifecycleStore.setState('startup', 'test-failed-bootstrap');
            const failed = await projectCompatibility(null);
            assert.equal(failed.system.status, 'unavailable');
            assert.equal(failed.initialized, false);
            assert.equal(JSON.stringify(failed).includes('Scene.private'), false, 'even authenticated player status contains no admin source diagnostic');
            assert.equal(projectPublicStatus(failed).system.status, 'unavailable');
            assert.equal(JSON.stringify(projectPublicStatus(failed)).includes('private'), false, 'public status omits diagnostic details');
            worldBootstrapper.getBootstrapDiagnostic = () => null;
            assert.equal((await projectCompatibility(null)).system.status, 'startup', 'retry clears terminal status');
        } finally { worldBootstrapper.getBootstrapDiagnostic = originalDiagnostic; }

        const nullPayload = await projectCompatibility(null);
        assert.equal(nullPayload.foundryCompatibility, null);

        worldLifecycleStore.setState('setup', 'test-setup');
        const setupPayload = await projectCompatibility(null);
        assert.equal(setupPayload.system.status, 'setup');
        assert.equal(setupPayload.system.worldTitle, undefined, 'Setup cannot masquerade as a starting world');
        worldLifecycleStore.reset('status-compatibility-test');

        const original = diagnostic('newer-untested', 15);
        const payload = await projectCompatibility(original);
        assert.ok(payload.foundryCompatibility);
        payload.foundryCompatibility.status = 'unsupported';

        const freshPayload = await projectCompatibility(original);
        assert.equal(freshPayload.foundryCompatibility?.status, 'newer-untested');
    } finally {
        restore();
    }
}

async function runAdminStatusProjectionTest() {
    const restore = patchStatusSingletons();

    try {
        const foundryCompatibility = diagnostic('unsupported', 12);
        const adminService = createAdminService({
            getSystemStatusPayload: async () => ({
                connected: true,
                worldId: null,
                initialized: true,
                isConfigured: false,
                foundryCompatibility,
                users: [],
                system: { id: null, status: 'closed' },
                url: 'http://foundry.test',
                appVersion: '0.0.0-test',
                debug: { enabled: false, level: 1 },
            } satisfies SystemStatusPayload),
        });

        const adminStatus = await adminService.getStatus();
        assert.deepEqual(adminStatus.foundryCompatibility, foundryCompatibility);
        assert.equal(adminStatus.worldState, worldLifecycleStore.getState());
    } finally {
        restore();
    }
}

export async function run() {
    await runConfiguredWithoutImportTests();
    await runStatusProjectionTests();
    await runAdminStatusProjectionTest();
    await runBackgroundFallbackTests();
    console.log('  - Status compatibility diagnostics: all checks passed');
}

async function runBackgroundFallbackTests() {
    const restore = patchStatusSingletons();
    try {
        const cases = [
            { world: '', system: '', scene: '', expected: 'ui/backgrounds/setup.webp' },
            { world: '', system: 'systems/test/art.webp', scene: '', expected: 'systems/test/art.webp' },
            { world: '', system: '', scene: 'scenes/welcome.webp', expected: 'scenes/welcome.webp' },
            { world: 'https://cdn.example/world.webp', system: 'system.webp', scene: '', expected: 'https://cdn.example/world.webp' },
        ];
        for (const test of cases) {
            worldStateStore.seed({
                world: { id: 'test', title: 'Test', background: test.world },
                system: { id: '', background: test.system },
            } as Parameters<typeof worldStateStore.seed>[0], {
                sceneData: { NUEDEFAULTSCENE0: { background: { src: test.scene } } } as Parameters<typeof worldStateStore.setSceneData>[0],
            });
            const status = await projectCompatibility(null);
            const expected = test.expected.startsWith('https:') ? test.expected : 'http://foundry.test/' + test.expected;
            assert.equal(status.system.worldBackground || status.system.background, expected);
        }
    } finally {
        restore();
    }
}

if (import.meta.url === `file://${process.argv[1]}`) {
    run()
        .then(() => console.log('status-compatibility.test.ts passed'))
        .catch((error) => {
            console.error(error);
            process.exit(1);
        });
}


async function runConfiguredWithoutImportTests() {
    const restore = patchStatusSingletons();
    try {
        worldStateStore.clear('fresh-install');
        SetupManager.loadCache = async () => { throw new Error('Status must not require the optional import cache'); };
        let ready = false;
        const service = createStatusService({ config: createConfig(),
            foundryUserConnections: { isCacheReady: () => ready }, getFoundryCompatibility: () => null });
        worldLifecycleStore.setState('offline', 'configured-but-offline');
        const offline = await service.getSystemStatusPayload();
        assert.equal(offline.isConfigured, true);
        assert.equal(offline.initialized, false, 'configured does not imply prepared');
        assert.equal(determineConnectionStep(offline, 'setup', { isConfigured: offline.isConfigured, isAuthenticated: false }), 'initializing');
        worldLifecycleStore.setState('setup', 'no-world');
        const setup = await service.getSystemStatusPayload();
        assert.equal(determineConnectionStep(setup, 'setup', { isConfigured: setup.isConfigured, isAuthenticated: false }), 'world-closed');
        worldStateStore.seed({ world: { id: 'fresh-world', title: 'Live world' }, system: { id: '' } } as Parameters<typeof worldStateStore.seed>[0]);
        worldLifecycleStore.setState('active', 'live-world'); ready = true;
        const active = await service.getSystemStatusPayload();
        assert.equal(active.initialized, true);
        assert.equal(active.isConfigured, true);
        assert.equal(determineConnectionStep(active, 'setup', { isConfigured: active.isConfigured, isAuthenticated: false }), 'login');
        assert.equal(projectPublicStatus(active).isConfigured, true);
        const config = createConfig(); config.foundry.url = '';
        const unconfigured = await createStatusService({ config,
            foundryUserConnections: { isCacheReady: () => false }, getFoundryCompatibility: () => null }).getSystemStatusPayload();
        assert.equal(unconfigured.isConfigured, false, 'a stale snapshot cannot replace endpoint configuration');
    } finally { restore(); }
}
