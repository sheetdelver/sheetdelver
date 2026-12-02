import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { host } from './adr0064-corrections.test';
import { fixture } from '../unit/world/module-world-migrations.test';
import { enableModule, refreshRegistry, getAdapter } from '@modules/registry/server';
import { moduleImpactSnapshot, affectsWorld } from '@server/services/modules/ModuleOperationImpact';
import { worldBootstrapper } from '@server/services/world/WorldBootstrapper';
import { worldWorkGate } from '@server/core/world/WorldWorkGate';
import { checkInstalledWorldCompatibility } from '@server/services/world/migrations/installedWorldCompatibility';
import { registerAdminModuleRoutes } from '@server/routes/admin/registerAdminModuleRoutes';
import { getConfig } from '@server/core/config';
import { createResponseStub, createRouteMap, createRouterStub, getLastHandler } from '../unit/routing/route-test-helpers';

async function scenario() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sd-disable-fallback-'));
    try {
        const { transport, source, data } = await host(root);
        // The module id stays in info.json; Foundry may report it with mixed case.
        data.system.id = 'FiXtUrE';
        const candidate = fixture(path.join(root, 'modules/fixture'));
        fs.writeFileSync(path.join(candidate.root, 'logic.js'), 'export class Adapter {systemId="fixture";match(){return true} normalizeActorData(a){return {...a,id:a._id,img:"",derived:{}}}}');
        fs.writeFileSync(path.join(candidate.root, 'ui.js'), 'export default {}');
        refreshRegistry();
        assert.equal(enableModule('fixture'), true);
        await worldBootstrapper.bootstrap(transport);
        assert.equal(worldBootstrapper.isReady(), true);
        const before = moduleImpactSnapshot();
        assert.equal(before.systemId, 'FiXtUrE');
        assert.equal(affectsWorld(before, 'fixture'), true);
        assert.equal(affectsWorld(before, 'unrelated'), false);
        assert.equal(affectsWorld(before, 'fixture', { source: 'local' }), false, 'inactive sibling does not affect this world');
        assert.equal(affectsWorld({ systemId: 'NativeAlias', modules: [{ id: 'manifest-id', aliases: ['nativealias'], enabled: true }] }, 'manifest-id'), true);
        assert.equal(affectsWorld({ systemId: 'NativeAlias', modules: [{ id: 'manifest-id', enabled: true }] }, 'manifest-id'), false, 'undeclared aliases are not guessed');

        const routes = createRouteMap();
        const restarts: string[] = [];
        registerAdminModuleRoutes({ adminRouter: createRouterStub(routes) as never,
            config: getConfig(),
            requireAdminAccountExists: (_req, _res, next) => next(),
            requestServerRestart: reason => restarts.push(reason),
        });
        const res = createResponseStub();
        // Mutation middleware captures this before changing persisted state.
        res.locals = { moduleImpactBefore: before, moduleOperationSource: 'managed' };
        await getLastHandler(routes, 'post', '/lifecycle/:moduleId/disable')(
            { params: { moduleId: 'fixture' }, body: { source: 'managed' } } as never, res, () => {});
        assert.equal(res.statusCode, 200);
        assert.equal((res.payload as { restartRequired: boolean }).restartRequired, true);
        assert.deepEqual(restarts, ['module-disable:fixture']);
        assert.equal((await getAdapter('FiXtUrE'))?.systemId, 'generic');
        worldBootstrapper.reset('disabled-module-restart');
        await worldBootstrapper.bootstrap(transport);
        assert.equal(worldBootstrapper.isReady(), true, 'disabled module bootstraps with Core support');
        assert.equal(worldWorkGate.hasBlock('migration-compatibility'), false);
        assert.deepEqual(source.writes, [], 'switching to generic never migrates world data');

        worldWorkGate.block('module-upgrade', { phase: 'blocked', message: 'Approved job in progress' });
        await assert.rejects(checkInstalledWorldCompatibility('FiXtUrE'), /maintenance still owns/);
        worldWorkGate.release('module-upgrade');
        worldWorkGate.release('migration-compatibility');
        const enableRes = createResponseStub();
        enableRes.locals = { moduleImpactBefore: moduleImpactSnapshot(), moduleOperationSource: 'managed' };
        await getLastHandler(routes, 'post', '/lifecycle/:moduleId/enable')(
            { params: { moduleId: 'fixture' }, body: { source: 'managed' } } as never, enableRes, () => {});
        assert.equal((enableRes.payload as { restartRequired: boolean }).restartRequired, true, 're-enabling the matching module activates through normal restart');
        console.log('module-disable-fallback: manifest identity, scoped restart, generic bootstrap and maintenance gate PASS');
    } finally {
        worldBootstrapper.reset('test-complete');
        fs.rmSync(root, { recursive: true, force: true });
    }
}
export async function run() {
    const child = spawnSync(process.execPath, ['--import', 'tsx', fileURLToPath(import.meta.url), '--scenario'], { encoding: 'utf8', timeout: 60_000 });
    assert.equal(child.status, 0, child.stdout + child.stderr);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
    (process.argv.includes('--scenario') ? scenario() : run()).catch(error => { console.error(error); process.exitCode = 1; });
}
