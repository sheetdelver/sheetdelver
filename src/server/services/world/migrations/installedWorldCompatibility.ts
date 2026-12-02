import { matchesModuleSystem } from '@shared/security/moduleId';
import { listModules } from '@modules/registry/server';
import { discoverMigrations } from '@modules/registry/migrations/catalog';
import { moduleWorldContext } from '../ModuleWorldContextService';
import { worldWorkGate } from '@server/core/world/WorldWorkGate';
import { createCompatibilityCheck } from './compatibilityCache';
import { migrationReason } from './planner';
import { assertMigrationAuthority, assertMigrationReplacement, createHostUpgradeCoordinator, getUpgradeJournal, installedUpgradeCandidate, reconcileMigrationPreparation } from './ModuleUpgradeService';
import { prepareSourceCandidate } from './sourceCandidates';
import fs from 'node:fs';
import { freshMigrationSnapshot } from './ModuleUpgradeService';
import { sourceHash } from './planner';
import { beginMigrationEvidence, migrationRecoveryStep } from './migrationEvidence';
import { migrationAttentionFrame, assertMigrationAttentionFrame } from './migrationAttention';
import { logger } from '@shared/utils/logger';
import { selectSystemIntegration } from '@shared/contracts/systemRequirements';
import { nativeRequirementsFor } from '@modules/registry/core/systemResolution';

let diagnostic: { moduleId: string; worldId?: string; phase: string; blockers: string[]; counts?: unknown; remediation: string } | null = null;
let requestMaintenance: ((moduleId: string, directory: string, local: boolean) => Promise<void>) | undefined;
export function setCompatibilityMaintenanceHandler(handler: typeof requestMaintenance): void { requestMaintenance = handler; }
export function getMigrationCompatibilityDiagnostic() { return diagnostic; }

/** Fresh sources are required even after completed jobs; identical successful hook results may be reused. No implicit repair approval. */
export async function checkInstalledWorldCompatibility(systemId: string, prepare: () => Promise<void> = async () => {}, options: { readOnlyPreparation?: boolean } = {}): Promise<void> {
    const entries = listModules({ includeExperimental: true, includeDisabled: true });
    const selection = selectSystemIntegration(entries.filter(entry => entry.enabled).map(entry => entry.info), systemId);
    if (selection.status === 'ambiguous') {
        if (worldWorkGate.hasBlock('module-upgrade') || worldWorkGate.hasBlock('migration-compatibility')) throw new Error('Resolve the enabled system conflict without bypassing active maintenance');
        await prepare(); return;
    }
    const entry = selection.status === 'selected' ? entries.find(entry => entry.info.id === selection.integration.id)
        : entries.find(entry => matchesModuleSystem(entry.info, systemId));
    if (!entry) { await prepare(); return; }
    const prerequisitesReady = nativeRequirementsFor(entry.info).status === 'ready';
    const operatorDisabled = entry.status === 'disabled' && !entry.enabled;
    let root = entry.directory;
    const local = entry.lifecycle.activeSource === 'local';
    const initialFrame = migrationAttentionFrame();
    const observation = !operatorDisabled && prerequisitesReady && initialFrame.world ? beginMigrationEvidence({ moduleId: entry.info.id,
        source: local ? 'local' : 'managed', directory: entry.directory, version: entry.info.version },
    initialFrame.world, () => assertMigrationAttentionFrame(initialFrame.revision)) : null;
    let phase = 'discovery';
    let classified = false;
    let artifactDigest = entry.artifact?.integrity;
    let publish: (() => void) | undefined;
    const prepareServing = async () => {
        phase = 'preparation';
        publish = await reconcileMigrationPreparation();
        await prepare();
    };
    diagnostic = null;
    worldWorkGate.block('migration-compatibility', { phase: 'blocked', message: 'World unavailable — maintenance required' });
    try {
    const currentWorld = moduleWorldContext.snapshot();
    const pendingJob = (await getUpgradeJournal().jobs()).find(job => !['completed', 'cancelled'].includes(job.phase)
        && job.moduleId === entry.info.id && job.plan.world.identity.instanceId === currentWorld.identity.instanceId
        && job.plan.world.identity.worldId === currentWorld.identity.worldId);
    if (options.readOnlyPreparation) {
        if (!pendingJob || pendingJob.phase !== 'verifying') throw new Error('Isolated preparation requires a verifying approved job');
        getUpgradeJournal().assertLease(pendingJob);
    }
    if (pendingJob && !options.readOnlyPreparation) {
        phase = 'approved-job-recovery';
        if (pendingJob.phase === 'recovery-required' || pendingJob.fileTransition !== 'registered') throw new Error('Admin recovery required for interrupted module upgrade');
        await createHostUpgradeCoordinator({ prepare: prepareServing }).resume(pendingJob.jobId, installedUpgradeCandidate(pendingJob));
        publish?.();
        return;
    }
    // A disabled module does not own world preparation. Keep unfinished approved
    // jobs above authoritative, but do not run disabled hooks or block Core fallback.
    if ((!prerequisitesReady || operatorDisabled) && !options.readOnlyPreparation) {
        if (worldWorkGate.hasBlock('module-upgrade')) throw new Error('Approved module maintenance still owns this world');
        worldWorkGate.release('migration-compatibility');
        await prepare();
        return;
    }
    const declared = discoverMigrations(root, entry.info, local);
    if (!declared) await assertMigrationReplacement(root, entry.info);
    if (declared && local) { const candidate = await prepareSourceCandidate(root, entry.info, 'local'); root = candidate.root; artifactDigest = candidate.artifactDigest; }
    const catalog = discoverMigrations(root, entry.info);
    if (!catalog) { phase = 'preparation'; await prepare(); worldWorkGate.release('migration-compatibility'); return; }
    worldWorkGate.block('migration-compatibility', { phase: 'blocked', message: 'World unavailable — maintenance required' });
    assertMigrationAuthority();
    const compatibility = createCompatibilityCheck(root, catalog, { directory: entry.directory, local, info: entry.info });
    phase = 'source-check';
    const started = Date.now();
    const source = await freshMigrationSnapshot(catalog);
    const { plan, reused } = await compatibility.check(source);
    logger.info(`WorldBootstrapper | Migration source check: ${plan.checked} targets, ${reused ? 'reused successful hook checks' : 'computed hook checks'}, ${Date.now() - started}ms`);
    source.assertCurrent();
    if (plan.blockers.length) { classified = true; observation?.finish({ state: plan.diagnostics?.some(row => catalog.steps.find(step => step.id === row.stepId)?.required) ? 'blocked' : 'required',
        reason: plan.blockers[0], checked: plan.checked, artifactDigest, catalogDigest: catalog.digest }, source.assertCurrent); }
    diagnostic = plan.blockers.length ? { moduleId: entry.info.id, worldId: source.world.identity.worldId, phase, blockers: plan.blockers,
        remediation: 'Preview and approve maintenance for this exact running world in the module source or catalog controls.', counts: { checked: plan.checked, blocked: plan.blockers.length } } : null;
    if (plan.blockers.length) {
        await requestMaintenance?.(entry.info.id, entry.directory, local);
        throw new Error('Module source compatibility requires admin maintenance');
    }
    await prepareServing();
    phase = 'post-preparation-source-check';
    const after = await freshMigrationSnapshot(catalog);
    if (sourceHash(source.targets) !== sourceHash(after.targets) || sourceHash(source.world.settings) !== sourceHash(after.world.settings)
        || (await compatibility.check(after)).plan.blockers.length) throw new Error('Source compatibility changed during preparation');
    await compatibility.remember(after);
    after.assertCurrent();
    assertMigrationAuthority();
    worldWorkGate.release('migration-compatibility');
    publish?.();
    const readyFrame = migrationAttentionFrame();
    observation?.finish({ state: 'up-to-date', reason: 'Current source compatibility passed fresh checks and preparation.',
        checked: plan.checked, artifactDigest, catalogDigest: catalog.digest }, () => { after.assertCurrent(); assertMigrationAttentionFrame(readyFrame.revision); });
    } catch (error) {
        if (!classified) observation?.finish({ state: 'blocked', reason: migrationReason(error), nextStep: migrationRecoveryStep(error) });
        diagnostic ??= { moduleId: entry.info.id, phase, blockers: [migrationReason(error)],
            remediation: migrationRecoveryStep(error) };
        throw error;
    } finally {
        // The bootstrap compiled copy is not an approved durable job artifact.
        if (local && root !== entry.directory) fs.rmSync(root, { recursive: true, force: true });
    }
}
