import { strict as assert } from 'node:assert';
import express from 'express';
import type { AddressInfo } from 'node:net';
import type { AppConfig } from '@shared/interfaces';
import {
    getAdminLoginRateLimitSettings,
    isAdminLoginProtectionEnabled,
} from '@server/middleware/rateLimiters';
import { registerAdminModuleRoutes } from '@server/routes/admin/registerAdminModuleRoutes';

const testConfig: AppConfig = {
    app: {
        host: '127.0.0.1',
        port: 3000,
        apiPort: 3000,
        adminOrigin: 'http://127.0.0.1:3000',
        protocol: 'http',
        chatHistory: 50,
        version: 'test',
        url: 'http://127.0.0.1:3000',
    },
    foundry: {
        host: '127.0.0.1',
        port: 30000,
        protocol: 'http',
        url: 'http://127.0.0.1:30000',
    },
    debug: {
        enabled: false,
        level: 1,
    },
    security: {
        rateLimit: {
            enabled: true,
            windowMinutes: 15,
            maxAttempts: 6,
        },
        bodyLimit: '10mb',
        adminAllowedNetworks: ['127.0.0.0/8', '::1/128'],
        modulePolicy: {
            minimumTrustTier: 'unverified',
            allowUnverifiedInDevelopment: true,
            requireAdminOverrideForLowerTrust: false,
            requirePermissionEscalationApproval: true,
        },
        cors: {
            allowAllOrigins: false,
            allowedOrigins: ['http://127.0.0.1:3000'],
        },
    },
};

async function runAdminRateLimiterTests(): Promise<void> {
    console.log('Running admin rate limiter tests...');

    console.log('  Test 1: Uses stricter max attempts than standard login');
    const strictSettings = getAdminLoginRateLimitSettings(testConfig);
    assert.equal(strictSettings.windowMinutes, 15, 'Admin limiter should keep configured window');
    assert.equal(strictSettings.maxAttempts, 3, 'Admin limiter should use half of configured max attempts');

    console.log('  Test 2: Floors to minimum safe values');
    const tinyConfig: AppConfig = {
        ...testConfig,
        security: {
            ...testConfig.security,
            rateLimit: {
                enabled: true,
                windowMinutes: 0,
                maxAttempts: 1,
            },
        },
    };
    const tinySettings = getAdminLoginRateLimitSettings(tinyConfig);
    assert.equal(tinySettings.windowMinutes, 1, 'Window should floor to 1 minute minimum');
    assert.equal(tinySettings.maxAttempts, 1, 'Max attempts should floor to 1 minimum');

    console.log('  Test 3: Bypasses admin login protection only in explicit development');
    assert.equal(
        isAdminLoginProtectionEnabled({ NODE_ENV: 'production' }),
        true,
        'Production should enforce admin login throttling and account lockout'
    );
    assert.equal(
        isAdminLoginProtectionEnabled({ NODE_ENV: 'development' }),
        false,
        'Development should not enforce admin login throttling or account lockout'
    );
    assert.equal(
        isAdminLoginProtectionEnabled({}),
        true,
        'An unspecified environment should fail closed instead of assuming development'
    );

    // Real registered routes: all module mutation aliases share one budget, while
    // polling and another verified client remain available. Raw headers cannot
    // replace the address established by the trusted ingress middleware.
    const app = express();
    const config = structuredClone(testConfig);
    let address: string | undefined = '192.0.2.1';
    let downstream = 0;
    app.use((req, _res, next) => { req.clientAddress = address; next(); });
    const adminRouter = express.Router();
    registerAdminModuleRoutes({
        adminRouter, config,
        requireAdminAccountExists: (_req, _res, next) => next(),
        requestServerRestart: () => assert.fail('anonymous requests must not restart services'),
    });
    app.use(adminRouter);
    app.use((_req, res) => { downstream++; res.sendStatus(401); });
    const server = app.listen(0, '127.0.0.1');
    try {
        await new Promise<void>(resolve => server.once('listening', resolve));
        const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
        const request = (route: string, method = 'POST', headers = {}) => fetch(url + route, { method, headers });
        for (let i = 0; i < 30; i++) {
            assert.equal((await request(i % 2 ? '/modules/rescan' : '/manager/fixture/install')).status, 401);
        }
        const blocked = await request('/lifecycle/fixture/enable', 'POST', {
            'X-Forwarded-For': '127.0.0.1', 'X-Real-IP': '127.0.0.1',
        });
        assert.equal(blocked.status, 429);
        assert.equal(downstream, 0, 'anonymous mutations are rejected by the registered security chain');
        assert.ok(Number(blocked.headers.get('retry-after')) > 0);
        assert.equal((await request('/catalog/fixture', 'DELETE')).status, 429);
        assert.equal((await request('/modules', 'GET')).status, 401, 'polling remains available');
        address = '192.0.2.2';
        assert.equal((await request('/modules/rescan')).status, 401);
        address = undefined;
        assert.equal((await request('/modules/rescan')).status, 401, 'unresolved clients have a shared budget');
        address = '192.0.2.1';
        config.security.rateLimit.enabled = false;
        assert.equal((await request('/modules/rescan')).status, 401, 'explicit global switch is honored');
    } finally {
        server.closeAllConnections();
        await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
    console.log('  All admin rate limiter tests passed!');
}

export function run(): Promise<void> {
    return runAdminRateLimiterTests();
}
