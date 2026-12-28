import { moduleWorldContext } from './ModuleWorldContextService';
import { EventEmitter } from 'node:events';
import { CoreSocket } from '@server/core/foundry/sockets/CoreSocket';
import { FoundryConfig } from '@server/core/foundry/types';
import type { SystemAdapter } from '@modules/registry/types';
import { logger } from '@shared/utils/logger';
import { worldBootstrapper } from './WorldBootstrapper';
import { foundryEventIngress } from './FoundryEventIngress';
import { WorldTransportController } from './WorldTransportController';
import { worldStateStore } from '@server/core/world/WorldStateStore';
import { worldLifecycleStore } from '@server/core/world/WorldLifecycleStore';
import { serviceAccountAuthority } from '@server/core/world/ServiceAccountAuthority';
import { worldWorkGate, dispatchCoreMutation } from '@server/core/world/WorldWorkGate';
import { SetupManager } from '@server/core/world/SetupManager';
import { actorStore } from '@server/core/documents/primary/actors/ActorStore';
import { preparedActorStore, type PreparedActorChangedEvent } from '@server/core/documents/prepared/actors/PreparedActorStore';
import { chatMessageStore } from '@server/core/documents/primary/chat-messages/ChatMessageStore';
import { combatStore } from '@server/core/documents/primary/combats/CombatStore';
import { folderStore } from '@server/core/documents/primary/folders/FolderStore';
import { cardsStore } from '@server/core/documents/primary/cards/CardsStore';
import { itemStore } from '@server/core/documents/primary/items/ItemStore';
import { journalStore } from '@server/core/documents/primary/journals/JournalStore';
import { macroStore } from '@server/core/documents/primary/macros/MacroStore';
import { playlistStore } from '@server/core/documents/primary/playlists/PlaylistStore';
import { rollTableStore } from '@server/core/documents/primary/roll-tables/RollTableStore';
import { sceneStore } from '@server/core/documents/primary/scenes/SceneStore';
import { settingStore } from '@server/core/documents/primary/settings/SettingStore';
import { userStore } from '@server/core/documents/primary/users/UserStore';
import type { DocumentChangedEvent, DocumentListInvalidatedEvent } from '@server/core/documents/primary/base/PrimaryDocumentStore';

export interface SystemServiceDeps {
    createSystemClient: (config: FoundryConfig) => CoreSocket;
    attachFoundryEventIngress: (
        transport: CoreSocket,
        options: { onStatusUpdate: () => void },
    ) => () => void;
    createWorldTransportController: (deps: { transport: CoreSocket }) => WorldTransportController;
    loadSetupCache: typeof SetupManager.loadCache;
}

const defaultSystemServiceDeps: SystemServiceDeps = {
    createSystemClient: (config) => {
        const transport = new CoreSocket(config);
        transport.setOperationGuard(send => {
            if (!transport.isConnected || transport.userId !== serviceAccountAuthority.getUserId()
                || !serviceAccountAuthority.checkCurrent(userStore.get(transport.userId ?? ''))) throw new Error('Service authority unavailable');
            return dispatchCoreMutation(send);
        });
        return transport;
    },
    attachFoundryEventIngress: (transport, options) => foundryEventIngress.attach(transport, options),
    createWorldTransportController: (deps) => new WorldTransportController(deps),
    loadSetupCache: () => SetupManager.loadCache(),
};

/**
 * SystemService: The authoritative provider for the Backend "World Context".
 * Owns the SystemSocket (service account) and handles all world-wide logic.
 */
export class SystemService extends EventEmitter {
    private static instance: SystemService;
    private config: FoundryConfig | null = null;
    private systemClient: CoreSocket | null = null;
    private worldTransportController: WorldTransportController | null = null;
    private detachFoundryEventIngress: (() => void) | null = null;

    private constructor(private readonly deps: SystemServiceDeps = defaultSystemServiceDeps) {
        super();
        // PreparedActorStore is the actor-change source; SystemService bridges it onto
        // the realtime wire event. Phase 7 closure renamed the legacy `actorUpdate`
        // wire event to `actorChanged` so every primary doc type uses uniform
        // `<type>Changed` / `<type>ListInvalidated` names.
        preparedActorStore.on('preparedActorChanged', (event: PreparedActorChangedEvent) => {
            this.systemClient?.emit('actorChanged', {
                actorId: event.actorId, action: event.action, audience: event.audience,
            });
        });
        actorStore.on('documentListInvalidated', (event: DocumentListInvalidatedEvent) => {
            this.systemClient?.emit('actorListInvalidated', {
                reason: event.reason,
                actorId: event.documentId,
                audience: event.audience,
            });
        });

        // ChatMessageStore is the chat-event source going forward. Per ADR-0012,
        // ChatMessage uses the new event names.
        chatMessageStore.on('documentChanged', (event: DocumentChangedEvent) => {
            this.systemClient?.emit('chatMessageChanged', {
                messageId: event.id, action: event.action, audience: event.audience,
            });
        });
        chatMessageStore.on('documentListInvalidated', (event: DocumentListInvalidatedEvent) => {
            this.systemClient?.emit('chatMessageListInvalidated', {
                reason: event.reason,
                messageId: event.documentId,
                audience: event.audience,
            });
        });

        // FolderStore is the Folder document-event source. Folder events are
        // document-type generic; contained Actor/Item/Journal documents emit
        // through their own Stores.
        folderStore.on('documentChanged', (event: DocumentChangedEvent) => {
            this.systemClient?.emit('folderChanged', {
                folderId: event.id, action: event.action, audience: event.audience,
            });
        });
        folderStore.on('documentListInvalidated', (event: DocumentListInvalidatedEvent) => {
            this.systemClient?.emit('folderListInvalidated', {
                reason: event.reason,
                folderId: event.documentId,
                audience: event.audience,
            });
        });

        // UserStore is the User-document-event source. Per ADR-0011 Phase 2,
        // user-document changes get their own event surface; they also request
        // a systemStatus refresh because the dashboard and login dropdown derive
        // their roster view from the full status payload.
        userStore.on('documentChanged', (event: DocumentChangedEvent) => {
            if (event.id === serviceAccountAuthority.getUserId()
                && !serviceAccountAuthority.checkCurrent(userStore.get(event.id))) {
                this.blockServiceAccount();
            }
            this.systemClient?.emit('userChanged', {
                userId: event.id, action: event.action, audience: event.audience,
            });
            this.emit('system:status-update');
        });
        userStore.on('documentListInvalidated', (event: DocumentListInvalidatedEvent) => {
            this.systemClient?.emit('userListInvalidated', {
                reason: event.reason,
                userId: event.documentId,
                audience: event.audience,
            });
            this.emit('system:status-update');
        });

        // JournalStore is the JournalEntry document-event source. Embedded
        // JournalEntryPage mutations are reported as `update` events on the
        // parent entry — gateway consumers refetch the entry detail to pick
        // up the new page state.
        journalStore.on('documentChanged', (event: DocumentChangedEvent) => {
            this.systemClient?.emit('journalChanged', {
                journalId: event.id, action: event.action, audience: event.audience,
            });
        });
        journalStore.on('documentListInvalidated', (event: DocumentListInvalidatedEvent) => {
            this.systemClient?.emit('journalListInvalidated', {
                reason: event.reason,
                journalId: event.documentId,
                audience: event.audience,
            });
        });

        // CombatStore is the Combat document-event source (Phase 5). Embedded
        // Combatant mutations are reported as `update` events on the parent
        // combat — gateway consumers refetch combat detail to pick up the new
        // combatant state. Combat visibility crossings driven by actor ownership
        // changes propagate via CombatStore.bindActorVisibilityBridge; embedded
        // combatant actor-id / hidden changes can also invalidate combat lists.
        combatStore.on('documentChanged', (event: DocumentChangedEvent) => {
            this.systemClient?.emit('combatChanged', {
                combatId: event.id, action: event.action, audience: event.audience,
            });
        });
        combatStore.on('documentListInvalidated', (event: DocumentListInvalidatedEvent) => {
            this.systemClient?.emit('combatListInvalidated', {
                reason: event.reason,
                combatId: event.documentId,
                audience: event.audience,
            });
        });

        // ItemStore is the world Item document-event source (Phase 6). Embedded
        // ActiveEffect mutations on world Items are reported as `update` events
        // on the parent item. No browser context subscribes today — the bridge
        // exists for future module-SDK consumers and to keep the wire-event
        // surface uniform across Stores.
        itemStore.on('documentChanged', (event: DocumentChangedEvent) => {
            this.systemClient?.emit('itemChanged', {
                itemId: event.id, action: event.action, audience: event.audience,
            });
        });
        itemStore.on('documentListInvalidated', (event: DocumentListInvalidatedEvent) => {
            this.systemClient?.emit('itemListInvalidated', {
                reason: event.reason,
                itemId: event.documentId,
                audience: event.audience,
            });
        });

        // RollTableStore is the RollTable document-event source (Phase 7).
        // Embedded TableResult mutations (e.g. `drawn` flips) are reported
        // as `update` events on the parent table. No in-tree consumer today.
        rollTableStore.on('documentChanged', (event: DocumentChangedEvent) => {
            this.systemClient?.emit('rollTableChanged', {
                rollTableId: event.id, action: event.action, audience: event.audience,
            });
        });
        rollTableStore.on('documentListInvalidated', (event: DocumentListInvalidatedEvent) => {
            this.systemClient?.emit('rollTableListInvalidated', {
                reason: event.reason,
                rollTableId: event.documentId,
                audience: event.audience,
            });
        });

        // MacroStore is the Macro document-event source (Phase 7). No embedded
        // children. No in-tree consumer today.
        macroStore.on('documentChanged', (event: DocumentChangedEvent) => {
            this.systemClient?.emit('macroChanged', {
                macroId: event.id, action: event.action, audience: event.audience,
            });
        });
        macroStore.on('documentListInvalidated', (event: DocumentListInvalidatedEvent) => {
            this.systemClient?.emit('macroListInvalidated', {
                reason: event.reason,
                macroId: event.documentId,
                audience: event.audience,
            });
        });

        // PlaylistStore is the Playlist document-event source (Phase 7).
        // Embedded PlaylistSound mutations (`playing`, `pausedTime`, `repeat`)
        // are reported as `update` events on the parent playlist. No in-tree
        // consumer today.
        playlistStore.on('documentChanged', (event: DocumentChangedEvent) => {
            this.systemClient?.emit('playlistChanged', {
                playlistId: event.id, action: event.action, audience: event.audience,
            });
        });
        playlistStore.on('documentListInvalidated', (event: DocumentListInvalidatedEvent) => {
            this.systemClient?.emit('playlistListInvalidated', {
                reason: event.reason,
                playlistId: event.documentId,
                audience: event.audience,
            });
        });

        // CardsStore is the Cards document-event source (Phase 7). Embedded
        // Card mutations are reported as `update` events on the parent Cards
        // doc. Cross-Cards-doc transfers (Cards#pass) arrive as paired events
        // on both parents — each leg fires its own `cardsChanged`. No in-tree
        // consumer today.
        cardsStore.on('documentChanged', (event: DocumentChangedEvent) => {
            this.systemClient?.emit('cardsChanged', {
                cardsId: event.id, action: event.action, audience: event.audience,
            });
        });
        cardsStore.on('documentListInvalidated', (event: DocumentListInvalidatedEvent) => {
            this.systemClient?.emit('cardsListInvalidated', {
                reason: event.reason,
                cardsId: event.documentId,
                audience: event.audience,
            });
        });

        // SceneStore owns direct Scene updates and every Token/ActorDelta
        // mutation rooted under a Scene. Realtime events carry ids only; raw
        // canvas state remains unavailable outside Core.
        sceneStore.on('documentChanged', (event: DocumentChangedEvent) => {
            this.systemClient?.emit('sceneChanged', {
                sceneId: event.id, action: event.action, audience: event.audience,
            });
        });
        sceneStore.on('documentListInvalidated', (event: DocumentListInvalidatedEvent) => {
            this.systemClient?.emit('sceneListInvalidated', {
                reason: event.reason,
                sceneId: event.documentId,
                audience: event.audience,
            });
        });

        // Settings are mirrored for privileged Core consumers and are GM-only.
        // SettingStore resolves that type-level policy into the server-only
        // audience carried by each invalidation hint.
        settingStore.on('documentChanged', (event: DocumentChangedEvent) => {
            moduleWorldContext.packages.refreshPreferences();
            void worldBootstrapper.refreshWorldContext().catch(() => {
                logger.error('SystemService | World rule refresh failed; world work remains gated.');
            });
            this.systemClient?.emit('settingChanged', {
                settingId: event.id, action: event.action, audience: event.audience,
            });
        });
        settingStore.on('documentListInvalidated', (event: DocumentListInvalidatedEvent) => {
            this.systemClient?.emit('settingListInvalidated', {
                reason: event.reason,
                settingId: event.documentId,
                audience: event.audience,
            });
        });

        // Phase 2 lifecycle Store bridge. Consumers still listen to
        // SystemService events; the state source is no longer CoreSocket.
        worldLifecycleStore.on('transition', () => {
            this.emit('system:status-update');
        });
        worldWorkGate.on('changed', () => this.emit('system:status-update'));
    }

    public static getInstance(): SystemService {
        if (!SystemService.instance) {
            SystemService.instance = new SystemService();
        }
        return SystemService.instance;
    }

    public static createForTests(overrides: Partial<SystemServiceDeps>): SystemService {
        return new SystemService({
            ...defaultSystemServiceDeps,
            ...overrides,
        });
    }

    /**
     * Initializes the system socket and begins monitoring for world changes.
     */
    public async initialize(config: FoundryConfig): Promise<void> {
        if (this.systemClient) return;

        this.config = config;
        logger.info('SystemService | Initializing Core system socket...');
        await this.loadInitialSetupCache();

        this.systemClient = this.deps.createSystemClient(config);
        this.detachFoundryEventIngress?.();
        this.detachFoundryEventIngress = this.deps.attachFoundryEventIngress(this.systemClient, {
            onStatusUpdate: () => this.emit('system:status-update'),
        });
        this.worldTransportController?.dispose();
        this.worldTransportController = this.deps.createWorldTransportController({
            transport: this.systemClient,
        });

        // Setup world lifecycle monitoring
        this.systemClient.on('connect', () => this.handleConnect());
        this.systemClient.on('disconnect', () => this.handleDisconnect());
        await this.worldTransportController.connect().catch(err => {
            logger.error(`SystemService | Core socket initial connection failed: ${err.message}`);
        });
    }

    private async loadInitialSetupCache(): Promise<void> {
        try {
            const cache = await this.deps.loadSetupCache();
            worldStateStore.setCachedWorlds(cache);
        } catch (e) {
            logger.warn('SystemService | Failed to load initial setup cache: ' + e);
        }
    }

    private handleConnect() {
        const state = worldLifecycleStore.getState();
        logger.info(`SystemService | System Client connected. World State: ${state}`);

        this.emit('world:connected', { state });

        if (state === 'startup' || (state === 'active' && !this.isReady())) {
            this.recoverOrBootstrap().catch(err => {
                logger.error(`SystemService | World readiness failed: ${err.message}`);
                if (serviceAccountAuthority.getDiagnostic()) this.blockServiceAccount();
                else if (!worldWorkGate.isOpen()) {
                    // Compatibility/approved jobs retain native ingress and admin
                    // inspection. Do not turn maintenance into a reconnect storm.
                    this.worldTransportController?.startHeartbeat();
                    this.emit('system:status-update');
                }
                else this.worldTransportController?.retryAfterRecoveryFailure();
            });
        }
    }

    private handleDisconnect() {
        serviceAccountAuthority.retire();
        logger.info('SystemService | System Client disconnected.');
        worldBootstrapper.captureRecoveryBaseline();
        this.emit('world:disconnected');
    }

    /**
     * Public bootstrap facade. WorldBootstrapper owns the ordering; SystemService
     * keeps the singleton event surface that the rest of the server already uses.
     */
    public async bootstrap(): Promise<void> {
        if (!this.systemClient) throw new Error("SystemService not initialized");
        await worldBootstrapper.bootstrap(this.systemClient, {
            onReady: ({ systemId }) => {
                this.worldTransportController?.startHeartbeat();
                this.emit('world:ready', { systemId });
            },
        });
    }

    /** Recovery uses the same readiness event/heartbeat boundary as bootstrap. */
    public async recoverOrBootstrap(): Promise<void> {
        if (!this.systemClient) throw new Error('SystemService not initialized');
        const recovery = worldBootstrapper.recover(this.systemClient, {
            onReady: ({ systemId }) => {
                this.worldTransportController?.startHeartbeat();
                this.emit('world:ready', { systemId });
            },
        });
        this.emit('system:status-update');
        try { await recovery; }
        finally { this.emit('system:status-update'); }
    }

    public getSystemClient(): CoreSocket {
        if (!this.systemClient) throw new Error("SystemService not initialized");
        return this.systemClient;
    }
    /** Restricted composition supplies one transport, without normal controller/producers. */
    public useMaintenanceTransport(client: CoreSocket): void {
        if (this.worldTransportController || this.systemClient) throw new Error('Normal runtime must exit before maintenance transport composition');
        this.systemClient = client;
    }
    public stopNormalTransport(): void {
        this.worldTransportController?.dispose();
        this.detachFoundryEventIngress?.();
        this.systemClient?.disconnect();
    }

    public getWorldTransportController(): WorldTransportController {
        if (!this.worldTransportController) throw new Error("SystemService not initialized");
        return this.worldTransportController;
    }

    public async launchWorld(worldId: string) {
        return this.getWorldTransportController().launchWorld(worldId);
    }

    public async shutdownWorld() {
        return this.getWorldTransportController().shutdownWorld();
    }

    public async withTransportHeartbeatPaused<T>(operation: () => Promise<T>): Promise<T> {
        return this.getWorldTransportController().withHeartbeatPaused(operation);
    }

    public isReady(): boolean {
        return worldWorkGate.isOpen() && worldLifecycleStore.isState('active') && worldBootstrapper.isReady();
    }

    private blockServiceAccount(): void {
        worldLifecycleStore.setState('closed', 'service-account-gm-required');
        worldBootstrapper.reset('service-account-gm-required');
        this.worldTransportController?.disconnect();
        this.worldTransportController?.startHeartbeat();
        this.emit('system:status-update');
    }

    public getActiveAdapter(): SystemAdapter | null {
        return worldBootstrapper.getActiveAdapter();
    }

    public async getAdapter(systemId?: string): Promise<SystemAdapter | null> {
        if (!this.systemClient) return null;
        // Adapter resolution is service-owned. This method remains as the
        // SystemService facade for routes that need adapter-provided data.
        const requestedSystemId = systemId?.toLowerCase();
        const active = worldBootstrapper.getActiveAdapter();
        if (active && (!requestedSystemId || worldBootstrapper.getActiveSystemId()?.toLowerCase() === requestedSystemId)) {
            return active;
        }

        const resolvedSystemId = systemId || worldStateStore.getSystem()?.id;
        if (!resolvedSystemId) return null;
        return worldBootstrapper.loadActiveAdapter(resolvedSystemId);
    }
}

export const systemService = SystemService.getInstance();
