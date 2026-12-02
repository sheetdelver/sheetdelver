import { strict as assert } from 'node:assert';
import { pathToFileURL } from 'node:url';
import { declaredNativeSystemIds, evaluateNativeRequirements, matchesNativeSystem, selectSystemIntegration,
    validateNativeSystemRequirements, type SystemIdentityDeclaration } from '../../../shared/contracts/systemRequirements';
import type { FoundryPackageDescriptor, FoundryPackageSnapshot } from '../../../shared/sdk/packages';

export function run() {
    const info: SystemIdentityDeclaration = { id: 'sd-example', aliases: ['old-system'], foundry: {
        systems: [{ id: 'native-example', minimumVersion: '4.1.2' }, { id: 'alternative' }],
        modules: { required: [{ id: 'rules', minimumVersion: '2.3' }], optional: [{ id: 'art', purpose: 'Portraits', referenceURL: 'https://example.org/art' }] },
    } };
    assert.deepEqual(validateNativeSystemRequirements(info.foundry), []);
    assert.equal(matchesNativeSystem(info, 'native-example'), true);
    assert.equal(matchesNativeSystem(info, 'alternative'), true);
    assert.equal(matchesNativeSystem(info, info.id), false);
    assert.equal(matchesNativeSystem(info, 'old-system'), false);
    assert.equal(matchesNativeSystem({ id: 'legacy', aliases: ['alias'] }, 'ALIAS'), true);
    assert.deepEqual(declaredNativeSystemIds({ id: 'legacy', aliases: 42 } as never), ['legacy']);
    assert.deepEqual(declaredNativeSystemIds({ id: 'legacy', foundry: {} } as never), []);
    assert.deepEqual(selectSystemIntegration([info], 'unrelated'), { status: 'none' });
    assert.equal(selectSystemIntegration([info], 'native-example').status, 'selected');
    assert.deepEqual(selectSystemIntegration([info, { ...info, id: 'another' }], 'native-example'), { status: 'ambiguous', ids: ['another', 'sd-example'] });

    for (const bad of [null, [], {}, { systems: [] }, { systems: 'native-example' },
        { systems: [{ id: '../native' }] }, { systems: [{ id: 'native', maximumVersion: '4.0.6' }] },
        { systems: [{ id: 'native', minimumVersion: 'latest' }] },
        { systems: [{ id: 'native', minimumVersion: '9007199254740992' }] },
        { systems: [{ id: 'native', referenceURL: 'javascript:alert(1)' }] },
        { systems: [{ id: 'native', referenceURL: 'https://user:secret@example.org' }] },
        { systems: [{ id: 'native', purpose: 'Text\nwith controls' }] },
        { systems: [{ id: 'native' }, { id: 'native' }] },
        { systems: [{ id: 'native' }], modules: { requred: [] } },
        { systems: [{ id: 'native' }], modules: { required: [{ id: 'same' }], optional: [{ id: 'same' }] } },
        { systems: Array.from({ length: 65 }, (_, i) => ({ id: `native-${i}` })) },
    ]) assert.ok(validateNativeSystemRequirements(bad).length > 0, JSON.stringify(bad));

    const pkg = (id: string, kind: 'system' | 'module', version: string | null, enabled: boolean | null = true): FoundryPackageDescriptor =>
        ({ id, kind, version, enabled, title: id, packs: [], capabilities: { compendiumArt: false } });
    const snapshot: Extract<FoundryPackageSnapshot, { status: 'ready' }> = {
        status: 'ready', worldId: 'world', revision: 1,
        system: pkg('native-example', 'system', '4.1.2'), modules: [pkg('rules', 'module', '2.3.0')],
    };
    const evaluate = (overrides: Partial<typeof snapshot> = {}) => evaluateNativeRequirements(info, { ...snapshot, ...overrides });
    const ready = evaluate();
    assert.equal(ready.status, 'ready');
    assert.equal(ready.diagnostics.find(row => row.requirement.id === 'art')?.state, 'missing');
    assert.ok(ready.diagnostics.find(row => row.requirement.id === 'art')?.remediation?.includes('Foundry'));
    assert.equal(evaluate({ system: pkg('native-example', 'system', '99.0.0') }).status, 'ready', 'no upper cap');
    assert.equal(evaluate({ system: pkg('alternative', 'system', null) }).status, 'ready', 'only matching alternative is required');
    assert.equal(evaluate({ system: pkg('unrelated', 'system', '1.0') }).status, 'unrelated-world');
    assert.equal(evaluate({ system: pkg('native-example', 'system', '4.1.1') }).diagnostics[0].state, 'below-minimum');
    assert.equal(evaluate({ system: pkg('native-example', 'system', '4.1.2-beta') }).diagnostics[0].state, 'unknown');
    assert.equal(evaluate({ system: pkg('native-example', 'system', null) }).status, 'unavailable');
    assert.equal(evaluate({ modules: [] }).diagnostics.find(row => row.requirement.id === 'rules')?.state, 'missing');
    assert.equal(evaluate({ modules: [pkg('rules', 'module', '2.3', false)] }).diagnostics[1].state, 'disabled');
    assert.equal(evaluate({ modules: [pkg('rules', 'module', '2.3', null)] }).diagnostics[1].state, 'unknown');
    assert.equal(evaluate({ modules: [pkg('rules', 'module', '2.2')] }).status, 'unavailable');
    const unknown: FoundryPackageSnapshot = { status: 'unavailable', reason: 'incomplete-metadata' };
    assert.equal(evaluateNativeRequirements(info, unknown).status, 'unavailable');
    assert.ok(evaluateNativeRequirements(info, unknown).diagnostics.every(row => row.state === 'unknown'));
    assert.equal(evaluateNativeRequirements({ id: 'legacy' }, unknown).status, 'ready', 'legacy declarations remain unchanged');
    assert.equal(snapshot.system.version, '4.1.2', 'evaluation does not mutate observed metadata');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    run(); console.log('system-requirements.test.ts passed');
}
