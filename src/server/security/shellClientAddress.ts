import { isIP } from 'node:net';
import type { AdminProxyConfig } from '@shared/interfaces';
import { isAdminClientAddressAllowed } from './adminNetwork';

/**
 * Address of the TCP peer that connected to the application shell.
 * The shell overwrites this on every request; Core trusts it only from
 * loopback (the Next.js rewrite proxy) and never consults client-supplied
 * X-Forwarded-For for admin network decisions.
 *
 * Next 16.4.6 rewrites `/api/admin` through httpxy without `xfwd`, so a
 * client-supplied X-Forwarded-For is forwarded unchanged and must not be
 * used as the allowlist address.
 */
export const SHELL_CLIENT_ADDRESS_HEADER = 'x-sheet-delver-client-address';

export function normalizeSocketAddress(address: string | undefined): string | undefined {
    if (!address) return undefined;
    const trimmed = address.trim();
    if (!trimmed) return undefined;
    const unscoped = trimmed.startsWith('::ffff:') ? trimmed.slice(7) : trimmed.split('%')[0];
    return unscoped || undefined;
}

export function isLoopbackAddress(address: string | undefined): boolean {
    const normalized = normalizeSocketAddress(address);
    if (!normalized) return false;
    if (normalized === '::1') return true;
    const family = isIP(normalized);
    if (family === 4) {
        const firstOctet = Number(normalized.split('.')[0]);
        return firstOctet === 127;
    }
    return false;
}

function parseSingleIp(value: string | undefined): string | undefined {
    const normalized = normalizeSocketAddress(value);
    if (!normalized || normalized.includes(',')) return undefined;
    return isIP(normalized) ? normalized : undefined;
}

/**
 * Resolve the client address used for admin CIDR checks.
 *
 * - A non-loopback socket peer is used as-is. That is a direct Core caller,
 *   so forwarded headers are ignored.
 * - A loopback Core peer must carry the shell stamp. Missing instrumentation
 *   must not become allowed loopback access. Local Admin calls use the shell.
 * - Only explicitly configured proxy peers may assert a visitor address, using
 *   the configured single-IP header. Missing/invalid assertions fail closed.
 *   Without a proxy configuration the shell's TCP peer is the client.
 */
export function resolveProxiedAdminClientAddress(input: {
    socketAddress: string | undefined;
    shellClientAddress: string | undefined;
    forwardedAddress?: string;
    proxy?: AdminProxyConfig;
}): string | undefined {
    const socketAddress = parseSingleIp(input.socketAddress);
    if (!socketAddress) return undefined;
    if (!isLoopbackAddress(socketAddress)) return socketAddress;

    const shellClientAddress = parseSingleIp(input.shellClientAddress);
    if (!shellClientAddress) return undefined;
    if (input.proxy && isAdminClientAddressAllowed(shellClientAddress, input.proxy.trustedNetworks)) {
        return parseSingleIp(input.forwardedAddress);
    }
    return shellClientAddress;
}

/** Always overwrite the stamped header with the observed TCP peer. */
export function applyShellClientAddressHeader(
    headers: Record<string, unknown>,
    socketAddress: string | undefined,
): void {
    const address = parseSingleIp(socketAddress);
    if (!address) {
        delete headers[SHELL_CLIENT_ADDRESS_HEADER];
        delete headers[SHELL_CLIENT_ADDRESS_HEADER.toUpperCase()];
        return;
    }
    headers[SHELL_CLIENT_ADDRESS_HEADER] = address;
}
