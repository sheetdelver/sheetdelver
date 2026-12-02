import * as tar from 'tar';
import { fixture } from '../world/module-world-migrations.test';
import { applyLocalModuleArchive, dryRunLocalModuleArchive } from '@modules/registry/core/archiveOperations';
import { recoverPackageTransaction } from '@modules/registry/persistence/packageTransaction';
import { worldStateStore } from '@server/core/world/WorldStateStore';
import { affectsWorld, modulePresentationChanged } from '@server/services/modules/ModuleOperationImpact';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { initDataDir, __resetDataDirForTests } from '@core/paths';
import { initializeRegistry, refreshRegistry } from '@modules/registry/core/bootstrap';
import { enableModule } from '@modules/registry/core/moduleSources';
import { getAdapter } from '@modules/registry/core/adapterResolution';
import { adapterInstances, setInitialized, pluginMap } from '@modules/registry/core/state';
import { forgetUnavailableLocalModule } from '@modules/registry/core/recovery';
import { loadLifecycleStore } from '@modules/registry/lifecycle/lifecycle';
import { loadArtifactStore } from '@modules/registry/distribution/artifactStore';
import { ModuleRevisionRestartRequired, moduleRevision } from '@modules/registry/core/revisions';

async function runScenario() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sd-lifecycle-recovery-'));
    const previous = { ...process.env };
    try {
        process.env.SHEET_DELVER_LOCAL_MODULES = path.join(root, 'local/modules');
        process.env.SHEET_DELVER_MODULE_STATE_FILE = path.join(root, 'state.json');
        process.env.SHEET_DELVER_MODULE_ARTIFACT_FILE = path.join(root, 'artifacts.json');
        initDataDir(root);
        setInitialized(false);
        for (const id of ['running', 'dormant']) {
            const directory = path.join(root, 'local/modules', id);
            fs.mkdirSync(directory, { recursive: true });
            fs.writeFileSync(path.join(directory, 'info.json'), JSON.stringify({ id, title: id, aliases: [`${id}-alias`], version: '1.0.0', manifest: { logic: 'logic.js', ui: 'ui.js' } }));
            fs.writeFileSync(path.join(directory, 'logic.js'), `export default class Adapter { revision = 1; systemId = '${id}'; }`);
            fs.writeFileSync(path.join(directory, 'ui.js'), 'export default {}');
        }
        initializeRegistry();
        for (const id of ['running', 'dormant']) {
            assert.equal(loadLifecycleStore(process.env.SHEET_DELVER_MODULE_STATE_FILE).modules[id].enabled, false);
            assert.equal((await getAdapter(id))?.systemId, 'generic', 'discovery does not execute disabled code');
            assert.equal(enableModule(id), true, 'Admin explicitly enables the fixture');
        }
        refreshRegistry();
        assert.equal(loadLifecycleStore(process.env.SHEET_DELVER_MODULE_STATE_FILE).modules.running.enabled, true, 'rescan preserves Admin enablement');
        const running = await getAdapter('running');
        assert.equal(await getAdapter('running-alias'), running);
        await getAdapter('dormant');
        fs.writeFileSync(path.join(root, 'local/modules/dormant/logic.js'), 'export default class Adapter { revision = 2; }');
        assert.deepEqual(refreshRegistry(), ['dormant']);
        assert.equal(await getAdapter('running'), running);
        await assert.rejects(getAdapter('dormant'), ModuleRevisionRestartRequired);
        fs.rmSync(path.join(root, 'local/modules/dormant'), { recursive: true });
        refreshRegistry();
        assert.match(loadLifecycleStore(process.env.SHEET_DELVER_MODULE_STATE_FILE).modules.dormant.reason!, /missing/);
        forgetUnavailableLocalModule('dormant');
        assert.equal(loadLifecycleStore(process.env.SHEET_DELVER_MODULE_STATE_FILE).modules.dormant, undefined);
        assert.equal(await getAdapter('running'), running);
        assert.throws(() => forgetUnavailableLocalModule('running'), /still exists/);
        const impact = { systemId: 'running-alias', modules: [
            { id: 'running', aliases: ['running-alias'], source: 'local' as const, enabled: true, dependencies: ['dependency'] },
            { id: 'dependency', source: 'managed' as const, enabled: true },
        ] };
        assert.equal(affectsWorld(impact, 'running', { source: 'managed' }), false);
        assert.equal(affectsWorld(impact, 'running', { source: 'managed', selection: true }), true);
        assert.equal(affectsWorld(impact, 'dependency', { source: 'managed' }), true);
        assert.equal(affectsWorld(impact, 'other'), false);
        assert.equal(affectsWorld({ ...impact, systemId: undefined }, 'running'), false);
        assert.equal(modulePresentationChanged(impact, structuredClone(impact), 'running'), false, 'an inactive sibling update must not invalidate the selected UI');
        assert.equal(modulePresentationChanged(impact, { ...impact, modules: impact.modules.map(entry => entry.id === 'running' ? { ...entry, revision: 'new-selected-code' } : entry) }, 'running'), true);


        // A real migration-bearing archive installs without contacting the unrelated world.
        worldStateStore.seed({ world: { id: 'test-world' }, system: { id: 'running', version: '1.0.0' } } as any);
        const source = path.join(root, 'candidate');
        const candidate = fixture(source);
        candidate.info.manifest = { logic: 'dist/logic.js', ui: 'dist/ui.js' };
        fs.writeFileSync(path.join(source, 'info.json'), JSON.stringify(candidate.info));
        fs.mkdirSync(path.join(source, 'dist'));
        fs.writeFileSync(path.join(source, 'dist/logic.js'), 'export default class Adapter {}');
        fs.writeFileSync(path.join(source, 'dist/ui.js'), 'export default {}');
        const archivePath = path.join(root, 'candidate.tgz');
        tar.create({ cwd: source, file: archivePath, gzip: true, sync: true }, fs.readdirSync(source));
        const preview = await dryRunLocalModuleArchive('install', { archivePath });
        assert.equal(preview.wouldProceed, true, preview.blockingReasons.join('; '));
        assert.equal(preview.migration, undefined, 'installation does not check an unrelated world');
        const installed = await applyLocalModuleArchive('install', { archivePath });
        assert.equal(installed.success, true, installed.error);
        assert.equal(installed.restartRequired, false);
        assert.equal(loadLifecycleStore(process.env.SHEET_DELVER_MODULE_STATE_FILE).modules[candidate.info.id].enabled, false, 'installation does not enable a module');
        assert.equal(await getAdapter('running'), running);

        // Simulate a process stopping after promotion and one metadata write.
        const transactionDirectory = path.join(root, 'dist/archives/.module-install-recovery');
        fs.mkdirSync(transactionDirectory, { recursive: true });
        const target = path.join(root, 'modules/fixture');
        const previousRevision = moduleRevision(target, true, false);
        fs.renameSync(target, path.join(transactionDirectory, 'previous'));
        fs.mkdirSync(target);
        fs.writeFileSync(path.join(target, 'partial.txt'), 'new incomplete package');
        const state = JSON.parse(fs.readFileSync(process.env.SHEET_DELVER_MODULE_STATE_FILE!, 'utf8'));
        const artifacts = JSON.parse(fs.readFileSync(process.env.SHEET_DELVER_MODULE_ARTIFACT_FILE!, 'utf8'));
        fs.writeFileSync(path.join(root, 'modules/package-transaction.json'), JSON.stringify({ version: 1, moduleId: 'fixture', transactionDirectory,
            stagedDirectory: path.join(transactionDirectory, 'module'), originalPresent: true, previousRevision, candidateRevision: moduleRevision(target, true, false), committed: false, lifecycle: state, artifacts }));
        fs.writeFileSync(process.env.SHEET_DELVER_MODULE_STATE_FILE!, '{interrupted');
        recoverPackageTransaction();
        assert.ok(fs.existsSync(path.join(target, 'info.json')));
        assert.equal(fs.existsSync(path.join(target, 'partial.txt')), false);
        assert.deepEqual(loadLifecycleStore(process.env.SHEET_DELVER_MODULE_STATE_FILE), state);
        assert.deepEqual(loadArtifactStore(process.env.SHEET_DELVER_MODULE_ARTIFACT_FILE), artifacts);
        fs.writeFileSync(process.env.SHEET_DELVER_MODULE_STATE_FILE!, '{broken');
        assert.throws(() => loadLifecycleStore(process.env.SHEET_DELVER_MODULE_STATE_FILE), /Cannot read module state/);
        assert.equal(fs.readFileSync(process.env.SHEET_DELVER_MODULE_STATE_FILE!, 'utf8'), '{broken');
        fs.writeFileSync(process.env.SHEET_DELVER_MODULE_ARTIFACT_FILE!, JSON.stringify({ version: 2, artifacts: {} }));
        assert.throws(() => loadArtifactStore(process.env.SHEET_DELVER_MODULE_ARTIFACT_FILE), /Cannot read module state/);
    } finally {
        for (const key of ['SHEET_DELVER_LOCAL_MODULES', 'SHEET_DELVER_MODULE_STATE_FILE', 'SHEET_DELVER_MODULE_ARTIFACT_FILE']) {
            if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key];
        }
        worldStateStore.clear();
        adapterInstances.clear(); pluginMap.clear(); setInitialized(false); __resetDataDirForTests();
        fs.rmSync(root, { recursive: true, force: true });
    }
    console.log('module-lifecycle-recovery.test.ts passed');
}
export async function run() {
    const child = spawnSync(process.execPath, ['--import', 'tsx', fileURLToPath(import.meta.url)], { encoding: 'utf8', env: { ...process.env, SD_LIFECYCLE_SCENARIO: '1' } });
    assert.equal(child.status, 0, child.stdout + child.stderr);
}
if (process.argv[1]?.endsWith('module-lifecycle-recovery.test.ts')) (process.env.SD_LIFECYCLE_SCENARIO ? runScenario() : run()).catch(error => { console.error(error); process.exitCode = 1; });
