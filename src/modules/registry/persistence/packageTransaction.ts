import { lifecycleStore, setInitialized } from '../core/state';
import { moduleRevision } from '../core/revisions';
import fs from 'node:fs';
import path from 'node:path';
import { getModulesDataDir, getDistArchivesDir } from '@core/paths';
import { getDefaultLifecycleStateFilePath, loadLifecycleStore, decodeLifecycleStore } from '../lifecycle/lifecycle';
import { getDefaultArtifactStoreFilePath, loadArtifactStore, decodeArtifactStore } from '../distribution/artifactStore';
import { getLifecycleStateFilePathOverride, getArtifactStateFilePathOverride } from '../core/internals';
import { readModuleStore, writeModuleStore } from './jsonStore';
import { requireModuleId } from '@shared/security/moduleId';

interface Receipt {
    version: 1;
    moduleId: string;
    transactionDirectory: string;
    stagedDirectory: string;
    originalPresent: boolean;
    previousRevision?: string;
    candidateRevision?: string;
    committed: boolean;
    ownerPid?: number;
    lifecycle: unknown;
    artifacts: unknown;
}
let active = false;
const receiptFile = () => path.join(getModulesDataDir(), 'package-transaction.json');
const stateFile = () => getLifecycleStateFilePathOverride() ?? getDefaultLifecycleStateFilePath();
const artifactFile = () => getArtifactStateFilePathOverride() ?? getDefaultArtifactStoreFilePath();

function validate(value: unknown): Receipt {
    const receipt = value as Receipt;
    if (!receipt || receipt.version !== 1 || typeof receipt.committed !== 'boolean' || typeof receipt.originalPresent !== 'boolean') throw new Error('Invalid package transaction receipt');
    requireModuleId(receipt.moduleId);
    const directory = path.resolve(receipt.transactionDirectory);
    if (path.dirname(directory) !== path.resolve(getDistArchivesDir()) || path.resolve(receipt.stagedDirectory) !== path.join(directory, 'module')) throw new Error('Invalid package recovery paths');
    if (receipt.originalPresent && (typeof receipt.previousRevision !== 'string' || !/^[a-f0-9]{64}$/.test(receipt.previousRevision))) throw new Error('Missing previous package identity');
    if (receipt.ownerPid !== undefined && (!Number.isSafeInteger(receipt.ownerPid) || receipt.ownerPid < 1)) throw new Error('Invalid package owner');
    plainDirectory(directory);
    receipt.lifecycle = decodeLifecycleStore(receipt.lifecycle);
    receipt.artifacts = decodeArtifactStore(receipt.artifacts);
    return receipt;
}
function plainDirectory(directory: string): boolean {
    if (!fs.existsSync(directory)) return false;
    const stat = fs.lstatSync(directory);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('Package recovery path is not a physical directory');
    return true;
}
function restore(receipt: Receipt): void {
    const target = path.join(getModulesDataDir(), receipt.moduleId);
    const backup = path.join(receipt.transactionDirectory, 'previous');
    const removeCandidate = () => {
        if (!plainDirectory(target)) return;
        if (!receipt.candidateRevision || moduleRevision(target, true, false) !== receipt.candidateRevision) throw new Error('Candidate files changed after installation; preserve them and review package recovery');
        fs.rmSync(target, { recursive: true });
    };
    if (plainDirectory(backup)) {
        if (moduleRevision(backup, true, false) !== receipt.previousRevision) throw new Error('Previous package backup changed; preserve it and review recovery');
        removeCandidate();
        fs.renameSync(backup, target);
    } else if (!receipt.originalPresent && !fs.existsSync(receipt.stagedDirectory)) {
        removeCandidate();
    } else if (receipt.originalPresent && (!plainDirectory(target) || !receipt.previousRevision || moduleRevision(target, true, false) !== receipt.previousRevision)) {
        throw new Error('Previous package is missing; preserve package transaction and restore its backup');
    }
    writeModuleStore(stateFile(), receipt.lifecycle);
    writeModuleStore(artifactFile(), receipt.artifacts);
    const restored = decodeLifecycleStore(receipt.lifecycle);
    lifecycleStore.modules = restored.modules;
    setInitialized(false);
}

/** Called before discovery. An unfinished package-only operation restores its
 * previous files and both metadata stores. World migration jobs keep their own journal. */
export function recoverPackageTransaction(): void {
    if (active) return;
    const receipt = readModuleStore<Receipt | null>(receiptFile(), () => null, validate);
    if (!receipt) return;
    if (receipt.ownerPid && receipt.ownerPid !== process.pid) {
        try { process.kill(receipt.ownerPid, 0); throw new Error('Another Core process owns package installation; stop that duplicate instance before recovery'); }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error; }
    }
    if (!receipt.committed) restore(receipt);
    // Recovery evidence is retained until the transaction is durably resolved.
    fs.rmSync(receiptFile(), { force: true });
}

export function beginPackageTransaction(moduleId: string, transactionDirectory: string, stagedDirectory: string) {
    if (active) throw new Error('Another package transaction is in progress');
    recoverPackageTransaction();
    const target = path.join(getModulesDataDir(), requireModuleId(moduleId));
    const receipt = validate({ version: 1, moduleId, transactionDirectory, stagedDirectory,
        previousRevision: plainDirectory(target) ? moduleRevision(target, true, false) : undefined,
        candidateRevision: plainDirectory(stagedDirectory) ? moduleRevision(stagedDirectory, true, false) : undefined,
        originalPresent: fs.existsSync(path.join(getModulesDataDir(), moduleId)), committed: false, ownerPid: process.pid,
        lifecycle: loadLifecycleStore(stateFile()), artifacts: loadArtifactStore(artifactFile()) });
    writeModuleStore(receiptFile(), receipt);
    active = true;
    let closed = false;
    return {
        commit() {
            if (closed) return;
            receipt.committed = true;
            writeModuleStore(receiptFile(), receipt);
            closed = true; active = false;
            try { fs.rmSync(receiptFile(), { force: true }); } catch { /* committed receipt is safe to finish on discovery */ }
        },
        rollback() {
            if (closed) return;
            try { restore(receipt); fs.rmSync(receiptFile(), { force: true }); closed = true; }
            finally { active = false; }
        },
    };
}

/** Legacy metadata registration uses the same recovery boundary as archive installs. */
export async function withPackageMetadata<T extends { success: boolean }>(moduleId: string, operation: () => Promise<T>): Promise<T> {
    if (active) return operation();
    const root = getDistArchivesDir();
    fs.mkdirSync(root, { recursive: true });
    const directory = fs.mkdtempSync(path.join(root, '.module-metadata-'));
    const stage = path.join(directory, 'module');
    fs.mkdirSync(stage);
    const transaction = beginPackageTransaction(moduleId, directory, stage);
    let completed = false;
    try {
        const result = await operation();
        if (result.success) transaction.commit(); else transaction.rollback();
        completed = true;
        try { fs.rmSync(directory, { recursive: true, force: true }); } catch { /* resolved backup may be cleaned later */ }
        return result;
    } catch (error) { if (!completed) transaction.rollback(); throw error; }
}
