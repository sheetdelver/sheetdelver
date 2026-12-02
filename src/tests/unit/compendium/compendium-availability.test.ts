import { strict as assert } from 'node:assert';
import { validateCompendiumRequirements } from '@shared/contracts/compendiumRequirements';
import type { NativeRequirementsResult, NativeRequirementState } from '@shared/contracts/systemRequirements';
import type { CompendiumPackDeclaration } from '@shared/sdk/interfaces';
import { CompendiumStore } from '@server/core/compendium/CompendiumStore';
import { CompendiumService, type CompendiumTransport } from '@server/services/compendium';
import { DocumentResolver } from '@server/services/documents/DocumentResolver';

export async function run() {
    const declaration: CompendiumPackDeclaration = { id: 'optional.items', type: 'Item', hydrate: true,
        provider: { kind: 'module', id: 'optional' }, availability: 'supplemental', purpose: 'Additional gear' };
    const foundry = { systems: [{ id: 'native' }], modules: { optional: [{ id: 'optional', minimumVersion: '2' }] } };
    const config = { packs: [declaration] };
    assert.deepEqual(validateCompendiumRequirements(config, foundry), []);
    for (const row of [
        { ...declaration, provider: { kind: 'module', id: 'undeclared' } },
        { ...declaration, availability: 'suplemental' },
        { ...declaration, id: 'other.items' },
        { ...declaration, fields: ['__proto__.polluted'] },
    ]) assert.ok(validateCompendiumRequirements({ packs: [row] }, foundry).length);
    assert.ok(validateCompendiumRequirements(config).length);
    assert.ok(validateCompendiumRequirements({ packs: [declaration, declaration] }, foundry).length);

    const cache = new Map<string, unknown>();
    const store = new CompendiumStore({
        get: async <T>(ns: string, key: string) => cache.get(`${ns}/${key}`) as T ?? null,
        set: async (ns, key, value) => { cache.set(`${ns}/${key}`, value); },
    });
    store.setPackMetadata(declaration.id, { id: declaration.id, type: 'Item' });
    let state: NativeRequirementState = 'available';
    let fail = false, calls = 0, fallback = 0;
    const transport: CompendiumTransport = {
        isConnected: true,
        emitSocketEvent: async <T>() => { calls++; if (fail) throw new Error('Read failed'); return [{ _id: 'a', name: 'Current' }] as T; },
        dispatchDocumentSocket: async () => null,
    };
    const native = (): NativeRequirementsResult => ({ status: 'ready', diagnostics: [{ kind: 'module',
        required: false, requirement: foundry.modules.optional[0], state, observedVersion: '2', remediation: null }] });
    const service = new CompendiumService({ store, transport, nativeRequirements: native });
    const resolver = new DocumentResolver({ compendiumPackStore: store, worldStateStore: { getSystem: () => ({ id: 'native' }) },
        allowLiveCompendiumUuidFallback: true, getCompendiumService: () => ({ getPackDocument: async () => { fallback++; return { name: 'Not allowed' }; } }) });
    await service.hydratePacks('native', config);
    assert.equal((await store.findAll('native', 'Item')).length, 1);
    for (const unavailable of ['missing', 'disabled', 'below-minimum', 'unknown'] as const) {
        state = unavailable;
        const before = calls;
        await service.hydratePacks('native', config);
        assert.equal(calls, before, 'unavailable provider causes no read');
        assert.equal((await store.findAll('native', 'Item')).length, 0, 'persistent rows are not current');
        assert.equal(store.getPackIndex(declaration.id), null);
        assert.equal(await resolver.fetchByUuid('Compendium.optional.items.Item.a'), null);
        assert.equal(fallback, 0, 'explicit exclusion cannot use live fallback');
    }
    state = 'available';
    await service.hydratePacks('native', config);
    assert.equal((await store.findAll('native', 'Item')).length, 1, 'restoration requires fresh read');
    fail = true;
    await service.hydratePacks('native', config);
    assert.equal(store.getPackExclusion(declaration.id), 'read-failed');
    assert.equal((await store.findAll('native', 'Item')).length, 0);
    await assert.rejects(service.hydratePacks('native', { packs: [{ ...declaration, availability: 'essential' }] }), /Compendium refresh failed/);
    state = 'disabled';
    await assert.rejects(service.hydratePacks('native', { packs: [{ ...declaration, availability: 'essential' }] }), /Essential pack/);
    state = 'available'; fail = false;
    await service.hydratePacks('native', config);
    store.setPackMetadata(declaration.id, { type: 'Actor' });
    await service.hydratePacks('native', config);
    assert.equal(store.getPackExclusion(declaration.id), 'type-mismatch');
    store.setPackMetadata(declaration.id, { type: 'Item' });
    await service.hydratePacks('native', config);
    store.seedPackMetadataFromGameData({ packs: [] }, 'full-recovery', true);
    assert.equal(store.hasPackMetadata(declaration.id), false, 'recovery must forget deleted pack metadata');
    assert.equal((await store.findAll('native', 'Item')).length, 0, 'a removed pack cannot surface old disk rows');
    store.clear('world-transition');
    assert.equal(store.getPackExclusion(declaration.id), null, 'exclusions belong to one observed world');
    console.log('  - Compendium availability: provider policy, failure, restoration and UUID exclusions passed');
}
