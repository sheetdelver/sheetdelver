import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { getConfigDir, writeOwnerOnlyFileAtomicSync } from '@core/paths';
import { parseModuleId } from '@shared/security/moduleId';
import { parseStoredCompendiumSelections, type CompendiumCategorySelection } from '@shared/contracts/compendiumSelections';

export interface ContentSelectionScope { instanceUrl: string; worldId: string; moduleId: string }
interface Entry { scope: string; revision: string; selections: CompendiumCategorySelection[] }
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const MAX_BYTES = 2_000_000;

export function contentSelectionScope(scope: ContentSelectionScope): string {
    if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/.test(scope.worldId) || !parseModuleId(scope.moduleId)) throw new Error('Invalid content selection scope');
    const url = new URL(scope.instanceUrl);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error('Invalid content selection instance');
    return hash(JSON.stringify([url.origin + url.pathname.replace(/\/$/, ''), scope.worldId, scope.moduleId]));
}

/** Durable Core preference, separate from native data, author manifests and caches.
 * Synchronous read/check/atomic write keeps local concurrent Admin saves serialized. */
export class CompendiumSelectionStore {
    constructor(private readonly filePath?: string) {}
    private path() { return this.filePath ?? path.join(getConfigDir(), 'content-selections.json'); }
    private load(): Entry[] {
        let stat: fs.Stats;
        try { stat = fs.lstatSync(this.path()); }
        catch (error) {
            if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') return [];
            throw error;
        }
        if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_BYTES) throw new Error('Content selection storage is unsafe or oversized');
        const file = JSON.parse(fs.readFileSync(this.path(), 'utf8'));
        if (!file || file.schemaVersion !== 1 || !Array.isArray(file.entries) || file.entries.length > 256) throw new Error('Content selection storage has an unsupported schema');
        const seen = new Set<string>();
        return file.entries.map((entry: Entry) => {
            if (!entry || typeof entry.scope !== 'string' || !/^[a-f0-9]{64}$/.test(entry.scope)
                || typeof entry.revision !== 'string' || !/^[a-f0-9-]{36}$/.test(entry.revision) || seen.has(entry.scope)) throw new Error('Content selection storage contains an invalid scope');
            seen.add(entry.scope);
            return { scope: entry.scope, revision: entry.revision, selections: parseStoredCompendiumSelections(entry.selections) };
        });
    }
    get(scope: ContentSelectionScope) {
        const key = contentSelectionScope(scope);
        const row = this.load().find(entry => entry.scope === key);
        return { selections: row?.selections ?? [], revision: row?.revision ?? 'default' };
    }
    set(scope: ContentSelectionScope, selections: unknown, expectedRevision: string): void {
        const key = contentSelectionScope(scope), parsed = parseStoredCompendiumSelections(selections), entries = this.load();
        const index = entries.findIndex(entry => entry.scope === key);
        if ((index < 0 ? 'default' : entries[index].revision) !== expectedRevision) throw new Error('Content choices changed in another session. Refresh before saving.');
        const row = { scope: key, revision: randomUUID(), selections: parsed };
        if (index < 0) entries.push(row); else entries[index] = row;
        const body = JSON.stringify({ schemaVersion: 1, entries });
        if (entries.length > 256 || Buffer.byteLength(body, 'utf8') > MAX_BYTES) throw new Error('Content selection storage limit reached');
        writeOwnerOnlyFileAtomicSync(this.path(), body);
    }
}
export const compendiumSelectionStore = new CompendiumSelectionStore();
