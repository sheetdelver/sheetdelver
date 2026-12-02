import type { NativeRequirementsResult } from '@shared/contracts/systemRequirements';
import type { CompendiumAvailabilityDiagnostic } from '@shared/contracts/compendiumRequirements';
import type { CompendiumSelectionReview } from '@shared/contracts/compendiumSelections';
/**
 * Admin API Client
 *
 * Typed API client for the admin panel. Centralizes all admin API access,
 * handles cookie authentication, CSRF tokens, and 401 session expiry.
 *
 * Usage:
 *   import { fetchModuleLifecycle, postWorldAction } from '../lib/adminApi';
 *   const result = await fetchModuleLifecycle();
 *   if (result.ok) { ... result.data ... }
 */

// ─── Types ─────────────────────────────────────────────────────────
import { ModuleSourceCategory, ModuleSourceKind, ManagerAction } from '@shared/types/modules';

let activeAdminCsrfToken: string | null = null;

/** Keep the non-secret anti-CSRF value in memory; never persist auth state. */
export function setAdminCsrfToken(token: string | null): void {
    activeAdminCsrfToken = token;
}

/** Standard result wrapper for all admin API calls. */
export interface AdminApiResult<T> {
    ok: boolean;
    status: number;
    data: T | null;
    error: string | null;
    /** True if the session has expired (401). Components should redirect to login. */
    sessionExpired: boolean;
}

/** Admin-renderable lifecycle diagnostics from manifest, compatibility, and artifact health checks. */
export interface ModuleLifecycleValidationInfo {
    manifestValid: boolean;
    diagnostics: Array<{ code: string; message: string; severity: string }>;
}

/** Per-source state for split local/managed cards; mirrors the server sourceStates payload. */
export interface ModuleLifecycleSourceStateInfo {
    status: string;
    reason?: string;
    enabled: boolean;
    health?: {
        errorCount: number;
        lastError: string;
        lastErrorAt: number;
    };
    validation?: ModuleLifecycleValidationInfo;
}

/** Module lifecycle info returned by GET /admin/lifecycle */
export interface ModuleLifecycleInfo {
    contentSelections?: CompendiumSelectionReview;
    contentAvailability?: CompendiumAvailabilityDiagnostic[];
    contentWorldId?: string | null;
    nativeRequirements?: NativeRequirementsResult;
    supportedSystems?: string[];
    moduleId: string;
    title: string;
    directory: string;
    activeSource?: ModuleSourceCategory;
    localDirectory?: string;
    localDirectoryPresent?: boolean;
    /** Fixed managed-install path (`<DATA_DIR>/modules/<id>`), independent of active source. */
    managedDirectory?: string;
    localEnabled?: boolean;
    managedEnabled?: boolean;
    enabled: boolean;
    status: string;
    experimental: boolean;
    managed: boolean;
    managedDirectoryPresent?: boolean;
    reason?: string;
    health?: {
        errorCount: number;
        lastError?: string;
        lastErrorAt?: number;
    };
    validation?: ModuleLifecycleValidationInfo;
    sourceStates?: {
        local?: ModuleLifecycleSourceStateInfo;
        managed?: ModuleLifecycleSourceStateInfo;
    };
    artifact?: {
        version: string;
        source: string;
        installedAt: number;
        integrity?: string;
        signature?: string;
        sourceProfileId?: string;
        updatePolicy?: {
            locked: boolean;
            pinnedVersion?: string;
        };
    };
}

/** Module lifecycle list response */
export interface ModuleLifecycleResponse {
    success: boolean;
    modules: ModuleLifecycleInfo[];
}

/** Admin status response (superset of public status) */
export interface AdminStatusResponse {
    maintenance?: { phase: string; message: string } | null;
    connected: boolean;
    initialized: boolean;
    isConfigured: boolean;
    url?: string;
    debug?: { enabled: boolean; level: number };
    system?: {
        id: string;
        version: string;
        worldTitle: string;
        status: string;
        users?: { total: number; active: number };
    };
    users?: Array<{ name: string; _id: string }>;
    socket?: boolean;
    worldState?: string;
    userId?: string;
    isExplicit?: boolean;
    discoveredUserId?: string;
    /** Server runtime environment, for the admin top-bar badge. */
    environment?: 'development' | 'production';
}

/** Response from GET /admin/auth/me — the authenticated operator identity. */
export interface AdminMeResponse {
    success: boolean;
    adminId: string | null;
    csrfToken: string | null;
}

/** World entry from GET /admin/worlds */
export interface WorldEntry {
    id: string;
    title: string;
    description?: string;
    system?: string;
    active?: boolean;
}

/** Cache state from GET /admin/cache */
export interface CacheStateResponse {
    currentWorldId?: string;
    worlds: Record<string, WorldEntry>;
    [key: string]: unknown;
}

/**
 * Audit event from GET /admin/audit. Mirrors the server `AdminAuditEvent`
 * (src/server/security/adminAuditLog.ts): `timestamp` is an ISO-8601 string and
 * there is no separate `action`/`details` field — the action is derived from
 * method + path by the viewer.
 */
export interface AdminAuditEvent {
    eventId: string;
    timestamp: string;
    adminId: string;
    method: string;
    path: string;
    statusCode: number;
    outcome: string;
    ip: string;
    userAgent?: string;
    durationMs?: number;
}

/** Audit log response */
export interface AuditLogResponse {
    success: boolean;
    count: number;
    events: AdminAuditEvent[];
}

/** Manager operation result */
export interface ManagerOperationResult {
    success: boolean;
    moduleId: string;
    operation: string;
    previousStatus?: string;
    newStatus?: string;
    error?: string;
    errorCode?: string;
    restartScheduled?: boolean;
    violations?: Array<{ code: string; message: string }>;
}

/** Dry-run preview result */
export interface DryRunPreviewResult {
    allowed: boolean;
    moduleId: string;
    operation: string;
    trustPolicy?: {
        tier: string;
        allowed: boolean;
        reason?: string;
    };
    permissions?: {
        current: Record<string, unknown>;
        requested: Record<string, unknown>;
        /** Legacy field name: true means declared access changed, not that a sandbox grants access. */
        escalationRequired: boolean;
    };
    compatibility?: {
        compatible: boolean;
        diagnostics: Array<{ code: string; message: string; severity: string }>;
    };
    dependencies?: {
        satisfied: boolean;
        missing: string[];
        conflicts: string[];
    };
    [key: string]: unknown;
}

/** World action result */
export interface WorldActionResult {
    success: boolean;
    message?: string;
    error?: string;
}

// ─── Source Profiles ───────────────────────────────────────────────

export interface SourceProfile {
    id: string;
    name: string;
    kind: ModuleSourceKind;
    baseUrl: string;
    enabled: boolean;
    priority: number;
    trustTier?: string;
    createdAt: number;
    updatedAt: number;
}

export interface SourceProfileWrite {
    name: string;
    baseUrl: string;
    enabled: boolean;
    priority: number;
}

export interface SourceProfileResponse {
    success: boolean;
    profiles?: SourceProfile[];
    profile?: SourceProfile;
}

export interface SourceProfileTestResponse {
    success: boolean;
    state?: 'fresh' | 'cached' | 'stale' | 'error';
    sourceName?: string;
    moduleCount?: number;
    error?: string;
}

export interface ModuleCatalogEntry {
    moduleId: string;
    title: string;
    repository: string;
    manifest: string;
    description?: string;
    tags?: string[];
}

export interface CatalogSource {
    id: string;
    name: string;
    priority: number;
    trustTier: string;
}

export interface CatalogModuleListing {
    moduleId: string;
    entry: ModuleCatalogEntry;
    source: CatalogSource;
    alternatives: CatalogSource[];
}

export interface CatalogResponse {
    success: boolean;
    modules: Record<string, CatalogModuleListing>;
    conflicts: Array<{
        moduleId: string;
        selectedSourceId: string;
        shadowedSourceIds: string[];
    }>;
    sources: Array<{
        sourceId: string;
        sourceName: string;
        sourceUrl: string;
        state: 'fresh' | 'cached' | 'stale' | 'error';
        fetchedAt?: number;
        error?: string;
    }>;
}

export interface PublicReleaseSummary {
    moduleId: string;
    version: string;
    manifestUrl: string;
    artifactUrl: string;
    archiveSize: number;
    integrity: string;
    trustTier: string;
}

export interface CatalogReleaseResponse {
    success: boolean;
    sourceId: string;
    release: PublicReleaseSummary;
    historyAvailable: boolean;
    historyUrl: string;
    historyError?: string;
    releases: Array<{ version: string }>;
}

export interface CatalogDryRunResult {
    migration?: {
        id: string;
        expiresAt: number;
        artifactDigest: string;
        candidateVersion: string;
        plan: { checked: number; operations: Array<{ stepId: string; uuid: string; updates: Record<string, unknown> }>;
            exclusions: string[]; digest?: string; world: { identity: { worldId: string; systemVersion: string;
                instanceId?: string; systemId?: string; foundryGeneration?: number; foundryBuild?: string; contextRevision?: number } } };
    };
    success: true;
    operation: 'dry-run-install' | 'dry-run-upgrade';
    wouldProceed: boolean;
    blockingReasons: string[];
    release?: PublicReleaseSummary;
    archive?: {
        title: string;
        version: string;
        archiveSize: number;
        integrity: string;
        warnings: string[];
        localSourceCollision: boolean;
        activeSource?: string;
    };
    governance?: {
        manifestGate: { allowed: boolean; mode: string; reason?: string };
        trustPolicy?: {
            allowed: boolean;
            requiresAdminOverride: boolean;
            effectiveTier: string;
            minimumRequiredTier: string;
            reason?: string;
        };
        artifactVerification: { verified: boolean; status: string; reason?: string };
        permissionDelta?: {
            escalated: boolean;
            escalations: Array<{ change: string }>;
        };
        dependencyImpact?: { canProceed: boolean };
    };
}

export interface ModuleUpdatePolicyResponse {
    success: boolean;
    moduleId: string;
    installedVersion: string;
    sourceProfileId?: string;
    updatePolicy: {
        locked: boolean;
        pinnedVersion?: string;
    };
}

// ─── Path Helper ───────────────────────────────────────────────────

/** Constructs the full admin API path from a relative path. */
export function adminApiPath(path: string): string {
    return `/api/admin${path.startsWith('/') ? path : `/${path}`}`;
}

// ─── Core Fetch Wrapper ────────────────────────────────────────────

/**
 * Typed fetch wrapper for admin API calls.
 * Uses the HttpOnly same-origin session cookie and attaches the in-memory CSRF
 * token to privileged mutations.
 * Handles 401 (session expired) responses.
 *
 * @param path - Relative admin API path (e.g., '/lifecycle')
 * @param options - Optional fetch options (method, body, etc.)
 * @returns Typed result with ok/data/error/sessionExpired
 */
export async function adminFetch<T>(
    path: string,
    options: RequestInit = {}
): Promise<AdminApiResult<T>> {
    // Build headers without exposing or reconstructing the session credential.
    const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(options.headers as Record<string, string> || {}),
    };

    if (activeAdminCsrfToken) {
        headers['X-Admin-CSRF-Token'] = activeAdminCsrfToken;
    }

    try {
        const response = await fetch(adminApiPath(path), {
            ...options,
            credentials: 'same-origin',
            headers,
        });

        // Handle session expiry
        if (response.status === 401) {
            return {
                ok: false,
                status: 401,
                data: null,
                error: 'Session expired. Please log in again.',
                sessionExpired: true,
            };
        }

        // Parse response body
        const data = await response.json().catch(() => null);

        if (!response.ok) {
            return {
                ok: false,
                status: response.status,
                data: null,
                error: data?.error || `Request failed with status ${response.status}`,
                sessionExpired: false,
            };
        }

        return {
            ok: true,
            status: response.status,
            data: data as T,
            error: null,
            sessionExpired: false,
        };
    } catch (err) {
        return {
            ok: false,
            status: 0,
            data: null,
            error: err instanceof Error ? err.message : 'Network error',
            sessionExpired: false,
        };
    }
}

// ─── API Functions ─────────────────────────────────────────────────

/** Fetch admin system status (enriched with socket/world state). */
export function fetchAdminStatus() {
    return adminFetch<AdminStatusResponse>('/status');
}

/** Fetch the authenticated admin's identity (used to restore identity after reload). */
export function fetchAdminMe() {
    return adminFetch<AdminMeResponse>('/auth/me');
}

/** Fetch module lifecycle list with full details. */
export function fetchModuleLifecycle() {
    return adminFetch<ModuleLifecycleResponse>('/lifecycle');
}

/** Fetch available Foundry worlds. */
export function fetchWorlds() {
    return adminFetch<WorldEntry[]>('/worlds');
}

/** Fetch current cache state. */
export function fetchCacheState() {
    return adminFetch<CacheStateResponse>('/cache');
}

/** Fetch admin audit log events (newest first). */
export function fetchAuditLog(limit: number = 100) {
    return adminFetch<AuditLogResponse>(`/audit?limit=${limit}`);
}

/**
 * Execute a module lifecycle action (enable/disable).
 *
 * @param moduleId - Target module ID
 * @param action - 'enable' or 'disable'
 * @param body - Optional request body (e.g., { reason: '...' })
 */
export function postLifecycleAction(
    moduleId: string,
    action: typeof ManagerAction.Enable | typeof ManagerAction.Disable,
    body?: Record<string, unknown>
) {
    return adminFetch<ManagerOperationResult>(`/lifecycle/${moduleId}/${action}`, {
        method: 'POST',
        body: JSON.stringify(body || {}),
    });
}

/** Switch a module between its local dev version and managed install. */
export function postSwitchSource(moduleId: string, source: ModuleSourceCategory) {
    return adminFetch<{ success: boolean; activeSource: string; error?: string }>(
        `/lifecycle/${moduleId}/switch-source`,
        { method: 'POST', body: JSON.stringify({ source }) }
    );
}

/**
 * Execute a manager operation (install/uninstall/upgrade/validate).
 *
 * @param moduleId - Target module ID
 * @param action - Manager operation to perform
 * @param body - Optional request body (source, version, permissions, etc.)
 */
export function postManagerAction(
    moduleId: string,
    action: typeof ManagerAction.Install | typeof ManagerAction.Uninstall | typeof ManagerAction.Upgrade | typeof ManagerAction.Validate,
    body?: Record<string, unknown>
) {
    return adminFetch<ManagerOperationResult>(`/manager/${moduleId}/${action}`, {
        method: 'POST',
        body: JSON.stringify(body || {}),
    });
}

/**
 * Execute a dry-run preview for install or upgrade.
 *
 * @param moduleId - Target module ID
 * @param action - 'install' or 'upgrade'
 * @param body - Request body with source, version, permissions, etc.
 */
export function postDryRun(
    moduleId: string,
    action: typeof ManagerAction.Install | typeof ManagerAction.Upgrade,
    body?: Record<string, unknown>
) {
    return adminFetch<DryRunPreviewResult>(`/manager/${moduleId}/dry-run/${action}`, {
        method: 'POST',
        body: JSON.stringify(body || {}),
    });
}

/**
 * Execute a world management action.
 *
 * @param action - 'launch', 'shutdown', or 'retry'
 * @param body - Optional request body (e.g., { worldId: '...' } for launch)
 */
export function postWorldAction(
    action: 'launch' | 'shutdown' | 'retry',
    body?: Record<string, unknown>
) {
    // Map action to the correct endpoint path
    const pathMap: Record<string, string> = {
        launch: '/world/launch',
        shutdown: '/world/shutdown',
        retry: '/world/retry',
    };

    return adminFetch<WorldActionResult>(pathMap[action], {
        method: 'POST',
        body: JSON.stringify(body || {}),
    });
}

export function fetchSourceProfiles() {
    return adminFetch<SourceProfileResponse>('/sources');
}

export function createSourceProfile(profile: Partial<SourceProfileWrite>) {
    return adminFetch<SourceProfileResponse>('/sources', {
        method: 'POST',
        body: JSON.stringify(profile),
    });
}

export function updateSourceProfile(id: string, updates: Partial<SourceProfileWrite>) {
    return adminFetch<SourceProfileResponse>(`/sources/${id}`, {
        method: 'PUT',
        body: JSON.stringify(updates),
    });
}

export function deleteSourceProfile(id: string) {
    return adminFetch<{ success: boolean; error?: string }>(`/sources/${id}`, {
        method: 'DELETE',
    });
}

export function testSourceProfile(id: string) {
    return adminFetch<SourceProfileTestResponse>(`/sources/${id}/test`, {
        method: 'POST',
    });
}

export function fetchCatalog(refresh = false) {
    return adminFetch<CatalogResponse>(`/catalog${refresh ? '?refresh=true' : ''}`);
}

export function fetchCatalogRelease(sourceId: string, moduleId: string, version?: string) {
    const query = version ? `?version=${encodeURIComponent(version)}` : '';
    return adminFetch<CatalogReleaseResponse>(
        `/sources/${encodeURIComponent(sourceId)}/modules/${encodeURIComponent(moduleId)}/release${query}`,
    );
}

export function postCatalogDryRun(
    sourceId: string,
    moduleId: string,
    operation: 'install' | 'upgrade',
    body: Record<string, unknown> = {},
) {
    return adminFetch<CatalogDryRunResult>(
        `/sources/${encodeURIComponent(sourceId)}/modules/${encodeURIComponent(moduleId)}/dry-run/${operation}`,
        { method: 'POST', body: JSON.stringify(body) },
    );
}

export function postCatalogOperation(
    sourceId: string,
    moduleId: string,
    operation: 'install' | 'upgrade',
    body: Record<string, unknown> = {},
) {
    return adminFetch<ManagerOperationResult>(
        `/sources/${encodeURIComponent(sourceId)}/modules/${encodeURIComponent(moduleId)}/${operation}`,
        { method: 'POST', body: JSON.stringify(body) },
    );
}

export function fetchModuleUpdatePolicy(moduleId: string) {
    return adminFetch<ModuleUpdatePolicyResponse>(
        `/manager/${encodeURIComponent(moduleId)}/update-policy`,
    );
}

export function updateModuleUpdatePolicy(
    moduleId: string,
    updates: { locked?: boolean; pinnedVersion?: string | null },
) {
    return adminFetch<ModuleUpdatePolicyResponse>(
        `/manager/${encodeURIComponent(moduleId)}/update-policy`,
        { method: 'PUT', body: JSON.stringify(updates) },
    );
}

/** Revokes the current admin session server-side. Call before clearing local auth state. */
export function postLogout() {
    return adminFetch<{ success: boolean; message?: string }>('/auth/logout', {
        method: 'POST',
    });
}

/** Triggers a graceful Core Service restart. The process supervisor (PM2, systemd, etc.) restarts it. */
export function postServerRestart() {
    return adminFetch<{ success: boolean; message?: string; restartScheduled?: boolean }>('/server/restart', {
        method: 'POST',
    });
}

/** Rediscover disk sources without deleting files or migration evidence. */
export function rescanModules() {
    return adminFetch<ManagerOperationResult>('/modules/rescan', { method: 'POST', body: '{}' });
}
export function forgetLocalModule(moduleId: string) {
    return adminFetch<ManagerOperationResult>(`/modules/${encodeURIComponent(moduleId)}/forget-local`, { method: 'POST', body: '{}' });
}
