import { matchesModuleSystem, parseModuleId } from '@shared/security/moduleId';
import { worldStateStore } from '@server/core/world/WorldStateStore';
import { pluginMap, lifecycleStore } from '@modules/registry/core/state';
import type { SystemModuleInfo } from '@modules/registry/core/types';
import { initializeRegistry } from '@modules/registry/core/bootstrap';
import type { ModuleSourceCategory } from '@shared/types/modules';

export interface ModuleImpactSnapshot {
    systemId?: string;
    modules: Array<{ id: string; aliases?: string[]; foundry?: SystemModuleInfo['foundry']; dependencies?: string[]; source?: ModuleSourceCategory; revision?: string; enabled: boolean }>;
}

/** Retained game data remains authoritative during a temporary disconnection. */
export function moduleImpactSnapshot(): ModuleImpactSnapshot {
    initializeRegistry();
    return {
        systemId: worldStateStore.getSystem()?.id,
        modules: [...pluginMap.values()].map(plugin => ({
            id: plugin.info.id, revision: plugin.revision, aliases: plugin.info.aliases, foundry: plugin.info.foundry, dependencies: plugin.info.dependencies,
            source: lifecycleStore.modules[plugin.info.id]?.activeSource ?? plugin.source,
            enabled: lifecycleStore.modules[plugin.info.id]?.enabled === true,
        })),
    };
}

export function affectsWorld(snapshot: ModuleImpactSnapshot, moduleId: string, options: {
    source?: ModuleSourceCategory;
    selection?: boolean;
    info?: Pick<SystemModuleInfo, 'id' | 'aliases' | 'foundry'>;
} = {}): boolean {
    if (!snapshot.systemId) return false;
    const entry = snapshot.modules.find(entry => parseModuleId(entry.id) === parseModuleId(moduleId));
    if (!options.selection && options.source && !entry) return false;
    if (!options.selection && entry && (entry.enabled === false || (options.source && entry.source !== options.source))) return false;
    const matches = (entry: Pick<SystemModuleInfo, 'id' | 'aliases' | 'foundry'>) => matchesModuleSystem(entry, snapshot.systemId);
    if (matches(entry ?? options.info ?? { id: moduleId })) return true;
    const root = snapshot.modules.find(matches);
    if (!root?.enabled) return false;
    const visited = new Set<string>();
    function dependsOn(id: string): boolean {
        if (id === moduleId) return true;
        if (visited.has(id)) return false;
        visited.add(id);
        return snapshot.modules.find(entry => entry.id === id)?.dependencies?.some(dependsOn) ?? false;
    }
    return dependsOn(root.id);
}

export function moduleOperationAffectsWorld(moduleId: string, options?: Parameters<typeof affectsWorld>[2]): boolean {
    return affectsWorld(moduleImpactSnapshot(), moduleId, options);
}

/** Updating an inactive sibling must not discard the selected source's UI. */
export function modulePresentationChanged(before: ModuleImpactSnapshot | undefined, after: ModuleImpactSnapshot, moduleId: string): boolean {
    if (!before) return true;
    const previous = before.modules.find(entry => entry.id === moduleId);
    const next = after.modules.find(entry => entry.id === moduleId);
    return previous?.source !== next?.source || previous?.revision !== next?.revision || previous?.enabled !== next?.enabled;
}
