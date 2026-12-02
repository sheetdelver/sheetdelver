import rateLimit from 'express-rate-limit';
import type { AppConfig } from '@shared/interfaces';

export function createLoginLimiter(config: AppConfig) {
    return rateLimit({
        keyGenerator: req => req.clientAddress ?? 'unresolved',
        windowMs: config.security.rateLimit.windowMinutes * 60 * 1000,
        max: config.security.rateLimit.maxAttempts,
        skipSuccessfulRequests: true,
        message: {
            error: `Too many failed login attempts. Please try again after ${config.security.rateLimit.windowMinutes} minutes.`
        },
        standardHeaders: true,
        legacyHeaders: false,
        skip: () => !config.security.rateLimit.enabled || process.env.NODE_ENV === 'development',
    });
}

export function createAdminLoginLimiter(config: AppConfig) {
    const { windowMinutes, maxAttempts } = getAdminLoginRateLimitSettings(config);

    return rateLimit({
        keyGenerator: req => req.clientAddress ?? 'unresolved',
        windowMs: windowMinutes * 60 * 1000,
        max: maxAttempts,
        message: {
            error: `Too many admin login attempts. Please try again after ${windowMinutes} minutes.`
        },
        standardHeaders: true,
        legacyHeaders: false,
        // Local development is an operator-controlled environment. Keep the
        // production brute-force policy from interrupting iterative testing.
        skip: () => !config.security.rateLimit.enabled || !isAdminLoginProtectionEnabled(),
    });
}

export function createCspReportLimiter(config: AppConfig) {
    return rateLimit({
        keyGenerator: req => req.clientAddress ?? 'unresolved',
        windowMs: 60 * 1000,
        max: 60,
        message: { error: 'Too many CSP reports.' },
        standardHeaders: true,
        legacyHeaders: false,
        // Keep the project-wide rate-limit switch authoritative in development.
        skip: () => !config.security.rateLimit.enabled,
    });
}

/** Shared budget for module mutations, before authentication and filesystem work. */
export function createAdminModuleMutationLimiter(config: AppConfig) {
    return rateLimit({
        keyGenerator: req => req.clientAddress ?? 'unresolved',
        windowMs: 60 * 1000,
        max: 30,
        message: { error: 'Too many module changes. Please retry after the indicated delay.' },
        standardHeaders: true,
        legacyHeaders: false,
        // Status polling does not consume the mutation budget. Development keeps
        // this protection too; only the explicit global switch disables it.
        skip: req => !config.security.rateLimit.enabled || ['GET', 'HEAD', 'OPTIONS'].includes(req.method),
    });
}

export function getAdminLoginRateLimitSettings(config: AppConfig): { windowMinutes: number; maxAttempts: number } {
    const windowMinutes = Math.max(1, Math.floor(config.security.rateLimit.windowMinutes));
    const maxAttempts = Math.max(1, Math.floor(config.security.rateLimit.maxAttempts / 2));

    return { windowMinutes, maxAttempts };
}

/**
 * Admin brute-force controls are bypassed only in an explicitly development
 * process. The startup manager sets NODE_ENV for both supported run modes.
 */
export function isAdminLoginProtectionEnabled(
    env: Readonly<Record<string, string | undefined>> = process.env
): boolean {
    return env.NODE_ENV !== 'development';
}
