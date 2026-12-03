import type { CompendiumPackConfig } from '@shared/sdk/interfaces';
import { reconcileCompendiumSelections } from '@shared/contracts/compendiumSelections';
import { compendiumSelectionStore, type ContentSelectionScope, type CompendiumSelectionStore } from './CompendiumSelectionStore';
import { getConfig } from '@core/config';
import { worldStateStore } from '@server/core/world/WorldStateStore';
import { compendiumStore } from '@server/core/compendium/CompendiumStore';

export function currentContentScope(moduleId: string): ContentSelectionScope {
    const worldId = worldStateStore.getCurrentWorldId();
    if (!worldId || !worldStateStore.isReady()) throw new Error('A current world is required for content selection');
    return { instanceUrl: getConfig().foundry.url, worldId, moduleId };
}

export function selectedCompendiumContent(config: CompendiumPackConfig, scope: ContentSelectionScope, preferences: CompendiumSelectionStore = compendiumSelectionStore) {
    let stored = { selections: [] as unknown, revision: 'unavailable' }, error: string | undefined;
    try { stored = preferences.get(scope); }
    catch { error = 'Content preferences could not be read. Repair content-selections.json in the configured data directory; optional categories remain excluded.'; }
    return { ...reconcileCompendiumSelections(config, stored.selections, error), storageRevision: stored.revision };
}

/** Called by lifecycle before reads. Restoration only follows successful fresh hydration. */
export function selectedWorldCompendiumConfig(moduleId: string, config: CompendiumPackConfig, exclude = false): CompendiumPackConfig {
    if (!config.categories?.length) return config;
    return scopedCompendiumSelection(config, currentContentScope(moduleId), exclude);
}

export function scopedCompendiumSelection(config: CompendiumPackConfig, scope: ContentSelectionScope, exclude: boolean,
    preferences: CompendiumSelectionStore = compendiumSelectionStore, packs = compendiumStore): CompendiumPackConfig {
    const result = selectedCompendiumContent(config, scope, preferences);
    if (exclude) for (const id of result.excludedPackIds) {
        const reason = result.invalidCategoryIds.some(categoryId => config.categories!.find(category => category.id === categoryId)?.packs.includes(id)) ? 'selection-needs-review' : 'not-selected';
        if (packs.getPackExclusion(id) !== reason) packs.excludePack(id, reason);
    }
    return result.config;
}
