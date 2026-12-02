import { worldStateStore } from '@server/core/world/WorldStateStore';
import { pluginMap, lifecycleStore } from '@modules/registry/core/state';
import type { SystemModuleInfo } from '@modules/registry/core/types';
import { initializeRegistry } from '@modules/registry/core/bootstrap';
import type { ModuleSourceCategory } from '@shared/types/modules';

export interface ModuleImpactSnapshot {
    systemId?: string;
    modules: Array<{ id: string; aliases?: string[]; dependencies?: string[]; source?: ModuleSourceCategory; enabled: boolean }>;
}

/** Retained game data remains authoritative during a temporary disconnection. */
export function moduleImpactSnapshot(): ModuleImpactSnapshot {
    initializeRegistry();
    return {
        systemId: worldStateStore.getSystem()?.id,
        modules: [...pluginMap.values()].map(plugin => ({
            id: plugin.info.id, aliases: plugin.info.aliases, dependencies: plugin.info.dependencies,
            source: lifecycleStore.modules[plugin.info.id]?.activeSource ?? plugin.source,
            enabled: lifecycleStore.modules[plugin.info.id]?.enabled !== false,
        })),
    };
}

export function affectsWorld(snapshot: ModuleImpactSnapshot, moduleId: string, options: {
    source?: ModuleSourceCategory;
    selection?: boolean;
    info?: Pick<SystemModuleInfo, 'id' | 'aliases'>;
} = {}): boolean {
    if (!snapshot.systemId) return false;
    const module = snapshot.modules.find(entry => entry.id === moduleId);
    if (!options.selection && options.source && !module) return false;
    if (!options.selection && module && (module.enabled === false || (options.source && module.source !== options.source))) return false;
    const matches = (entry: { id: string; aliases?: string[] }) => entry.id === snapshot.systemId || entry.aliases?.includes(snapshot.systemId!);
    if (matches(module ?? options.info ?? { id: moduleId })) return true;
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
