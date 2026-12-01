import type { AdminProxyConfig } from '@shared/interfaces';
import { parseClientProxies, resolveClientAddress, resolveHttpClientAddress } from '@server/security/clientAddress';
import { strict as assert } from 'node:assert';
import {
    createSocketConnectionLimiter,
    resolveSocketClientAddress,
    SOCKET_TRANSPORT_LIMITS,
} from '@server/security/socketConnectionPolicy';

interface TestSocket {
    conn: { remoteAddress: string };
    handshake: {
        address: string;
        headers: Record<string, string>;
    };
}

function socket(peer: string, forwarded?: string): TestSocket {
    return {
        conn: { remoteAddress: peer },
        handshake: {
            address: peer,
            headers: forwarded ? { 'x-forwarded-for': forwarded } : {},
        },
    };
}

export function run() {
    assert.equal(SOCKET_TRANSPORT_LIMITS.maxHttpBufferSize, 256 * 1024);
    assert.equal(SOCKET_TRANSPORT_LIMITS.perMessageDeflate, false);

    assert.equal(resolveSocketClientAddress(socket('127.0.0.1', '10.0.0.8, 127.0.0.1')), 'unresolved');
    assert.equal(resolveSocketClientAddress(socket('::ffff:127.0.0.1', '10.0.0.9')), 'unresolved');
    // A direct remote peer cannot spoof another limiter bucket with X-Forwarded-For.
    assert.equal(resolveSocketClientAddress(socket('203.0.113.4', '10.0.0.10')), '203.0.113.4');

    const proxies: AdminProxyConfig[] = [{ trustedNetworks: ['10.10.80.1/32'], clientIpHeader: 'x-real-ip' }];
    const proxied = socket('127.0.0.1', '127.0.0.1');
    proxied.handshake.headers['x-sheet-delver-client-address'] = '10.10.80.1';
    proxied.handshake.headers['x-real-ip'] = '203.0.113.8';
    assert.equal(resolveSocketClientAddress(proxied), '10.10.80.1');
    assert.equal(resolveSocketClientAddress(proxied, proxies), '203.0.113.8');
    const request = { socket: proxied.conn, headers: proxied.handshake.headers };
    assert.equal(resolveClientAddress(request, proxies), '203.0.113.8');
    assert.equal(resolveClientAddress(request, [...proxies, ...proxies]), undefined);
    const config = { security: { adminProxy: proxies[0] } } as any;
    assert.equal(resolveHttpClientAddress({ ...request, path: '/admin/status' }, config), '203.0.113.8');
    assert.equal(resolveHttpClientAddress({ ...request, path: '/api/login' }, config), '10.10.80.1');
    proxied.handshake.headers['x-real-ip'] = '203.0.113.8, 127.0.0.1';
    assert.equal(resolveSocketClientAddress(proxied, proxies), 'unresolved');
    delete proxied.handshake.headers['x-real-ip'];
    assert.equal(resolveSocketClientAddress(proxied, proxies), 'unresolved');
    assert.throws(() => parseClientProxies({}), /must be a list/);
    assert.throws(() => parseClientProxies([null]), /must contain/);
    assert.deepEqual(parseClientProxies([{ 'trusted-networks': ['10.10.80.1/32'], 'client-ip-header': 'x-real-ip' }]), proxies);

    let clock = 0;
    const limiter = createSocketConnectionLimiter({
        windowMs: 1_000,
        maxAttempts: 2,
        now: () => clock,
    });
    const attempt = (candidate: TestSocket): Error | undefined => {
        let result: Error | undefined;
        limiter(candidate as any, (error?: Error) => {
            result = error;
        });
        return result;
    };

    const first = socket('203.0.113.1', '10.0.0.1');
    assert.equal(attempt(first), undefined);
    assert.equal(attempt(first), undefined);
    const rejected = attempt(first) as Error & { data?: { code?: string } };
    assert.equal(rejected?.data?.code, 'socket-rate-limited');

    // Buckets are isolated by effective client address.
    assert.ok(attempt(socket('203.0.113.1', '10.0.0.2')));
    assert.equal(attempt(socket('203.0.113.2', '10.0.0.2')), undefined);

    const bounded = createSocketConnectionLimiter({ maxBuckets: 1, now: () => clock, windowMs: 1_000 });
    bounded(socket('203.0.113.1') as any, error => assert.equal(error, undefined));
    bounded(socket('203.0.113.2') as any, error => assert.match(error!.message, /capacity/));
    clock = 1_001;
    bounded(socket('203.0.113.2') as any, error => assert.equal(error, undefined));
    assert.equal(attempt(first), undefined);
}
