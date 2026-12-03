import React from 'react';
import type { NativeRequirementsResult } from '@shared/contracts/systemRequirements';
import type { CompendiumAvailabilityDiagnostic } from '@shared/contracts/compendiumRequirements';
import Button from './ui/Button';

/** Read-only evidence from the selected source and accepted native inventory. */
export default function NativePrerequisitesPanel({ requirements, supportedSystems, enabled, content = [], onRecheck, busy, rechecking = busy }: {
    requirements: NativeRequirementsResult; supportedSystems?: string[]; enabled: boolean;
    content?: CompendiumAvailabilityDiagnostic[]; onRecheck?: () => void; busy?: boolean; rechecking?: boolean;
}) {
    return (
        <div className="mt-3 rounded-lg border border-[var(--admin-border)] p-3 text-sm [overflow-wrap:anywhere]">
            <p className="font-semibold">Foundry prerequisites</p>
            <p className="text-[var(--admin-text-secondary)]">Supports {supportedSystems?.join(', ')}</p>
            {requirements.status === 'unrelated-world' ? <p>Checked when a supported world is running.</p> : <>
                {enabled && requirements.status === 'unavailable' && <p>Core support remains available while required packages need attention.</p>}
                <ul className="mt-2 space-y-2">
                    {requirements.diagnostics.map(row => <li key={`${row.kind}:${row.requirement.id}`}>
                        <span className="font-medium">{row.requirement.id}</span> · {row.required ? 'Required' : 'Optional'} · {row.state.replace('-', ' ')}
                        {row.observedVersion && <span> · Installed {row.observedVersion}</span>}
                        {row.requirement.minimumVersion && <span> · Minimum {row.requirement.minimumVersion}</span>}
                        {row.requirement.purpose && <p>{row.requirement.purpose}</p>}
                        {row.remediation && <p>{row.remediation}</p>}
                        {row.requirement.referenceURL && <a href={row.requirement.referenceURL} target="_blank" rel="noopener noreferrer" className="underline">Publisher information</a>}
                    </li>)}
                </ul>
                <p className="mt-2 text-[var(--admin-text-secondary)]">Package changes are made in Foundry. After the world reloads and reconnects, use Refresh to see the latest observation.</p>
                {content.length > 0 && <details className="mt-3" open={content.some(row => !['present', 'not-active'].includes(row.state))}>
                    <summary className="cursor-pointer font-medium">Declared content ({content.length})</summary>
                    <ul className="mt-2 space-y-2">{content.map(row => <li key={row.id}>
                        <span className="font-medium">{row.id}</span> · {row.availability === 'legacy' ? 'Legacy policy' : row.availability} · {row.state.replaceAll('-', ' ')}
                        {row.provider && <p>Provider: {row.provider.id}</p>}
                        {row.purpose && <p>{row.purpose}</p>}
                    </li>)}</ul>
                    <p className="mt-2 text-[var(--admin-text-secondary)]">Present means Foundry lists the pack; player access still follows Foundry permissions. Missing or failed supplemental content is excluded until a successful recheck. Essential content must be restored before preparation can finish.</p>
                    {onRecheck && content.some(row => row.state !== 'not-active') && <Button className="mt-2" onClick={onRecheck} disabled={busy} aria-busy={rechecking}>{rechecking ? 'Rechecking…' : 'Recheck world content'}</Button>}
                </details>}
            </>}
        </div>
    );
}
