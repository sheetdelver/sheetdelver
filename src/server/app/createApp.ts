import express from 'express';
import { resolveHttpClientAddress } from '@server/security/clientAddress';
import cors from 'cors';
import { createServer, type Server as HttpServer } from 'node:http';
import { Server as SocketIOServer } from 'socket.io';
import type { AppConfig } from '@shared/interfaces';
import { createJsonBodyParser, requestSecurityContext } from '@server/security/httpRequestSecurity';
import {
    createSocketConnectionLimiter,
    SOCKET_TRANSPORT_LIMITS,
} from '@server/security/socketConnectionPolicy';

interface AppRuntime {
    app: express.Express;
    httpServer: HttpServer;
    io: SocketIOServer;
}

export function createApp(config: AppConfig): AppRuntime {
    // Keep HTTP and socket transports on the same origin policy to avoid drift.
    const corsOriginPolicy = config.security.cors.allowAllOrigins ? true : config.security.cors.allowedOrigins;

    const app = express();
    // Forwarding headers never directly determine Express authority.
    app.set('trust proxy', false);
    app.use((req, _res, next) => {
        req.clientAddress = resolveHttpClientAddress(req, config);
        next();
    });
    app.use(requestSecurityContext);
    app.use(createJsonBodyParser(config.security.bodyLimit));
    app.use(cors({ origin: corsOriginPolicy, credentials: true }));

    const httpServer = createServer(app);
    const io = new SocketIOServer(httpServer, {
        cors: {
            origin: corsOriginPolicy,
            methods: ['GET', 'POST'],
            credentials: true,
        },
        ...SOCKET_TRANSPORT_LIMITS,
    });

    // Transport abuse is rejected before the gateway restores any user session.
    io.use(createSocketConnectionLimiter({ proxies: config.security.clientProxies }));

    return { app, httpServer, io };
}
