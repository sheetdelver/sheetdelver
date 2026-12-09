'use client';

import { useContext, useEffect, useId, useRef, useState } from 'react';
import type { DialogProps } from '@shared/sdk/dialog';
import { useModalFocus } from '../hooks/useModalFocus';
import { DialogInteractionContext } from './dialogEnvironment';
import { dialogTokenStyle } from './dialogTokens';

const defaults = {
    overlay: 'sd-ui-overlay absolute inset-0 backdrop-blur-sm',
    container: 'sd-ui-panel-raised relative z-10 w-full max-w-md rounded-2xl p-6 shadow-2xl',
    header: 'flex items-center justify-between gap-4 border-b sd-ui-divider pb-3 mb-4',
    title: 'text-xl font-bold',
    body: 'space-y-4',
    footer: 'flex flex-wrap justify-end gap-3 mt-6',
    closeBtn: 'sd-ui-muted rounded p-2 hover:opacity-80',
};

/** Native top layer without a portal: retain the owning module/instance CSS scope. */
export default function Dialog({ isOpen, title, description, children, footer, onClose,
    closeLabel = 'Close', closeDisabled = false, closeOnBackdrop = true, role = 'dialog', initialFocusRef, theme, tokens }: DialogProps) {
    const interactive = useContext(DialogInteractionContext);
    const [mounted, setMounted] = useState(false);
    const nativeRef = useRef<HTMLDialogElement>(null);
    const panelRef = useRef<HTMLDivElement>(null);
    const id = useId();
    const open = mounted && isOpen && interactive;
    useEffect(() => { setMounted(true); }, []);
    const close = () => { if (!closeDisabled) onClose(); };
    useModalFocus(panelRef, open, close, { nativeDialogRef: nativeRef, initialFocusRef });
    if (!open) return null;
    const t = { ...defaults, ...theme };
    return <dialog ref={nativeRef} className="sd-sdk-dialog-root" role="presentation"
        onCancel={event => { event.preventDefault(); event.stopPropagation(); close(); }}
        style={{ width: '100vw', height: '100dvh', maxWidth: 'none', maxHeight: 'none',
            margin: 0, padding: 0, border: 0, background: 'transparent', color: 'inherit' }}>
        <div className="fixed inset-0 flex items-center justify-center p-4" style={dialogTokenStyle(tokens)}>
            <div className={t.overlay} onClick={closeOnBackdrop ? close : undefined} aria-hidden="true" />
            <div ref={panelRef} tabIndex={-1} role={role} aria-modal="true" aria-labelledby={`${id}-title`}
                aria-describedby={description ? `${id}-description` : undefined}
                className={t.container} style={{ maxHeight: '90dvh', overflowY: 'auto' }}>
                <div className={t.header}>
                    <h2 id={`${id}-title`} className={t.title}>{title}</h2>
                    <button type="button" className={t.closeBtn} aria-label={closeLabel} disabled={closeDisabled} onClick={close}>×</button>
                </div>
                <div className={t.body}>
                    {description && <p id={`${id}-description`} className={theme?.body ? undefined : 'sd-ui-muted'}>{description}</p>}
                    {children}
                </div>
                {footer != null && <div className={t.footer}>{footer}</div>}
            </div>
        </div>
    </dialog>;
}
