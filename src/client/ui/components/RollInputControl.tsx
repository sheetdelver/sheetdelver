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
        {field.kind === 'markers' ? <fieldset aria-describedby={described} aria-invalid={!!error}>
            <legend className="mb-2">{field.label}</legend>
            <div className="flex flex-wrap gap-2">{Array.from({ length: field.max + 1 }, (_, count) => <label key={count}
                className="relative cursor-pointer" title={String(count)}>
                <input type="radio" name={id} className="peer absolute inset-0 h-full w-full cursor-pointer opacity-0" value={count} checked={Number(value) === count}
                    onChange={() => onChange(String(count))} />
                <span className="sr-only">{count}</span>
                <span aria-hidden="true" className={'flex h-9 w-9 items-center justify-center rounded border sd-ui-divider peer-focus-visible:outline peer-focus-visible:outline-2 peer-disabled:opacity-50 '
                    + (count > 0 && Number(value) >= count ? 'sd-ui-button-primary' : 'sd-ui-control')}>
                    {count === 0 ? '×' : Number(value) >= count ? '●' : '○'}
                </span>
            </label>)}</div>
        </fieldset> : field.kind === 'choice' ? <fieldset aria-describedby={described} aria-invalid={!!error}>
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
