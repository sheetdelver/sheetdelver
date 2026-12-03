
import { io, Socket } from 'socket.io-client';
import { SocketBase } from './SocketBase';
import { logger } from '@shared/utils/logger';
import { getErrorMessage } from '@server/shared/utils/getErrorMessage';
import type { FoundryBootstrapSnapshot } from './FoundrySocketEvents';
import { formatDisconnectDiagnostic } from './disconnectDiagnostics';

export class CoreSocket extends SocketBase {
    private static readonly ANONYMOUS_STATUS_PROBE_COOLDOWN_MS = 60_000;
    // Service-account identity is still a transport concern: the socket needs
    // it for login/session restoration. World snapshots live in WorldStateStore.
    public userId: string | null = null;
    public get serviceAccountName(): string { return this.config.username ?? ''; }

    // Core Socket maintains the singular connection
    private consecutiveFailures = 0;
    private isConnecting = false;
    private connectionGeneration = 0;
    private lastAnonymousStatusProbeAt = 0;
    private lastConnectionFailureLogAt = 0;
    private lastConnectionAttemptLogAt = 0;
    private lastConnectionFailureMessage: string | null = null;
    private suppressedConnectionFailures = 0;
    protected mainSocketTimeoutMs = 15_000;
    protected worldSnapshotTimeoutMs = 10_000;

    constructor(config: any) {
        super(config);
    }

    protected createMainSocket(baseUrl: string, options: Parameters<typeof io>[1]): Socket {
        return io(baseUrl, options);
    }

    public get isConnectionAttemptInFlight(): boolean {
        return this.isConnecting;
    }

    public get connectionEpoch(): number {
        return this.connectionGeneration;
    }

    private async performCoreHandshake(
        baseUrl: string,
        options: { signal?: AbortSignal; canCommit?: () => boolean } = {},
    ) {
        try {
            return await this.performHandshake(baseUrl, options);
        } catch (error) {
            if (options.signal?.aborted || options.canCommit?.() === false) throw error;
            const isStatusServerError = getErrorMessage(error) === 'Handshake failed with status 500';
            const now = Date.now();
            if (!isStatusServerError || !this.getSessionCookie()
                || now - this.lastAnonymousStatusProbeAt < CoreSocket.ANONYMOUS_STATUS_PROBE_COOLDOWN_MS) {
                throw error;
            }

            this.lastAnonymousStatusProbeAt = now;
            try {
                const status = await this.performHandshake(baseUrl, {
                    ...options,
                    omitCookie: true,
                    replaceCookiesOnSuccess: true,
                });
                logger.warn('CoreSocket | Cookie-bearing status failed, but anonymous status succeeded; renewing service-account session.');
                return status;
            } catch {
                // A second failure is not evidence that the world entered Setup.
                // Keep the existing cookie and original error for bounded retry.
                throw error;
            }
        }
    }

    private logConnectionFailure(message: string): void {
        const now = Date.now();
        if (message !== this.lastConnectionFailureMessage || now - this.lastConnectionFailureLogAt >= 60_000) {
            const suppressed = this.suppressedConnectionFailures;
            logger.error(`CoreSocket | Connection flow failed: ${message}${suppressed ? ` (${suppressed} repeated failures suppressed)` : ''}`);
            this.lastConnectionFailureMessage = message;
            this.lastConnectionFailureLogAt = now;
            this.suppressedConnectionFailures = 0;
        } else {
            this.suppressedConnectionFailures += 1;
            logger.debug(`CoreSocket | Repeated connection failure: ${message}`);
        }
    }

    /**
     * Get the current World status upon initial connection.
     */
    private async getWorldStatus(socket: Socket): Promise<boolean | null> {
        if (!socket.connected) return null;
        return new Promise((resolve) => {
            const t = setTimeout(() => resolve(null), 5000);
            socket.emit('getWorldStatus', (status: unknown) => {
                clearTimeout(t);
                resolve(typeof status === 'boolean' ? status : null);
            });
        });
    }

    private retireSocket(): void {
        const previous = this.socket;
        this.socket = null;
        this.isSocketConnected = false;
        if (!previous) return;
        previous.removeAllListeners();
        previous.disconnect();
    }

    /**
     * Request World data from server and return it.
     */
    private async getWorldData(): Promise<any> {
        const socket = this.socket;
        const generation = this.connectionGeneration;
        if (!socket?.connected) return null;
        return new Promise((resolve) => {
            const deadline = Date.now() + this.worldSnapshotTimeoutMs;
            let settled = false, attempts = 0;
            let retry: ReturnType<typeof setTimeout> | undefined;
            const finish = (data: unknown) => {
                if (settled) return;
                settled = true;
                clearTimeout(timeout);
                clearTimeout(retry);
                socket.off('disconnect', disconnected);
                resolve(data);
            };
            const disconnected = () => finish(null);
            const timeout = setTimeout(disconnected, this.worldSnapshotTimeoutMs);
            const current = () => socket === this.socket && socket.connected && generation === this.connectionGeneration;
            const request = () => {
                if (settled) return;
                if (!current() || Date.now() >= deadline) { finish(null); return; }
                attempts += 1;
                socket.emit('world', (data: any) => {
                    if (settled) return;
                    if (!current()) { finish(null); return; }
                    if (!data || typeof data !== 'object' || Array.isArray(data)) { finish(null); return; }
                    // Native Foundry can acknowledge a read with a millisecond
                    // cooldown instead of world data. Retry only this read on
                    // the same transport, within its original time budget.
                    if (Object.hasOwn(data, 'retryAfter')) {
                        const delay = data.retryAfter;
                        if (typeof delay !== 'number' || !Number.isFinite(delay) || delay <= 0
                            || delay >= deadline - Date.now() || attempts >= 3) { finish(null); return; }
                        retry = setTimeout(request, Math.ceil(delay));
                        return;
                    }
                    // Empty/error acknowledgements are not identity evidence.
                    // Actual user/role checks remain with ServiceAccountAuthority.
                    if (typeof data.userId !== 'string' || typeof data.world?.id !== 'string'
                        || typeof data.system?.id !== 'string' || !Array.isArray(data.users)) { finish(null); return; }
                    finish(data);
                });
            };
            socket.once('disconnect', disconnected);
            request();
        });
    }

    /**
     * Request Scene data from server and return it.
     * Extracts scenes from the world data already fetched
     */
    private async fetchSceneData(worldData?: any): Promise<any> {
        if (!this.socket || !this.socket.connected) return null;
        try {
            // Scenes are already included in the world data
            const data = worldData ?? await this.getWorldData();
            if (data && data.scenes) {
                // Convert scenes array to map by ID for easier lookup
                const sceneMap: any = {};
                data.scenes.forEach((scene: any) => {
                    sceneMap[scene._id || scene.id] = scene;
                });
                return sceneMap;
            }
            return null;
        } catch (error: unknown) {
            logger.warn(`CoreSocket | Failed to fetch scene data: ${getErrorMessage(error)}`);
            return null;
        }
    }

    public async getBootstrapSnapshot(): Promise<FoundryBootstrapSnapshot | null> {
        logger.info('CoreSocket | Fetching game data via socket for bootstrap...');
        const gameData = await this.getWorldData();
        if (!gameData) return null;

        const sceneData = await this.fetchSceneData(gameData);
        // Do not overwrite the selected login identity with a restored session's
        // identity. Bootstrap must compare those independently (ADR-0064 G0a).

        if (sceneData) {
            logger.info('CoreSocket | Scene Data fetched for bootstrap');
        } else {
            logger.warn('CoreSocket | Scene data unavailable during bootstrap');
        }

        return { gameData, sceneData };
    }


    async connect(): Promise<void> {
        if (this.isConnected) return;
        if (this.isConnecting) return;

        this.isConnecting = true;
        const generation = ++this.connectionGeneration;
        // The controller owns retries. Never leave an older Socket.IO manager
        // able to reconnect in parallel with this new connection flow.
        this.retireSocket();
        const baseUrl = this.getBaseUrl();
        if (Date.now() - this.lastConnectionAttemptLogAt >= 60_000) {
            logger.info(`CoreSocket | Connecting to ${baseUrl}...`);
            this.lastConnectionAttemptLogAt = Date.now();
        } else {
            logger.debug(`CoreSocket | Retrying connection to ${baseUrl}...`);
        }

        try {
            // 1. Handshake & CSRF
            const { csrfToken, isSetupMatch, pageTitle } = await this.performCoreHandshake(baseUrl, {
                canCommit: () => generation === this.connectionGeneration,
            });
            if (generation !== this.connectionGeneration) return;

            const isGenericOrErrorTitle = !pageTitle || pageTitle === 'Foundry Virtual Tabletop' || pageTitle.includes('Critical Failure');

            if (isSetupMatch) {
                this.emit('foundry:setupDetected', { pageTitle });
                return;
            }

            if (pageTitle && !isGenericOrErrorTitle) {
                logger.info(`CoreSocket | World Detected (${pageTitle}).`);
                this.emit('foundry:worldTitleDetected', { pageTitle });
            }

            // 2. Discovery (Guest Probe)
            logger.info('CoreSocket | Probing world state (Guest Socket)...');
            const joinData = await this.probeWorldState(baseUrl);
            if (generation !== this.connectionGeneration) return;

            const probeUsers: any[] | null = Array.isArray(joinData?.users)
                && joinData.users.every((user: any) => user && typeof user.name === 'string'
                    && (typeof user._id === 'string' || typeof user.id === 'string'))
                ? joinData.users
                : null;
            if (joinData?.world && this.config.username && !probeUsers) {
                logger.warn('CoreSocket | World probe did not include an authoritative user list; retrying discovery.');
                this.emit('foundry:connectionFailed', { message: 'world-user-discovery-incomplete' });
                return;
            }

            if (joinData && joinData.world) {
                logger.info(`CoreSocket | Discovered world "${joinData.world.title}" via Probe.`);
                const probeUserCount = probeUsers?.length ?? 0;
                this.emit('foundry:worldDiscovered', {
                    world: joinData.world,
                    userCount: probeUserCount,
                });
            } else {
                this.emit('foundry:worldMissing');
                return;
            }

            // Identify Service Account ID (Resolve ID from username). UserStore isn't
            // seeded yet at this point (the coordinator runs after the main socket connects),
            // so look up the service account directly from the probe's joinData.users.
            if (this.config.username) {
                const user = probeUsers!.find((u: any) => u.name === this.config.username);
                if (user) {
                    this.userId = user._id || user.id;
                    if (user.role !== undefined && user.role !== 4) {
                        this.emit('foundry:serviceAccountRoleRejected', { username: this.config.username, userId: this.userId, role: user.role });
                        return;
                    }
                    logger.info(`CoreSocket | Resolved Service Account ID: ${this.userId} (Username: ${this.config.username})`);
                } else {
                    const availableUsers = probeUsers!.map((u: any) => `${u.name} (role: ${u.role})`);
                    logger.error(`CoreSocket | Service account "${this.config.username}" not found in world "${joinData.world?.title || 'unknown'}". Available users: [${availableUsers.join(', ') || 'none'}].`);
                    this.emit('foundry:serviceAccountMissing', {
                        username: this.config.username,
                        worldTitle: joinData.world?.title,
                        availableUsers,
                    });
                    return;
                }
            }

            // 3. Login Service Account
            if (this.userId) {
                // Ensure we have the latest CSRF from cookie if scrape missed it
                const finalCsrf = csrfToken || this.cookieMap.get('csrf-token') || this.cookieMap.get('xsrf-token') || null;
                await this.performLogin(baseUrl, this.userId, finalCsrf,
                    () => generation === this.connectionGeneration);
                if (generation !== this.connectionGeneration) return;
            } else {
                logger.warn('CoreSocket | No User ID resolved, skipping explicit POST login step.');
            }

            // 4. Connect Main Socket
            const sessionId = this.getSessionId();
            await new Promise<void>((resolve, reject) => {
                const timeout = setTimeout(() => reject(new Error("Socket connection timeout")), this.mainSocketTimeoutMs);

                const socket = this.createMainSocket(baseUrl, {
                    path: '/socket.io',
                    transports: ['websocket'],
                    upgrade: false,
                    reconnection: false,
                    query: sessionId ? { session: sessionId } : {},
                    auth: sessionId ? { session: sessionId } : {},
                    extraHeaders: {
                        'Cookie': this.sessionCookie || '',
                        'User-Agent': 'SheetDelver/1.0'
                    },
                    transportOptions: {
                        websocket: {
                            extraHeaders: {
                                'Cookie': this.sessionCookie || '',
                                'User-Agent': 'SheetDelver/1.0'
                            }
                        }
                    }
                });
                this.socket = socket;
                let connectedAt: number | null = null;
                let transportName: unknown = null;

                socket.on('connect', async () => {
                    if (generation !== this.connectionGeneration || this.socket !== socket) return;
                    logger.info(`CoreSocket | Main Socket Transport Connected (generation=${generation}).`);
                    connectedAt = Date.now();
                    transportName = socket.io.engine?.transport?.name;
                    this.isSocketConnected = true;
                    this.setupSharedContentListeners(socket);

                    // 5. Verify World Status
                    const isActive = await this.getWorldStatus(socket);
                    if (generation !== this.connectionGeneration || this.socket !== socket || !socket.connected) return;
                    if (isActive === null) {
                        logger.warn('CoreSocket | World status acknowledgement unavailable; retrying without setup classification.');
                        this.retireSocket();
                        clearTimeout(timeout);
                        this.emit('foundry:connectionFailed', { message: 'world-status-indeterminate' });
                        resolve();
                        return;
                    }
                    if (isActive === false) {
                        logger.warn('CoreSocket | Socket connected but world is NOT active.');
                        this.emit('foundry:worldInactive');
                        clearTimeout(timeout);
                        resolve();
                        return;
                    }

                    logger.info('CoreSocket | Foundry world is ACTIVE. Handing application bootstrap to WorldBootstrapper...');
                    this.emit('foundry:worldActive');

                    clearTimeout(timeout);
                    this.emit('connect');
                    resolve();
                });

                socket.on('disconnect', (reason: string, details: unknown) => {
                    if (generation !== this.connectionGeneration || this.socket !== socket) return;
                    logger.info(formatDisconnectDiagnostic({
                        role: 'core', generation, connectedAt, now: Date.now(),
                        reason, transport: transportName, details,
                    }));
                    this.isSocketConnected = false;
                    this.emit('foundry:transportDisconnected', { reason });
                    this.emit('disconnect', reason);
                });

                socket.on('shutdown', () => {
                    logger.warn('CoreSocket | Native Shutdown signal received from Foundry. World is closing.');
                    this.emit('foundry:shutdown');
                });

                socket.on('reload', () => {
                    logger.info('CoreSocket | Native Reload signal received from Foundry. State transition detected.');
                    this.emit('foundry:reload');
                });

                socket.on('progress', (data: any) => {
                    this.emit('foundry:progress', { data });
                });

                socket.on('connect_error', (err) => {
                    if (generation !== this.connectionGeneration || this.socket !== socket) return;
                    logger.error(`CoreSocket | Socket connection error: ${err.message}. State: connected=${socket.connected}, active=${(socket as Socket & { active?: boolean }).active}`);
                    clearTimeout(timeout);
                    reject(err);
                });

                socket.on('session', (data: any) => {
                    if (generation !== this.connectionGeneration || this.socket !== socket) return;
                    if (data?.userId && this.userId && data.userId !== this.userId) {
                        this.emit('foundry:serviceAccountRoleRejected', { username: this.config.username, userId: this.userId, role: null });
                        this.disconnect();
                        return;
                    }
                    if (data && data.userId && !this.userId) {
                        logger.info(`CoreSocket | Acquired User ID from session event: ${data.userId}`);
                        this.userId = data.userId;
                    }
                });

                socket.on('userConnected', (user: any) => {
                    this.emit('foundry:userConnected', { user });
                });

                socket.on('userDisconnected', (data: any) => {
                    this.emit('foundry:userDisconnected', { data });
                });

                socket.on('userActivity', (userId: string, data: any) => {
                    this.emit('foundry:userActivity', { userId, data });
                });

                socket.on('modifyDocument', (data: any) => {
                    const resultEntries = Array.isArray(data?.result)
                        ? data.result
                        : data?.result && typeof data.result === 'object'
                            ? [data.result]
                            : [];
                    // Log shape rather than values so synchronization failures
                    // are diagnosable without exposing document contents.
                    logger.debug('CoreSocket | Received Foundry modifyDocument response', {
                        type: data?.type,
                        action: data?.action,
                        pack: data?.operation?.pack,
                        resultCount: resultEntries.length,
                        resultFields: resultEntries[0] && typeof resultEntries[0] === 'object'
                            ? Object.keys(resultEntries[0]).slice(0, 20)
                            : [],
                        operationUpdateCount: Array.isArray(data?.operation?.updates)
                            ? data.operation.updates.length
                            : null,
                    });
                    this.emit('foundry:modifyDocument', { response: data });
                });

                // Foundry v14 adds ordered batches while v13 continues to use
                // the single event above. Keep both listeners active so batch
                // support is additive rather than a generation switch.
                socket.on('modifyDocumentBatch', (data: any) => {
                    logger.debug('CoreSocket | Received Foundry modifyDocumentBatch response', {
                        resultCount: Array.isArray(data?.results) ? data.results.length : null,
                    });
                    this.emit('foundry:modifyDocumentBatch', { response: data });
                });

                // ProseMirror autosave is the persistence signal in both v13
                // and v14; pm.newSteps remains transient collaborative state.
                socket.on('pm.autosave', (uuid: string, html: string) => {
                    this.emit('foundry:pmAutosave', { uuid, html });
                });

                socket.on('manageCompendium', (response: any) => {
                    this.emit('foundry:manageCompendium', { response });
                });

                socket.on('createUser', (user: any) => {
                    this.emit('foundry:documentCompatibility', {
                        type: 'User',
                        action: 'create',
                        result: [user],
                    });
                });
                socket.on('updateUser', (user: any) => {
                    this.emit('foundry:documentCompatibility', {
                        type: 'User',
                        action: 'update',
                        result: [user],
                    });
                });
                socket.on('deleteUser', (id: string | any) => {
                    const userId = typeof id === 'string' ? id : (id?._id || id?.id);
                    if (!userId) return;
                    logger.info(`CoreSocket | User deleted: ${userId}`);
                    this.emit('foundry:documentCompatibility', {
                        type: 'User',
                        action: 'delete',
                        result: null,
                        operation: { ids: [userId] },
                    });
                });
            });

        } catch (error: unknown) {
            if (generation !== this.connectionGeneration) return;
            // A rejected attempt must not retain callbacks that can announce
            // success before the controller starts its scheduled replacement.
            this.retireSocket();
            this.connectionGeneration += 1;
            this.isConnecting = false;
            this.logConnectionFailure(getErrorMessage(error));
            this.emit('foundry:connectionFailed', { message: getErrorMessage(error) });
        } finally {
            if (generation === this.connectionGeneration) this.isConnecting = false;
        }
    }

    public async checkStatus(options: { signal?: AbortSignal; canCommit?: () => boolean } = {}) {
        return this.performCoreHandshake(this.getBaseUrl(), options);
    }

    public disconnect() {
        ++this.connectionGeneration;
        this.isConnecting = false;
        this.retireSocket();
        logger.info('CoreSocket | Explicitly disconnected.');
    }

    public async postSetupAction<T = unknown>(payload: Record<string, unknown>): Promise<T> {
        const baseUrl = this.getBaseUrl();
        const response = await fetch(`${baseUrl}/setup`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Cookie': this.sessionCookie || '',
                'User-Agent': 'SheetDelver/1.0',
            },
            body: JSON.stringify(payload),
            redirect: 'manual',
        });

        const text = await response.text();
        let data: unknown = {};
        if (text.trim()) {
            try {
                data = JSON.parse(text);
            } catch {
                data = { raw: text };
            }
        }

        if (!response.ok) {
            const location = response.headers.get('location');
            const redirect = location ? new URL(location, baseUrl) : null;
            if (payload.shutdown === true && response.status === 302 && redirect
                && redirect.origin === new URL(baseUrl).origin && redirect.pathname === '/setup') {
                // Foundry v14 redirects a successful shutdown to Setup. A
                // redirect alone could also be an auth failure, so require
                // affirmative setup status before reporting success.
                for (let attempt = 0; attempt < 10; attempt++) {
                    try {
                        if ((await this.checkStatus()).isSetupMatch) return { shutdown: true } as T;
                    } catch { /* World transition can briefly interrupt status. */ }
                    await new Promise(resolve => setTimeout(resolve, 150));
                }
            }
            throw new Error(`Foundry setup request failed with status ${response.status}: ${text.slice(0, 200)}`);
        }

        if (data && typeof data === 'object' && 'error' in data) {
            const errorValue = (data as { error?: unknown }).error;
            throw new Error(typeof errorValue === 'string' ? errorValue : JSON.stringify(errorValue));
        }

        return data as T;
    }




    // Rename to avoid conflict with EventEmitter
    public async emitSocketEvent<T>(event: string, ...payloads: any[]): Promise<T> {
        if (!this.socket || !this.isConnected) throw new Error(`Not connected to Foundry`);

        // Default timeout to 10s for better reliability on compendium lookups
        let timeoutMs = 10000;
        const lastArg = payloads[payloads.length - 1];
        if (typeof lastArg === 'number' && payloads.length > 1) {
            timeoutMs = payloads.pop();
        }

        logger.debug(`[CoreSocket] [TRACE] emitSocketEvent: ${event}`);

        return new Promise((resolve, reject) => {
            this.socket!.emit(event, ...payloads, (response: any) => {
                if (response?.error) {
                    reject(new Error(typeof response.error === 'string' ? response.error : JSON.stringify(response.error)));
                } else {
                    resolve(response);
                }
            });
            setTimeout(() => {
                const state = `connected=${this.socket?.connected}, active=${(this.socket as Socket & { active?: boolean })?.active}`;
                reject(new Error(`Timeout waiting for event: ${event}. Socket Context: ${state}`));
            }, timeoutMs);
        });
    }

    /** Read source rows without publishing an acknowledgement into serving Stores. */
    public readDocumentSources(type: string, operation: Record<string, unknown> = {}): Promise<unknown> {
        return this.dispatchDocumentSocket(type, 'get', { ...operation, broadcast: false }, undefined, true, false);
    }

    public async dispatchDocumentSocket(type: string, action: string, operation: any = {}, parent?: { type: string, id: string }, failHard: boolean = true, ingestRead = true): Promise<any> {
        if (!this.socket?.connected) throw new Error('Socket not connected');

        // Normalize data and updates to arrays if provided
        if (operation.data && !Array.isArray(operation.data)) {
            operation.data = [operation.data];
        }
        if (operation.updates && !Array.isArray(operation.updates)) {
            operation.updates = [operation.updates];
        }

        if (parent) {
            // Mapping simplistic type/id to UUID
            operation.parentUuid = `${parent.type}.${parent.id}`;
        }
        else if (operation.parent && typeof operation.parent === 'object') {
            operation.parentUuid = `${operation.parent.type}.${operation.parent.id}`;
            delete operation.parent;
        }

        try {
            const send = () => this.emitSocketEvent('modifyDocument', { type, action, operation }, 5000);
            const result: any = action === 'get' ? await send() : await this.guardOperation(send);
            this.consecutiveFailures = 0;

            if (result && (action !== 'get' || ingestRead)) {
                // Ingress owns single/batch normalization and pack scope for
                // both acknowledgements and broadcasts. Supplying the request
                // fallback preserves terse v13 acknowledgement compatibility.
                this.emit('foundry:documentDispatchConfirmed', {
                    response: result,
                    fallback: { type, action, operation },
                });
            }

            return result;
        } catch (error: unknown) {
            if (failHard) this.consecutiveFailures++;
            throw error;
        }
    }

    async dispatchDocument(type: string, action: string, operation?: any, parent?: { type: string, id: string }): Promise<any> {
        return await this.dispatchDocumentSocket(type, action, operation, parent);
    }

}
