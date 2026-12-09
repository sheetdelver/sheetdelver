// ---------------------------------------------------------------------------
// @sheet-delver/sdk/testing — mock host for contract tests (ADR-0027 decision 30).
//
// In-memory fakes of the server runtime and the client SDK context so a fixture
// module can be exercised against the PUBLIC SDK surface without a live platform:
// render a sheet, fetch/mutate through the runtime, roll, process a realtime change,
// resolve a declared compendium document, persist via DataStore, resolve an asset URL.
// ---------------------------------------------------------------------------

import { createElement } from 'react';
import { SdkError } from './errors';
import { requestedEffectId } from './effectCreation';
import type { ReactNode } from 'react';
import type {
    ModuleRequestRuntime,
    DocumentStore,
    RollResult,
} from './runtime';
import type { DrawResult } from './utils';
import { buildModuleAssetUrl } from './utils';
import { createChatCardMessage } from './chatCard';
import type { NotificationAPI, NotificationId, NotificationOptions, NotificationType } from './notifications';
import { SDKContext, SDKComponentsContext } from './react';
import type { SDKContextValue, SDKComponentsValue } from './react';
import type { ClientDocumentSource, DocumentSnapshot } from './client-documents';
import type { SdkEvents, SdkSignal, SdkSignalHandler, SdkSignalPayloads } from './events';
import { freezeWorldValue, type ModuleWorldSnapshot, type WorldClockSnapshot } from './world';
import type { FoundryPackageSnapshot, CompendiumArtworkResult } from './packages';

type Doc = Record<string, unknown>;
type DocSeed = Record<string, Record<string, Doc>>; // type -> id -> document

export interface MockRuntimeOptions {
    world?: ModuleWorldSnapshot;
    /** Stored native seconds; omitted means not observed, never assumed zero. */
    worldTime?: number;
    packages?: FoundryPackageSnapshot;
    artwork?: Record<string, CompendiumArtworkResult>;
    moduleId?: string;
    foundryUrl?: string;
    /** Seed documents: `{ Actor: { a1: {...} } }`. */
    documents?: DocSeed;
    /** Seed compendium rows by type: `{ Item: [{...}] }`. */
    compendium?: Record<string, Doc[]>;
    /** Seed DataStore values. */
    dataStore?: Record<string, unknown>;
    /** Deterministic roll total (default: sum of the formula's integer literals or 0). */
    roll?: (formula: string) => number;
}

function matchesQuery(doc: Doc, query?: Record<string, unknown>): boolean {
    if (!query) return true;
    return Object.entries(query).every(([k, v]) => doc[k] === v);
}

/** Build an in-memory `ModuleRequestRuntime` for server-side contract tests. */
export function createMockModuleRuntime(opts: MockRuntimeOptions = {}): ModuleRequestRuntime {
    const store: DocSeed = structuredClone(opts.documents ?? {});
    const compendium = opts.compendium ?? {};
    const data = new Map<string, unknown>(Object.entries(opts.dataStore ?? {}));
    const rollTotal = opts.roll ?? ((formula: string) =>
        (formula.match(/\d+/g) ?? []).reduce((sum, n) => sum + Number(n), 0));
    const world = freezeWorldValue(structuredClone(opts.world ?? { identity: { instanceId: 'mock', worldId: 'mock',
        systemId: opts.moduleId ?? 'mock', systemVersion: '1.0.0', foundryGeneration: 14, foundryBuild: '367', runtimeEpoch: 1,
        contextRevision: 1 }, settings: {} }));
    const clock: Readonly<WorldClockSnapshot> = Object.freeze(opts.worldTime === undefined
        ? { status: 'unavailable', reason: 'not-observed' }
        : Number.isSafeInteger(opts.worldTime) ? { status: 'ready', seconds: opts.worldTime, revision: 'mock-clock:1' }
            : { status: 'unavailable', reason: 'invalid-value' });

    const bucket = (type: string): Record<string, Doc> => (store[type] ??= {});
    let idCounter = 0;
    const nextId = () => `mock-${++idCounter}`;

    const documents: DocumentStore = {
        async get(type, id) { return bucket(type)[id] ?? null; },
        async list(type, query) {
            const rows = Object.values(bucket(type)).filter((d) => matchesQuery(d, query?.filter));
            return { rows, total: rows.length };
        },
        async fetchByUuid(uuid) {
            for (const type of Object.keys(store)) {
                for (const doc of Object.values(bucket(type))) {
                    if (doc.uuid === uuid || doc._id === uuid) return doc;
                }
            }
            return null;
        },
        async create(type, dataIn) {
            const id = String((dataIn as { _id?: string })._id ?? nextId());
            const doc = { ...dataIn, _id: id };
            bucket(type)[id] = doc;
            return doc;
        },
        async patch(type, id, updates) {
            const existing = bucket(type)[id] ?? { _id: id };
            const doc = { ...existing, ...updates, _id: id };
            bucket(type)[id] = doc;
            return doc;
        },
        async upsert(type, dataIn) {
            const id = String((dataIn as { _id?: string })._id ?? nextId());
            const doc = { ...(bucket(type)[id] ?? {}), ...dataIn, _id: id };
            bucket(type)[id] = doc;
            return doc;
        },
        async delete(type, id) { delete bucket(type)[id]; },
        async commit(type, ops) {
            const out: Doc[] = [];
            for (const op of ops) {
                const id = (op as { _id?: string })._id;
                const action = (op as { action?: string }).action ?? (id ? 'update' : 'create');
                if (action === 'delete' && id) { delete bucket(type)[id]; }
                else if (action === 'update' && id) { out.push(await documents.patch(type, id, op)); }
                else { out.push(await documents.create(type, op)); }
            }
            return out;
        },
        effects: {
            async create(parent, dataIn, options) {
                const id = requestedEffectId(dataIn, options);
                const type = `${parent.type}.${parent.id}.ActiveEffect`;
                const parts = `${parent.type}.${parent.id}`.split('.');
                let parentDoc = bucket(parts[0])[parts[1]];
                for (let index = 2; parentDoc && index < parts.length; index += 2) {
                    const collection = parts[index] === 'Item' ? parentDoc.items : undefined;
                    parentDoc = Array.isArray(collection) ? collection.find(row => row?._id === parts[index + 1]) : undefined;
                }
                const seeded = Array.isArray(parentDoc?.effects) && parentDoc.effects.some(row => row?._id === id);
                if (id && (bucket(type)[id] || seeded)) throw new SdkError('conflict', 'An effect with this ID already exists on the parent');
                return documents.create(type, { ...dataIn, _id: id ?? nextId() });
            },
            async update(parent, effectId, updates) { return documents.patch(`${parent.type}.${parent.id}.ActiveEffect`, effectId, updates); },
            async delete(parent, effectId) { return documents.delete(`${parent.type}.${parent.id}.ActiveEffect`, effectId); },
        },
        items: {
            async create(parent, dataIn) { return documents.create(`${parent.type}.Item`, dataIn); },
            async update(parent, itemId, updates) { return documents.patch(`${parent.type}.Item`, itemId, updates); },
            async delete(parent, itemId) { return documents.delete(`${parent.type}.Item`, itemId); },
        },
    };

    return {
        moduleId: opts.moduleId ?? 'mock',
        world: { snapshot: () => world, clock: { snapshot: () => clock, assertRevision: revision => {
            if (clock.status !== 'ready') throw new SdkError('not_ready', 'World time unavailable; refresh before this action');
            if (revision !== clock.revision) throw new SdkError('conflict', 'World time changed; refresh this action');
        } }, settings: { get: key => world.settings[key] ?? { status: 'unavailable', reason: 'undeclared' } },
            assertRevision: revision => { if (revision !== world.identity.contextRevision) throw new SdkError('conflict', 'World context changed; refresh this action'); } },
        foundryUrl: opts.foundryUrl ?? 'http://localhost:30000',
        packages: { snapshot: () => freezeWorldValue(structuredClone(opts.packages ?? { status: 'unavailable', reason: 'not-ready' })) },
        artwork: { resolve: async uuid => structuredClone(opts.artwork?.[uuid] ?? { status: 'none' }) },
        logger: { debug() {}, info() {}, warn() {}, error() {} },
        dataStore: {
            async get(key) { return (data.has(key) ? data.get(key) : null) as never; },
            async set(key, value) { data.set(key, value); },
            async delete(key) { data.delete(key); },
            async has(key) { return data.has(key); },
            async keys(prefix) {
                const all = [...data.keys()];
                return prefix ? all.filter((k) => k.startsWith(prefix)) : all;
            },
        },
        compendium: {
            async findOne(type, query) { return (compendium[type] ?? []).find((d) => matchesQuery(d, query)) ?? null; },
            async findAll(type, query) { return (compendium[type] ?? []).filter((d) => matchesQuery(d, query)); },
            async getById(type, id) {
                return (compendium[type] ?? []).find((d) => d._id === id || d.id === id || d.uuid === id) ?? null;
            },
        },
        documents,
        rolls: {
            async roll(formula): Promise<RollResult> { return { formula, total: rollTotal(formula) }; },
        },
        tables: {
            async draw(uuid): Promise<DrawResult> { return { roll: 0, formula: '', results: [], items: [], table: { uuid } }; },
        },
        chat: {
            async send(message) { return documents.create('ChatMessage', message); },
            async card(card) { return documents.create('ChatMessage', createChatCardMessage(card)); },
            async useItem(actorId, itemId) { return { actorId, itemId, used: true }; },
        },
    };
}

// ---------------------------------------------------------------------------
// Client mock host (for rendering a fixture sheet)
// ---------------------------------------------------------------------------

const EMPTY_SNAPSHOT: DocumentSnapshot = Object.freeze({ data: null, loading: false, notFound: false, error: null });

/** In-memory `ClientDocumentSource` seeded with documents (`type -> id -> doc`). */
export function createMockDocumentSource(seed: DocSeed = {}): ClientDocumentSource {
    const snapshots = new Map<string, DocumentSnapshot>();
    const key = (type: string, id: string) => `${type}:${id}`;
    for (const [type, byId] of Object.entries(seed)) {
        for (const [id, doc] of Object.entries(byId)) {
            snapshots.set(key(type, id), { data: doc, loading: false, notFound: false, error: null });
        }
    }
    return {
        getSnapshot(type, id) { return (snapshots.get(key(type, id)) ?? EMPTY_SNAPSHOT) as never; },
        subscribe() { return () => {}; },
        async refresh() {},
        invalidate() {},
        mutate() {
            const noop = async () => ({});
            return { create: noop, patch: noop, delete: async () => {}, embedded: { create: noop, update: noop, delete: async () => {} } };
        },
    };
}

/** A controllable `SdkEvents` bus for testing realtime handlers. */
export function createMockSdkEvents(): SdkEvents & { emit<S extends SdkSignal>(signal: S, payload: SdkSignalPayloads[S]): void } {
    const listeners = new Map<SdkSignal, Set<(p: unknown) => void>>();
    return {
        on<S extends SdkSignal>(signal: S, handler: SdkSignalHandler<S>) {
            let set = listeners.get(signal);
            if (!set) { set = new Set(); listeners.set(signal, set); }
            const erased = handler as (p: unknown) => void;
            set.add(erased);
            return () => { set!.delete(erased); };
        },
        emit<S extends SdkSignal>(signal: S, payload: SdkSignalPayloads[S]) {
            listeners.get(signal)?.forEach((h) => h(payload));
        },
    };
}

export interface MockNotification extends NotificationOptions {
    id: NotificationId;
    content: string;
    type: NotificationType;
}

/** Records lifecycle calls only: no rendering, sanitization, queue policy or timers. */
export function createMockNotifications(): NotificationAPI & {
    getNotifications(): MockNotification[];
    clear(): void;
} {
    let nextId = 0;
    const notices = new Map<NotificationId, MockNotification>();
    return {
        addNotification(content, type = 'info', options = {}) {
            const id = ++nextId;
            notices.set(id, { ...options, id, content, type });
            return id;
        },
        updateNotification(id, patch) {
            const previous = notices.get(id);
            if (!previous) return false;
            notices.set(id, {
                ...previous, ...patch,
                content: patch.content ?? previous.content,
                type: patch.type ?? previous.type,
                id,
            });
            return true;
        },
        removeNotification(id) { notices.delete(id); },
        getNotifications() { return Array.from(notices.values(), notice => ({ ...notice })); },
        clear() { notices.clear(); },
    };
}

export interface MockSdkContextOptions {
    moduleId?: string;
    worldId?: string;
    foundryUrl?: string;
    documents?: DocSeed;
    overrides?: Partial<SDKContextValue>;
}

/** Build a mock `SDKContextValue` for rendering module UI. */
export function createMockSdkContext(opts: MockSdkContextOptions = {}): SDKContextValue {
    const moduleId = opts.moduleId ?? 'mock';
    const notifications = createMockNotifications();
    return {
        token: 'mock-token',
        currentUser: { id: 'u1', name: 'Tester', isGM: false, role: 1 },
        system: { id: moduleId, title: 'Mock System', version: '1.0.0' },
        isConnected: true,
        moduleId,
        worldId: opts.worldId ?? 'world-1',
        documents: createMockDocumentSource(opts.documents),
        baseUrl: 'http://localhost',
        foundryUrl: opts.foundryUrl ?? 'http://localhost:30000',
        resolveImageUrl: (p) => p,
        assetUrl: (p) => buildModuleAssetUrl(moduleId, p),
        navigate: () => {},
        replace: () => {},
        addNotification: notifications.addNotification,
        updateNotification: notifications.updateNotification,
        removeNotification: notifications.removeNotification,
        isDiceTrayOpen: false,
        toggleDiceTray: () => {},
        isChatOpen: false,
        setChatOpen: () => {},
        registerBottomNavigation: () => () => {},
        fetchWithAuth: async () => new Response('{}', { status: 200 }),
        events: createMockSdkEvents(),
        logger: { debug() {}, info() {}, warn() {}, error() {} },
        ...opts.overrides,
    };
}

/** Presentation stubs, not interaction simulators. Override components to test actions. */
export function createMockSdkComponents(): SDKComponentsValue {
    return {
        ConfiguredRollDialog: ({ isOpen }) => isOpen ? createElement('div', { 'data-mock': 'ConfiguredRollDialog' }) : null,
        Dialog: ({ isOpen, title, children, footer }) => isOpen ? createElement('div', { 'data-mock': 'Dialog', 'aria-label': title }, children, footer) : null,
        LoadingModal: ({ visible = true }) => visible ? createElement('div', { 'data-mock': 'LoadingModal' }) : null,
        RollDialog: ({ isOpen }) => isOpen ? createElement('div', { 'data-mock': 'RollDialog' }) : null,
        ConfirmationModal: ({ isOpen }) => isOpen ? createElement('div', { 'data-mock': 'ConfirmationModal' }) : null,
        RichTextEditor: () => null,
        SharedContentModal: () => null,
        PageHeader: ({ heading, context, onBack }) => createElement('div', { 'data-mock': 'PageHeader' },
            createElement('nav', { 'aria-label': 'Page navigation' },
                createElement('button', { type: 'button', onClick: onBack }, 'Back to Dashboard'), context),
            heading ? createElement('header', null, createElement('h1', null, heading.title), heading.subtitle ? createElement('p', null, heading.subtitle) : null, heading.actions) : null),
    };
}

/** Wrap a fixture component tree in the mock SDK context + components. */
export function MockSDKProvider(props: {
    children?: ReactNode;
    context?: SDKContextValue;
    components?: SDKComponentsValue;
}): ReactNode {
    const context = props.context ?? createMockSdkContext();
    const components = props.components ?? createMockSdkComponents();
    return createElement(
        SDKContext.Provider,
        { value: context },
        createElement(SDKComponentsContext.Provider, { value: components }, props.children ?? null),
    );
}
