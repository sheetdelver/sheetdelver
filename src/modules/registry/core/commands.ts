import { recoverPackageTransaction } from '../persistence/packageTransaction';
import { AsyncLocalStorage } from 'node:async_hooks';

const ownership = new AsyncLocalStorage<symbol>();
let current: { owner: symbol; done: Promise<void>; release: () => void } | undefined;

/** Serialize installation/selection and world activation, not normal world reads.
 * Nested package registration shares the owner instead of deadlocking itself. */
export async function runModuleCommand<T>(operation: () => Promise<T>): Promise<T> {
    if (current && ownership.getStore() === current.owner) return operation();
    while (current) await current.done;
    const owner = Symbol('module-command');
    let release!: () => void;
    current = { owner, done: new Promise<void>(resolve => { release = resolve; }), release: () => release() };
    try { recoverPackageTransaction(); return await ownership.run(owner, operation); }
    finally { const completed = current; current = undefined; completed?.release(); }
}

export function runModuleCommandSync<T>(operation: () => T): T {
    if (current && ownership.getStore() !== current.owner) throw new Error('A module operation or world activation is in progress. Retry when it completes.');
    recoverPackageTransaction();
    return operation();
}
