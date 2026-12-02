import { evaluateNativeRequirements, selectSystemIntegration } from '@shared/contracts/systemRequirements';
import { worldStateStore } from '@server/core/world/WorldStateStore';
import { projectNativePackages } from '@server/services/world/FoundryPackageService';
import { pluginMap, lifecycleStore } from './state';
import { isModuleEnabledForRuntime } from './internals';
import type { SystemIdentityDeclaration } from '@shared/contracts/systemRequirements';
import { compendiumProviderState, type CompendiumAvailabilityDiagnostic } from '@shared/contracts/compendiumRequirements';
import type { CompendiumPackConfig } from '@shared/sdk/interfaces';
import { compendiumStore } from '@server/core/compendium/CompendiumStore';

/** Admin-only declaration diagnostics; presence is not hydration or entitlement. */
export function compendiumAvailabilityFor(info: SystemIdentityDeclaration & { compendiumPacks?: CompendiumPackConfig }): CompendiumAvailabilityDiagnostic[] {
    const nativeId = worldStateStore.getSystem()?.id;
    const selected = nativeId ? resolveRegistrySystem(nativeId) : null;
    const current = selected?.status === 'selected' && selected.integration.id === info.id;
    const native = nativeRequirementsFor(info);
    return (info.compendiumPacks?.packs ?? []).map(pack => {
        const provider = compendiumProviderState(pack, native);
        const state = !current ? 'not-active' : provider !== 'available' ? `provider-${provider}`
            : compendiumStore.getPackExclusion(pack.id) ?? (compendiumStore.hasPackMetadata(pack.id) ? 'present' : 'pack-missing');
        return { id: pack.id, provider: pack.provider, purpose: pack.purpose, availability: pack.availability ?? 'legacy', state };
    });
}

/** Read the accepted native inventory, without fetching or maintaining another cache. */
export function nativeRequirementsFor(info: SystemIdentityDeclaration) {
    return evaluateNativeRequirements(info, projectNativePackages(worldStateStore.getGameDataSnapshot()));
}

/** Registry must be initialized by its existing owner before resolution. Enabled
 * intent selects an integration; failed health must not select a competing one. */
export function resolveRegistrySystem(systemId: string) {
    const selected = selectSystemIntegration([...pluginMap.values()]
        .filter(plugin => lifecycleStore.modules[plugin.info.id]?.enabled === true).map(plugin => plugin.info), systemId);
    if (selected.status !== 'selected') return selected;
    const plugin = pluginMap.get(selected.integration.id)!;
    const prerequisites = nativeRequirementsFor(plugin.info);
    return { ...selected, plugin, prerequisites,
        available: isModuleEnabledForRuntime(plugin.info.id) && prerequisites.status === 'ready' };
}

/** Public UI requests may name the active native system or its package ID.
 * A package ID never overrides an explicit declaration for a different world. */
export function resolveCurrentSystemPresentation(requested: string) {
    const nativeId = worldStateStore.getSystem()?.id;
    if (!nativeId) return null;
    const resolved = resolveRegistrySystem(nativeId);
    if (resolved.status !== 'selected' || !resolved.available) return null;
    if (requested.toLowerCase() !== nativeId.toLowerCase() && requested !== resolved.integration.id) return null;
    return resolved.plugin;
}
