'use client';

import { useId } from 'react';
import type { RollMode } from '@shared/sdk/interfaces';
import { isRollMode } from '@shared/sdk/roll-mode-preference';

export default function RollModeField({ value, onChange, disabled }: { value: RollMode; onChange: (value: RollMode) => void; disabled?: boolean }) {
    const id = useId();
    return <div className="flex flex-col gap-2">
        <label htmlFor={id}>Roll mode</label>
        <select id={id} className="sd-ui-control rounded p-2 w-full" value={value} disabled={disabled}
            onChange={event => { if (isRollMode(event.target.value)) onChange(event.target.value); }}>
            <option value="publicroll">Public Roll</option><option value="gmroll">Private GM Roll</option>
            <option value="blindroll">Blind GM Roll</option><option value="selfroll">Self Roll</option>
        </select>
    </div>;
}
