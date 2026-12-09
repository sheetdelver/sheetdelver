import React, { useRef } from 'react';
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

/** Keep legacy callbacks caller-owned; shared Dialog owns focus and layering. */
export function ConfirmationModal({ isOpen, title, message, confirmLabel = 'Confirm',
    cancelLabel = 'Cancel', onConfirm, onCancel, isDanger = false, theme, tokens }: ConfirmationModalProps) {
    const cancelRef = useRef<HTMLButtonElement>(null);
    const t = { ...defaultTheme, ...theme };
    return <Dialog isOpen={!!isOpen} title={title} description={message} role="alertdialog" onClose={onCancel}
        initialFocusRef={cancelRef} theme={t} tokens={tokens}
        footer={<>
            <button type="button" ref={cancelRef} onClick={onCancel} className={t.cancelBtn}>{cancelLabel}</button>
            <button type="button" onClick={onConfirm} className={t.confirmBtn(isDanger)}>{confirmLabel}</button>
        </>} />;
}
