'use client';

import { useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import type { UIModuleManifest } from '@shared/sdk';
import { getUIModule, invalidateModuleSourceCache } from '@modules/registry/client';

interface UseModuleHotReloadOptions {
    appSocket: Socket | null;
    systemId: string | null | undefined;
    scope?: string;
}

export function useModuleHotReload({ appSocket, systemId, scope }: UseModuleHotReloadOptions): UIModuleManifest | null {
    const [activeUIModule, setActiveUIModule] = useState<UIModuleManifest | null>(null);
    const systemIdRef = useRef(systemId);
    const moduleIdRef = useRef<string | undefined>(undefined);
    const previousScope = useRef(JSON.stringify([systemId, scope]));
    const [revision, setRevision] = useState(0);

    useEffect(() => {
        systemIdRef.current = systemId;
    }, [systemId]);

    useEffect(() => {
        let isMounted = true;
        const nextScope = JSON.stringify([systemId, scope]);
        if (previousScope.current !== nextScope) invalidateModuleSourceCache();
        previousScope.current = nextScope;
        setActiveUIModule(null);

        async function hydrateUI() {
            if (systemId) {
                const uiManifest = await getUIModule(systemId);
                if (isMounted) {
                    moduleIdRef.current = uiManifest?.info.id;
                    setActiveUIModule(uiManifest || null);
                }
            } else if (isMounted) {
                setActiveUIModule(null);
            }
        }

        hydrateUI();
        return () => {
            isMounted = false;
        };
    }, [systemId, scope, revision]);

    useEffect(() => {
        if (!appSocket) return;

        const handleModuleCacheInvalidation = ({ moduleId }: { moduleId?: string }) => {
            invalidateModuleSourceCache(moduleId);
            if (!moduleId || moduleIdRef.current === moduleId || systemIdRef.current?.toLowerCase() === moduleId.toLowerCase()) {
                setActiveUIModule(null);
                setRevision(value => value + 1);
            }
        };

        appSocket.on('moduleSourceChanged', handleModuleCacheInvalidation);
        appSocket.on('moduleStateChanged', handleModuleCacheInvalidation);
        appSocket.on('moduleRegistryChanged', handleModuleCacheInvalidation);

        return () => {
            appSocket.off('moduleSourceChanged', handleModuleCacheInvalidation);
            appSocket.off('moduleStateChanged', handleModuleCacheInvalidation);
            appSocket.off('moduleRegistryChanged', handleModuleCacheInvalidation);
        };
    }, [appSocket]);

    return activeUIModule;
}
