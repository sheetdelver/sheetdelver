import { strict as assert } from 'node:assert';
import express from 'express';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { NextFunction, Request, Response } from 'express';
import { createAuthenticateSession } from '@server/middleware/authenticateSession';
import { isMatchingServiceToken } from '@server/security/serviceToken';
import { PLAYER_SESSION_COOKIE_NAME } from '@server/security/playerSessionCookie';

/** Exercise Express's real mounted URL/query behavior, without Foundry or data. */
async function runHttpRegression(): Promise<void> {
    const app = express();
    const api = express.Router();
    let protectedReads = 0;
    api.use(createAuthenticateSession({
        resolveSession: async (token: string) => token === 'test-player-session'
            ? { status: 'valid', session: { username: 'Test player', client: { userId: 'test-user', on() {}, off() {} } } }
            : { status: 'invalid' },
    } as any, { security: {} } as any));
    api.get('/system', (_req, res) => {
        protectedReads++;
        res.json({ ok: true });
    });
    app.use('/api', api);
    const server = createServer(app);
    await new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', resolve);
    });
    try {
        const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
        for (const suffix of ['', '?x=socket.io', '?x=socket%2Eio', '?x=1&x=socket.io']) {
            const response = await fetch(`${base}/api/system${suffix}`);
            assert.equal(response.status, 401, suffix || 'no query');
            await response.arrayBuffer();
        }
        const invalid = await fetch(`${base}/api/system?x=socket.io`, {
            headers: { authorization: 'Bearer invalid' },
        });
        assert.equal(invalid.status, 401);
        await invalid.arrayBuffer();
        assert.equal(protectedReads, 0, 'unauthenticated requests never reach protected handlers');
        const player = await fetch(`${base}/api/system?x=socket.io`, {
            headers: { cookie: `${PLAYER_SESSION_COOKIE_NAME}=test-player-session` },
        });
        assert.equal(player.status, 200, 'ordinary cookie authentication remains available');
        await player.arrayBuffer();
        assert.equal(protectedReads, 1);
    } finally {
        server.closeAllConnections();
        await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
}

type ResponseStub = {
    statusCode: number;
    payload: unknown;
    status: (code: number) => Response;
    json: (body: unknown) => Response;
};

function createResponseStub(): ResponseStub {
    const state: ResponseStub = {
        statusCode: 200,
        payload: undefined,
        status(code: number) {
            state.statusCode = code;
            return state as unknown as Response;
        },
        json(body: unknown) {
            state.payload = body;
            return state as unknown as Response;
        },
    };
    return state;
}

function invoke(
    middleware: ReturnType<typeof createAuthenticateSession>,
    req: Request,
): { nextCalled: boolean; res: ResponseStub } {
    const res = createResponseStub();
    let nextCalled = false;
    middleware(req, res as unknown as Response, (() => {
        nextCalled = true;
    }) as NextFunction);
    return { nextCalled, res };
}

export async function run(): Promise<void> {
    assert.equal(isMatchingServiceToken('same-token-value', 'same-token-value'), true);
    assert.equal(isMatchingServiceToken('same-token-value', 'other-token-val'), false);
    assert.equal(isMatchingServiceToken('short', 'much-longer-token'), false);
    assert.equal(isMatchingServiceToken(undefined, 'configured'), false);
    assert.equal(isMatchingServiceToken('presented', undefined), false);

    const serviceToken = 'service-token-value-32-bytes-ok';
    const sessionManager = {
        resolveSession: async () => ({ status: 'invalid' as const }),
    };
    const middleware = createAuthenticateSession(sessionManager as any, {
        security: { serviceToken },
    } as any);

    const bypassUrls = [
        '/system?x=socket.io',
        '/actors/abc?foo=socket.io',
        '/socket.io/?EIO=4',
        '/system',
    ];
    for (const url of bypassUrls) {
        const { nextCalled, res } = invoke(middleware, {
            url,
            headers: {},
        } as Request);
        assert.equal(nextCalled, false, `unauthenticated ${url} should not skip auth`);
        assert.equal(res.statusCode, 401, `unauthenticated ${url} should be 401`);
        assert.deepEqual(res.payload, { error: 'Unauthorized: Missing Session Token' });
    }

    const wrongService = invoke(middleware, {
        url: '/actors',
        headers: { authorization: 'Bearer service-token-value-32-bytes-no' },
    } as unknown as Request);
    await new Promise<void>(resolve => setImmediate(resolve));
    assert.equal(wrongService.nextCalled, false);
    assert.equal(wrongService.res.statusCode, 401);
    await runHttpRegression();
}

if (import.meta.url === `file://${process.argv[1]}`) {
    run()
        .then(() => console.log('authenticate-session.test.ts passed'))
        .catch((error) => {
            console.error(error);
            process.exit(1);
        });
}
