import { createHash } from 'node:crypto';
import { resolveRegistrySystem, compendiumAvailabilityFor } from '@modules/registry/core/systemResolution';
import { moduleWorldContext } from '@server/services/world/ModuleWorldContextService';
import { worldStateStore } from '@server/core/world/WorldStateStore';
import { compendiumStore } from '@server/core/compendium/CompendiumStore';
import { currentContentScope, selectedCompendiumContent } from './contentSelections';
import type { CompendiumSelectionReview } from '@shared/contracts/compendiumSelections';

/** Admin-only projection; no caller bypass or additional native inventory owner. */
export function contentSelectionReview(moduleId: string) {
    const nativeId = worldStateStore.getSystem()?.id;
    const selected = nativeId ? resolveRegistrySystem(nativeId) : null;
    if (selected?.status !== 'selected' || !selected.available || selected.integration.id !== moduleId) return null;
    const config = selected.plugin.info.compendiumPacks;
    if (!config?.categories?.length) return null;
    let identity;
    try { identity = moduleWorldContext.snapshot().identity; } catch { return null; }
    const scope = currentContentScope(moduleId);
    if (identity.worldId !== scope.worldId || identity.systemId.toLowerCase() !== nativeId!.toLowerCase()) return null;
    const result = selectedCompendiumContent(config, scope);
    const owner = JSON.stringify([scope, identity.instanceId, identity.runtimeEpoch, selected.plugin.source, selected.plugin.directory, selected.plugin.revision]);
    const revision = createHash('sha256').update(JSON.stringify([owner, identity.contextRevision, config, result.storageRevision])).digest('hex');
    const availability = compendiumAvailabilityFor(selected.plugin.info);
    const review: CompendiumSelectionReview = { revision, issues: result.issues,
        categories: config.categories.map(category => ({ id: category.id, label: category.label, mode: category.mode, defaults: category.defaults,
            packIds: result.categories.find(row => row.categoryId === category.id)?.packIds ?? [],
            needsReview: result.invalidCategoryIds.includes(category.id),
            candidates: category.packs.map(id => ({ id, label: String(compendiumStore.getPackMetadata(id)?.label ?? id).slice(0, 256),
                state: availability.find(row => row.id === id)?.state ?? 'unknown' })),
        })) };
    return { scope, config, storageRevision: result.storageRevision, owner, review };
}
