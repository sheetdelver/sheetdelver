import type { ReactNode, RefObject } from 'react';
import type { SystemComponentStyles } from './interfaces';

/** Instance-local presentation. Omit tokens to inherit Core's current appearance. */
export interface DialogTokens {
    surface?: string;
    foreground?: string;
    muted?: string;
    border?: string;
    accent?: string;
    accentForeground?: string;
    control?: string;
    focus?: string;
    fontFamily?: string;
    /** Native controls can follow the dialog's surface instead of Core's appearance. */
    colorScheme?: 'light' | 'dark';
}

/** Core owns layering/focus; the system supplies semantic content and callbacks. */
export interface DialogProps {
    isOpen: boolean;
    title: string;
    description?: string;
    children?: ReactNode;
    footer?: ReactNode;
    onClose: () => void;
    closeLabel?: string;
    /** Disable user dismissal while the owner awaits a submitted action. */
    closeDisabled?: boolean;
    closeOnBackdrop?: boolean;
    role?: 'dialog' | 'alertdialog';
    initialFocusRef?: RefObject<HTMLElement | null>;
    theme?: SystemComponentStyles['modal'];
    tokens?: DialogTokens;
}
