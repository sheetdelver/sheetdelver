import React, { useContext, useRef } from 'react';
import { useDialogAction } from '../hooks/useDialogAction';
import { DialogInteractionContext } from './dialogEnvironment';
import type { ConfirmationModalProps } from '@shared/sdk/ui';
import Dialog from './Dialog';

const defaultTheme = {
    overlay: "sd-ui-overlay absolute inset-0 backdrop-blur-md transition-opacity",
    container: "sd-ui-modal sd-ui-panel-raised relative z-10 backdrop-blur-xl shadow-2xl rounded-2xl w-full max-w-md p-6 animate-in fade-in zoom-in-95 duration-200",
    header: "flex justify-between items-center border-b sd-ui-divider pb-3 mb-4",
    title: "font-sans font-bold text-xl",
    body: "sd-ui-muted font-sans mb-8 leading-relaxed",
    footer: "flex flex-wrap justify-end gap-3",
    confirmBtn: (isDanger?: boolean) => `sd-ui-button ${isDanger ? 'sd-ui-button-danger' : 'sd-ui-button-primary'} px-6 py-2.5 font-bold font-sans rounded-xl transition-all active:scale-95`,
    cancelBtn: "sd-ui-button px-5 py-2.5 font-bold font-sans rounded-xl transition-all",
    closeBtn: "sd-ui-muted hover:opacity-80 transition-opacity"
};

/** Callers own mutations and closing; the shared action guard awaits returned work. */
export function ConfirmationModal({ isOpen, title, message, confirmLabel = 'Confirm',
    cancelLabel = 'Cancel', onConfirm, onCancel, isDanger = false, theme, tokens }: ConfirmationModalProps) {
    const interactive = useContext(DialogInteractionContext);
    const action = useDialogAction(!!isOpen && interactive);
    const close = () => action.dismiss(onCancel);
    const cancelRef = useRef<HTMLButtonElement>(null);
    const t = { ...defaultTheme, ...theme };
    return <Dialog isOpen={!!isOpen} title={title} description={message} role="alertdialog" onClose={close} closeDisabled={action.pending}
        initialFocusRef={cancelRef} theme={t} tokens={tokens}
        footer={<>
            <button type="button" ref={cancelRef} disabled={action.pending} onClick={close} className={t.cancelBtn}>{cancelLabel}</button>
            <button type="button" disabled={action.pending} aria-busy={action.pending} onClick={() => { void action.run(onConfirm); }} className={t.confirmBtn(isDanger)}>{action.pending ? 'Working…' : confirmLabel}</button>
        </>}>
        {action.pending && <p role="status">Working…</p>}
        {action.error && <p role="alert">{action.error}</p>}
    </Dialog>;
}
