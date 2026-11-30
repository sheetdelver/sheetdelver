import { strict as assert } from 'node:assert';
import {
    SHELL_CLIENT_ADDRESS_HEADER,
    applyShellClientAddressHeader,
    isLoopbackAddress,
    normalizeSocketAddress,
    resolveProxiedAdminClientAddress,
} from '@shared/security/shellClientAddress';

export function run(): void {
    assert.equal(normalizeSocketAddress('::ffff:10.0.0.8'), '10.0.0.8');
    assert.equal(normalizeSocketAddress('::1%lo'), '::1');
    assert.equal(isLoopbackAddress('127.0.0.1'), true);
    assert.equal(isLoopbackAddress('127.4.5.6'), true);
    assert.equal(isLoopbackAddress('::1'), true);
    assert.equal(isLoopbackAddress('::ffff:127.0.0.1'), true);
    assert.equal(isLoopbackAddress('10.0.0.8'), false);
    assert.equal(isLoopbackAddress('203.0.113.4'), false);

    // Direct Core callers cannot spoof the allowlist with forwarded headers.
    assert.equal(resolveProxiedAdminClientAddress({
        socketAddress: '203.0.113.4',
        shellClientAddress: '127.0.0.1',
        realIp: '127.0.0.1',
    }), '203.0.113.4');

    // Loopback Core calls without a shell stamp (local CLI) use the socket.
    // Client-supplied X-Forwarded-For is not an input to this function.
    assert.equal(resolveProxiedAdminClientAddress({
        socketAddress: '127.0.0.1',
        shellClientAddress: undefined,
        realIp: undefined,
    }), '127.0.0.1');

    // The Next.js rewrite proxy is loopback; trust the stamped shell peer.
    assert.equal(resolveProxiedAdminClientAddress({
        socketAddress: '127.0.0.1',
        shellClientAddress: '10.0.0.8',
        realIp: '198.51.100.10',
    }), '10.0.0.8');

    // A spoofed stamp that is not a single IP is ignored.
    assert.equal(resolveProxiedAdminClientAddress({
        socketAddress: '127.0.0.1',
        shellClientAddress: '10.0.0.8, 127.0.0.1',
        realIp: undefined,
    }), '127.0.0.1');

    // When the shell itself saw a loopback peer, a local TLS terminator may
    // have added X-Real-IP. Use that single address.
    assert.equal(resolveProxiedAdminClientAddress({
        socketAddress: '127.0.0.1',
        shellClientAddress: '127.0.0.1',
        realIp: '192.168.1.50',
    }), '192.168.1.50');

    // A list-valued X-Real-IP is not trusted.
    assert.equal(resolveProxiedAdminClientAddress({
        socketAddress: '127.0.0.1',
        shellClientAddress: '127.0.0.1',
        realIp: '192.168.1.50, 127.0.0.1',
    }), '127.0.0.1');

    const headers: Record<string, unknown> = {
        [SHELL_CLIENT_ADDRESS_HEADER]: '127.0.0.1',
        'x-forwarded-for': '127.0.0.1',
    };
    applyShellClientAddressHeader(headers, '::ffff:203.0.113.10');
    assert.equal(headers[SHELL_CLIENT_ADDRESS_HEADER], '203.0.113.10');
    assert.equal(headers['x-forwarded-for'], '127.0.0.1');
}

if (import.meta.url === `file://${process.argv[1]}`) {
    run();
    console.log('admin-client-address.test.ts passed');
}
