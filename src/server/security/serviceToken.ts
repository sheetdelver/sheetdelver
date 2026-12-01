import { timingSafeEqual } from 'node:crypto';

/**
 * Compare a presented bearer token with the configured service token.
 * Length mismatches return false after a dummy compare so the check does
 * not short-circuit only on `===`.
 */
export function isMatchingServiceToken(
    provided: string | undefined,
    expected: string | undefined,
): boolean {
    if (!provided || !expected) return false;
    const actual = Buffer.from(provided);
    const configured = Buffer.from(expected);
    if (actual.length !== configured.length) {
        timingSafeEqual(configured, configured);
        return false;
    }
    return timingSafeEqual(actual, configured);
}
