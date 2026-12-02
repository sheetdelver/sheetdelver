'use client';

import React, { useState } from 'react';
import type { CompendiumCategorySelection, CompendiumSelectionReview } from '@shared/contracts/compendiumSelections';
import Button from './ui/Button';

export default function CompendiumSelectionPanel({ review, busy, onSave }: {
    review: CompendiumSelectionReview; busy?: boolean;
    onSave: (selections: CompendiumCategorySelection[]) => Promise<void>;
}) {
    const [choices, setChoices] = useState(() => Object.fromEntries(review.categories.map(category => [category.id,
        category.mode === 'additional' ? [...new Set([...category.defaults, ...category.packIds])] : category.packIds])));
    const [error, setError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const disabled = busy || saving;
    const changed = review.issues.length > 0 || review.categories.some(category =>
        [...choices[category.id]].sort().join('\0') !== [...category.packIds].sort().join('\0'));
    const save = async () => {
        setSaving(true); setError(null);
        try { await onSave(review.categories.map(category => ({ categoryId: category.id, packIds: choices[category.id] }))); }
        catch (error) { setError(error instanceof Error ? error.message : 'Content choices could not be saved.'); }
        finally { setSaving(false); }
    };
    return <details className="mt-3 rounded-lg border border-[var(--admin-border)] p-3 text-sm [overflow-wrap:anywhere]" open={review.issues.length > 0}>
        <summary className="cursor-pointer font-semibold">World content choices</summary>
        <p className="mt-2 text-[var(--admin-text-secondary)]">Choose supported packs for this world. Required content is retained. Saving refreshes world preparation; it does not install Foundry packages.</p>
        {review.issues.length > 0 && <ul className="mt-2 space-y-1" role="status">{review.issues.map((issue, index) => <li key={index}>{issue}</li>)}</ul>}
        <fieldset disabled={disabled} className="mt-3 space-y-4">
            <legend className="sr-only">Supported content categories</legend>
            {review.categories.map(category => <fieldset key={category.id} className="space-y-2">
                <legend className="font-semibold">{category.label}</legend>
                <p className="text-[var(--admin-text-secondary)]">{category.mode === 'additional' ? 'Additional choices keep the default packs.' : 'Choose any supported packs, or none to leave this optional category empty.'}</p>
                {category.candidates.map(pack => {
                    const fixed = category.mode === 'additional' && category.defaults.includes(pack.id);
                    return <label key={pack.id} className="flex items-start gap-2">
                        <input type="checkbox" className="mt-1 shrink-0" checked={choices[category.id].includes(pack.id)} disabled={fixed || disabled}
                            onChange={event => setChoices(previous => ({ ...previous, [category.id]: event.target.checked
                                ? [...previous[category.id], pack.id] : previous[category.id].filter(id => id !== pack.id) }))} />
                        <span>{pack.label}<span className="block text-[var(--admin-text-secondary)]">{pack.id} · {pack.state.replaceAll('-', ' ')}{fixed ? ' · Default' : ''}</span></span>
                    </label>;
                })}
            </fieldset>)}
            <div className="flex flex-wrap gap-2">
                <Button variant="primary" disabled={disabled || !changed} onClick={() => void save()}>{saving ? 'Applying…' : 'Save and recheck content'}</Button>
                <Button disabled={disabled} onClick={() => setChoices(Object.fromEntries(review.categories.map(category => [category.id, [...category.defaults]])))}>Use defaults</Button>
            </div>
        </fieldset>
        {error && <p role="alert" className="mt-2">{error}</p>}
    </details>;
}
