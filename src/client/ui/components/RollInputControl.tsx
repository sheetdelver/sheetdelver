'use client';

import { useId } from 'react';
import type { RollInputField } from '@shared/sdk/configured-roll';

export default function RollInputControl({ field, value, onChange, error }: {
    field: RollInputField; value: string | number | boolean;
    onChange: (value: string | boolean) => void; error?: string | null;
}) {
    const id = useId();
    const described = [field.help && `${id}-help`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;
    const props = { id, 'aria-describedby': described, 'aria-invalid': !!error, className: 'sd-ui-control rounded p-2 w-full' };
    return <div className="flex flex-col gap-2 min-w-0">
        {field.kind === 'choice' ? <fieldset aria-describedby={described} aria-invalid={!!error}>
            <legend className="mb-2">{field.label}</legend>
            <div className="flex flex-wrap gap-3">{field.options.map(option => <label key={option.value} className="flex items-center gap-2">
                <input type="radio" name={id} value={option.value} checked={value === option.value} onChange={() => onChange(option.value)} />{option.label}
            </label>)}</div>
        </fieldset> : field.kind === 'checkbox' ? <label htmlFor={id} className="flex items-center gap-2">
            <input id={id} type="checkbox" checked={value === true} aria-describedby={described} aria-invalid={!!error} onChange={e => onChange(e.target.checked)} />{field.label}
        </label> : <>
            <label htmlFor={id}>{field.label}</label>
            {field.kind === 'number' ? <input {...props} type="number" min={field.min} max={field.max} step={field.integer ? 1 : 'any'}
                value={String(value)} onChange={e => onChange(e.target.value)} />
                : <select {...props} value={String(value)} onChange={e => onChange(e.target.value)}>
                    {field.options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>}
        </>}
        {field.help && <p id={`${id}-help`} className="sd-ui-muted text-sm">{field.help}</p>}
        {error && <p id={`${id}-error`} className="sd-ui-danger text-sm">{error}</p>}
    </div>;
}
