import { strict as assert } from 'node:assert';
// Shared entry (@sheet-delver/sdk)
import {
    BaseSystemAdapter,
    type SystemAdapter,
    type ActorSheetData,
    type ModuleLogger,
    type UIModuleManifest,
    type ModuleSettingsTab,
    type ModuleSettingsTabProps,
    type FoundryActor,
    type FoundryItem,
    type PreparedActorData,
    capabilities,
    parseRollResult,
    SDK_VERSION,
    API_CONTRACT_VERSIONS,
} from '../../../shared/sdk/index';
// Server entry (@sheet-delver/sdk/server)
import {
    type ModuleServerRequest,
    type ModuleRequestRuntime,
    type ModuleServerParams,
    type ModuleServerExport,
    type ModuleRuntime,
    type DataStore,
    type CompendiumPackReader,
    json,
    error,
} from '../../../shared/sdk/entry-server';
// Client entry (@sheet-delver/sdk/react)
import {
    type LoadingModalProps,
    type RollDialogProps,
    type ConfirmationModalProps,
    type UseFoundry,
    type UseUI,
    type UseNotifications,
    type ActorSheetProps,
    type ActorPageProps,
    useDocument,
    useDocumentMutation,
    useActorSheet,
    useModuleSettings,
    createActorPage,
    useBottomNavigation,
} from '../../../shared/sdk/entry-react';

// ---------------------------------------------------------------------------
// BaseSystemAdapter defaults
// ---------------------------------------------------------------------------

class MockAdapter extends BaseSystemAdapter {
    systemId = 'mock';

    override normalizeActorData(actor: FoundryActor): ActorSheetData {
        const data = super.normalizeActorData(actor);
        return { ...data, derived: { test: 'value' } };
    }
}

async function runAdapterTests() {
    const adapter = new MockAdapter();

    // identity
    assert.equal(adapter.systemId, 'mock');

    // normalizeActorData override
    const rawActor = { _id: '123', name: 'Test Actor', type: 'character', system: {}, img: null, items: [] } as FoundryActor;
    const normalized = adapter.normalizeActorData(rawActor);
    assert.equal(normalized.id, '123');
    assert.equal(normalized.name, 'Test Actor');
    assert.deepEqual(normalized.derived, { test: 'value' });

    const prepared = adapter.prepareActorData(rawActor, {
        worldEpoch: 1,
        sourceRevision: 1,
        systemId: 'mock',
    });
    assert.equal(prepared.id, '123');
    assert.deepEqual(prepared.derived, { test: 'value' });

    // match — always false from BaseSystemAdapter
    assert.equal(adapter.match({ type: 'anything' } as any), false);

    // getInitiativeFormula default
    assert.equal(adapter.getInitiativeFormula!(prepared), '1d20');

    // validateUpdate default
    assert.equal(adapter.validateUpdate!('system.hp', 10), true);

    // getRollData default
    assert.equal(adapter.getRollData!(prepared, 'stat', 'str'), null);

    // getCompendiumPackConfig default
    const packs = adapter.getCompendiumPackConfig!();
    assert.ok(Array.isArray(packs.packs));
    assert.equal(packs.packs.length, 0);

    // getActorCardData default
    const card = adapter.getActorCardData!(prepared);
    assert.equal(card.name, 'Test Actor');

    // computeActorData default
    const computed = adapter.computeActorData!(normalized);
    assert.ok(typeof computed === 'object');

    // initialize noop (no runtime, no throw)
    const mockRuntime: ModuleRuntime = {
        moduleId: 'mock',
        foundryUrl: 'http://localhost:30000',
        logger: {
            debug: () => {},
            info: () => {},
            warn: () => {},
            error: () => {},
        },
        dataStore: {
            get: async () => null,
            set: async () => {},
            delete: async () => {},
            has: async () => false,
            keys: async () => [],
        },
        compendium: {
            findOne: async () => null,
            findAll: async () => [],
            getById: async () => null,
        },
        documents: {
            get: async () => null,
            list: async () => ({ rows: [], total: 0 }),
            fetchByUuid: async () => null,
        },
    };
    await adapter.initialize!(mockRuntime);
    assert.equal((adapter as any)._runtime, mockRuntime);

    console.log('  - BaseSystemAdapter: all checks passed');
}

// ---------------------------------------------------------------------------
// SystemAdapter interface satisfaction
// ---------------------------------------------------------------------------

async function runInterfaceTests() {
    const adapter = new MockAdapter();
    const typed: SystemAdapter = adapter;
    assert.ok(typed.normalizeActorData);
    assert.ok(typed.match);
    console.log('  - SystemAdapter interface: satisfied');
}

// ---------------------------------------------------------------------------
// ModuleServerRequest shape
// ---------------------------------------------------------------------------

async function runServerRequestTests() {
    // Verify the request shape a handler receives. `req.runtime` is the only document
    // surface (ADR-0027 decision 8); `getAccessContext` is the access surface.
    const mockRuntime: ModuleRequestRuntime = {
        moduleId: 'mock',
        foundryUrl: 'http://localhost:30000',
        logger: { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} },
        dataStore: {
            get: async () => null,
            set: async () => {},
            delete: async () => {},
            has: async () => false,
            keys: async () => [],
        },
        compendium: {
            findOne: async () => null,
            findAll: async () => [],
            getById: async () => null,
        },
        documents: {
            get: async () => null,
            list: async () => ({ rows: [], total: 0 }),
            fetchByUuid: async () => null,
            create: async () => ({}),
            patch: async () => ({}),
            upsert: async () => ({}),
            delete: async () => {},
            commit: async () => [],
            effects: {
                create: async () => ({}),
                update: async () => ({}),
                delete: async () => {},
            },
            items: {
                create: async () => ({}),
                update: async () => ({}),
                delete: async () => {},
            },
        },
        rolls: {
            roll: async () => ({ formula: '1d20', total: 1 }),
        },
        tables: {
            draw: async () => ({ roll: 1, formula: '1d20', results: [], items: [], table: {} }),
        },
        chat: {
            send: async () => ({}),
            card: async () => ({}),
            useItem: async () => ({}),
        },
    };
    const mockRequest: ModuleServerRequest = {
        json: async <T>() => ({} as T),
        method: 'POST',
        url: '/api/modules/mock/test',
        headers: { 'content-type': 'application/json' },
        userSession: { userId: 'u1', username: 'Tester', isGM: false, role: 1 },
        getAccessContext: () => ({ userId: 'u1', role: 1, isGM: false, moduleId: 'mock' }),
        runtime: mockRuntime,
    };

    assert.equal(mockRequest.method, 'POST');
    assert.equal(mockRequest.getAccessContext().userId, 'u1');
    assert.equal(mockRequest.getAccessContext().moduleId, 'mock');
    assert.equal(mockRequest.userSession?.isGM, false);

    const params: ModuleServerParams = {
        params: Promise.resolve({ systemId: 'mock', route: ['test'] }),
    };
    const resolved = await params.params;
    assert.equal(resolved.systemId, 'mock');
    assert.deepEqual(resolved.route, ['test']);

    // Response helpers (ADR-0027 decision 24)
    const ok = json({ ok: true }, { status: 201 });
    assert.equal(ok.status, 201);
    assert.deepEqual(await ok.json(), { ok: true });
    const err = error('out_of_scope', 'nope');
    assert.equal(err.status, 403);
    assert.equal((await err.json() as { code: string }).code, 'out_of_scope');

    console.log('  - ModuleServerRequest/Params + json/error: shape verified');
}

// ---------------------------------------------------------------------------
// ModuleServerExport shape
// ---------------------------------------------------------------------------

async function runServerExportTests() {
    const export_: ModuleServerExport = {
        apiRoutes: {
            'actor/[id]': async (req, _params) => {
                const body = await req.json();
                return { status: 200, json: async () => body };
            },
        },
    };
    assert.ok(export_.apiRoutes?.['actor/[id]']);
    console.log('  - ModuleServerExport: shape verified');
}

// ---------------------------------------------------------------------------
// ModuleRuntime shape
// ---------------------------------------------------------------------------

async function runContextTests() {
    const dataStore: DataStore = {
        get: async <T>(_key: string) => null as T | null,
        set: async (_key: string, _value: unknown) => {},
        delete: async (_key: string) => {},
        has: async (_key: string) => false,
        keys: async (_prefix?: string) => [],
    };

    const compendium: CompendiumPackReader = {
        findOne: async (_type, _query) => null,
        findAll: async (_type, _query) => [],
        getById: async (_type, _id) => null,
    };

    const logger: ModuleLogger = {
        debug: () => {},
        info: () => {},
        warn: () => {},
        error: () => {},
    };

    const runtime: ModuleRuntime = {
        moduleId: 'test-module',
        foundryUrl: 'http://localhost:30000',
        logger,
        dataStore,
        compendium,
        documents: {
            get: async () => null,
            list: async () => ({ rows: [], total: 0 }),
            fetchByUuid: async () => null,
        },
    };

    assert.equal(runtime.moduleId, 'test-module');
    assert.ok(typeof runtime.logger.info === 'function');
    assert.ok(runtime.dataStore.get);
    assert.ok(runtime.dataStore.keys);
    assert.ok(runtime.compendium.findOne);

    console.log('  - ModuleRuntime: shape verified');
}

// ---------------------------------------------------------------------------
// UIModuleManifest shape
// ---------------------------------------------------------------------------

async function runManifestTests() {
    const settingsTab: ModuleSettingsTab = { id: 'sheet', label: 'Sheet', load: async () => ({ default: (_props: ModuleSettingsTabProps) => null }) };
    const manifest: UIModuleManifest = {
        info: {
            id: 'mock',
            title: 'Mock System',
            manifest: {
                ui: 'module/ui',
                logic: 'module/logic',
            },
        },
        sheet: () => Promise.resolve({ default: {} }),
        rollModal: () => Promise.resolve({ default: () => null }),
        actorPage: () => Promise.resolve({ default: {} }),
        tools: {
            'generator': () => Promise.resolve({ default: {} }),
        },
        dashboardActions: [
            { id: 'generator', label: 'Generate Character', kind: 'tool', toolId: 'generator' },
            { id: 'importer', label: 'Import Character', kind: 'dialog',
                dialog: () => Promise.resolve({ default: () => null }) },
        ],
        settingsTabs: [settingsTab],
    };

    assert.equal(manifest.info.id, 'mock');
    const sheet = await manifest.sheet();
    assert.ok(sheet.default !== undefined);
    console.log('  - UIModuleManifest: shape verified');
}

// ---------------------------------------------------------------------------
// UI prop interfaces — compile-time only (no runtime assertions needed)
// ---------------------------------------------------------------------------

function runUIPropTests() {
    // These just need to compile — verifies the types are exported correctly
    const _loadingProps: LoadingModalProps = { message: 'Loading...' };
    const _rollProps: RollDialogProps = { isOpen: true, title: 'Roll', type: 'ability',
        onConfirm: () => {}, onClose: () => {} };
    const _confirmProps: ConfirmationModalProps = {
        title: 'Confirm',
        message: 'Are you sure?',
        onConfirm: () => {},
        onCancel: () => {},
    };
    const _sharedProps = { type: null, onClose: () => {} };

    const _useFoundry: UseFoundry = { token: null, currentUser: null, system: null, isConnected: false, baseUrl: '' };
    const _useUI: UseUI = { isDiceTrayOpen: false, toggleDiceTray: () => {}, isChatOpen: false, setChatOpen: () => {} };
    const _useNotifications: UseNotifications = {
        addNotification: () => 1, updateNotification: () => false, removeNotification: () => {},
    };

    console.log('  - UI prop interfaces: compiled successfully');
}

// ---------------------------------------------------------------------------
// Client SDK — data hooks + actor sheet (decisions 16/17/25)
// ---------------------------------------------------------------------------

function runClientSdkTests() {
    // Sheet/page prop shapes compile and compose.
    const _sheetProps: ActorSheetProps = {
        actor: {} as PreparedActorData,
        isOwner: true,
        onRoll: async () => {},
        onUpdate: async () => {},
    };
    const _pageProps: ActorPageProps = { actorId: 'a1' };
    void _sheetProps; void _pageProps;

    // Hooks are exported as functions (cannot be invoked outside a React render).
    assert.equal(typeof useDocument, 'function');
    assert.equal(typeof useDocumentMutation, 'function');
    assert.equal(typeof useActorSheet, 'function');
    assert.equal(typeof useModuleSettings, 'function');
    assert.equal(typeof useBottomNavigation, 'function');

    // createActorPage produces a component without rendering it.
    const Page = createActorPage(() => null);
    assert.equal(typeof Page, 'function');

    // parseRollResult normalizes raw roll shapes (decision 15).
    const parsed = parseRollResult({ total: 7, formula: '1d6+1' });
    assert.equal(parsed.formula, '1d6+1');
    assert.equal(parsed.total, 7);
    const fromRollTotal = parseRollResult({ rollTotal: 5 }, '1d4');
    assert.equal(fromRollTotal.total, 5);
    assert.equal(fromRollTotal.formula, '1d4');
    const withDice = parseRollResult({ formula: '2d6', total: 7, terms: [{ results: [{ result: 3 }, { result: 4 }] }] });
    assert.deepEqual(withDice.dice, [3, 4]);
    const fromChatMessage = parseRollResult({
        content: '9',
        rolls: [JSON.stringify({ formula: '2d6', total: 9, terms: [{ results: [{ result: 4 }, { result: 5 }] }] })],
    });
    assert.equal(fromChatMessage.formula, '2d6');
    assert.equal(fromChatMessage.total, 9);
    assert.deepEqual(fromChatMessage.dice, [4, 5]);

    console.log('  - Client SDK (hooks + actor sheet + parseRollResult): surface verified');
}

// ---------------------------------------------------------------------------
// Version constants
// ---------------------------------------------------------------------------

function runVersionTests() {
    // ADR-0064 C64-C adds relation inputs; these assertions track the canonical
    // contract authority, not application or module release metadata.
    assert.equal(SDK_VERSION, '3.12.0');
    assert.equal(API_CONTRACT_VERSIONS['module-api'], '1.9.0');
    assert.equal(API_CONTRACT_VERSIONS['ui-extension-api'], '3.10.0');
    assert.equal(API_CONTRACT_VERSIONS['roll-engine-api'], '1.0.0');

    // Capability detection (decision 23)
    assert.equal(capabilities.supports('combat'), true);
    assert.equal(capabilities.supports('documents'), true);
    assert.equal(capabilities.supports('navigation'), true);
    assert.equal(capabilities.supports('dashboard-actions'), true);
    assert.equal(capabilities.supports('events'), true);
    assert.equal(capabilities.supports('nonexistent-capability'), false);
    assert.ok(capabilities.list().includes('rolls'));

    console.log(`  - SDK version: ${SDK_VERSION}`);
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

export async function run() {
    console.log('SDK Integrity:');
    await runAdapterTests();
    await runInterfaceTests();
    await runServerRequestTests();
    await runServerExportTests();
    await runContextTests();
    await runManifestTests();
    runUIPropTests();
    runClientSdkTests();
    runVersionTests();
}

if (import.meta.url === `file://${process.argv[1]}`) {
    run().then(() => {
        console.log('sdk-integrity.test.ts passed');
    }).catch(err => {
        console.error(err);
        process.exit(1);
    });
}
