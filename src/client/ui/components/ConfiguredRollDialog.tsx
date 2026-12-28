'use client';

import { useContext, useId, useState } from 'react';
import type { ConfiguredRollDialogProps, RollInputValues } from '@shared/sdk/configured-roll';
import { readRollMode, writeRollMode } from '@shared/sdk/roll-mode-preference';
import Dialog from './Dialog';
import RollInputControl from './RollInputControl';
import RollModeField from './RollModeField';
import { DialogInteractionContext } from './dialogEnvironment';
import { numberError, rollFieldError, validRollConfiguration } from './configuredRollValidation';
import { useDialogAction } from '../hooks/useDialogAction';

function RollSession(props: ConfiguredRollDialogProps) {
    // Inline arrays from a rerender must not erase the player's draft. Snapshot per opening.
    const [configuration] = useState(() => validRollConfiguration(props.fields, props.manual) ? {
        fields: props.fields.map(field => field.kind === 'select' || field.kind === 'choice'
            ? { ...field, options: field.options.map(option => ({ ...option })) } : { ...field }),
        manual: { ...props.manual },
    } : null);
    const [values, setValues] = useState<Record<string, string | number | boolean>>(() =>
        Object.fromEntries(configuration?.fields.map(field => [field.id, field.defaultValue]) ?? []));
    const [rollingMode, setRollingMode] = useState(readRollMode);
    const [isManual, setManual] = useState(false);
    const [total, setTotal] = useState('');
    const [attempted, setAttempted] = useState(false);
    const action = useDialogAction(true);
    const formId = useId();
    const manualId = useId();
    const close = () => action.dismiss(props.onClose);
    const fields = configuration?.fields ?? [];
    const errors = Object.fromEntries(fields.map(field => [field.id, rollFieldError(field, values[field.id])]));
    const manualPolicy = configuration?.manual;
    const manualError = isManual && manualPolicy?.kind === 'total' ? numberError(total, manualPolicy) : null;
    const submit = () => {
        setAttempted(true);
        if (!configuration || manualError || Object.values(errors).some(Boolean)) return;
        const parsed: RollInputValues = Object.fromEntries(fields.map(field => [field.id,
            field.kind === 'number' || field.kind === 'markers' ? Number(values[field.id]) : values[field.id]]));
        void action.run(() => props.onConfirm(isManual && manualPolicy?.kind === 'total'
            ? { kind: 'manual', values: parsed, rollingMode, total: Number(total) }
            : { kind: 'roll', values: parsed, rollingMode }));
    };
    return <Dialog isOpen title={props.title} description={props.description} theme={props.theme} tokens={props.tokens}
        onClose={close} closeDisabled={action.pending}
        footer={configuration && <button type="submit" form={formId} disabled={action.pending}
            className="sd-ui-button sd-ui-button-primary rounded px-4 py-2 disabled:opacity-50" aria-busy={action.pending}>
            {action.pending ? 'Submitting…' : isManual ? 'Send result' : props.submitLabel || 'Roll'}
        </button>}>
        {!configuration ? <p role="alert">These roll options are unavailable. Close this dialog and contact the system author.</p>
            : <form id={formId} noValidate onSubmit={event => { event.preventDefault(); submit(); }}>
                <fieldset disabled={action.pending} className="flex flex-col gap-4 min-w-0">
                    {fields.map(field => <RollInputControl key={field.id} field={field} value={values[field.id]}
                        error={attempted ? errors[field.id] : null}
                        onChange={value => setValues(previous => ({ ...previous, [field.id]: value }))} />)}
                    <RollModeField value={rollingMode} onChange={mode => { setRollingMode(mode); writeRollMode(mode); }} />
                    {manualPolicy?.kind === 'total' && <>
                        <label className="flex items-center gap-2"><input type="checkbox" checked={isManual} onChange={e => setManual(e.target.checked)} />Enter result manually</label>
                        {isManual && <div className="flex flex-col gap-2">
                            <label htmlFor={manualId}>{manualPolicy.label || 'Result'}</label>
                            <input id={manualId} type="number" min={manualPolicy.min} max={manualPolicy.max} step={manualPolicy.integer ? 1 : 'any'}
                                className="sd-ui-control rounded p-2 w-full" value={total} onChange={e => setTotal(e.target.value)}
                                aria-invalid={attempted && !!manualError} aria-describedby={attempted && manualError ? `${manualId}-error` : undefined} />
                            {attempted && manualError && <p id={`${manualId}-error`} className="sd-ui-danger text-sm">{manualError}</p>}
                        </div>}
                    </>}
                </fieldset>
                {action.pending && <p role="status" className="sd-ui-muted mt-3">Submitting…</p>}
                {action.error && <p role="alert" className="sd-ui-danger mt-3">{action.error}</p>}
            </form>}
    </Dialog>;
}

/** Separate capability: no legacy d20 fields, formulas, transport or automatic close. */
export default function ConfiguredRollDialog(props: ConfiguredRollDialogProps) {
    const interactive = useContext(DialogInteractionContext);
    return props.isOpen && interactive ? <RollSession {...props} /> : null;
}
