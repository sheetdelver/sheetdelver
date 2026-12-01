import type { AppConfig, AdminProxyConfig } from '@shared/interfaces';
import { isAdminClientAddressAllowed, parseAdminProxyConfig } from './adminNetwork';
import { SHELL_CLIENT_ADDRESS_HEADER, resolveProxiedAdminClientAddress } from './shellClientAddress';

interface ClientAddressRequest {
    headers: Record<string, string | string[] | undefined>;
    socket: { remoteAddress?: string };
}

export function readSingleHeader(headers: ClientAddressRequest['headers'], name: string): string | undefined {
    const value = headers[name];
    return typeof value === 'string' ? value : value === undefined ? undefined : '';
}

export function parseClientProxies(value: unknown): AdminProxyConfig[] | undefined {
    if (value === undefined) return undefined;
    if (!Array.isArray(value)) throw new Error('security.client-proxies must be a list of proxy definitions');
    return value.map((entry, index) => {
        const parsed = parseAdminProxyConfig(entry, `security.client-proxies[${index}]`);
        if (!parsed) throw new Error('security.client-proxies entries must define trusted-networks and client-ip-header');
        return parsed;
    });
}

/** One verified identity for HTTP limits, audit records and socket admission. */
export function resolveClientAddress(request: ClientAddressRequest, proxies: readonly AdminProxyConfig[] = []): string | undefined {
    const input = {
        socketAddress: request.socket.remoteAddress,
        shellClientAddress: readSingleHeader(request.headers, SHELL_CLIENT_ADDRESS_HEADER),
    };
    const peer = resolveProxiedAdminClientAddress(input);
    if (!peer) return undefined;
    const matching = proxies.filter(proxy => isAdminClientAddressAllowed(peer, proxy.trustedNetworks));
    // Ambiguous policy must not let the caller choose the asserted identity.
    if (matching.length > 1) return undefined;
    const proxy = matching[0];
    return resolveProxiedAdminClientAddress({ ...input, proxy,
        forwardedAddress: proxy ? readSingleHeader(request.headers, proxy.clientIpHeader) : undefined,
    });
}

export function resolveHttpClientAddress(request: ClientAddressRequest & { path: string }, config: AppConfig): string | undefined {
    // Private Admin trust is scoped to its own routes. Public ingress uses the
    // separately configured list (e.g. a local Cloudflare Tunnel connector).
    const admin = /^\/admin(?:\/|$)/i.test(request.path);
    return resolveClientAddress(request, admin
        ? (config.security.adminProxy ? [config.security.adminProxy] : [])
        : config.security.clientProxies);
}
