import { registerCompendiumReferenceRoutes } from '@server/routes/protected/registerCompendiumReferenceRoutes';
import { registerDisplayArtworkRoutes } from '@server/routes/protected/registerDisplayArtworkRoutes';
import express from 'express';
import type { Server as SocketIOServer } from 'socket.io';
import type { AppConfig } from '@shared/interfaces';
import { systemService } from '@server/services/world';
import { SetupManager } from '@core/world/SetupManager';
import { createAuthenticateSession } from '@server/middleware/authenticateSession';
import { createTryAuthenticateSession } from '@server/middleware/tryAuthenticateSession';
import { createEnsureInitialized } from '@server/middleware/ensureInitialized';
import { createCspReportLimiter, createLoginLimiter } from '@server/middleware/rateLimiters';
import { registerPublicRoutes } from '@server/routes/public/registerPublicRoutes';
import { registerSystemRoutes } from '@server/routes/protected/registerSystemRoutes';
import { registerActorRoutes } from '@server/routes/protected/registerActorRoutes';
import { registerDebugRoutes } from '@server/routes/debug/registerDebugRoutes';
import { registerChatRoutes } from '@server/routes/protected/registerChatRoutes';
import { registerCombatRoutes } from '@server/routes/protected/registerCombatRoutes';
import { registerCombatManagerRoutes } from '@server/routes/protected/registerCombatManagerRoutes';
import { registerJournalRoutes } from '@server/routes/protected/registerJournalRoutes';
import { registerUtilityRoutes } from '@server/routes/protected/registerUtilityRoutes';
import { createModuleRouter } from '@server/routes/modules/createModuleRouter';
import { createAdminRouter } from '@server/routes/admin/createAdminRouter';
import { createActorNormalizationService } from '@server/services/actors/ActorNormalizationService';
import { getErrorMessage } from '@server/shared/utils/getErrorMessage';
import { readRequestSessionCredential, resolvePlayerCookieSecure } from '@server/security/playerSessionCookie';
import { logger } from '@shared/utils/logger';
import { SystemStatusPayload } from '@/shared/contracts/status';
import { projectPublicStatus } from '@server/services/status/StatusService';
import { moduleWorldContext } from '@server/services/world/ModuleWorldContextService';
import { userStore } from '@server/core/documents/primary/users/UserStore';
import { canReadNativePack } from '@server/core/documents/primary/base/nativePackPermissions';
import type { FoundryUserConnectionServiceLike } from '@server/shared/types/foundry';

type GetSystemStatusPayload = () => Promise<SystemStatusPayload>;

interface RegisterRoutesDeps {
    app: express.Express;
    config: AppConfig;
    foundryUserConnections: FoundryUserConnectionServiceLike;
    getSystemStatusPayload: GetSystemStatusPayload;
    io: SocketIOServer;
}

export function registerRoutes(deps: RegisterRoutesDeps): void {
    // Build middleware instances once, then compose them in deterministic order.
    const authenticateSession = createAuthenticateSession(deps.foundryUserConnections, deps.config);
    const tryAuthenticateSession = createTryAuthenticateSession(deps.foundryUserConnections, deps.config);
    const ensureInitialized = createEnsureInitialized(
        deps.foundryUserConnections,
        () => systemService.isReady(),
    );
    const loginLimiter = createLoginLimiter(deps.config);
    const cspReportLimiter = createCspReportLimiter(deps.config);

    const appRouter = express.Router();

    // Status endpoint keeps the same payload contract while deriving auth state from token/session.
    const statusHandler = async (req: express.Request, res: express.Response) => {
        try {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
            res.setHeader('Pragma', 'no-cache');
            res.setHeader('Expires', '0');

            let isAuthenticated = false;
            let userSession = null;
            const token = readRequestSessionCredential(req);
            if (token) {
                userSession = await deps.foundryUserConnections.getOrRestoreSession(token);
                if (userSession && userSession.client.userId) {
                    isAuthenticated = true;
                }
            }

            const basePayload = await deps.getSystemStatusPayload();

            if (!isAuthenticated) {
                return res.json({
                    ...projectPublicStatus(basePayload),
                    isAuthenticated: false,
                    currentUserId: null,
                });
            }

            res.json({
                ...basePayload,
                isAuthenticated: true,
                currentUserId: userSession?.userId || null,
            });
        } catch (error: unknown) {
            logger.error(`Status Handler Error: ${getErrorMessage(error)}`);
            res.status(500).json({ error: 'Failed to retrieve status' });
        }
    };

    const getSanitizedConfig = () => ({
        app: { version: deps.config.app.version },
        foundry: {
            url: deps.config.foundry.url
        }
    });

    registerPublicRoutes(appRouter, {
        statusHandler,
        getSanitizedConfig,
        getSetupStatus: async () => {
            const cache = await SetupManager.loadCache();
            return { isConfigured: !!(cache.currentWorldId && cache.worlds[cache.currentWorldId]) };
        },
        cspReportLimiter,
        loginLimiter,
        createSession: (username, password) => deps.foundryUserConnections.createSession(username, password),
        destroySession: (token) => deps.foundryUserConnections.destroySession(token),
        securePlayerCookie: resolvePlayerCookieSecure(deps.config.security.playerCookieSecure, deps.config.app.protocol),
    });

    // Preserve existing guard and auth order: init gate first, then protected route auth.
    appRouter.use(ensureInitialized);

    const actorNormalizationService = createActorNormalizationService();
    const { normalizeActors } = actorNormalizationService;

    appRouter.use(authenticateSession);
    appRouter.get('/module-world-context', (req, res) => {
        const session = (req as express.Request & { userSession?: { userId?: string } }).userSession;
        if (!session?.userId || !userStore.get(session.userId)) return res.status(401).json({ error: 'Session retired' });
        res.setHeader('Cache-Control', 'no-store');
        return res.json(moduleWorldContext.project(userStore.getRole(session.userId)));
    });
    appRouter.get('/module-packages', (req, res) => {
        const session = (req as express.Request & { userSession?: { userId?: string } }).userSession;
        if (!session?.userId || !userStore.get(session.userId)) return res.status(401).json({ error: 'Session retired' });
        res.setHeader('Cache-Control', 'no-store');
        return res.json(moduleWorldContext.packages.handle(moduleWorldContext.handle(), pack => canReadNativePack(session.userId!, pack)).snapshot());
    });
    appRouter.get('/module-artwork', async (req, res) => {
        const session = (req as express.Request & { userSession?: { userId?: string } }).userSession;
        if (!session?.userId || !userStore.get(session.userId)) return res.status(401).json({ error: 'Session retired' });
        const kind = req.query.kind ?? 'image';
        if (typeof req.query.uuid !== 'string' || !['image', 'token'].includes(String(kind))) return res.status(400).json({ error: 'Exact UUID and image/token kind required' });
        res.setHeader('Cache-Control', 'no-store');
        return res.json(await moduleWorldContext.packages.handle(moduleWorldContext.handle(), pack => canReadNativePack(session.userId!, pack))
            .resolve(req.query.uuid, kind as 'image' | 'token'));
    });

    registerDisplayArtworkRoutes(appRouter);
    registerCompendiumReferenceRoutes(appRouter);
    registerSystemRoutes(appRouter, {
        getSystemClient: () => systemService.getSystemClient(),
        getAdapter: (systemId) => systemService.getAdapter(systemId)
    });

    registerActorRoutes(appRouter, {
        normalizeActors,
        config: deps.config
    });

    if (deps.config.debug.enabled) {
        // Debug routes remain opt-in via debug.enabled and still enforce session token auth.
        registerDebugRoutes(deps.app, {
            getOrRestoreSession: (token) => deps.foundryUserConnections.getOrRestoreSession(token)
        });
    } else {
        logger.info('Core Service | Debug routes disabled (debug.enabled=false).');
    }

    registerChatRoutes(appRouter, { config: deps.config });
    registerCombatRoutes(appRouter);
    registerCombatManagerRoutes(appRouter);
    registerJournalRoutes(appRouter);
    registerUtilityRoutes(appRouter);

    const moduleRouter = createModuleRouter({
        tryAuthenticateSession
    });
    // io is forwarded as a thin broadcast callback rather than the full Server object
    // so the admin router stays decoupled from the socket layer.
    const adminRouter = createAdminRouter({
        getSystemStatusPayload: deps.getSystemStatusPayload,
        broadcastToClients: (event, data) => deps.io.emit(event, data),
    });

    // Preserve mount order to avoid changing auth scope or module-router permissive behavior.
    deps.app.use('/api/modules', moduleRouter);
    deps.app.use('/api', appRouter);
    deps.app.use('/admin', adminRouter);
}
