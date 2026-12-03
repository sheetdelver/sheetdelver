import { contentSelectionReview } from './contentSelectionReview';
import { compendiumSelectionStore } from './CompendiumSelectionStore';
import { selectedWorldCompendiumConfig } from './contentSelections';
import { parseCompendiumSelections } from '@shared/contracts/compendiumSelections';
import { moduleWorldContext } from '@server/services/world/ModuleWorldContextService';
import { worldWorkGate } from '@server/core/world/WorldWorkGate';

interface Dependencies {
    review: typeof contentSelectionReview;
    save: typeof compendiumSelectionStore.set;
    exclude: typeof selectedWorldCompendiumConfig;
    touch: () => void;
    gate: typeof worldWorkGate;
    prepareRecovery: () => Promise<() => Promise<void>>;
}

/** Coordinates preference admission with the existing world recovery owner. */
export class ContentSelectionService {
    constructor(private readonly deps: Dependencies = {
        review: contentSelectionReview, save: compendiumSelectionStore.set.bind(compendiumSelectionStore),
        exclude: selectedWorldCompendiumConfig, touch: () => moduleWorldContext.touchDependencies(), gate: worldWorkGate,
        prepareRecovery: async () => { const { systemService } = await import('@server/services/world/SystemService'); return () => systemService.recoverOrBootstrap(); },
    }) {}
    async apply(moduleId: string, body: { worldId?: unknown; revision?: unknown; selections?: unknown } | undefined) {
        let saved = false, ownsGate = false;
        const conflict = () => ({ status: 409, body: { error: 'World, system or content choices changed. Refresh Systems before saving.' } });
        const matches = (current: ReturnType<typeof contentSelectionReview>) => this.deps.gate.isOpen() && current
            && body?.worldId === current.scope.worldId && body?.revision === current.review.revision;
        try {
            if (!matches(this.deps.review(moduleId))) return conflict();
            const recover = await this.deps.prepareRecovery();
            const current = this.deps.review(moduleId);
            if (!current || !matches(current)) return conflict();
            let selections;
            try { selections = parseCompendiumSelections(body?.selections, current.config.categories!); }
            catch { return { status: 400, body: { error: 'Choose only supported category packs, then save again.' } }; }
            // No await between final context check, synchronous write and fencing.
            this.deps.gate.block('content-selection', { phase: 'refreshing', message: 'Applying world content choices' });
            ownsGate = true;
            this.deps.save(current.scope, selections, current.storageRevision);
            saved = true;
            this.deps.touch();
            this.deps.exclude(moduleId, current.config, true);
            await recover();
            if (this.deps.review(moduleId)?.owner !== current.owner) return { status: 409, body: { saved: true,
                error: 'Choices were saved for the original world. Its runtime changed during recovery; refresh Systems to review the current world.' } };
            return { status: 200, body: { success: true, saved: true } };
        } catch {
            return { status: 409, body: { saved, error: saved
                ? 'Choices were saved, but content recovery did not finish. Review world diagnostics and recheck content; do not repeat the save automatically.'
                : 'Content choices could not be saved. Refresh Systems and review content preference diagnostics.' } };
        } finally { if (ownsGate) this.deps.gate.release('content-selection'); }
    }
}
export const contentSelectionService = new ContentSelectionService();
