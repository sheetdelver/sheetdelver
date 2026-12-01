import type { AdminProxyConfig } from '@shared/interfaces';
import { resolveClientAddress } from './clientAddress';
import type { Socket } from 'socket.io';
import { logger } from '@shared/utils/logger';

export const SOCKET_TRANSPORT_LIMITS = {
    maxHttpBufferSize: 256 * 1024,
    connectTimeout: 10_000,
    pingInterval: 25_000,
    pingTimeout: 20_000,
    perMessageDeflate: false,
} as const;

export const SOCKET_CONNECTION_RATE_LIMIT = {
    windowMs: 60_000,
    maxAttempts: 30,
} as const;

interface SocketAddressLike {
    handshake?: {
        address?: string;
        headers?: Record<string, string | string[] | undefined>;
    };
    conn?: { remoteAddress?: string };
}

interface ConnectionWindow {
    startedAt: number;
    attempts: number;
}

export function resolveSocketClientAddress(socket: SocketAddressLike, proxies: readonly AdminProxyConfig[] = []): string {
    return resolveClientAddress({
        socket: { remoteAddress: socket.conn?.remoteAddress || socket.handshake?.address },
        headers: socket.handshake?.headers ?? {},
    }, proxies) ?? 'unresolved';
}

interface SocketConnectionLimiterOptions {
    windowMs?: number;
    maxAttempts?: number;
    now?: () => number;
    proxies?: readonly AdminProxyConfig[];
    maxBuckets?: number;
}

/**
 * Bound Socket.IO handshakes per effective client address. The limiter is
 * intentionally transport-only and does not alter guest/authenticated rooms.
 */
export function createSocketConnectionLimiter(options: SocketConnectionLimiterOptions = {}) {
    const windowMs = options.windowMs ?? SOCKET_CONNECTION_RATE_LIMIT.windowMs;
    const maxAttempts = options.maxAttempts ?? SOCKET_CONNECTION_RATE_LIMIT.maxAttempts;
    const now = options.now ?? Date.now;
    const windows = new Map<string, ConnectionWindow>();
    let evaluations = 0;

    return (socket: Socket, next: (error?: Error) => void): void => {
        const timestamp = now();
        const address = resolveSocketClientAddress(socket, options.proxies);
        const current = windows.get(address);
        const active = current && timestamp - current.startedAt < windowMs
            ? current
            : { startedAt: timestamp, attempts: 0 };
        active.attempts += 1;
        // New asserted visitors cannot grow the map without bound within a window.
        const maxBuckets = options.maxBuckets ?? 10_000;
        if (!current && windows.size >= maxBuckets) {
            for (const [key, entry] of windows) {
                if (timestamp - entry.startedAt >= windowMs) windows.delete(key);
            }
            if (windows.size >= maxBuckets) {
                next(new Error('Socket admission capacity reached'));
                return;
            }
        }
        windows.set(address, active);

        // Periodic expiration keeps the process-local map bounded without a timer.
        evaluations += 1;
        if (evaluations % 100 === 0) {
            for (const [key, entry] of windows) {
                if (timestamp - entry.startedAt >= windowMs) windows.delete(key);
            }
        }

        if (active.attempts > maxAttempts) {
            logger.warn(`App Socket | Connection rate limit exceeded for ${address}`);
            const error = new Error('Too many socket connection attempts');
            (error as Error & { data?: unknown }).data = { code: 'socket-rate-limited' };
            next(error);
            return;
        }
        next();
    };
}
