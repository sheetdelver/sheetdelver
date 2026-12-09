import type { CSSProperties } from 'react';
import type { DialogTokens } from '@shared/sdk/dialog';

const properties = {
    surface: ['--sd-ui-surface-raised', '--sd-ui-surface', '--sd-ui-surface-hover', '--sd-ui-option-surface'],
    foreground: ['--sd-ui-text'],
    muted: ['--sd-ui-muted'],
    border: ['--sd-ui-border', '--sd-ui-border-strong'],
    accent: ['--sd-ui-accent', '--sd-ui-accent-strong'],
    accentForeground: ['--sd-ui-accent-contrast'],
    control: ['--sd-ui-inset', '--sd-ui-option-surface'],
    focus: ['--sd-ui-focus'],
    fontFamily: ['--font-geist-sans', 'fontFamily'],
} as const;

/** Only known color/font variables, never CSS rules, image URLs or HTML. */
export function dialogTokenStyle(tokens?: DialogTokens): CSSProperties {
    const result: Record<string, string> = {};
    if (tokens?.colorScheme === 'light' || tokens?.colorScheme === 'dark') result.colorScheme = tokens.colorScheme;
    for (const [key, targets] of Object.entries(properties)) {
        const value = tokens?.[key as keyof DialogTokens];
        if (typeof value !== 'string' || !value.trim() || value.length > 256
            || /[;{}<>\\]|url\s*\(|\/\*/i.test(value)) continue;
        for (const target of targets) result[target] = value;
    }
    return result as CSSProperties;
}
