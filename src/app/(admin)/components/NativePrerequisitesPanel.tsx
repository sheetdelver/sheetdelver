import React from 'react';
import type { NativeRequirementsResult } from '@shared/contracts/systemRequirements';

/** Read-only evidence from the selected source and accepted native inventory. */
export default function NativePrerequisitesPanel({ requirements, supportedSystems, enabled }: {
    requirements: NativeRequirementsResult; supportedSystems?: string[]; enabled: boolean;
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
                    </li>)}
                </ul>
                <p className="mt-2 text-[var(--admin-text-secondary)]">Package changes are made in Foundry. After the world reloads and reconnects, use Refresh to see the latest observation.</p>
            </>}
        </div>
    );
}
