import { strict as assert } from 'node:assert';
import express from 'express';
import type { AddressInfo } from 'node:net';
import { registerAdminStatusRoutes } from '@server/routes/admin/registerAdminStatusRoutes';
import { adminSessionManager, createAdminSessionClaims } from '@server/security/adminSessionService';
import { ADMIN_SESSION_COOKIE_NAME } from '@server/security/adminSessionCookie';

export async function run(): Promise<void> {
    const app = express();
    const router = express.Router();
    let reads = 0;
    let accountExists = true;
    const read = async () => { reads++; return { privateData: 'fixture' }; };
    registerAdminStatusRoutes({
        adminRouter: router,
        requireAdminAccountExists: (_req, res, next) => accountExists ? next() : void res.sendStatus(403),
        adminService: { getStatus: read, listWorlds: read, getCache: read } as any,
    });
    app.use('/admin', router);
    adminSessionManager.initialize();
    const token = adminSessionManager.storeSession(createAdminSessionClaims('fixture-admin', 60_000));
    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>(resolve => server.once('listening', resolve));
    const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
        for (const endpoint of ['status', 'worlds', 'cache']) {
            for (const credential of ['', 'invalid']) {
                const response = await fetch(`${origin}/admin/${endpoint}`, { headers: { cookie: `${ADMIN_SESSION_COOKIE_NAME}=${credential}` } });
                assert.equal(response.status, 401);
                assert.equal((await response.text()).includes('privateData'), false);
            }
        }
        assert.equal(reads, 0);
        for (const endpoint of ['status', 'worlds', 'cache']) {
            const response = await fetch(`${origin}/admin/${endpoint}`, { headers: { cookie: `${ADMIN_SESSION_COOKIE_NAME}=${token}` } });
            assert.equal(response.status, 200);
            assert.equal(response.headers.get('cache-control'), 'no-store');
            assert.deepEqual(await response.json(), { privateData: 'fixture' });
        }
        assert.equal(reads, 3);
        accountExists = false;
        const response = await fetch(`${origin}/admin/status`, { headers: { cookie: `${ADMIN_SESSION_COOKIE_NAME}=${token}` } });
        assert.equal(response.status, 403);
        await response.arrayBuffer();
        assert.equal(reads, 3);
    } finally {
        server.closeAllConnections();
        await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
        adminSessionManager.shutdown();
    }
}
