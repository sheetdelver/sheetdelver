import { runModuleCommand, runModuleCommandSync } from './commands';
import fs from 'node:fs';
import path from 'node:path';
import { requireModuleId } from '@shared/security/moduleId';
import { getLocalModulesDir, getModulesDataDir } from '@core/paths';
import { ModuleSourceCategory } from '@shared/types/modules';
import { loadLifecycleStore, saveLifecycleStore } from '../lifecycle/lifecycle';
import { getLifecycleStateFilePathOverride } from './internals';
import { refreshRegistry } from './bootstrap';

/** Remove discovery metadata only. Present directories and managed history are untouched. */
function performForgetUnavailableLocalModule(moduleId: string): string[] {
    const id = requireModuleId(moduleId);
    const root = getLocalModulesDir();
    if (root && fs.existsSync(path.join(root, id))) {
        throw new Error('Local directory still exists. Correct its manifest or move it outside local/modules, then rescan.');
    }
    const file = getLifecycleStateFilePathOverride();
    const store = loadLifecycleStore(file);
    const record = store.modules[id];
    if (!record?.localDirectory && !record?.sourceStates?.local && record?.activeSource !== ModuleSourceCategory.Local) {
        throw new Error('No unavailable local record to forget');
    }
    const managed = fs.existsSync(path.join(getModulesDataDir(), id)) || record.sourceStates?.managed;
    if (managed) {
        delete record.localDirectory;
        delete record.localEnabled;
        if (record.sourceStates) delete record.sourceStates.local;
        // Forgetting is not approval to enable the installed sibling.
        if (record.activeSource === ModuleSourceCategory.Local) {
            record.activeSource = ModuleSourceCategory.Managed;
            record.enabled = false;
            record.managedEnabled = false;
            record.directory = path.join(getModulesDataDir(), id);
        }
    } else delete store.modules[id];
    saveLifecycleStore(store, file);
    return refreshRegistry();
}

export const forgetUnavailableLocalModule: typeof performForgetUnavailableLocalModule = (...args) => runModuleCommandSync(() => performForgetUnavailableLocalModule(...args));
