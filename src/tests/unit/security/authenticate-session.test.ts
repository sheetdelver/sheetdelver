import { strict as assert } from 'node:assert';
import type { NextFunction, Request, Response } from 'express';
import { createAuthenticateSession } from '@server/middleware/authenticateSession';
import { isMatchingServiceToken } from '@server/security/serviceToken';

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
}

if (import.meta.url === `file://${process.argv[1]}`) {
    run()
        .then(() => console.log('authenticate-session.test.ts passed'))
        .catch((error) => {
            console.error(error);
            process.exit(1);
        });
}
