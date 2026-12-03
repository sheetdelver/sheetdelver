import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { CompendiumSelectionStore } from '@server/services/compendium/CompendiumSelectionStore';
import { selectedCompendiumContent, scopedCompendiumSelection } from '@server/services/compendium/contentSelections';
import { CompendiumStore } from '@server/core/compendium/CompendiumStore';
import { CompendiumService, type CompendiumTransport } from '@server/services/compendium';
import { createScopedCompendiumPacks } from '@server/shared/utils/createModuleRuntime';
import { validateCompendiumRequirements } from '@shared/contracts/compendiumRequirements';
import type { CompendiumPackConfig } from '@shared/sdk/interfaces';
import { ContentSelectionService } from '@server/services/compendium/ContentSelectionService';
import { WorldWorkGate } from '@server/core/world/WorldWorkGate';

export async function run() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sd-content-selection-'));
    const file = path.join(dir, 'preferences.json'), preferences = new CompendiumSelectionStore(file);
    const scope = { instanceUrl: 'http://localhost:30000/prefix', worldId: 'test-world', moduleId: 'rules' };
    const config: CompendiumPackConfig = { packs: [{ id: 'rules.canonical', type: 'Item', hydrate: true },
        ...['base.gear', 'extra.gear'].map(id => ({ id, type: 'Item' as const, hydrate: true,
            provider: { kind: 'module' as const, id: id.split('.')[0] }, availability: 'supplemental' as const }))],
        categories: [{ id: 'gear', label: 'Equipment', type: 'Item', mode: 'alternative', packs: ['base.gear', 'extra.gear'], defaults: ['base.gear'],
            schema: { documentTypes: ['equipment'], requiredFields: [{ path: 'system.cost', type: 'number' }] } }],
    };
    const requirements = { systems: [{ id: 'rules' }], modules: { optional: [{ id: 'base' }, { id: 'extra' }] } };
    assert.deepEqual(validateCompendiumRequirements(config, requirements), []);
    assert(validateCompendiumRequirements({ ...config, categories: [{ ...config.categories![0], packs: ['rules.canonical'] }] }, requirements).length);
    try {
        assert.deepEqual(preferences.get(scope), { selections: [], revision: 'default' });
        preferences.set(scope, [{ categoryId: 'gear', packIds: ['extra.gear'] }], 'default');
        assert.equal(fs.statSync(file).mode & 0o777, 0o600);
        const stored = preferences.get(scope);
        for (const other of [{ ...scope, worldId: 'other-world' }, { ...scope, moduleId: 'other' },
            { ...scope, instanceUrl: 'http://localhost:30001/prefix' }, { ...scope, instanceUrl: 'http://localhost:30000/other' }]) {
            assert.deepEqual(preferences.get(other).selections, [], 'choices cannot cross instance/world/system scope');
        }
        assert.equal(preferences.get({ ...scope, instanceUrl: scope.instanceUrl + '/' }).revision, stored.revision);
        assert.throws(() => preferences.set(scope, [], 'default'), /another session/);
        const other = { ...scope, worldId: 'other-world' };
        preferences.set(other, [], 'default');
        assert.equal(preferences.get(scope).revision, stored.revision, 'unrelated world choices do not invalidate this review');

        const cache = new Map<string, unknown>();
        const packs = new CompendiumStore({ get: async <T>(ns: string, key: string) => cache.get(`${ns}/${key}`) as T ?? null,
            set: async (ns, key, value) => { cache.set(`${ns}/${key}`, value); } });
        config.packs.forEach(pack => packs.setPackMetadata(pack.id, { id: pack.id, type: pack.type }));
        const rows = new Map(config.packs.map(pack => [pack.id, [{ _id: 'fixture', name: pack.id, type: 'equipment', system: { cost: 0 } }]]));
        const reads: string[] = [];
        const transport: CompendiumTransport = { isConnected: true, dispatchDocumentSocket: async () => null,
            emitSocketEvent: async <T>(_event: string, payload: unknown) => {
                const id = (payload as { operation: { pack: string } }).operation.pack;
                reads.push(id); return structuredClone(rows.get(id)) as T;
            } };
        const service = new CompendiumService({ transport, store: packs, nativeRequirements: () => ({ status: 'ready', diagnostics: ['base', 'extra'].map(id => ({
            kind: 'module', required: false, requirement: { id }, state: 'available', observedVersion: '1', remediation: null })) }) });
        const effective = () => scopedCompendiumSelection(config, scope, true, preferences, packs);
        const reader = await createScopedCompendiumPacks('rules', { packStore: packs,
            getCompendiumPackScope: () => ({ systemId: 'rules', packs: effective().packs }) });
        await service.hydratePacks('rules', effective());
        assert.deepEqual(reads, ['rules.canonical', 'extra.gear'], 'only selected content is fetched');
        assert.equal(packs.getPackExclusion('base.gear'), 'not-selected');
        assert.deepEqual((await reader.findAll('Item')).map(row => row.name), ['rules.canonical', 'extra.gear']);

        preferences.set(scope, [{ categoryId: 'gear', packIds: ['base.gear'] }], preferences.get(scope).revision);
        await service.hydratePacks('rules', effective());
        assert.deepEqual((await reader.findAll('Item')).map(row => row.name), ['rules.canonical', 'base.gear'], 'existing runtime follows changed choices');
        assert.equal(await reader.getById('Item', 'Compendium.extra.gear.Item.fixture'), null, 'excluded cached UUID cannot leak old choice');
        rows.set('base.gear', [{ _id: 'fixture', name: 'bad subtype', type: 'spell', system: { cost: 0 } }]);
        await service.hydratePacks('rules', effective());
        assert.equal(packs.getPackExclusion('base.gear'), 'schema-mismatch');
        assert.deepEqual((await reader.findAll('Item')).map(row => row.name), ['rules.canonical'], 'failed optional schema does not publish stale content or block canonical data');
        rows.set('base.gear', []);
        await service.hydratePacks('rules', effective());
        assert.equal(packs.getPackExclusion('base.gear'), null, 'fresh empty pack is valid');
        rows.set('base.gear', [{ _id: 'fixture', name: 'Restored', type: 'equipment', system: { cost: 1 } }]);
        await service.hydratePacks('rules', effective());
        assert.deepEqual((await reader.findAll('Item')).map(row => row.name), ['rules.canonical', 'Restored']);

        const changed = { ...config, categories: [{ ...config.categories![0], packs: ['extra.gear'], defaults: [] }] };
        const stale = selectedCompendiumContent(changed, scope, preferences);
        assert(stale.issues.length); assert.deepEqual(stale.invalidCategoryIds, ['gear']);
        assert.deepEqual(stale.config.packs.map(pack => pack.id), ['rules.canonical', 'base.gear'], 'removed candidate becomes an ordinary declaration only if the author retains it outside categories');
        assert.deepEqual(preferences.get(scope).selections, [{ categoryId: 'gear', packIds: ['base.gear'] }], 'stale intent remains available for correction');
        const malformed = '{bad json'; fs.writeFileSync(file, malformed);
        const degraded = selectedCompendiumContent(config, scope, preferences);
        assert.deepEqual(degraded.config.packs.map(pack => pack.id), ['rules.canonical']);
        assert(degraded.issues.length); assert.throws(() => preferences.set(scope, [], 'default'));
        assert.equal(fs.readFileSync(file, 'utf8'), malformed, 'broken storage is not silently overwritten');
        fs.unlinkSync(file); const target = path.join(dir, 'target'); fs.writeFileSync(target, 'unchanged'); fs.symlinkSync(target, file);
        assert.throws(() => preferences.get(scope), /unsafe/);
        assert.throws(() => preferences.set(scope, [], 'default'), /unsafe/);
        assert.equal(fs.readFileSync(target, 'utf8'), 'unchanged');

        // Admission/recovery orchestration uses an isolated gate and in-memory
        // preferences here; no Core service or native transport is initialized.
        const gate = new WorldWorkGate();
        let revision = 'current', owner = 'runtime-one', saves = 0, recoveries = 0, touched = false;
        let prepare: () => Promise<() => Promise<void>> = async () => async () => { recoveries++; };
        const selectionService = new ContentSelectionService({ gate,
            review: () => ({ scope, config, storageRevision: 'stored', owner, review: { revision, issues: [], categories: [] } }),
            save: () => { assert(gate.hasBlock('content-selection')); saves++; },
            touch: () => { touched = true; },
            exclude: (_module, selected, exclude) => { assert(touched && exclude); return selected; },
            prepareRecovery: () => prepare(),
        });
        const request = { worldId: scope.worldId, revision: 'current', selections: [{ categoryId: 'gear', packIds: ['extra.gear'] }] };
        assert.equal((await selectionService.apply('rules', { ...request, revision: 'old' })).status, 409);
        assert.equal((await selectionService.apply('rules', { ...request, worldId: 'other' })).status, 409);
        assert.equal((await selectionService.apply('rules', { ...request, selections: [{ categoryId: 'gear', packIds: ['rules.canonical'] }] })).status, 400);
        assert.equal(saves, 0);
        prepare = async () => { revision = 'changed-while-awaiting'; return async () => { recoveries++; }; };
        assert.equal((await selectionService.apply('rules', request)).status, 409); assert.equal(saves, 0);
        revision = 'current'; prepare = async () => async () => { recoveries++; };
        assert.equal((await selectionService.apply('rules', request)).status, 200);
        assert.equal(saves, 1); assert.equal(recoveries, 1); assert(gate.isOpen());
        prepare = async () => async () => { owner = 'different-world-runtime'; };
        const retired = await selectionService.apply('rules', request);
        assert.equal(retired.status, 409); assert('saved' in retired.body); assert.equal(retired.body.saved, true);
        prepare = async () => async () => { gate.block('context-refresh', { phase: 'failed', message: 'Recovery needed' }); throw new Error('Recovery failed'); };
        const failed = await selectionService.apply('rules', request);
        assert.equal(failed.status, 409); assert('saved' in failed.body); assert.equal(failed.body.saved, true);
        assert(gate.hasBlock('context-refresh'), 'selection completion must not release another owner’s maintenance gate');
        assert(!gate.hasBlock('content-selection'));
        const count = saves; assert.equal((await selectionService.apply('rules', request)).status, 409); assert.equal(saves, count);
        gate.release('context-refresh');
        let settle!: () => void;
        prepare = async () => () => new Promise<void>(resolve => { settle = resolve; });
        const first = selectionService.apply('rules', request);
        await Promise.resolve(); await Promise.resolve();
        assert(gate.hasBlock('content-selection'));
        assert.equal((await selectionService.apply('rules', request)).status, 409, 'overlapping save cannot join a recovery and claim its own completion');
        settle(); assert.equal((await first).status, 200); assert(gate.isOpen());
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
    console.log('compendium selection storage/hydration/runtime integration passed');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) void run();
