import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

/** A damaged store is evidence, never an empty installation. */
export class ModuleStoreError extends Error {
    constructor(public readonly filePath: string, cause: unknown) {
        super(`Cannot read module state ${path.basename(filePath)}. Restore a verified backup before changing modules.`, { cause });
        this.name = 'ModuleStoreError';
    }
}

export function readModuleStore<T>(filePath: string, empty: () => T, decode: (value: unknown) => T): T {
    try {
        return decode(JSON.parse(fs.readFileSync(filePath, 'utf8')));
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return empty();
        throw new ModuleStoreError(filePath, error);
    }
}

/** Same-directory replacement; a failed write leaves the previous document intact. */
export function writeModuleStore(filePath: string, value: unknown): void {
    const directory = path.dirname(filePath);
    fs.mkdirSync(directory, { recursive: true });
    const temporary = `${filePath}.${randomUUID()}.tmp`;
    let descriptor: number | undefined;
    try {
        descriptor = fs.openSync(temporary, 'wx', 0o600);
        fs.writeFileSync(descriptor, JSON.stringify(value, null, 2), 'utf8');
        fs.fsyncSync(descriptor);
        fs.closeSync(descriptor);
        descriptor = undefined;
        fs.renameSync(temporary, filePath);
        const parent = fs.openSync(directory, 'r');
        try { fs.fsyncSync(parent); } finally { fs.closeSync(parent); }
    } finally {
        if (descriptor !== undefined) fs.closeSync(descriptor);
        fs.rmSync(temporary, { force: true });
    }
}
