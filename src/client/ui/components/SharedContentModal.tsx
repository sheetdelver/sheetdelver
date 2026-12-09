
'use client';

import { SharedContentHost } from './SharedContentHost';
import type { SharedContentModalMountProps } from '@shared/sdk/ui';

export function SharedContentModal(_props: SharedContentModalMountProps = {}) {
    // Compatibility component for SDK consumers. The persistent Core layout
    // now owns the single overlay; mounting another copy is intentionally inert.
    return null;
}

export { SharedContentHost };
