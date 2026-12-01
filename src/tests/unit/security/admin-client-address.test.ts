import { strict as assert } from 'node:assert';
import {
    SHELL_CLIENT_ADDRESS_HEADER, applyShellClientAddressHeader,
    isLoopbackAddress, normalizeSocketAddress, resolveProxiedAdminClientAddress as resolve,
} from '@server/security/shellClientAddress';
import { parseAdminProxyConfig, isAdminClientAddressAllowed } from '@server/security/adminNetwork';

export function run(): void {
    assert.equal(normalizeSocketAddress('::ffff:10.0.0.8'), '10.0.0.8');
    assert.equal(normalizeSocketAddress('::1%lo'), '::1');
    for (const address of ['127.0.0.1', '127.4.5.6', '::1', '::ffff:127.0.0.1']) assert.equal(isLoopbackAddress(address), true);
    assert.equal(isLoopbackAddress('10.0.0.8'), false);

    const proxy = parseAdminProxyConfig({
        'trusted-networks': ['127.0.0.1/32', '::1/128', '10.10.80.5/32'],
        'client-ip-header': 'x-real-ip',
    })!;
    assert.equal(parseAdminProxyConfig(undefined), undefined);
    assert.equal(parseAdminProxyConfig({
        'trusted-networks': ['127.0.0.1/32'], 'client-ip-header': 'cf-connecting-ip',
    })?.clientIpHeader, 'cf-connecting-ip');
    for (const invalid of [null, [], {}, { 'trusted-networks': [] },
        { 'trusted-networks': ['127.0.0.1/32'], 'client-ip-header': 'x-forwarded-for' },
        { 'trusted-networks': ['hostname'], 'client-ip-header': 'x-real-ip' },
        { 'trusted-networks': ['127.0.0.1/99'], 'client-ip-header': 'x-real-ip' },
        { 'trusted-networks': [123], 'client-ip-header': 'x-real-ip' }]) {
        assert.throws(() => parseAdminProxyConfig(invalid));
    }

    // A direct remote Core caller cannot assert a different TCP peer.
    assert.equal(resolve({ socketAddress: '203.0.113.4', shellClientAddress: '127.0.0.1',
        forwardedAddress: '127.0.0.1', proxy }), '203.0.113.4');
    assert.equal(resolve({ socketAddress: undefined, shellClientAddress: '127.0.0.1' }), undefined);
    // Missing shell instrumentation is a denial, never a local-access fallback.
    assert.equal(resolve({ socketAddress: '127.0.0.1', shellClientAddress: undefined }), undefined);

    // Direct access through the shell works; forwarding headers have no implicit trust.
    assert.equal(resolve({ socketAddress: '127.0.0.1', shellClientAddress: '127.0.0.1',
        forwardedAddress: '203.0.113.4' }), '127.0.0.1');
    assert.equal(resolve({ socketAddress: '127.0.0.1', shellClientAddress: '10.10.20.12',
        forwardedAddress: '127.0.0.1', proxy }), '10.10.20.12');

    // Both same-host and separate LAN proxies require one valid visitor address.
    const allowed = ['127.0.0.0/8', '::1/128', '10.10.20.0/24', '10.10.80.0/24'];
    for (const peer of ['127.0.0.1', '::ffff:127.0.0.1', '::1', '10.10.80.5']) {
        for (const invalid of [undefined, '', 'not-an-ip', '127.0.0.1:1234', '203.0.113.4, 127.0.0.1']) {
            const address = resolve({ socketAddress: '127.0.0.1', shellClientAddress: peer, forwardedAddress: invalid, proxy });
            assert.equal(address, undefined);
            assert.equal(isAdminClientAddressAllowed(address, allowed), false);
        }
        const outside = resolve({ socketAddress: '127.0.0.1', shellClientAddress: peer, forwardedAddress: '203.0.113.4', proxy });
        assert.equal(outside, '203.0.113.4');
        assert.equal(isAdminClientAddressAllowed(outside, allowed), false);
        const inside = resolve({ socketAddress: '127.0.0.1', shellClientAddress: peer, forwardedAddress: '10.10.20.12', proxy });
        assert.equal(isAdminClientAddressAllowed(inside, allowed), true);
    }
    for (const invalid of ['', 'not-an-ip', '127.0.0.1:1234', '10.0.0.8, 127.0.0.1']) {
        assert.equal(resolve({ socketAddress: '127.0.0.1', shellClientAddress: invalid, proxy }), undefined);
    }

    const headers: Record<string, unknown> = {
        [SHELL_CLIENT_ADDRESS_HEADER]: '127.0.0.1', 'x-forwarded-for': '127.0.0.1',
    };
    applyShellClientAddressHeader(headers, '::ffff:203.0.113.10');
    assert.equal(headers[SHELL_CLIENT_ADDRESS_HEADER], '203.0.113.10');
    // The raw header can remain for other consumers; Admin never consults it.
    assert.equal(headers['x-forwarded-for'], '127.0.0.1');
    applyShellClientAddressHeader(headers, undefined);
    assert.equal(headers[SHELL_CLIENT_ADDRESS_HEADER], undefined);
}

if (import.meta.url === `file://${process.argv[1]}`) {
    run();
    console.log('admin-client-address.test.ts passed');
}
