import { strict as assert } from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import type { RequestHandler } from 'express';
import type { AppConfig } from '@shared/interfaces';
import { registerSystemRoutes } from '@server/routes/protected/registerSystemRoutes';
import { registerAdminAuthRoutes } from '@server/routes/admin/registerAdminAuthRoutes';
import { registerAdminStatusRoutes } from '@server/routes/admin/registerAdminStatusRoutes';
import { registerAdminWorldRoutes } from '@server/routes/admin/registerAdminWorldRoutes';
import { registerAdminModuleRoutes } from '@server/routes/admin/registerAdminModuleRoutes';
import { createModuleRouter } from '@server/routes/modules/createModuleRouter';
import { createEnsureInitialized } from '@server/middleware/ensureInitialized';
import { worldStateStore } from '@server/core/world/WorldStateStore';
import { userStore } from '@server/core/documents/primary/users/UserStore';
import { sceneStore } from '@server/core/documents/primary/scenes/SceneStore';
import {
    getDataDir,
    getLocalModulesDataDir,
    getModulesDataDir,
    initDataDir,
    resolveDataDir,
} from '@server/core/paths';
import { ModuleSourceCategory } from '@shared/types/modules';
import {
    REMOTE_MODULE_DISTRIBUTION_ERROR_CODE,
    REMOTE_MODULE_DISTRIBUTION_ERROR_MESSAGE,
} from '@modules/registry/security/remoteDistributionPolicy';
import {
    createResponseStub,
    createRouteMap,
    createRouterStub,
    getLastHandler,
    invokeHandler,
} from './route-test-helpers';

function requireAdminAccountExists(_req: unknown, _res: unknown, next: () => void): void {
    next();
}

/**
 * Asserts a mutation route carries the full admin protection chain
 * (auth -> csrf -> audit). Identifies middleware by function name, which matches
 * the exported identifiers `requireAdminAuth`, `requireAdminCsrf`, `auditAdminAction`.
 * Guards ADR-0029 Phase 2: no privileged mutation may skip CSRF or audit.
 */
function assertMutationChain(
    routeMap: ReturnType<typeof createRouteMap>,
    method: 'post' | 'put' | 'delete',
    path: string,
): void {
    const registrations = routeMap[method].get(path);
    assert.ok(registrations?.length, `expected ${method.toUpperCase()} ${path} to be registered`);
    const chain = registrations[registrations.length - 1];
    const names = chain.map((h) => h.name);
    assert.ok(names.includes('requireAdminAuth'), `${method.toUpperCase()} ${path} must require admin auth`);
    assert.ok(names.includes('requireAdminCsrf'), `${method.toUpperCase()} ${path} must enforce CSRF`);
    assert.ok(names.includes('auditAdminAction'), `${method.toUpperCase()} ${path} must record an audit event`);
}

function seedSystemState(): void {
    worldStateStore.seed({
        world: { id: 'world-1', title: 'World One', system: 'synthetic' },
        system: { id: 'synthetic', title: 'Synthetic System', version: '1.0.0' },
        modules: [],
        scenes: [{ _id: 'scene-1', name: 'Scene One' }],
    } as any, {
        sceneData: { 'scene-1': { _id: 'scene-1', name: 'Scene One' } },
    });
}

function ensureDataDirInitialized(): void {
    try {
        getDataDir();
    } catch {
        initDataDir(resolveDataDir(['--data-dir', path.join(process.cwd(), 'temp', 'route-test-data')]));
    }
}

async function runSystemRouteSmokeTests() {
    const routeMap = createRouteMap();
    registerSystemRoutes(createRouterStub(routeMap) as any, {
        getSystemClient: () => ({ id: 'system-client' }),
        getAdapter: async () => ({
            getSystemData: async () => ({ adapter: 'synthetic' }),
        } as any),
    });

    assert.equal(routeMap.get.has('/system'), true);
    assert.equal(routeMap.get.has('/system/data'), true);
    assert.equal(routeMap.get.has('/system/scenes'), true);

    seedSystemState();
    await userStore.seed(async () => [{ _id: 'route-gm', name: 'GM', role: 4 }, { _id: 'route-player', name: 'Player', role: 1 }]);
    await sceneStore.seed(async () => [{ _id: 'scene-1', name: 'Scene One' }]);
    const gmRequest = { userSession: { userId: 'route-gm', client: {} } } as any;

    const systemRes = await invokeHandler(getLastHandler(routeMap, 'get', '/system'), {});
    assert.deepEqual(systemRes.payload, { id: 'synthetic', title: 'Synthetic System', version: '1.0.0' });

    const denied = await invokeHandler(getLastHandler(routeMap, 'get', '/system/data'), { userSession: { userId: 'route-player', client: {} } } as any);
    assert.equal(denied.statusCode, 403, 'privileged adapter cache is never a caller projection');
    const dataRes = await invokeHandler(getLastHandler(routeMap, 'get', '/system/data'), gmRequest);
    assert.deepEqual(dataRes.payload, { adapter: 'synthetic' });

    const scenesRes = await invokeHandler(getLastHandler(routeMap, 'get', '/system/scenes'), gmRequest);
    assert.deepEqual(scenesRes.payload, { 'scene-1': { _id: 'scene-1', name: 'Scene One' } });

    worldStateStore.clear('admin-system-module-routes-test');
    sceneStore.clear('admin-system-module-routes-test');
    const missingScenesRes = await invokeHandler(getLastHandler(routeMap, 'get', '/system/scenes'), gmRequest);
    assert.equal(missingScenesRes.statusCode, 404);
    assert.deepEqual(missingScenesRes.payload, { error: 'Scene data not available' });
    userStore.clear('admin-system-module-routes-test');
}

async function runAdminStatusRouteSmokeTests() {
    const routeMap = createRouteMap();
    registerAdminStatusRoutes({
        adminRouter: createRouterStub(routeMap) as any,
        requireAdminAccountExists: requireAdminAccountExists as any,
        adminService: {
            getStatus: async () => ({ success: true, status: 'ok' }),
            listWorlds: async () => [{ id: 'world-1' }],
            getCache: async () => ({ currentWorldId: 'world-1' }),
        } as any,
    });

    assert.equal(routeMap.get.has('/status'), true);
    assert.equal(routeMap.get.has('/worlds'), true);
    assert.equal(routeMap.get.has('/cache'), true);
    assert.equal(routeMap.get.has('/audit'), true);

    const statusRes = await invokeHandler(getLastHandler(routeMap, 'get', '/status'), {});
    assert.deepEqual(statusRes.payload, { success: true, status: 'ok' });

    const worldsRes = await invokeHandler(getLastHandler(routeMap, 'get', '/worlds'), {});
    assert.deepEqual(worldsRes.payload, [{ id: 'world-1' }]);
}

async function runAdminAuthRouteSmokeTests() {
    const routeMap = createRouteMap();
    const adminLoginLimiter: RequestHandler = (_req, _res, next) => next();
    registerAdminAuthRoutes({
        adminRouter: createRouterStub(routeMap) as any,
        requireAdminAccountExists: requireAdminAccountExists as any,
        adminLoginLimiter: adminLoginLimiter as any,
    });

    assert.equal(routeMap.post.has('/auth/setup'), true);
    assert.equal(routeMap.post.has('/auth/login'), true);
    assert.equal(routeMap.post.has('/auth/reset'), true);
    assert.equal(routeMap.post.has('/auth/logout'), true);
    assert.equal(routeMap.get.has('/auth/me'), true);
    assert.equal(routeMap.get.has('/auth/status'), true);

    // /auth/me must require a valid admin session.
    const meChain = routeMap.get.get('/auth/me')?.at(-1);
    assert.ok(meChain?.some(h => h.name === 'requireAdminAuth'), '/auth/me must require admin auth');

    // Logout is an authenticated mutation; it must carry the full protection chain.
    assertMutationChain(routeMap, 'post', '/auth/logout');

    // Credential-sensitive endpoints must be rate-limited (ADR-0029 Phase 3).
    // The limiter is the exact handler passed in, so assert by reference.
    for (const path of ['/auth/login', '/auth/setup', '/auth/reset']) {
        const chain = routeMap.post.get(path)?.at(-1);
        assert.ok(chain?.includes(adminLoginLimiter), `${path} must be rate-limited`);
    }
}

async function runAdminWorldRouteSmokeTests() {
    const routeMap = createRouteMap();
    registerAdminWorldRoutes({
        adminRouter: createRouterStub(routeMap) as any,
        requireAdminAccountExists: requireAdminAccountExists as any,
        adminService: {
            launchWorld: async (worldId: string) => ({ success: true, worldId }),
            shutdownWorld: async () => ({ success: true, shutdown: true }),
        } as any,
    });

    assert.equal(routeMap.post.has('/world/launch'), true);
    assert.equal(routeMap.post.has('/world/shutdown'), true);
    assert.equal(routeMap.post.has('/world/retry'), true);

    // World control mutations must carry the full protection chain (ADR-0029 Phase 2).
    assertMutationChain(routeMap, 'post', '/world/launch');
    assertMutationChain(routeMap, 'post', '/world/shutdown');
    assertMutationChain(routeMap, 'post', '/world/retry');

    const launchRes = await invokeHandler(
        getLastHandler(routeMap, 'post', '/world/launch'),
        { body: { worldId: 'world-1' } } as any,
    );
    assert.deepEqual(launchRes.payload, { success: true, worldId: 'world-1' });

    const shutdownRes = await invokeHandler(getLastHandler(routeMap, 'post', '/world/shutdown'), {});
    assert.deepEqual(shutdownRes.payload, { success: true, shutdown: true });

    const failureMap = createRouteMap();
    registerAdminWorldRoutes({
        adminRouter: createRouterStub(failureMap) as any,
        requireAdminAccountExists: requireAdminAccountExists as any,
        adminService: {
            launchWorld: async () => {
                throw new Error('Foundry rejected request');
            },
            shutdownWorld: async () => ({ success: true }),
        } as any,
    });

    const failureRes = await invokeHandler(
        getLastHandler(failureMap, 'post', '/world/launch'),
        { body: { worldId: 'world-1' } } as any,
    );
    assert.equal(failureRes.statusCode, 500);
    assert.deepEqual(failureRes.payload, { error: 'Foundry rejected request' });
}

function runWorldRuntimeReadinessGate() {
    const invoke = (cacheReady: boolean, worldReady: boolean) => {
        let statusCode = 200;
        let payload: unknown;
        let nextCalls = 0;
        const response = {
            status(code: number) { statusCode = code; return this; },
            json(value: unknown) { payload = value; return this; },
        };
        createEnsureInitialized(
            { isCacheReady: () => cacheReady },
            () => worldReady,
        )({} as any, response as any, () => { nextCalls += 1; });
        return { statusCode, payload, nextCalls };
    };

    assert.deepEqual(invoke(false, false), {
        statusCode: 503,
        payload: { status: 'initializing', message: 'Compendium cache is warming up, please wait.' },
        nextCalls: 0,
    });
    assert.deepEqual(invoke(true, false), {
        statusCode: 503,
        payload: { status: 'initializing', message: 'World runtime is initializing or restarting, please wait.' },
        nextCalls: 0,
    });
    assert.deepEqual(invoke(true, true), { statusCode: 200, payload: undefined, nextCalls: 1 });
}

async function runAdminModuleRouteSmokeTests() {
    // The remote-install assertion enters the manager facade, which initializes
    // registry state even though policy denial occurs before artifact handling.
    ensureDataDirInitialized();
    const routeMap = createRouteMap();
    const broadcasts: Array<{ event: string; data: unknown }> = [];
    registerAdminModuleRoutes({
        adminRouter: createRouterStub(routeMap) as any,
        config: { security: { rateLimit: { enabled: true } } } as AppConfig,
        requireAdminAccountExists: requireAdminAccountExists as any,
        requestServerRestart: (reason, detail) => broadcasts.push({ event: 'serverRestarting', data: { reason, ...detail } }),
    });

    const [paths, limiter, captureImpact] = routeMap.use[0];
    assert.deepEqual(paths, ['/modules', '/lifecycle', '/manager', '/catalog']);
    assert.equal(typeof (limiter as unknown as { resetKey: unknown }).resetKey, 'function',
        'module mutation limiter must precede authorization and impact capture');
    assert.equal(typeof captureImpact, 'function');

    assert.equal(routeMap.get.has('/lifecycle'), true);
    assert.equal(routeMap.post.has('/lifecycle/:moduleId/enable'), true);
    assert.equal(routeMap.post.has('/lifecycle/:moduleId/disable'), true);
    assert.equal(routeMap.post.has('/lifecycle/:moduleId/switch-source'), true);
    assert.equal(routeMap.post.has('/manager/:moduleId/dry-run/install'), true);
    assert.equal(routeMap.post.has('/manager/:moduleId/dry-run/upgrade'), true);
    assert.equal(routeMap.post.has('/manager/:moduleId/archive/dry-run/install'), true);
    assert.equal(routeMap.post.has('/manager/:moduleId/archive/dry-run/upgrade'), true);
    assert.equal(routeMap.post.has('/manager/:moduleId/archive/install'), true);
    assert.equal(routeMap.post.has('/manager/:moduleId/archive/upgrade'), true);
    assert.equal(routeMap.post.has('/manager/:moduleId/release/dry-run/install'), true);
    assert.equal(routeMap.post.has('/manager/:moduleId/release/dry-run/upgrade'), true);
    assert.equal(routeMap.post.has('/manager/:moduleId/release/install'), true);
    assert.equal(routeMap.post.has('/manager/:moduleId/release/upgrade'), true);
    assert.equal(routeMap.get.has('/manager/:moduleId/update-policy'), true);
    assert.equal(routeMap.put.has('/manager/:moduleId/update-policy'), true);
    assert.equal(routeMap.get.has('/sources'), true);
    assert.equal(routeMap.post.has('/sources'), true);
    assert.equal(routeMap.put.has('/sources/:id'), true);
    assert.equal(routeMap.delete.has('/sources/:id'), true);
    assert.equal(routeMap.post.has('/sources/:id/test'), true);
    assert.equal(routeMap.get.has('/sources/:id/modules'), true);
    assert.equal(routeMap.get.has('/catalog'), true);
    assert.equal(routeMap.get.has('/sources/:sourceId/modules/:moduleId/release'), true);
    assert.equal(routeMap.post.has('/sources/:sourceId/modules/:moduleId/dry-run/install'), true);
    assert.equal(routeMap.post.has('/sources/:sourceId/modules/:moduleId/dry-run/upgrade'), true);
    assert.equal(routeMap.post.has('/sources/:sourceId/modules/:moduleId/install'), true);
    assert.equal(routeMap.post.has('/sources/:sourceId/modules/:moduleId/upgrade'), true);
    assert.equal(routeMap.post.has('/server/restart'), true);

    // Every module-lifecycle / source / restart mutation must carry the full
    // protection chain. switch-source was previously missing CSRF + audit (ADR-0029 Phase 2).
    assertMutationChain(routeMap, 'post', '/lifecycle/:moduleId/enable');
    assertMutationChain(routeMap, 'post', '/lifecycle/:moduleId/disable');
    assertMutationChain(routeMap, 'post', '/lifecycle/:moduleId/switch-source');
    assertMutationChain(routeMap, 'post', '/manager/:moduleId/install');
    assertMutationChain(routeMap, 'post', '/manager/:moduleId/uninstall');
    assertMutationChain(routeMap, 'post', '/manager/:moduleId/upgrade');
    assertMutationChain(routeMap, 'post', '/manager/:moduleId/validate');
    assertMutationChain(routeMap, 'post', '/manager/:moduleId/archive/dry-run/install');
    assertMutationChain(routeMap, 'post', '/manager/:moduleId/archive/dry-run/upgrade');
    assertMutationChain(routeMap, 'post', '/manager/:moduleId/archive/install');
    assertMutationChain(routeMap, 'post', '/manager/:moduleId/archive/upgrade');
    assertMutationChain(routeMap, 'post', '/manager/:moduleId/release/dry-run/install');
    assertMutationChain(routeMap, 'post', '/manager/:moduleId/release/dry-run/upgrade');
    assertMutationChain(routeMap, 'post', '/manager/:moduleId/release/install');
    assertMutationChain(routeMap, 'post', '/manager/:moduleId/release/upgrade');
    assertMutationChain(routeMap, 'put', '/manager/:moduleId/update-policy');
    assertMutationChain(routeMap, 'post', '/sources');
    assertMutationChain(routeMap, 'put', '/sources/:id');
    assertMutationChain(routeMap, 'delete', '/sources/:id');
    assertMutationChain(routeMap, 'post', '/sources/:sourceId/modules/:moduleId/dry-run/install');
    assertMutationChain(routeMap, 'post', '/sources/:sourceId/modules/:moduleId/dry-run/upgrade');
    assertMutationChain(routeMap, 'post', '/sources/:sourceId/modules/:moduleId/install');
    assertMutationChain(routeMap, 'post', '/sources/:sourceId/modules/:moduleId/upgrade');
    assertMutationChain(routeMap, 'post', '/server/restart');
    assertMutationChain(routeMap, 'post', '/modules/rescan');
    assertMutationChain(routeMap, 'post', '/lifecycle/:moduleId/recheck-content');
    assertMutationChain(routeMap, 'post', '/lifecycle/:moduleId/content-selections');
    const selectionDenied = await invokeHandler(getLastHandler(routeMap, 'post', '/lifecycle/:moduleId/content-selections'), { params: { moduleId: 'unrelated' }, body: { worldId: 'old-world', selections: [] } } as any);
    assert.equal(selectionDenied.statusCode, 409, 'inactive content selections cannot mutate preferences');
    const recheckDenied = await invokeHandler(getLastHandler(routeMap, 'post', '/lifecycle/:moduleId/recheck-content'), { params: { moduleId: 'unrelated' }, body: { worldId: 'old-world' } } as any);
    assert.equal(recheckDenied.statusCode, 409, 'inactive or stale content requests do not recover another world');
    assertMutationChain(routeMap, 'post', '/modules/:moduleId/forget-local');

    const archiveRoute = '/manager/:moduleId/archive/dry-run/install';
    const archiveChain = routeMap.post.get(archiveRoute)?.at(-1);
    assert.ok(archiveChain, 'archive dry-run route must be registered');
    const middlewareNames = archiveChain.map((handler) => handler.name);
    const rawParserIndex = middlewareNames.indexOf('rawParser');
    assert.ok(rawParserIndex > middlewareNames.indexOf('auditAdminAction'), 'archive bytes must be parsed after admin protection');

    const archivesDir = path.join(getDataDir(), 'dist', 'archives');
    fs.mkdirSync(archivesDir, { recursive: true });
    const listUploads = () => fs.readdirSync(archivesDir).filter((name) => name.startsWith('.admin-upload-'));
    const uploadsBefore = listUploads();
    const malformedArchive = await invokeHandler(
        getLastHandler(routeMap, 'post', archiveRoute),
        {
            params: { moduleId: 'broken-archive' },
            query: {},
            body: Buffer.from('not a gzip archive'),
        } as any,
    );
    assert.equal(malformedArchive.statusCode, 200);
    assert.equal((malformedArchive.payload as any).wouldProceed, false);
    assert.deepEqual(listUploads(), uploadsBefore, 'temporary admin uploads must be removed after validation failure');

    const unsupportedBody = await invokeHandler(
        getLastHandler(routeMap, 'post', archiveRoute),
        { params: { moduleId: 'broken-archive' }, query: {}, body: {} } as any,
    );
    assert.equal(unsupportedBody.statusCode, 415);
    assert.deepEqual(listUploads(), uploadsBefore, 'unsupported uploads must not create temporary files');

    const releaseRoute = '/manager/:moduleId/release/dry-run/install';
    const missingReleaseSource = await invokeHandler(
        getLastHandler(routeMap, 'post', releaseRoute),
        { params: { moduleId: 'public-module' }, body: {} } as any,
    );
    assert.equal(missingReleaseSource.statusCode, 400);
    assert.equal((missingReleaseSource.payload as any).errorCode, 'invalid-request');

    const ambiguousReleaseSource = await invokeHandler(
        getLastHandler(routeMap, 'post', releaseRoute),
        {
            params: { moduleId: 'public-module' },
            body: {
                manifestUrl: 'https://example.com/manifest.json',
                repository: 'https://github.com/example/public-module',
            },
        } as any,
    );
    assert.equal(ambiguousReleaseSource.statusCode, 400);
    assert.equal((ambiguousReleaseSource.payload as any).errorCode, 'invalid-request');

    const invalidUpdatePolicy = await invokeHandler(
        getLastHandler(routeMap, 'put', '/manager/:moduleId/update-policy'),
        { params: { moduleId: 'missing-policy' }, body: { source: 'official-catalog' } } as any,
    );
    assert.equal(invalidUpdatePolicy.statusCode, 400);

    const missingUpdatePolicy = await invokeHandler(
        getLastHandler(routeMap, 'get', '/manager/:moduleId/update-policy'),
        { params: { moduleId: 'missing-policy' } } as any,
    );
    assert.equal(missingUpdatePolicy.statusCode, 404);

    const sourceList = await invokeHandler(getLastHandler(routeMap, 'get', '/sources'), {});
    assert.equal(sourceList.statusCode, 200);
    const sourceIds = ((sourceList.payload as any).profiles as Array<{ id: string }>).map((profile) => profile.id);
    assert.equal(sourceIds.includes('local-default'), true);
    assert.equal(sourceIds.includes('official-catalog'), true);

    const credentialedSource = await invokeHandler(
        getLastHandler(routeMap, 'post', '/sources'),
        {
            body: {
                name: 'Private source',
                baseUrl: 'https://example.invalid/catalog.json',
                auth: { type: 'bearer', token: 'secret' },
            },
        } as any,
    );
    assert.equal(credentialedSource.statusCode, 400);

    const missingSourceTest = await invokeHandler(
        getLastHandler(routeMap, 'post', '/sources/:id/test'),
        { params: { id: 'missing-source' }, body: {} } as any,
    );
    assert.equal(missingSourceTest.statusCode, 404);

    const missingSourceModules = await invokeHandler(
        getLastHandler(routeMap, 'get', '/sources/:id/modules'),
        { params: { id: 'missing-source' } } as any,
    );
    assert.equal(missingSourceModules.statusCode, 404);

    const missingCatalogInstall = await invokeHandler(
        getLastHandler(routeMap, 'post', '/sources/:sourceId/modules/:moduleId/dry-run/install'),
        {
            params: { sourceId: 'missing-source', moduleId: 'public-module' },
            body: {},
        } as any,
    );
    assert.equal(missingCatalogInstall.statusCode, 404);

    const missingCatalogRelease = await invokeHandler(
        getLastHandler(routeMap, 'get', '/sources/:sourceId/modules/:moduleId/release'),
        { params: { sourceId: 'missing-source', moduleId: 'public-module' } } as any,
    );
    assert.equal(missingCatalogRelease.statusCode, 404);

    // Remote install attempts expose the same stable code and HTTP capability
    // status as the dedicated source-profile endpoints.
    const remoteInstall = await invokeHandler(
        getLastHandler(routeMap, 'post', '/manager/:moduleId/install'),
        {
            params: { moduleId: 'remote-module' },
            body: { source: 'https://example.invalid/remote-module.tgz', version: '1.0.0' },
        } as any,
    );
    assert.equal(remoteInstall.statusCode, 501);
    assert.deepEqual(remoteInstall.payload, {
        success: false,
        moduleId: 'remote-module',
        operation: 'install',
        errorCode: REMOTE_MODULE_DISTRIBUTION_ERROR_CODE,
        error: REMOTE_MODULE_DISTRIBUTION_ERROR_MESSAGE,
        previousStatus: undefined,
    });

    const invalidSourceRes = await invokeHandler(
        getLastHandler(routeMap, 'post', '/lifecycle/:moduleId/switch-source'),
        { params: { moduleId: 'shadowdark' }, body: { source: 'invalid' } } as any,
    );
    assert.equal(invalidSourceRes.statusCode, 400);
    assert.deepEqual(invalidSourceRes.payload, {
        success: false,
        error: `source must be "${ModuleSourceCategory.Local}" or "${ModuleSourceCategory.Managed}"`,
    });
    assert.deepEqual(broadcasts, []);

    const invalidIdRes = await invokeHandler(
        getLastHandler(routeMap, 'post', '/lifecycle/:moduleId/switch-source'),
        { params: { moduleId: '../secret' }, body: { source: ModuleSourceCategory.Local } } as any,
    );
    assert.equal(invalidIdRes.statusCode, 400);
    assert.deepEqual(invalidIdRes.payload, {
        success: false,
        error: 'Invalid module ID',
        errorCode: 'invalid-module-id',
    });
    assert.deepEqual(broadcasts, []);
    const restartRes = await invokeHandler(getLastHandler(routeMap, 'post', '/server/restart'), {});
    assert.equal(restartRes.statusCode, 200);
    assert.deepEqual(restartRes.payload, {
        success: true,
        message: 'Server is restarting',
        restartScheduled: true,
    });
    assert.deepEqual(broadcasts, [{
        event: 'serverRestarting',
        data: { reason: 'admin-requested-restart' },
    }]);
}

function getExpressRouteHandler(router: any, path: string, method: string): RequestHandler {
    const layer = router.stack.find((entry: any) => entry.route?.path === path && entry.route?.methods?.[method]);
    assert.ok(layer, `expected ${method.toUpperCase()} ${path} to be registered`);
    const stack = layer.route.stack;
    return stack[stack.length - 1].handle;
}

async function runModuleRouterSmokeTests() {
    ensureDataDirInitialized();

    const router = createModuleRouter({
        tryAuthenticateSession: ((_req, _res, next) => next()) as RequestHandler,
    }) as any;

    assert.ok(router.stack.some((entry: any) => !entry.route && entry.name === 'tryAuthenticateSession'), 'auth middleware should be mounted');
    assert.ok(router.stack.some((entry: any) => entry.route?.path === '/:id/ui'), 'UI artifact route should be mounted');
    assert.ok(router.stack.some((entry: any) => entry.route?.path === '/:id/ui-error'), 'UI health report route should be mounted');
    assert.ok(router.stack.some((entry: any) => entry.route?.path === '/:id/assets/{*assetPath}'), 'asset route should be mounted');
    assert.ok(router.stack.some((entry: any) => entry.route?.path instanceof RegExp), 'module proxy catch-all should be mounted');

    const uiHandler = getExpressRouteHandler(router, '/:id/ui', 'get');
    const res = createResponseStub();
    await uiHandler({ params: { id: 'missing-module' } } as any, res, (() => undefined) as any);
    assert.equal(res.statusCode, 404);
    assert.deepEqual(res.payload, { error: 'Module "missing-module" not found' });

    const uiErrorHandler = getExpressRouteHandler(router, '/:id/ui-error', 'post');
    const uiErrorRes = createResponseStub();
    await uiErrorHandler({
        params: { id: 'missing-module' },
        body: { message: 'Client failed to import module UI', source: 'managed' },
    } as any, uiErrorRes, (() => undefined) as any);
    assert.equal(uiErrorRes.statusCode, 401);
    assert.deepEqual(uiErrorRes.payload, {
        error: 'Authentication required',
        code: 'authentication-required',
    });

    const moduleId = 'asset-source-test';
    const managedModuleDir = path.join(getModulesDataDir(), moduleId);
    const localModuleDir = path.join(getLocalModulesDataDir(), moduleId);
    const assetRelativePath = path.join('assets', 'theme.css');

    try {
        // Both copies intentionally contain the same URL so this catches the old
        // managed-first behavior when the registry has selected local development.
        fs.mkdirSync(path.dirname(path.join(managedModuleDir, assetRelativePath)), { recursive: true });
        fs.mkdirSync(path.dirname(path.join(localModuleDir, assetRelativePath)), { recursive: true });
        fs.writeFileSync(path.join(managedModuleDir, assetRelativePath), '/* managed */', 'utf8');
        fs.writeFileSync(path.join(localModuleDir, assetRelativePath), '/* local */', 'utf8');

        const invokeAssetRoute = async (source: ModuleSourceCategory | undefined) => {
            const sourceRouter = createModuleRouter({
                tryAuthenticateSession: ((_req, _res, next) => next()) as RequestHandler,
                getModuleAssetSource: () => source,
            }) as any;
            const handler = getExpressRouteHandler(sourceRouter, '/:id/assets/{*assetPath}', 'get');
            const response = createResponseStub();
            await handler({ params: { id: moduleId, assetPath: ['theme.css'] } } as any, response, (() => undefined) as any);
            return response;
        };

        const localAsset = await invokeAssetRoute(ModuleSourceCategory.Local);
        assert.equal(localAsset.filePath, fs.realpathSync(path.join(localModuleDir, assetRelativePath)));
        assert.equal(localAsset.headers['Cache-Control'], 'no-cache', 'mutable local assets must revalidate');

        const managedAsset = await invokeAssetRoute(ModuleSourceCategory.Managed);
        assert.equal(managedAsset.filePath, fs.realpathSync(path.join(managedModuleDir, assetRelativePath)));
        assert.equal(managedAsset.headers['Cache-Control'], 'no-cache', 'selected managed version can change at the same URL');

        const inactiveAsset = await invokeAssetRoute(undefined);
        assert.equal(inactiveAsset.statusCode, 404);
        assert.deepEqual(inactiveAsset.payload, { error: `Module "${moduleId}" not found` });
    } finally {
        fs.rmSync(managedModuleDir, { recursive: true, force: true });
        fs.rmSync(localModuleDir, { recursive: true, force: true });
    }
}

export async function run() {
    await runSystemRouteSmokeTests();
    await runAdminAuthRouteSmokeTests();
    await runAdminStatusRouteSmokeTests();
    await runAdminWorldRouteSmokeTests();
    runWorldRuntimeReadinessGate();
    await runAdminModuleRouteSmokeTests();
    await runModuleRouterSmokeTests();
    console.log('  - Admin/System/Module route smoke: all checks passed');
}

if (import.meta.url === `file://${process.argv[1]}`) {
    run()
        .then(() => console.log('admin-system-module-routes.test.ts passed'))
        .catch((error) => {
            console.error(error);
            process.exit(1);
        });
}
