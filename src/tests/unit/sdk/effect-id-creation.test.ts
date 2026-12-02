import { strict as assert } from 'node:assert';
import { createDocumentStore } from '@server/shared/utils/moduleDocumentServices';
import { actorStore } from '@server/core/documents/primary/actors/ActorStore';
import { userStore } from '@server/core/documents/primary/users/UserStore';
import { SdkError, isSdkError } from '@shared/sdk/errors';
import { createMockModuleRuntime } from '@shared/sdk/testing';

export async function run() {
    await userStore.seed(async () => [{ _id: 'owner', name: 'Owner', role: 1 }, { _id: 'reader', name: 'Reader', role: 1 }]);
    const parent = { type: 'Actor', id: 'actor' }, id = 'CanonicalEffect1';
    await actorStore.seed(async () => [{ _id: parent.id, name: 'Fixture', ownership: { owner: 3, reader: 2 }, effects: [{ _id: 'ExistingEffect01' }], items: [] }]);
    const calls: Array<Record<string, unknown>> = [];
    let acknowledge = true, conflict = false;
    const client = (userId: string) => ({ userId, fetchByUuid: async () => ({ effects: [] }),
        dispatchDocument: async (type: string, action: string, operation: Record<string, unknown>, target: unknown) => {
            calls.push({ type, action, operation, target });
            return { result: [{ _id: acknowledge && operation.keepId ? id : 'GeneratedEffect1' }] };
        } });
    const docs = createDocumentStore(client('owner') as never, async () => { if (conflict) throw new SdkError('conflict', 'World changed'); });
    const denied = (run: () => Promise<unknown>, code: string) => assert.rejects(run, err => isSdkError(err) && err.code === code);
    try {
        await docs.effects.create(parent, { _id: id, name: 'Native IDs are opt-in' });
        assert.equal((calls.pop()!.operation as Record<string, unknown>).keepId, undefined);
        assert.equal((await docs.effects.create(parent, { _id: id, name: 'Preserved' }, { keepId: true }))._id, id);
        assert.deepEqual(calls.pop(), { type: 'ActiveEffect', action: 'create', target: parent, operation: { data: [{ _id: id, name: 'Preserved' }], keepId: true } });
        for (const invalid of ['', 'short', '../bad', 'x'.repeat(17)]) await denied(() => docs.effects.create(parent, { _id: invalid }, { keepId: true }), 'validation');
        await denied(() => docs.effects.create(parent, { _id: id }, { keepId: 'true' } as never), 'validation');
        await denied(() => docs.effects.create(parent, { _id: 'ExistingEffect01' }, { keepId: true }), 'conflict');
        await denied(() => createDocumentStore(client('reader') as never, async () => {}).effects.create(parent, { _id: id }, { keepId: true }), 'permission_denied');
        assert.equal(calls.length, 0, 'invalid/colliding/unauthorized creates never dispatch');
        acknowledge = false;
        await denied(() => docs.effects.create(parent, { _id: id }, { keepId: true }), 'conflict');
        assert.equal(calls.length, 1, 'uncertain acknowledgement is not automatically retried');
        conflict = true;
        await denied(() => docs.effects.create(parent, { _id: id }, { keepId: true }), 'conflict');
        assert.equal(calls.length, 1);
        const mock = createMockModuleRuntime().documents;
        await mock.effects.create(parent, { _id: id }, { keepId: true });
        await denied(() => mock.effects.create(parent, { _id: id }, { keepId: true }), 'conflict');
        await mock.effects.create({ ...parent, id: 'another' }, { _id: id }, { keepId: true });
        assert.notEqual((await mock.effects.create(parent, { _id: id }))._id, id);
    } finally { actorStore.clear('effect-id-test'); userStore.clear('effect-id-test'); }
    console.log('  - Effect ID creation: explicit option, collision, ownership, acknowledgement and mock scope passed');
}
