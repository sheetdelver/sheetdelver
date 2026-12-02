import { strict as assert } from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
    __resetRegistryForTests,
    getModuleLifecycleState,
    initializeRegistry,
    enableModule,
    recordModuleRuntimeFailure,
} from '@modules/registry/server';
import { createModuleRouter } from '@server/routes/modules/createModuleRouter';
import { createResponseStub } from '../routing/route-test-helpers';
import { ModuleUiHealthRateLimiter, sanitizeModuleUiHealthText } from '@server/security/moduleUiHealthPolicy';
import type { RequestHandler } from 'express';

const STATE_ENV = 'SHEET_DELVER_MODULE_STATE_FILE';

function mkTempFile(prefix: string): string {
    return path.join(os.tmpdir(), `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}.json`);
}

function writeJson(filePath: string, value: unknown): void {
    fs.writeFileSync(filePath, JSON.stringify(value, null, 2), 'utf8');
}

function getRouteHandler(router: any, routePath: string, method = 'post'): RequestHandler {
    const layer = router.stack.find((entry: any) => entry.route?.path === routePath && entry.route?.methods?.[method]);
    assert.ok(layer, `expected ${method} ${routePath}`);
    return layer.route.stack.at(-1).handle;
}

export async function run(): Promise<void> {
    const previousStateFile = process.env[STATE_ENV];
    const {
        __resetDataDirForTests,
        getDataDir,
        getLocalModulesDataDir,
        getModulesDataDir,
        initDataDir,
    } = await import('../../../server/core/paths');
    let previousDataDir: string | null = null;
    try {
        previousDataDir = getDataDir();
    } catch {
        previousDataDir = null;
    }

    const stateFilePath = mkTempFile('sheet-delver-ui-health-state');
    const testDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sheet-delver-ui-health-data-'));

    try {
        process.env[STATE_ENV] = stateFilePath;
        initDataDir(testDataDir);

        const moduleDir = path.join(getModulesDataDir(), 'uihealth');
        fs.mkdirSync(path.join(moduleDir, 'dist'), { recursive: true });
        writeJson(path.join(moduleDir, 'info.json'), {
            id: 'uihealth',
            title: 'UI Health Test Module',
            version: '1.0.0',
            manifest: {
                ui: 'dist/ui.js',
                logic: 'dist/logic.js',
            },
        });
        fs.writeFileSync(path.join(moduleDir, 'dist', 'ui.js'), 'export default {};', 'utf8');
        fs.writeFileSync(path.join(moduleDir, 'dist', 'logic.js'), 'export default class Adapter {}', 'utf8');

        const localModuleDir = path.join(getLocalModulesDataDir(), 'localhealth');
        fs.mkdirSync(path.join(localModuleDir, 'module'), { recursive: true });
        fs.mkdirSync(path.join(localModuleDir, 'src', 'server'), { recursive: true });
        writeJson(path.join(localModuleDir, 'info.json'), {
            id: 'localhealth',
            title: 'Local UI Health Test Module',
            version: '1.0.0',
            manifest: {
                ui: 'module/ui.ts',
                logic: 'src/server/adapter.ts',
            },
        });
        fs.writeFileSync(path.join(localModuleDir, 'module', 'ui.ts'), 'export default {};', 'utf8');
        fs.writeFileSync(
            path.join(localModuleDir, 'src', 'server', 'adapter.ts'),
            'export default class Adapter {}',
            'utf8',
        );

        __resetRegistryForTests();
        initializeRegistry();
        assert.equal(enableModule("uihealth"), true);
        assert.equal(enableModule("localhealth"), true);

        const router = createModuleRouter({
            tryAuthenticateSession: ((_req, _res, next) => next()) as RequestHandler,
        }) as any;
        const report = getRouteHandler(router, '/:id/ui-error');

        const guestResponse = createResponseStub();
        await report({ params: { id: 'uihealth' }, body: { source: 'managed' } } as any, guestResponse, (() => undefined) as any);
        assert.equal(guestResponse.statusCode, 401);

        const unknownResponse = createResponseStub();
        await report({
            params: { id: 'unknown' },
            body: { source: 'managed' },
            userSession: { id: 'session-1', userId: 'user-1' },
        } as any, unknownResponse, (() => undefined) as any);
        assert.equal(unknownResponse.statusCode, 404);

        const validResponse = createResponseStub();
        await report({
            params: { id: 'UIHEALTH' },
            body: { source: 'managed', message: 'SyntaxError:\n forged log\u0000tail' },
            userSession: { id: 'session-1', userId: 'user-1' },
        } as any, validResponse, (() => undefined) as any);
        assert.equal(validResponse.statusCode, 200);

        const record = getModuleLifecycleState().find(entry => entry.moduleId === 'uihealth');
        assert.ok(record);
        assert.equal(record?.status, 'validated');
        assert.equal(record?.enabled, true);
        assert.equal(record?.managedEnabled, true);
        assert.equal(record?.health?.errorCount, 1);
        assert.equal(record?.health?.lastError, 'UI load failure (managed): SyntaxError: forged log tail');
        assert.equal(record?.sourceStates?.managed?.health?.lastError, 'UI load failure (managed): SyntaxError: forged log tail');

        // Repeated telemetry stays bounded and never gains lifecycle authority.
        for (let attempt = 2; attempt <= 6; attempt++) {
            const response = createResponseStub();
            await report({ params: { id: 'uihealth' }, body: { source: 'managed' },
                userSession: { id: 'session-1', userId: 'user-1' } } as any, response, (() => undefined) as any);
            assert.equal(response.statusCode, attempt <= 5 ? 200 : 429);
        }
        const afterReports = getModuleLifecycleState().find(entry => entry.moduleId === 'uihealth')!;
        assert.equal(afterReports.enabled, true);
        assert.equal(afterReports.managedEnabled, true);
        assert.equal(afterReports.health?.errorCount, 5);
        // An unauthenticated artifact read must not turn a missing file into disablement.
        fs.unlinkSync(path.join(moduleDir, 'dist', 'ui.js'));
        const missingUi = createResponseStub();
        await getRouteHandler(router, '/:id/ui', 'get')({ params: { id: 'uihealth' } } as any, missingUi, (() => undefined) as any);
        assert.equal(missingUi.statusCode, 404);
        assert.deepEqual(getModuleLifecycleState().find(entry => entry.moduleId === 'uihealth'), afterReports);

        // The same browser report remains diagnostic-only for every local dev
        // module and for managed artifacts; browser diagnostics never disable either.
        const localResponse = createResponseStub();
        await report({
            params: { id: 'localhealth' },
            body: { source: 'local', message: 'Development bundle is rebuilding' },
            userSession: { id: 'session-1', userId: 'user-1' },
        } as any, localResponse, (() => undefined) as any);
        assert.equal(localResponse.statusCode, 200);

        const localRecord = getModuleLifecycleState().find(entry => entry.moduleId === 'localhealth');
        assert.ok(localRecord);
        assert.equal(localRecord?.activeSource, 'local');
        assert.equal(localRecord?.status, 'validated');
        assert.equal(localRecord?.enabled, true);
        assert.equal(localRecord?.localEnabled, true);
        assert.equal(localRecord?.health?.errorCount, 1);
        assert.equal(
            localRecord?.health?.lastError,
            'UI load failure (local): Development bundle is rebuilding',
        );

        const missing = recordModuleRuntimeFailure('missing-uihealth', 'should not create a record');
        assert.equal(missing, false);

        assert.equal(sanitizeModuleUiHealthText(' x\r\ny\t ', 'fallback', 10), 'x y');
        const limiter = new ModuleUiHealthRateLimiter(2, 1_000);
        assert.equal(limiter.consume('session-a', 'uihealth', 1_000), true);
        assert.equal(limiter.consume('session-a', 'uihealth', 1_100), true);
        assert.equal(limiter.consume('session-a', 'uihealth', 1_200), false);
        assert.equal(limiter.consume('session-b', 'uihealth', 1_200), true);
        assert.equal(limiter.consume('session-a', 'other', 1_200), true);
        assert.equal(limiter.consume('session-a', 'uihealth', 2_101), true);
    } finally {
        __resetRegistryForTests();

        if (previousStateFile) process.env[STATE_ENV] = previousStateFile;
        else delete process.env[STATE_ENV];

        __resetDataDirForTests(previousDataDir);
        if (fs.existsSync(stateFilePath)) fs.unlinkSync(stateFilePath);
        fs.rmSync(testDataDir, { recursive: true, force: true });
    }
}

if (import.meta.url === `file://${process.argv[1]}`) {
    run()
        .then(() => console.log('module-ui-health-report: PASS'))
        .catch((error) => {
            console.error(error);
            process.exit(1);
        });
}
