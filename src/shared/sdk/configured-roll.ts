import type { DialogProps } from './dialog';
import type { RollMode } from './interfaces';

export interface RollNumberConstraints {
    min: number;
    max: number;
    integer?: boolean;
}
interface RollFieldBase {
    id: string;
    label: string;
    help?: string;
}
export type RollInputField =
    | (RollFieldBase & { kind: 'markers'; max: number; defaultValue: number })
    | (RollFieldBase & RollNumberConstraints & { kind: 'number'; defaultValue: number })
    | (RollFieldBase & { kind: 'checkbox'; defaultValue: boolean })
    | (RollFieldBase & { kind: 'select' | 'choice'; defaultValue: string; options: readonly { value: string; label: string }[] });
export type RollInputValues = Readonly<Record<string, number | string | boolean>>;
export type RollManualPolicy = { kind: 'disabled' } | (RollNumberConstraints & { kind: 'total'; label?: string });
export type ConfiguredRollInput = {
    values: RollInputValues;
    rollingMode: RollMode;
} & ({ kind: 'roll' } | { kind: 'manual'; total: number });

/** Presentation only. The system must validate and execute through its authorized API. */
export interface ConfiguredRollDialogProps {
    isOpen: boolean;
    title: string;
    description?: string;
    /** Snapshot on opening. Close/remount to replace the schema or defaults. */
    fields: readonly RollInputField[];
    /** Required: never assume that a scalar manual result is appropriate. */
    manual: RollManualPolicy;
    submitLabel?: string;
    onConfirm: (input: ConfiguredRollInput) => void | Promise<void>;
    onClose: () => void;
    theme?: DialogProps['theme'];
    tokens?: DialogProps['tokens'];
}
