import { loadArtifactStore } from '../distribution/artifactStore';
import { runModuleCommand, runModuleCommandSync } from './commands';
import { recoverPackageTransaction } from '../persistence/packageTransaction';
import { moduleRevision, importModuleRevision } from './revisions';
import path from 'node:path';
import fs from 'node:fs';
import { logger } from '@shared/utils/logger';
import { ModuleLifecycleStatus, ModuleSourceCategory } from '@shared/types/modules';
import type { SystemPlugin } from './types';
import {
    applyLifecycleClassification,
    loadLifecycleStore,
    saveLifecycleStore,
    upsertDiscoveredModule,
} from '../lifecycle/lifecycle';
import { validatePackagedModuleArtifact, type ModuleArtifactHealthResult } from '../lifecycle/artifactHealth';
import { parseModuleId } from '@shared/security/moduleId';
import {
    hasModuleEntryCandidate,
    resolveConfinedModuleEntry,
} from '@server/security/modulePath';
import { evaluateModuleCompatibility, validateModuleInfoShape } from '../lifecycle/validation';
import { getModulesDataDir, getLocalModulesDir } from '@/server/core/paths';
import {
    adapterInstances,
    isInitialized,
    lifecycleStore,
    pluginMap,
    setInitialized,
} from './state';
import {
    getCoreVersion,
    getLifecycleStateFilePathOverride,
    getArtifactStateFilePathOverride,
} from './internals';

/**
 * Boot-Time Scanner: Discovers all modules in <DATA_DIR>/modules and
 * <DATA_DIR>/local/modules, validates their manifests, and builds the initial
 * registry map.
 */
export function initializeRegistry() {
    if (typeof window !== 'undefined' || isInitialized()) return;

    try {
        recoverPackageTransaction();
        const stateFilePath = getLifecycleStateFilePathOverride();
        const loadedStore = loadLifecycleStore(stateFilePath);
        lifecycleStore.version = loadedStore.version;
        lifecycleStore.modules = loadedStore.modules;
        const coreVersion = getCoreVersion();


        const dataModulesDir = getModulesDataDir();
        const localModulesDir = getLocalModulesDir();
        // Installation metadata can survive a removed directory or lifecycle row.
        // Preserve it as a repairable, disabled record rather than a new enabled source.
        for (const artifact of Object.values(loadArtifactStore(getArtifactStateFilePathOverride()).artifacts)) {
            if (lifecycleStore.modules[artifact.moduleId]) continue;
            const record = upsertDiscoveredModule(lifecycleStore, { moduleId: artifact.moduleId, title: artifact.moduleId, directory: path.join(dataModulesDir, artifact.moduleId) });
            record.activeSource = ModuleSourceCategory.Managed;
            record.enabled = false; record.managedEnabled = false;
            record.status = ModuleLifecycleStatus.Errored;
            record.reason = 'Installation metadata recovered. Review or replace the package before enabling it.';
        }


        const scanDirs: Array<{ source: ModuleSourceCategory; path: string }> = [
            { path: dataModulesDir, source: ModuleSourceCategory.Managed },
        ];

        if (localModulesDir) {
            scanDirs.push({ path: localModulesDir, source: ModuleSourceCategory.Local });
        }

        pluginMap.clear();

        type SourceTag = ModuleSourceCategory;
        const candidates = new Map<string, Map<SourceTag, SystemPlugin>>();
        // Managed artifact health is gathered while scanning and applied later when
        // each source is classified. Keeping it per source prevents local-dev state
        // from inheriting warnings/errors from an old installed package.
        const artifactHealthBySource = new Map<string, Map<SourceTag, ModuleArtifactHealthResult>>();
        const entryPathErrors = new Map<string, Map<SourceTag, string>>();

        const setArtifactHealth = (moduleId: string, source: SourceTag, result: ModuleArtifactHealthResult): void => {
            if (!artifactHealthBySource.has(moduleId)) artifactHealthBySource.set(moduleId, new Map());
            artifactHealthBySource.get(moduleId)!.set(source, result);
        };
        const setEntryPathError = (moduleId: string, source: SourceTag, message: string): void => {
            if (!entryPathErrors.has(moduleId)) entryPathErrors.set(moduleId, new Map());
            entryPathErrors.get(moduleId)!.set(source, message);
        };

        for (const scanDir of scanDirs) {
            const modulesDir = scanDir.path;
            if (!fs.existsSync(modulesDir)) {
                continue;
            }

            logger.info(`Registry [PID:${process.pid}] | Scanning ${scanDir.source} modules directory: ${modulesDir}`);
            const entries = fs.readdirSync(modulesDir, { withFileTypes: true });

            for (const entry of entries) {
                if (!entry.isDirectory() || entry.name === 'registry') continue;

                const directoryId = parseModuleId(entry.name);
                if (!directoryId) {
                    logger.warn(`Registry | Skipping folder "${entry.name}": Invalid module directory ID.`);
                    continue;
                }

                const modulePath = path.join(modulesDir, entry.name);
                if (scanDir.source === ModuleSourceCategory.Local) {
                    const existing = lifecycleStore.modules[directoryId];
                    if (existing) existing.localDirectory = modulePath;
                }
                const infoPath = path.join(modulePath, 'info.json');

                if (!fs.existsSync(infoPath)) {
                    logger.warn(`Registry | Skipping folder "${entry.name}": Missing info.json manifest.`);
                    const moduleId = directoryId;
                    upsertDiscoveredModule(lifecycleStore, {
                        moduleId,
                        title: entry.name,
                        directory: modulePath,
                    });
                    if (scanDir.source === ModuleSourceCategory.Local) lifecycleStore.modules[moduleId].localDirectory = modulePath;
                    applyLifecycleClassification(lifecycleStore, moduleId, scanDir.source, {
                        status: ModuleLifecycleStatus.Errored,
                        enabled: false,
                        reason: 'Missing info.json manifest',
                        preserveIntent: true,
                        manifestValid: false,
                        validationErrors: ['Missing info.json manifest'],
                        compatible: false,
                        coreVersion,
                    });
                    continue;
                }

                try {
                    const rawInfo = JSON.parse(fs.readFileSync(infoPath, 'utf8')) as unknown;
                    const shapeValidation = validateModuleInfoShape(rawInfo);

                    const fallbackId = directoryId;
                    const fallbackTitle = entry.name;
                    const inferredTitle = (
                        typeof rawInfo === 'object'
                        && rawInfo !== null
                        && 'title' in rawInfo
                        && typeof (rawInfo as { title?: unknown }).title === 'string'
                    )
                        ? String((rawInfo as { title: string }).title)
                        : fallbackTitle;

                    upsertDiscoveredModule(lifecycleStore, {
                        moduleId: fallbackId,
                        title: inferredTitle,
                        directory: modulePath,
                    });
                    if (scanDir.source === ModuleSourceCategory.Local) lifecycleStore.modules[fallbackId].localDirectory = modulePath;

                    if (!shapeValidation.valid) {
                        applyLifecycleClassification(lifecycleStore, fallbackId, scanDir.source, {
                            status: ModuleLifecycleStatus.Errored,
                            enabled: false,
                            reason: shapeValidation.errors.join('; '),
                            preserveIntent: true,
                            manifestValid: false,
                            validationErrors: shapeValidation.errors,
                            compatible: false,
                            coreVersion,
                        });
                        logger.error(`Registry | Invalid manifest for "${entry.name}": ${shapeValidation.errors.join('; ')}`);
                        continue;
                    }

                    const info = rawInfo as SystemPlugin['info'];
                    const primaryId = parseModuleId(info.id)!;
                    if (primaryId !== directoryId) {
                        applyLifecycleClassification(lifecycleStore, fallbackId, scanDir.source, {
                            status: ModuleLifecycleStatus.Errored,
                            enabled: false,
                            reason: `Manifest ID "${primaryId}" does not match directory "${directoryId}"`,
                            preserveIntent: true,
                            manifestValid: false,
                            validationErrors: ['Manifest ID must match its module directory'],
                            compatible: false,
                            coreVersion,
                        });
                        logger.error(`Registry | Manifest ID "${primaryId}" does not match directory "${directoryId}".`);
                        continue;
                    }

                    // Manifest entries historically permit omitted TypeScript/JavaScript
                    // extensions; every candidate still crosses realpath confinement.
                    const logicPath = resolveConfinedModuleEntry(modulePath, info.manifest.logic);
                    const uiPath = resolveConfinedModuleEntry(modulePath, info.manifest.ui);
                    const serverPath = info.manifest.server
                        ? resolveConfinedModuleEntry(modulePath, info.manifest.server)
                        : undefined;
                    const configuredServerExists = info.manifest.server
                        ? hasModuleEntryCandidate(modulePath, info.manifest.server)
                        : false;
                    if (!logicPath || !uiPath || (configuredServerExists && !serverPath)) {
                        const entryError = 'Manifest entry path is missing or escapes the module directory';
                        setEntryPathError(primaryId, scanDir.source, entryError);
                        logger.error(`Registry | ${entryError} for "${primaryId}".`);
                    }
                    const compatibility = evaluateModuleCompatibility(info, coreVersion);
                    // Do not run full module:check here. Installed modules may be old
                    // but still usable; this lightweight audit only blocks load-breaking
                    // packaged artifacts and reports survivable drift as warnings.
                    const artifactHealth = scanDir.source === ModuleSourceCategory.Managed
                        ? validatePackagedModuleArtifact(modulePath, info)
                        : undefined;
                    if (artifactHealth) {
                        setArtifactHealth(primaryId, scanDir.source, artifactHealth);
                        for (const diagnostic of artifactHealth.diagnostics) {
                            const message = `Registry | Packaged module health (${info.id}/${scanDir.source}): ${diagnostic.message}`;
                            if (diagnostic.severity === 'error') logger.error(message);
                            else logger.warn(message);
                        }
                    }

                    if (!compatibility.compatible) {
                        applyLifecycleClassification(lifecycleStore, fallbackId, scanDir.source, {
                            status: ModuleLifecycleStatus.Incompatible,
                            enabled: false,
                            reason: compatibility.reason || 'Incompatible with current core version',
                            preserveIntent: true,
                            manifestValid: true,
                            compatible: false,
                            coreVersion: compatibility.coreVersion,
                            requiredCoreVersion: compatibility.requiredCoreVersion,
                            requiredApiContracts: compatibility.requiredApiContracts,
                            providedApiContracts: compatibility.providedApiContracts,
                            coreDiagnostics: compatibility.coreDiagnostics,
                            contractDiagnostics: compatibility.contractDiagnostics,
                        });
                        logger.warn(`Registry | Module "${entry.name}" is incompatible: ${compatibility.reason || 'unknown reason'}`);
                        continue;
                    }

                    const revision = moduleRevision(modulePath);
                    const plugin: SystemPlugin = {
                        revision,
                        info,
                        directory: modulePath,
                        source: scanDir.source,
                        // Keep blocked modules visible to admin without retaining an
                        // executable reference to an unconfined or missing entry.
                        getLogic: logicPath
                            ? () => importModuleRevision(primaryId, revision, () => import(logicPath))
                            : async () => { throw new Error('Module logic entry is unavailable'); },
                        getUI: uiPath
                            ? () => import(uiPath)
                            : async () => { throw new Error('Module UI entry is unavailable'); },
                        getServer: serverPath ? () => importModuleRevision(primaryId, revision, () => import(serverPath)) : undefined,
                    };

                    if (!candidates.has(primaryId)) candidates.set(primaryId, new Map());
                    candidates.get(primaryId)!.set(scanDir.source, plugin);

                    logger.info(`Registry [PID:${process.pid}] | Discovered ${scanDir.source} module: ${info.title} (${primaryId})`);
                    if (info.experimental) {
                        logger.warn(`Registry [PID:${process.pid}] | Experimental module hidden from public registry: ${info.title} (${primaryId})`);
                    }
                } catch (err) {
                    logger.error(`Registry | Failed to parse manifest for "${entry.name}" in ${scanDir.source}:`, err);
                    upsertDiscoveredModule(lifecycleStore, {
                        moduleId: directoryId,
                        title: entry.name,
                        directory: modulePath,
                    });
                    if (scanDir.source === ModuleSourceCategory.Local) lifecycleStore.modules[directoryId].localDirectory = modulePath;
                    applyLifecycleClassification(lifecycleStore, directoryId, scanDir.source, {
                        status: ModuleLifecycleStatus.Errored,
                        enabled: false,
                        reason: 'Cannot read or parse info.json manifest',
                        preserveIntent: true,
                        manifestValid: false,
                        validationErrors: ['Cannot read or parse info.json manifest'],
                        compatible: false,
                        coreVersion,
                    });
                }
            }
        }

        for (const [id, sources] of candidates) {
            const rec = lifecycleStore.modules[id];
            const preferred = rec?.activeSource as SourceTag | undefined;

            const chosen =
                preferred ? sources.get(preferred) :
                (sources.get(ModuleSourceCategory.Managed) ?? sources.get(ModuleSourceCategory.Local));

            if (!chosen) continue;
            pluginMap.set(id, chosen);

            if (rec) {
                // A persisted preference is usable only while that source is
                // actually discovered. Fall over to the available source and
                // keep the lifecycle label synchronized with the chosen plugin.
                rec.activeSource = chosen.source as ModuleSourceCategory;
                rec.directory = chosen.directory;
            }

            const existingLifecycle = lifecycleStore.modules[id];
            const activeSource = existingLifecycle?.activeSource
                ?? (chosen.source === ModuleSourceCategory.Local ? ModuleSourceCategory.Local : chosen.source === ModuleSourceCategory.Managed ? ModuleSourceCategory.Managed : undefined);

            // Classify every discovered source, not just the active one, so the admin
            // split cards can explain why a dormant local/managed source can or cannot
            // be enabled. Only the active source updates the top-level lifecycle record.
            for (const [source, plugin] of sources) {
                const sourceState = existingLifecycle?.sourceStates?.[source];
                // Per-source flags are the operator's persisted intent. Older
                // records may have a stale shared `enabled` value or sourceState
                // after switching between a package and its local-dev override.
                const sourceEnabled = source === ModuleSourceCategory.Local
                    ? existingLifecycle?.localEnabled
                    : source === ModuleSourceCategory.Managed
                        ? existingLifecycle?.managedEnabled
                        : undefined;
                const enabled = source === activeSource
                    ? sourceEnabled
                        ?? sourceState?.enabled
                        ?? existingLifecycle?.enabled
                        ?? false
                    : false;
                const compat = evaluateModuleCompatibility(plugin.info, coreVersion);
                const artifactHealth = artifactHealthBySource.get(id)?.get(source);
                const entryPathError = entryPathErrors.get(id)?.get(source);
                const blockingArtifactError = artifactHealth?.hasErrors === true || Boolean(entryPathError);
                const firstArtifactError = artifactHealth?.diagnostics.find(diagnostic => diagnostic.severity === 'error')?.message;
                // Warnings remain loadable; only health errors convert the source to
                // `errored` and force enabled=false.
                applyLifecycleClassification(lifecycleStore, id, source as ModuleSourceCategory, {
                    status: blockingArtifactError
                        ? ModuleLifecycleStatus.Errored
                        : enabled ? ModuleLifecycleStatus.Validated : ModuleLifecycleStatus.Disabled,
                    enabled: blockingArtifactError ? false : enabled,
                    preserveIntent: blockingArtifactError,
                    reason: blockingArtifactError
                        ? entryPathError || firstArtifactError || 'Packaged module artifact failed health checks'
                        : enabled ? undefined : 'Module disabled in persisted lifecycle state',
                    activeSource,
                    manifestValid: !entryPathError,
                    validationErrors: entryPathError ? [entryPathError] : undefined,
                    compatible: !entryPathError,
                    coreVersion,
                    requiredCoreVersion: compat.requiredCoreVersion,
                    requiredApiContracts: compat.requiredApiContracts,
                    providedApiContracts: compat.providedApiContracts,
                    coreDiagnostics: compat.coreDiagnostics,
                    contractDiagnostics: compat.contractDiagnostics,
                    artifactDiagnostics: artifactHealth?.diagnostics,
                });
            }
        }

        for (const record of Object.values(lifecycleStore.modules)) {
            const locations: Array<[ModuleSourceCategory, string | undefined]> = [
                [ModuleSourceCategory.Local, record.localDirectory],
                [ModuleSourceCategory.Managed, record.managedEnabled !== undefined || record.sourceStates?.managed || record.activeSource === ModuleSourceCategory.Managed ? path.join(dataModulesDir, record.moduleId) : undefined],
            ];
            for (const [source, directory] of locations) {
                if (directory && !fs.existsSync(directory)) {
                    applyLifecycleClassification(lifecycleStore, record.moduleId, source, {
                        status: ModuleLifecycleStatus.Errored, enabled: false, preserveIntent: true,
                        reason: 'Source directory missing. Restore it and rescan, select another source, or forget the unavailable local record.',
                        manifestValid: false, compatible: false, coreVersion,
                    });
                }
            }
        }
        saveLifecycleStore(lifecycleStore, stateFilePath);
        setInitialized(true);
    } catch (err) {
        logger.error('Registry | Fatal error during boot-time discovery:', err);
        throw err;
    }
}

/**
 * Force a re-scan of module directories and update the internal registry map.
 */
function performRefreshRegistry(): string[] {
    const previous = new Map(pluginMap);
    const previousStates = new Map(Object.values(lifecycleStore.modules).map(record => [record.moduleId, `${record.activeSource}:${record.enabled}:${record.status}`]));
    setInitialized(false);
    initializeRegistry();
    const changed: string[] = [];
    for (const id of new Set([...previous.keys(), ...pluginMap.keys()])) {
        const before = previous.get(id);
        const after = pluginMap.get(id);
        const record = lifecycleStore.modules[id];
        const state = record ? `${record.activeSource}:${record.enabled}:${record.status}` : undefined;
        if (before?.revision !== after?.revision || before?.source !== after?.source || previousStates.get(id) !== state) {
            changed.push(id);
            adapterInstances.delete(id);
        } else if (before && after) {
            // Preserve loaded closures as well as adapter identity for unrelated work.
            pluginMap.set(id, before);
        }
    }
    return changed;
}

export const refreshRegistry: typeof performRefreshRegistry = (...args) => runModuleCommandSync(() => performRefreshRegistry(...args));
