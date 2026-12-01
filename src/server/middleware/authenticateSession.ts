import express from 'express';
import type { AppConfig } from '@shared/interfaces';
import { systemService } from '@server/services/world';
import { logger } from '@shared/utils/logger';
import type { FoundryUserConnectionServiceLike } from '@server/shared/types/foundry';
import {
    createSessionRouteFoundryClient,
    createSystemRouteFoundryClient,
} from '@server/shared/utils/createRouteFoundryClient';
import { readBearerToken, readRequestSessionCredential } from '@server/security/playerSessionCookie';
import { isMatchingServiceToken } from '@server/security/serviceToken';

export function createAuthenticateSession(
    foundryUserConnections: Pick<FoundryUserConnectionServiceLike, 'resolveSession'>,
    config: AppConfig,
): express.RequestHandler {
    return (req: express.Request, res: express.Response, next: express.NextFunction) => {
        // Socket.IO is mounted at /socket.io on the HTTP server, not under
        // this /api router. Do not skip authentication based on the URL:
        // req.url includes the query string, so a substring match would
        // allow unauthenticated calls such as /api/system?x=socket.io.
        const token = readRequestSessionCredential(req);
        if (!token) {
            return res.status(401).json({ error: 'Unauthorized: Missing Session Token' });
        }

        // 1. Check for System Service Account using dedicated app service token
        if (readBearerToken(req) && isMatchingServiceToken(token, config.security.serviceToken)) {
            req.foundryClient = createSystemRouteFoundryClient(systemService.getSystemClient());
            req.isSystem = true;
            return next();
        }

        // 2. Fallback to Standard User Session
        foundryUserConnections.resolveSession(token).then((result) => {
            if (result.status === 'temporarily-unavailable') {
                return res.status(503).json({ error: 'Session restoration temporarily unavailable' });
            }
            if (result.status !== 'valid' || !result.session.client.userId) {
                return res.status(401).json({ error: 'Unauthorized: Invalid or Expired Session' });
            }

            const session = result.session;

            req.foundryClient = createSessionRouteFoundryClient(session.client, session.username);
            req.userSession = session;
            req.isSystem = false;
            next();
        }).catch((err: Error) => {
            logger.error(`Authentication Error: ${err.message}`);
            res.status(500).json({ error: 'Internal Authentication Error' });
        });
    };
}
