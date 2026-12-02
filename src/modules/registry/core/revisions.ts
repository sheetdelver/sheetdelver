import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const imported = new Map<string, string>();
const excluded = new Set(['node_modules', '.git', 'temp', '.next', 'coverage']);

/** Include the dependency graph, not only the entrypoint or manifest version. */
export function moduleRevision(directory: string, allFiles = false, includeLocation = true): string {
    const hash = createHash('sha256');
    if (includeLocation) hash.update(path.resolve(directory));
    function visit(root: string): void {
        for (const entry of fs.readdirSync(root, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
            if (!allFiles && excluded.has(entry.name)) continue;
            const file = path.join(root, entry.name);
            if (entry.isSymbolicLink() && allFiles) { hash.update(path.relative(directory, file)); hash.update(fs.readlinkSync(file)); }
            else if (entry.isDirectory()) visit(file);
            else if (entry.isFile() && (allFiles || /\.(?:[cm]?js|[cm]?ts|tsx|jsx|json|css)$/.test(entry.name))) {
                hash.update(path.relative(directory, file));
                hash.update(fs.readFileSync(file));
            }
        }
    }
    visit(directory);
    return hash.digest('hex');
}

export class ModuleRevisionRestartRequired extends Error {
    constructor(public readonly moduleId: string) {
        super(`Module ${moduleId} changed after code was loaded. A supervised restart is required before activating it.`);
    }
}

export function assertModuleRevision(moduleId: string, revision: string): void {
    const previous = imported.get(moduleId);
    if (previous && previous !== revision) throw new ModuleRevisionRestartRequired(moduleId);
}

export async function importModuleRevision<T>(moduleId: string, revision: string, load: () => Promise<T>): Promise<T> {
    assertModuleRevision(moduleId, revision);
    // A failed import can still cache part of its dependency graph.
    imported.set(moduleId, revision);
    return load();
}

export function resetModuleRevisionsForTests(): void { imported.clear(); }
