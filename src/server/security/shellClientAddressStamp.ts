import http from 'node:http';
import https from 'node:https';
import { applyShellClientAddressHeader } from '@server/security/shellClientAddress';

const INSTALLED = Symbol.for('sheet-delver.shell-client-address-stamp');

function stamp(req: http.IncomingMessage): void {
    applyShellClientAddressHeader(req.headers, req.socket?.remoteAddress);
}

function wrapEmit(prototype: { emit: (event: string, ...args: unknown[]) => boolean }): void {
    const original = prototype.emit;
    prototype.emit = function wrappedServerEmit(this: unknown, event: string, ...args: unknown[]) {
        if (event === 'request' || event === 'upgrade') {
            const req = args[0];
            if (req && typeof req === 'object' && 'headers' in req && 'socket' in req) {
                stamp(req as http.IncomingMessage);
            }
        }
        return original.call(this, event, ...args);
    };
}

/**
 * Install a process-wide stamp so every request that reaches the Next.js
 * HTTP server, including those later rewritten to Core, carries the
 * observed TCP peer in a header the client cannot set.
 */
export function installShellClientAddressStamp(): void {
    const globalState = globalThis as typeof globalThis & { [INSTALLED]?: boolean };
    if (globalState[INSTALLED]) return;
    globalState[INSTALLED] = true;
    wrapEmit(http.Server.prototype);
    // https.Server extends http.Server in Node, but wrap both so a future
    // change to that inheritance cannot silently skip TLS listeners.
    if (https.Server.prototype.emit !== http.Server.prototype.emit) {
        wrapEmit(https.Server.prototype);
    }
}
