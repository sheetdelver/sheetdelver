/** Module-computed presentation; never a replacement for recorded dice evidence. */
export interface ChatCardResult {
    label: string;
    total: number;
    outcome?: { label: string; tone?: 'neutral' | 'success' | 'failure' };
    breakdown?: readonly { label: string; value: string; state?: 'kept' | 'dropped' }[];
}

/** Zero-based references into recorded dice, including inactive/dropped results. */
export interface RecordedDieAppearance {
    rollIndex: number;
    /** Depth-first die-result index within that top-level Roll; native d100 counts once. */
    dieIndex: number;
    kind: 'percentile-tens' | 'percentile-units';
    /** 1 means (face - 1); 10 means face % 10. */
    zeroFace: 1 | 10;
}
