import type { NotificationAPI } from './notifications';
import type { UserSession } from './contracts';
import type { SystemComponentStyles } from './interfaces';
import type { DialogTokens } from './dialog';

// ---------------------------------------------------------------------------
// Platform component prop interfaces
// Types for components the platform provides that modules may render.
// Implementations stay in src/client/ui/components/.
// ---------------------------------------------------------------------------

export interface LoadingModalProps {
    tokens?: DialogTokens;
    message?: string;
    submessage?: string;
    /** Defaults to true; false renders nothing. */
    visible?: boolean;
    theme?: SystemComponentStyles['loadingModal'];
}

export interface SheetRollDialogProps {
    tokens?: DialogTokens;
    isOpen: boolean;
    title: string;
    type: 'attack' | 'ability' | 'spell';
    actor?: unknown;
    defaults?: {
        abilityBonus?: number;
        itemBonus?: number;
        talentBonus?: number;
        showItemBonus?: boolean;
        advantageMode?: 'normal' | 'advantage' | 'disadvantage';
    };
    onConfirm: (options: {
        abilityBonus: number;
        itemBonus: number;
        talentBonus: number;
        rollingMode: string;
        advantageMode: 'normal' | 'advantage' | 'disadvantage';
        manualValue?: number;
    }) => void;
    onClose: () => void;
    theme?: SystemComponentStyles['rollDialog'];
}

export type InitiativeRollChoice =
    /** Omitted mode executes the resolved formula exactly as displayed. */
    | { kind: 'roll'; advantageMode?: 'normal' | 'advantage' | 'disadvantage' }
    | { kind: 'manual'; total: number };

/** Core owns formula resolution and transport; module overrides present only. */
export interface InitiativeRollModalProps {
    tokens?: DialogTokens;
    isOpen: boolean;
    type: 'initiative';
    title: string;
    combatantName: string;
    formula: string;
    source: 'module' | 'gm' | 'core';
    rollAvailable: boolean;
    advantageAvailable: boolean;
    manualAvailable: boolean;
    audience: 'public' | 'gm';
    onConfirm: (choice: InitiativeRollChoice) => void;
    onClose: () => void;
    theme?: SystemComponentStyles['rollDialog'];
}

export type RollDialogProps = SheetRollDialogProps | InitiativeRollModalProps;

export interface ConfirmationModalProps {
    tokens?: DialogTokens;
    /** Explicitly open the dialog. Omission remains hidden for legacy callers. */
    isOpen?: boolean;
    /** Compatibility flag; confirmations now always use the native top layer. */
    topLayer?: boolean;
    title: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    isDanger?: boolean;
    /** Return the mutation Promise for pending/error feedback. The caller owns closing. */
    onConfirm: () => void | Promise<void>;
    onCancel: () => void;
    theme?: SystemComponentStyles['modal'];
}

/** Compatibility-only mount; Core's persistent host owns shared content. */
export interface SharedContentModalProps {
    type: 'image' | 'journal' | null;
    data?: {
        url?: string;
        title?: string;
        id?: string;
        [key: string]: unknown;
    };
    onClose: () => void;
}

/** The inert mount also accepts no props; retain the legacy data type above. */
export type SharedContentModalMountProps = Partial<SharedContentModalProps>;

export interface RichTextTheme {
    container: string;
    toolbar: {
        container: string;
        button: string;
        buttonActive: string;
        separator: string;
        actionButton: string;
        saveButton: string;
    };
    editor: string;
    editButton: string;
}

export interface RichTextEditorProps {
    content: string;
    /** Return the persistence Promise; failure keeps the editor and draft open. */
    onSave?: (content: string) => void | Promise<void>;
    /** Compatibility save callback, used only when onSave is absent. */
    onChange?: (content: string) => void | Promise<void>;
    /** Initial mode only. Remount when switching the edited document. */
    initialEditing?: boolean;
    onCancel?: () => void;
    editButtonText?: string;
    theme?: RichTextTheme;
    placeholder?: string;
    className?: string;
    minHeight?: number;
}

// ---------------------------------------------------------------------------
// Platform hook interfaces
// Describe the shape of hooks the platform injects into the module UI context.
// ---------------------------------------------------------------------------

/**
 * Describes what useFoundry() provides to module UI components.
 * appSocket and activeUIModule are excluded — these are platform-shell concerns.
 */
export interface UseFoundry {
    /** @deprecated Non-secret session-readiness marker; use fetchWithAuth for requests. */
    token: string | null;
    currentUser: UserSession | null;
    system: {
        id: string | null;
        title?: string;
        config?: Record<string, unknown>;
        [key: string]: unknown;
    } | null;
    isConnected: boolean;
    baseUrl: string;
}

/** Describes what useUI() provides — dice tray and chat sidebar state. */
export interface UseUI {
    isDiceTrayOpen: boolean;
    toggleDiceTray: () => void;
    isChatOpen: boolean;
    setChatOpen: (open: boolean) => void;
}

/** Notification methods supplied by useSDK(); there is no separate public hook. */
export type UseNotifications = NotificationAPI;

/**
 * Describes what useConfig() provides — the Foundry base URL and image resolver.
 * Used to resolve relative image paths and HTML content from Foundry to full URLs.
 */
export interface UseConfig {
    /** The base URL of the connected Foundry instance, if known. */
    foundryUrl?: string;
    /** Set the Foundry base URL (called when the platform receives actor/system data). */
    setFoundryUrl: (url: string) => void;
    /** Resolve a relative image path to a full URL using the current foundryUrl. */
    resolveImageUrl: (path: string) => string;
}
