import type { Request, Response, NextFunction } from 'express';
import { logger } from '@shared/utils/logger';
import { getConfig } from '@server/core/config';
import { isAdminClientAddressAllowed } from '@server/security/adminNetwork';
import {
    SHELL_CLIENT_ADDRESS_HEADER,
    normalizeSocketAddress,
    resolveProxiedAdminClientAddress,
} from '@shared/security/shellClientAddress';

function readSingleHeader(req: Request, name: string): string | undefined {
    const value = req.headers[name];
    return typeof value === 'string' ? value : undefined;
}

/**
 * Enforce the configured client CIDRs.
 *
 * Direct Core callers are identified by a non-loopback socket and use that
 * peer only. Loopback callers are the Next.js shell rewrite (or a local
 * CLI). For those, use the shell-stamped address header, not
 * X-Forwarded-For: Next 16.4.6's httpxy rewrite does not enable `xfwd`, so
 * a client-supplied X-Forwarded-For is forwarded unchanged.
 */
export function requireAdminNetwork(req: Request, res: Response, next: NextFunction): void {
    const effectiveAddress = resolveProxiedAdminClientAddress({
        socketAddress: normalizeSocketAddress(req.socket.remoteAddress),
        shellClientAddress: readSingleHeader(req, SHELL_CLIENT_ADDRESS_HEADER),
        realIp: readSingleHeader(req, 'x-real-ip'),
    });

    if (!isAdminClientAddressAllowed(effectiveAddress, getConfig().security.adminAllowedNetworks)) {
        logger.warn(`Core Service | Blocked Admin API request from disallowed network address ${effectiveAddress}`);
        res.status(403).json({ error: 'Admin access restricted to configured networks' });
        return;
    }
    next();
}

function normalizeOrigin(value: string): string | undefined {
    try {
        return new URL(value).origin;
    } catch {
        return undefined;
    }
}

interface AdminOriginRequestHeaders {
    origin?: string;
    referer?: string;
    fetchSite?: string;
}

/** Pure policy helper kept separate so denial cases do not require server state. */
export function isAdminOriginRequestAllowed(
    headers: AdminOriginRequestHeaders,
    expectedOrigin: string,
): boolean {
    const requestOrigin = headers.origin ? normalizeOrigin(headers.origin) : undefined;
    const fetchSite = headers.fetchSite?.toLowerCase();
    const refererOrigin = headers.referer ? normalizeOrigin(headers.referer) : undefined;

    if (requestOrigin !== undefined) {
        return requestOrigin === expectedOrigin;
    }
    if (fetchSite !== undefined && fetchSite !== 'none') {
        return refererOrigin === expectedOrigin;
    }
    return true;
}

/**
 * Browser requests must arrive through the configured local admin origin.
 * Origin-less callers still pass network and normal admin authentication.
 */
export function requireAdminOrigin(req: Request, res: Response, next: NextFunction): void {
    const expectedOrigin = getConfig().app.adminOrigin;
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    const referer = typeof req.headers.referer === 'string' ? req.headers.referer : undefined;
    const fetchSite = typeof req.headers['sec-fetch-site'] === 'string' ? req.headers['sec-fetch-site'] : undefined;

    if (!isAdminOriginRequestAllowed({ origin, referer, fetchSite }, expectedOrigin)) {
        logger.warn(`Core Service | Blocked Admin API request outside configured origin: ${origin || referer || fetchSite}`);
        res.status(403).json({ error: 'Admin access restricted to the configured local origin' });
        return;
    }
    next();
}
