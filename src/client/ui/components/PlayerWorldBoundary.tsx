'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useFoundry } from '@client/ui/context/FoundryContext';
import { useRealtime } from '@client/ui/context/RealtimeContext';
import { useSession } from '@client/ui/context/SessionContext';
import { useUI } from '@client/ui/context/UIContext';
import { LoadingScreen } from '@client/ui/main/components/LoadingScreen';
import { LoginView } from '@client/ui/main/views/LoginView';
import { SetupView } from '@client/ui/main/views/SetupView';
import { WorldClosedView } from '@client/ui/main/views/WorldClosedView';
import LoadingModal from '@client/ui/components/LoadingModal';
import { decidePlayerBoundary, shouldResetPlayerRouteWorld } from './playerWorldBoundaryPolicy';
import { DialogInteractionContext } from './dialogEnvironment';

const ROUTE_WORLD_KEY = 'sd-player-route-world';

/** One presentation owner for every player route; server routes still authorize every action. */
export function PlayerWorldBoundary({ children }: { children: ReactNode }) {
    const { step, users, system, worldId, appVersion, handleLogin } = useFoundry();
    const { token, currentUserId, sessionEpoch } = useSession();
    const { linkState, maintenance } = useRealtime();
    const { resetUI } = useUI();
    const router = useRouter();
    const pathname = usePathname();
    // Non-credential, tab-local route ownership survives a runtime/page reload.
    const [routeWorldId, setRouteWorldId] = useState<string | null>(() => {
        try { return window.sessionStorage.getItem(ROUTE_WORLD_KEY); } catch { return null; }
    });
    const routeWorldChanged = shouldResetPlayerRouteWorld(routeWorldId, worldId ?? null, pathname);
    useEffect(() => {
        if (!worldId || !pathname) return;
        if (routeWorldChanged) {
            resetUI();
            router.replace('/');
            // Keep the old owner until navigation completes; children must not
            // mount under the new session while the old URL is still present.
            return;
        }
        setRouteWorldId(worldId);
        try { window.sessionStorage.setItem(ROUTE_WORLD_KEY, worldId); } catch { /* In-memory ownership still applies. */ }
    }, [worldId, pathname, routeWorldChanged, router, resetUI]);
    const [mountedScope, setMountedScope] = useState<string | null>(null);
    const [loginLoading, setLoginLoading] = useState(false);
    const [prolonged, setProlonged] = useState(false);
    const overlayRef = useRef<HTMLDivElement>(null);
    const worldUnavailable = step === 'world-unavailable';
    const maintenanceNotice = maintenance && !['initializing', 'refreshing'].includes(maintenance.phase);

    const currentScope = worldId && currentUserId
        ? JSON.stringify([worldId, currentUserId, sessionEpoch]) : null;
    const { ready, terminal, retainPage, blocked } = decidePlayerBoundary({
        step, linkState, hasSessionMarker: !!token, currentScope, mountedScope, routeWorldChanged,
    });

    useEffect(() => {
        if (terminal || (currentScope && mountedScope && currentScope !== mountedScope)) {
            setMountedScope(null);
        } else if (ready && currentScope) {
            setMountedScope(currentScope);
        }
    }, [terminal, ready, currentScope, mountedScope]);

    useEffect(() => {
        if (terminal) resetUI();
    }, [terminal, resetUI]);

    useEffect(() => {
        if (!blocked || worldUnavailable) {
            setProlonged(false);
            return;
        }
        const timer = setTimeout(() => setProlonged(true), 15_000);
        return () => clearTimeout(timer);
    }, [blocked, worldUnavailable]);

    useEffect(() => {
        if (blocked || worldUnavailable || linkState === 'unavailable') overlayRef.current?.focus();
    }, [blocked, worldUnavailable, linkState]);

    const onLogin = async (username: string, password: string) => {
        setLoginLoading(true);
        try {
            await handleLogin(username, password);
        } catch {
            // SessionProvider already reports the login error.
        } finally {
            setLoginLoading(false);
        }
    };

    const stateView = () => {
        if (step === 'setup') return <SetupView appVersion={appVersion || ''} />;
        if (step === 'world-closed') return <WorldClosedView system={system} appVersion={appVersion || ''} />;
        if (worldUnavailable || linkState === 'unavailable') return null;
        if (step === 'login' && (linkState === 'guest' || linkState === 'ready')) {
            return <LoginView users={users} system={system} onLogin={onLogin} loading={loginLoading} />;
        }
        if (ready) return <LoadingModal message="Opening world..." theme={system?.componentStyles?.loadingModal} />;
        if (step === 'dashboard') return <LoadingModal message="Checking world..." theme={system?.componentStyles?.loadingModal} />;
        return <LoadingScreen step={step} system={system} />;
    };

    return (
        <>
            {retainPage ? (
                <div key={mountedScope} inert={blocked} aria-hidden={blocked} className={blocked ? 'pointer-events-none' : undefined}>
                    <DialogInteractionContext.Provider value={!blocked}>
                        {children}
                    </DialogInteractionContext.Provider>
                </div>
            ) : (
                <main className="sd-ui-page p-4 sm:p-8 font-sans flex flex-col" data-step={step}>
                    {stateView()}
                    {step === 'login' && loginLoading && (
                        <LoadingModal message="Logging in..." theme={system?.componentStyles?.loadingModal} />
                    )}
                    {step === 'login' && linkState !== 'guest' && linkState !== 'ready' && (
                        <LoadingModal message="Checking session..." theme={system?.componentStyles?.loadingModal} />
                    )}
                </main>
            )}
            {(blocked || worldUnavailable || linkState === 'unavailable') && step !== 'setup' && step !== 'world-closed' && (
                worldUnavailable || linkState === 'unavailable' ? (
                    <div ref={overlayRef} tabIndex={-1} className="sd-ui-overlay fixed inset-0 z-[240] flex items-center justify-center p-4" role="alert">
                        <div className="sd-ui-panel-raised max-w-md rounded-2xl p-8 text-center">
                            <h2 className="text-xl font-bold">{maintenanceNotice ? 'SheetDelver is in maintenance' : 'SheetDelver is unavailable'}</h2>
                            {linkState === 'unavailable' && !worldUnavailable && <p className="sd-ui-muted mt-3">Please try again later by reloading this page.</p>}
                        </div>
                    </div>
                ) : (
                    <div ref={overlayRef} tabIndex={-1} className="fixed inset-0 z-[240]" role="status" aria-live="polite">
                        <LoadingModal
                            message={maintenance ? 'SheetDelver is in maintenance' : (prolonged ? 'World unavailable' : 'Reconnecting to world...')}
                            submessage={maintenance ? undefined
                                : prolonged ? 'Please check back later.' : 'Waiting for SheetDelver and Foundry to be ready.'}
                            theme={system?.componentStyles?.loadingModal}
                        />
                    </div>
                )
            )}
        </>
    );
}
