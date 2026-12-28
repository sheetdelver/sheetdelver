import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { pluginMap, lifecycleStore, adapterInstances, isInitialized, setInitialized } from '@modules/registry/core/state';
import { getAdapter, getServerModule } from '@modules/registry/core/adapterResolution';
import { resolveRegistrySystem, resolveCurrentSystemPresentation } from '@modules/registry/core/systemResolution';
import { checkCanEnableModule } from '@modules/registry/core/lifecyclePreflight';
import { worldStateStore } from '@server/core/world/WorldStateStore';
import { affectsWorld } from '@server/services/modules/ModuleOperationImpact';
import type { GameData } from '@server/core/world/types';
import type { SystemModuleInfo } from '@modules/registry/core/types';
import { createScopedCompendiumPacks } from '@server/shared/utils/createModuleRuntime';
import type { CompendiumStore } from '@server/core/compendium/CompendiumStore';
import { moduleWorldContext } from '@server/services/world/ModuleWorldContextService';
import { combatStatDisplayService } from '@server/services/combats/CombatStatDisplayService';
import { projectNativePackages } from '@server/services/world/FoundryPackageService';

export async function run() {
    const before = { plugins: new Map(pluginMap), adapters: new Map(adapterInstances), lifecycle: lifecycleStore.modules,
        initialized: isInitialized(), world: worldStateStore.getGameDataSnapshot() };
    let imports = 0;
    const info: SystemModuleInfo = { id: 'sd-fixture', title: 'Fixture', kind: 'system', aliases: ['wrong-world'],
        foundry: { systems: [{ id: 'CoC7', minimumVersion: '1.0' }], modules: { required: [{ id: 'rules' }], optional: [{ id: 'pictures' }] } },
        compatibility: { apiContracts: { 'module-api': '>=1.8.0' } }, manifest: { ui: 'ui.js', logic: 'logic.js', server: 'server.js' } };
    const data = (rules: boolean | undefined = true): GameData => ({ world: { id: 'fixture-world' }, system: { id: 'CoC7', version: '1.0.1' },
        ...(rules === undefined ? {} : { modules: [{ id: 'rules', active: rules, version: '1.0' }] }),
    } as GameData);
    const register = (manifest: SystemModuleInfo, enabled: boolean) => {
        pluginMap.set(manifest.id, { info: manifest, directory: '/unused', source: 'local',
            getUI: async () => ({}), getServer: async () => { imports++; return { apiRoutes: {} }; },
            getLogic: async () => { imports++; return { default: class { systemId = 'coc7'; } }; } });
        lifecycleStore.modules[manifest.id] = { moduleId: manifest.id, title: manifest.title, directory: '/unused', enabled,
            status: 'validated', activeSource: 'local', firstSeenAt: 0, lastSeenAt: 0, updatedAt: 0 };
    };
    try {
        pluginMap.clear(); adapterInstances.clear(); lifecycleStore.modules = {}; setInitialized(true); worldStateStore.clear();
        register(info, true);
        assert.equal((await getAdapter('coc7'))?.systemId, 'generic', 'unknown native prerequisites do not execute code');
        assert.equal(imports, 0);
        worldStateStore.seed(data());
        const packages = projectNativePackages(data());
        assert.equal(packages.status === 'ready' && packages.system.id, 'CoC7');
        assert.equal((await getAdapter('coc7'))?.systemId, 'coc7', 'native ID resolves a differently named integration');
        assert.equal((await getAdapter('CoC7'))?.systemId, 'coc7', 'mixed-case native input uses the same selected integration');
        info.combatTracking = { attributes: [{ key: 'hp', label: 'HP', path: 'system.hp', kind: 'number' }] };
        const preferences = await combatStatDisplayService.resolve({ getSystem: async () => ({ id: 'CoC7' }) } as never);
        assert.deepEqual(preferences?.suggestions, info.combatTracking.attributes,
            'combat suggestions resolve the selected package rather than guessing its ID from native casing');
        assert.equal((await getAdapter('sd-fixture'))?.systemId, 'generic', 'package identity cannot widen declared native systems');
        assert.equal((await getAdapter('wrong-world'))?.systemId, 'generic', 'aliases cannot widen explicit matching');
        assert.equal(resolveCurrentSystemPresentation('coc7')?.info.id, 'sd-fixture');
        assert.equal(resolveCurrentSystemPresentation('sd-fixture')?.info.id, 'sd-fixture');
        assert.ok(await getServerModule('sd-fixture'), 'package route selects the current integration');
        assert.equal(resolveRegistrySystem('coc7').status, 'selected');
        info.compendiumPacks = { packs: [{ id: 'rules.items', type: 'Item', hydrate: true }] };
        let packNamespace = '';
        const packStore = { findAll: async (system: string) => { packNamespace = system; return []; } } as unknown as CompendiumStore;
        moduleWorldContext.configure('http://localhost:30000', { worldId: 'fixture-world', systemId: 'CoC7', systemVersion: '1.0.1',
            foundryGeneration: 14, foundryBuild: '371', runtimeEpoch: 1 });
        const packs = await createScopedCompendiumPacks(info.id, { packStore });
        await packs.findAll('Item');
        assert.equal(packNamespace, 'CoC7', 'pack reads use native hydration namespace, not integration dataStore identity');
        const availableImports = imports;
        worldStateStore.seed(data(false));
        assert.equal((await getAdapter('coc7'))?.systemId, 'generic', 'already cached code cannot bypass new prerequisite failure');
        assert.equal(await getServerModule('sd-fixture'), null);
        assert.equal(resolveCurrentSystemPresentation('coc7'), null);
        assert.equal(imports, availableImports);
        worldStateStore.seed(data());
        register({ ...info, id: 'alternative' }, false);
        assert.equal(checkCanEnableModule('alternative').canEnable, false, 'overlapping native integrations require explicit replacement');
        lifecycleStore.modules.alternative.enabled = true;
        assert.equal(resolveRegistrySystem('coc7').status, 'ambiguous');
        assert.equal((await getAdapter('coc7'))?.systemId, 'generic', 'ambiguous persisted state never selects first match');
        lifecycleStore.modules.alternative.enabled = false;
        lifecycleStore.modules['sd-fixture'].enabled = false;
        assert.equal((await getAdapter('coc7'))?.systemId, 'generic', 'manual enabled intent remains authoritative');
        assert.equal(checkCanEnableModule('alternative').canEnable, true, 'prerequisites do not prevent administrative enablement');
        worldStateStore.clear();
        assert.equal(checkCanEnableModule('alternative').canEnable, true, 'Setup mode permits enablement without a running world');
        const impact = { systemId: 'coc7', modules: [{ ...info, source: 'local' as const, enabled: true }] };
        assert.equal(affectsWorld(impact, 'sd-fixture'), true);
        assert.equal(affectsWorld({ ...impact, systemId: 'wrong-world' }, 'sd-fixture'), false);
    } finally {
        moduleWorldContext.clear();
        pluginMap.clear(); before.plugins.forEach((value, key) => pluginMap.set(key, value));
        adapterInstances.clear(); before.adapters.forEach((value, key) => adapterInstances.set(key, value));
        lifecycleStore.modules = before.lifecycle; setInitialized(before.initialized);
        worldStateStore.clear(); if (before.world) worldStateStore.seed(before.world);
    }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) run().then(() => console.log('native-system-resolution.test.ts passed')).catch(error => { console.error(error); process.exitCode = 1; });
