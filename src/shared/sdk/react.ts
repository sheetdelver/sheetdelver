import { createContext, useContext, useLayoutEffect } from 'react';
import type { ComponentType, RefObject } from 'react';
import type { RealtimeActorChangedPayload } from './contracts';
import type { ClientDocumentSource } from './client-documents';
import type { PageHeaderProps } from './page-header';
import type { DialogProps } from './dialog';
import type { ConfiguredRollDialogProps } from './configured-roll';
import type { ConfirmationModalProps, LoadingModalProps, RichTextEditorProps, RollDialogProps, SharedContentModalMountProps } from './ui';
import type { SdkEvents } from './events';
import type { NotificationAPI } from './notifications';

// ---------------------------------------------------------------------------
// Logger — client-side, for use in module UI components
// ---------------------------------------------------------------------------

export interface ModuleClientLogger {
    debug: (...args: unknown[]) => void;
    info:  (...args: unknown[]) => void;
    warn:  (...args: unknown[]) => void;
    error: (...args: unknown[]) => void;
}

// ---------------------------------------------------------------------------
// SDK context value — provided to all module components at runtime
// ---------------------------------------------------------------------------

export interface SDKContextValue extends NotificationAPI {
    // Auth / identity
    /** @deprecated Non-secret session-readiness marker; use fetchWithAuth for requests. */
    token: string | null;
    currentUser: { id: string; name: string; isGM: boolean; role: number } | null;
    system: { id: string | null; title?: string; version?: string } | null;
    isConnected: boolean;

    // Host-provided runtime identity (ADR-0027 decision 19). Supplied by the host at
    // each surface rather than discovered by modules via `/system/data`.
    moduleId: string | null;
    worldId: string | null;

    // Host-owned document cache + data API (ADR-0027 decisions 17/25). The only
    // module-facing data surface; consumed by useDocument / useDocumentMutation / useActorSheet.
    documents: ClientDocumentSource;

    // URL resolution
    baseUrl: string;
    foundryUrl: string;
    resolveImageUrl: (path: string) => string;
    /** Resolve a module static asset to its platform URL (ADR-0027 decision 27). */
    assetUrl: (assetPath: string) => string;

    // Host-owned application navigation. Targets are root-relative Sheet Delver
    // routes; modules do not import the host framework or hard-reload the page.
    navigate: (target: string) => void;
    replace: (target: string) => void;

    // Global UI state
    isDiceTrayOpen: boolean;
    toggleDiceTray: () => void;
    isChatOpen: boolean;
    setChatOpen: (open: boolean) => void;
    /** Register an opt-in fixed bottom navigation bar; disposer releases its space. */
    registerBottomNavigation: (element: HTMLElement) => () => void;

    // Authenticated fetch for platform REST APIs (/api/actors/[id], etc.)
    fetchWithAuth: (input: string, init?: RequestInit) => Promise<Response>;

    // Realtime signal bus (ADR-0027 decision 20) — `events.on(signal, handler)`.
    // Replaces the actor-only `onActorChanged`; covers all document types + lifecycle.
    events: SdkEvents;

    // Client logger — prefixed with [module] in the browser console
    logger: ModuleClientLogger;
}

// ---------------------------------------------------------------------------
// SDK components value — platform UI components injected at runtime
//
// Implementations and consumers share these contracts; keep injected components
// and SDK testing fixtures checked against the same types.
// ---------------------------------------------------------------------------

export interface SDKComponentsValue {
    /** SDK3.10/UI3.8. Optional so older host/test injection records remain valid. */
    Dialog?: ComponentType<DialogProps>;
    /** SDK3.10/UI3.8: system-configured inputs, without rule interpretation. */
    ConfiguredRollDialog?: ComponentType<ConfiguredRollDialogProps>;
    /** SDK3.8/UI3.6: shared navigation and optional tool heading. */
    PageHeader: ComponentType<PageHeaderProps>;
    LoadingModal: ComponentType<LoadingModalProps>;
    RollDialog: ComponentType<RollDialogProps>;
    ConfirmationModal: ComponentType<ConfirmationModalProps>;
    RichTextEditor: ComponentType<RichTextEditorProps>;
    SharedContentModal: ComponentType<SharedContentModalMountProps>;
}

// ---------------------------------------------------------------------------
// Contexts
// ---------------------------------------------------------------------------

export const SDKContext = createContext<SDKContextValue | null>(null);
export const SDKComponentsContext = createContext<SDKComponentsValue | null>(null);

// ---------------------------------------------------------------------------
// Hooks — import from '@sheet-delver/sdk'
// ---------------------------------------------------------------------------

export function useSDK(): SDKContextValue {
    const ctx = useContext(SDKContext);
    if (!ctx) {
        throw new Error('useSDK() must be called inside a module component rendered by the platform');
    }
    return ctx;
}

export function useSDKComponents(): SDKComponentsValue {
    const ctx = useContext(SDKComponentsContext);
    if (!ctx) {
        throw new Error('useSDKComponents() must be called inside a module component rendered by the platform');
    }
    return ctx;
}

/** Reserve the visible bar's height for Core tools; hidden/unmounted bars reserve zero. */
export function useBottomNavigation(ref: RefObject<HTMLElement | null>): void {
    const { registerBottomNavigation } = useSDK();
    useLayoutEffect(() => ref.current ? registerBottomNavigation(ref.current) : undefined, [ref, registerBottomNavigation]);
}

// Re-export so callers can import RealtimeActorChangedPayload from '@sheet-delver/sdk'
export type { RealtimeActorChangedPayload };
