import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { initDataDir, __resetDataDirForTests } from '@core/paths';
import { initializeRegistry, refreshRegistry } from '@modules/registry/core/bootstrap';
import { getAdapter } from '@modules/registry/core/adapterResolution';
import { adapterInstances, setInitialized, pluginMap } from '@modules/registry/core/state';
import { forgetUnavailableLocalModule } from '@modules/registry/core/recovery';
import { loadLifecycleStore } from '@modules/registry/lifecycle/lifecycle';
import { loadArtifactStore } from '@modules/registry/distribution/artifactStore';
import { ModuleRevisionRestartRequired } from '@modules/registry/core/revisions';

export async function run() {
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
        fs.writeFileSync(process.env.SHEET_DELVER_MODULE_STATE_FILE!, '{broken');
        assert.throws(() => loadLifecycleStore(process.env.SHEET_DELVER_MODULE_STATE_FILE), /Cannot read module state/);
        assert.equal(fs.readFileSync(process.env.SHEET_DELVER_MODULE_STATE_FILE!, 'utf8'), '{broken');
        fs.writeFileSync(process.env.SHEET_DELVER_MODULE_ARTIFACT_FILE!, JSON.stringify({ version: 2, artifacts: {} }));
        assert.throws(() => loadArtifactStore(process.env.SHEET_DELVER_MODULE_ARTIFACT_FILE), /Cannot read module state/);
    } finally {
        for (const key of ['SHEET_DELVER_LOCAL_MODULES', 'SHEET_DELVER_MODULE_STATE_FILE', 'SHEET_DELVER_MODULE_ARTIFACT_FILE']) {
            if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key];
        }
        adapterInstances.clear(); pluginMap.clear(); setInitialized(false); __resetDataDirForTests();
        fs.rmSync(root, { recursive: true, force: true });
    }
    console.log('module-lifecycle-recovery.test.ts passed');
}
if (process.argv[1]?.endsWith('module-lifecycle-recovery.test.ts')) run().catch(error => { console.error(error); process.exitCode = 1; });
