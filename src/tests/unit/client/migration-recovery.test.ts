import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { InstalledSourceReadiness, MigrationSourceStatus } from '../../../app/(admin)/components/MigrationAttentionNotice';
import type { AdminMigrationStatus } from '../../../shared/types/adminMigration';
export function run() {
    const status: AdminMigrationStatus = {
        moduleId: 'fixture', title: 'Fixture', source: 'managed', version: '1.0.0', selectedSource: true, activeWorld: true,
        world: { worldId: 'w', title: 'World', systemId: 'fixture', systemVersion: '4.1.2', foundryGeneration: 14 },
        state: 'blocked', label: 'Migration check blocked', reason: 'Native system 4.1.2 exceeds the old declaration.',
        nextStep: 'Install an updated module, then retry world preparation. <script> must remain text.',
        scopeKey: 'scope', catalogDeclared: true, action: { kind: 'none', label: '', href: null },
    };
    const html = renderToStaticMarkup(createElement(MigrationSourceStatus, { status, collapsible: false }));
    assert.match(html, /How to resolve:/);
    assert.match(html, /Install an updated module, then retry world preparation/);
    assert.match(html, /Native system: fixture 4.1.2.*Foundry 14/);
    assert.match(html, /&lt;script&gt;/);
    assert.doesNotMatch(renderToStaticMarkup(createElement(MigrationSourceStatus, { status: { ...status, nextStep: undefined } })), /How to resolve:/);
    const props = { blocked: false, errors: [] as string[], enabled: true, selectedSource: true,
        activeSystemId: 'fixture', matchesWorld: true, status, onReview: () => undefined };
    const card = (patch: Partial<typeof props>) => renderToStaticMarkup(createElement(InstalledSourceReadiness, { ...props, ...patch }));
    assert.match(card({}), /Migration check blocked/, 'active source keeps actionable world-data failures');
    assert.doesNotMatch(card({ enabled: false }), /data-migration-state|World unknown/, 'disabled sources do not imply a pending world check');
    assert.match(card({ enabled: false }), /Enable this system/);
    assert.match(card({ matchesWorld: false }), /No world-data check is needed/);
    assert.match(card({ blocked: true, errors: ['Core 0.23.0 does not satisfy >=0.24.0 <script>'] }), /Core 0.23.0.*&lt;script&gt;/,
        'source incompatibility is visible and escaped instead of buried beneath a generic deferred check');
    console.log('Migration recovery rendering passed');
}
