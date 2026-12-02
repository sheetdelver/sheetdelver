import { SdkError } from './errors';
import type { EffectCreateOptions } from './runtime';

/** A narrow create option, not arbitrary Foundry operation passthrough. */
export function requestedEffectId(data: Record<string, unknown>, options?: EffectCreateOptions): string | null {
    if (options?.keepId !== undefined && typeof options.keepId !== 'boolean') throw new SdkError('validation', 'keepId must be a boolean');
    if (!options?.keepId) return null;
    if (typeof data?._id !== 'string' || !/^[A-Za-z0-9]{16}$/.test(data._id)) throw new SdkError('validation', 'Preserved effect _id must contain exactly 16 alphanumeric characters');
    return data._id;
}
