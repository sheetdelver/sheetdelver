import { strict as assert } from 'node:assert';
import { FoundryUserConnectionService } from '@server/services/foundry/FoundryUserConnectionService';
import { FoundryUserDiscoveryProbe } from '@server/services/foundry/FoundryUserDiscoveryProbe';
import { SetupManager } from '@server/core/world/SetupManager';
import { FoundryUserIdentityResolver } from '@server/services/foundry/FoundryUserIdentityResolver';
import { ClientSocket } from '@server/core/foundry/sockets/ClientSocket';
import { worldStateStore } from '@server/core/world/WorldStateStore';
import { worldLifecycleStore } from '@server/core/world/WorldLifecycleStore';
import { userStore } from '@server/core/documents/primary/users/UserStore';
import type { FoundrySessionStore, PersistedFoundrySessions } from '@server/security/foundrySessionStore';

export async function run(): Promise<void> {
    const originalLoadCache = SetupManager.loadCache;
    const originalLogin = ClientSocket.prototype.login;
    const originalLogout = ClientSocket.prototype.logout;
    const originalDiscover = FoundryUserDiscoveryProbe.prototype.discoverUsers;
    const originalDisconnect = ClientSocket.prototype.disconnect;
    const managers: FoundryUserConnectionService[] = [];
    let gate: Promise<void> = Promise.resolve();
    let loginStarted = () => {};
    let wrongIdentity = false;
    const invalidations: string[] = [];
    const setup = () => {
        let persisted: PersistedFoundrySessions = { old: { username: 'player', userId: 'user', worldId: 'test-world', cookie: 'session=old', lastSaved: Date.now() } };
        let failSave = false;
        let nextSave: (() => Promise<void>) | undefined;
        const store: FoundrySessionStore = {
            enabled: true, initialize: async () => {}, load: async () => structuredClone(persisted),
            save: async value => { const beforeSave = nextSave; nextSave = undefined; await beforeSave?.(); if (failSave) { failSave = false; throw new Error('fixture storage failure'); } persisted = structuredClone(value); },
            clear: async () => { persisted = {}; },
        };
        const manager = new FoundryUserConnectionService({ url: 'http://foundry.invalid' }, { sessionStore: store });
        managers.push(manager);
        const connections = (manager as any).connections as Map<string, unknown>;
        connections.set('old', { id: 'old', username: 'player', userId: 'user', worldId: 'test-world', client: { logout: async () => {}, disconnect: () => {} } });
        manager.onSessionInvalidated(event => invalidations.push(event.reason));
        return { manager, connections, records: () => persisted, failNextSave: () => { failSave = true; },
            holdNextSave: () => {
                let entered!: () => void, release!: () => void;
                const started = new Promise<void>(resolve => { entered = resolve; });
                const barrier = new Promise<void>(resolve => { release = resolve; });
                nextSave = async () => { entered(); await barrier; };
                return { started, release };
            },
        };
    };
    try {
        SetupManager.loadCache = async () => { throw new Error('Login must not read the imported-world cache'); };
        userStore.clear('login-security-test');
        worldStateStore.setCachedWorlds({ currentWorldId: 'old-world', worlds: { 'old-world': {
            worldId: 'old-world', worldTitle: 'Old', worldDescription: null, systemId: 'test', backgroundUrl: null,
            lastUpdated: '2000-01-01', users: [{ _id: 'obsolete-user-id', name: 'player', role: 1 }],
        } } });
        const resolver = new FoundryUserIdentityResolver({ getUsers: async () => [{ _id: 'fresh-probe-id', name: 'player' }] });
        assert.equal(await resolver.resolveUserId('player'), 'fresh-probe-id', 'native discovery supersedes imported IDs');
        await userStore.seed(async () => [{ _id: 'current-store-id', name: 'player', role: 1 }]);
        assert.equal(await resolver.resolveUserId('player'), 'current-store-id', 'accepted live UserStore owns ready-world IDs');
        userStore.clear('login-security-test');
        worldStateStore.seed({ world: { id: 'test-world' }, system: { id: 'test' }, users: [] } as any);
        worldLifecycleStore.setState('active', 'login-security-test');
        FoundryUserDiscoveryProbe.prototype.discoverUsers = async () => [{ _id: 'user', name: 'player' }];
        ClientSocket.prototype.login = async function (_username, password) {
            loginStarted();
            await gate;
            if (password !== 'correct') throw new Error('fixture invalid password');
            this.userId = wrongIdentity ? 'other-user' : 'user';
            (this as any).hydrateCookieHeader('session=new');
        };
        ClientSocket.prototype.logout = async () => {};
        ClientSocket.prototype.disconnect = () => {};

        const failed = setup();
        await assert.rejects(failed.manager.createSession('player', 'wrong'), /invalid password/);
        assert.ok(failed.connections.has('old'));
        assert.ok(failed.records().old);
        assert.deepEqual(invalidations, []);

        // Same-name attempts are serialized, and replacement occurs only after success.
        let release!: () => void;
        let started!: () => void;
        gate = new Promise(resolve => { release = resolve; });
        const startedSignal = new Promise<void>(resolve => { started = resolve; });
        loginStarted = started;
        const pending = failed.manager.createSession('player', 'correct');
        await startedSignal;
        assert.ok(failed.connections.has('old'));
        await assert.rejects(failed.manager.createSession(' player ', 'wrong'), /already in progress/);
        release();
        const result = await pending;
        assert.equal(result.userId, 'user');
        assert.equal(failed.connections.has('old'), false);
        assert.equal(failed.records().old, undefined);
        assert.ok(failed.records()[result.sessionId]);
        assert.deepEqual(invalidations, ['replaced']);
        gate = Promise.resolve();

        const storage = setup();
        storage.failNextSave();
        await assert.rejects(storage.manager.createSession('player', 'correct'), /storage failure/);
        assert.deepEqual([...storage.connections.keys()], ['old']);
        assert.deepEqual(Object.keys(storage.records()), ['old']);

        const identity = setup();
        wrongIdentity = true;
        await assert.rejects(identity.manager.createSession('player', 'correct'), /identity/);
        assert.deepEqual([...identity.connections.keys()], ['old']);
        wrongIdentity = false;

        const persisting = setup();
        const heldSave = persisting.holdNextSave();
        const saving = persisting.manager.createSession('player', 'correct');
        await heldSave.started;
        persisting.manager.suspendForMaintenance();
        heldSave.release();
        await assert.rejects(saving, /being persisted/);
        assert.deepEqual([...persisting.connections.keys()], [], 'maintenance closes live connections');
        assert.deepEqual(Object.keys(persisting.records()), ['old']);

        const transition = setup();
        gate = new Promise(resolve => { release = resolve; });
        const transitionStarted = new Promise<void>(resolve => { loginStarted = resolve; });
        const transitioning = transition.manager.createSession('player', 'correct');
        await transitionStarted;
        transition.manager.suspendForMaintenance();
        release();
        await assert.rejects(transitioning, /authority changed/);
        assert.deepEqual(Object.keys(transition.records()), ['old']);
    } finally {
        // These managers have no network sockets; teardown before restoring prototypes.
        for (const manager of managers) {
            for (const id of [...(manager as any).connections.keys()]) await manager.destroySession(id);
        }
        SetupManager.loadCache = originalLoadCache;
        ClientSocket.prototype.login = originalLogin;
        ClientSocket.prototype.logout = originalLogout;
        ClientSocket.prototype.disconnect = originalDisconnect;
        FoundryUserDiscoveryProbe.prototype.discoverUsers = originalDiscover;
        userStore.clear('login-security-test');
        worldStateStore.clear('login-security-test');
        worldLifecycleStore.reset('login-security-test');
    }
}
