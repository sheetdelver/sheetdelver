import assert from 'node:assert/strict';
import { invalidateModuleSourceCache } from '@modules/registry/core/client';

export function run() {
    const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
    const removed: string[] = [];
    const links = ['serving', 'updated'].map(id => ({ getAttribute: () => id, remove: () => removed.push(id) }));
    try {
        Object.defineProperty(globalThis, 'document', { configurable: true, value: { querySelectorAll: () => links } });
        invalidateModuleSourceCache('updated');
        assert.deepEqual(removed, ['updated'], 'unrelated package changes retain the serving stylesheet');
        removed.length = 0;
        invalidateModuleSourceCache();
        assert.deepEqual(removed, ['serving', 'updated']);
    } finally {
        if (previous) Object.defineProperty(globalThis, 'document', previous);
        else Reflect.deleteProperty(globalThis, 'document');
    }
}
