import { strict as assert } from 'node:assert';
import { io as connectSocket } from 'socket.io-client';
import { resolveSocketClientAddress } from '@server/security/socketConnectionPolicy';
import type { AddressInfo } from 'node:net';
import type { AppConfig } from '@shared/interfaces';
import { createLoginLimiter } from '@server/middleware/rateLimiters';
import { resolvePlayerCookieSecure, setPlayerSessionCookie, clearPlayerSessionCookie } from '@server/security/playerSessionCookie';
import { createApp } from '@server/app/createApp';
import { registerHttpErrorHandlers } from '@server/security/httpRequestSecurity';

function createTestConfig(): AppConfig {
    return {
        app: {
            host: '127.0.0.1',
            port: 0,
            apiPort: 0,
            adminOrigin: 'http://127.0.0.1',
            protocol: 'http',
            chatHistory: 10,
            version: 'test',
            url: 'http://127.0.0.1',
        },
        foundry: {
            host: '127.0.0.1',
            port: 30000,
            protocol: 'http',
            url: 'http://127.0.0.1:30000',
        },
        debug: { enabled: false, level: 0 },
        security: {
            rateLimit: { enabled: false, windowMinutes: 1, maxAttempts: 10 },
            bodyLimit: '64kb',
            adminAllowedNetworks: ['127.0.0.1/32'],
            modulePolicy: {
                minimumTrustTier: 'first-party',
                allowUnverifiedInDevelopment: false,
                requireAdminOverrideForLowerTrust: true,
                requirePermissionEscalationApproval: true,
            },
            cors: { allowAllOrigins: false, allowedOrigins: ['http://127.0.0.1'] },
        },
    };
}

export async function run() {
    const environment: Record<string, string | undefined> = process.env;
    const previousEnvironment = environment.NODE_ENV;
    environment.NODE_ENV = 'production';
    const config = createTestConfig();
    config.security.rateLimit = { enabled: true, windowMinutes: 1, maxAttempts: 2 };
    const { app, httpServer, io } = createApp(config);
    io.on('connection', socket => socket.emit('fixture-address', resolveSocketClientAddress(socket)));
    app.post('/limited', createLoginLimiter(config), (req, res) => res.status(401).json({ address: req.clientAddress }));
    const secure = resolvePlayerCookieSecure(undefined, config.app.protocol);
    app.get('/cookie', (_req, res) => { setPlayerSessionCookie(res, 'fixture-session', secure); res.end(); });
    app.delete('/cookie', (_req, res) => { clearPlayerSessionCookie(res, secure); res.end(); });
    app.post('/api/login', (_req, res) => res.json({ accepted: true }));
    app.post('/admin/auth/login', (_req, res) => res.json({ accepted: true }));
    app.post('/api/modules/example/ui-error', (_req, res) => res.json({ accepted: true }));
    app.post('/api/documents', (_req, res) => res.json({ accepted: true }));
    app.post('/api/malformed', (_req, res) => res.json({ accepted: true }));
    app.get('/api/failure', (_req, res) => {
        res.status(500).json({
            error: 'token=secret-value at /private/server/path',
            code: 'database/failure',
        });
    });
    registerHttpErrorHandlers(app);

    await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    const { port } = httpServer.address() as AddressInfo;
    const origin = `http://127.0.0.1:${port}`;

    try {
        assert.equal((io as any).opts.maxHttpBufferSize, 256 * 1024);
        assert.equal((io as any).opts.perMessageDeflate, false);

        // Credential endpoints use their small parser even though document
        // mutation routes retain the configured larger compatibility limit.
        const largeBody = JSON.stringify({ password: 'x'.repeat(9 * 1024) });
        const loginResponse = await fetch(`${origin}/api/login`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: largeBody,
        });
        assert.equal(loginResponse.status, 413);
        const loginError = await loginResponse.json() as Record<string, unknown>;
        assert.equal(loginError.code, 'request-body-too-large');
        assert.equal(loginError.requestId, loginResponse.headers.get('x-request-id'));

        const adminResponse = await fetch(`${origin}/admin/auth/login`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ password: 'x'.repeat(17 * 1024) }),
        });
        assert.equal(adminResponse.status, 413);

        const moduleHealthResponse = await fetch(`${origin}/api/modules/example/ui-error`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ message: 'x'.repeat(5 * 1024) }),
        });
        assert.equal(moduleHealthResponse.status, 413);

        for (const [route, size] of [['/API/LOGIN/', 9], ['/ADMIN/AUTH/LOGIN/', 17], ['/API/MODULES/example/UI-ERROR/', 5]] as const) {
            const response = await fetch(origin + route, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ value: 'x'.repeat(size * 1024) }) });
            assert.equal(response.status, 413, route);
            await response.arrayBuffer();
        }
        // Model the shell's fixed peer stamp while varying caller-controlled forwarding headers.
        for (const [index, expected] of [401, 401, 429, 429].entries()) {
            const response = await fetch(origin + '/limited', { method: 'POST', headers: {
                'x-sheet-delver-client-address': '203.0.113.20',
                'x-forwarded-for': `198.51.100.${index}`, 'x-real-ip': `198.51.100.${index}`,
            } });
            assert.equal(response.status, expected);
            const body = await response.json() as { address?: string };
            if (expected === 401) assert.equal(body.address, '203.0.113.20');
        }
        assert.equal(resolvePlayerCookieSecure(undefined, 'http', 'development'), false);
        assert.equal(resolvePlayerCookieSecure(undefined, 'https', 'development'), true);
        assert.equal(resolvePlayerCookieSecure(undefined, 'http', undefined), true);
        assert.equal(resolvePlayerCookieSecure(false, 'http', 'production'), false);
        assert.throws(() => resolvePlayerCookieSecure('false', 'http'), /must be a boolean/);
        for (const method of ['GET', 'DELETE']) {
            const response = await fetch(origin + '/cookie', { method });
            const cookie = response.headers.get('set-cookie')!;
            for (const attribute of ['Secure', 'HttpOnly', 'SameSite=Strict', 'Path=/']) assert.ok(cookie.includes(attribute));
            await response.arrayBuffer();
        }

        // Exercise the installed Engine.IO/WebSocket transport through the actual
        // admission middleware, rather than only calling the limiter with a stub.
        for (let attempt = 0; attempt <= 30; attempt++) {
            const outcome = await new Promise<string>((resolve, reject) => {
                const client = connectSocket(origin, { transports: ['websocket'], reconnection: false, forceNew: true,
                    extraHeaders: { 'x-sheet-delver-client-address': '203.0.113.21', 'x-forwarded-for': `198.51.100.${attempt}` } });
                const timeout = setTimeout(() => { client.close(); reject(new Error('fixture socket timeout')); }, 5_000);
                const finish = (value: string) => { clearTimeout(timeout); client.close(); resolve(value); };
                client.once('fixture-address', finish);
                client.once('connect_error', error => finish(error.message));
            });
            assert.equal(outcome, attempt < 30 ? '203.0.113.21' : 'Too many socket connection attempts');
        }

        const documentResponse = await fetch(`${origin}/api/documents`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: largeBody,
        });
        assert.equal(documentResponse.status, 200);

        const malformedResponse = await fetch(`${origin}/api/malformed`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: '{',
        });
        assert.equal(malformedResponse.status, 400);
        assert.equal((await malformedResponse.json() as Record<string, unknown>).code, 'invalid-json');

        const failureResponse = await fetch(`${origin}/api/failure`, {
            headers: { 'x-request-id': 'caller-controlled' },
        });
        assert.equal(failureResponse.status, 500);
        const failureBody = await failureResponse.json() as Record<string, unknown>;
        assert.equal(failureBody.error, 'Internal server error');
        assert.equal(failureBody.code, 'internal-error');
        assert.notEqual(failureBody.requestId, 'caller-controlled');
        assert.equal(failureBody.requestId, failureResponse.headers.get('x-request-id'));
        assert.equal(JSON.stringify(failureBody).includes('secret-value'), false);
        assert.equal(JSON.stringify(failureBody).includes('/private/server/path'), false);
    } finally {
        await new Promise<void>((resolve) => io.close(() => resolve()));
        if (previousEnvironment === undefined) delete environment.NODE_ENV;
        else environment.NODE_ENV = previousEnvironment;
    }
}
