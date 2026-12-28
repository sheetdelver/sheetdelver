import assert from 'node:assert/strict';
import { validateWorldSettings, type WorldSettingDeclaration } from '@shared/sdk/world';
import { validateNativeSystemRequirements, evaluateNativeRequirements } from '@shared/contracts/systemRequirements';
import type { FoundryPackageSnapshot } from '@shared/sdk/packages';
import { compareNativeVersions, isNativeVersionRange, matchesNativeVersion, nativeVersionParts } from '@shared/contracts/nativeVersions';
import { resolveModuleCompatibility } from '@modules/registry/lifecycle/compatibilityResolver';
import { versionMatches } from '@server/services/world/ModuleWorldContextService';

export function run() {
    for (const value of ['1', '1.2', '0.3.0', '1.2.3.4.5', 'V1', 'V1.2', 'v0.3.0', 9.2]) {
        assert.ok(nativeVersionParts(value), String(value));
        assert.equal(matchesNativeVersion(value, '>=0 <10'), true);
    }
    for (const value of ['', 'v', 'latest', '1.2-beta', '1..2', '1.2+build', '-1', '1e3',
        '9007199254740992', '1.'.repeat(128), Infinity, NaN, null, {}]) {
        assert.equal(nativeVersionParts(value), null, String(value));
        assert.equal(matchesNativeVersion(value, '>=0'), false);
    }
    for (const [actual, bound, order] of [['9.2', '9.2', 0], ['9.2', '9.2.0', -1],
        ['9.2.0', '9.2', 1], ['1.10', '1.9', 1], ['V1.2', 'v1.2', 0],
        ['1.2.3.4.5', '1.2.3.4.6', -1], ['1.0', '2', -1]] as const) {
        assert.equal(compareNativeVersions(actual, bound), order);
    }
    for (const range of ['>=V1 <V2', '=v1.2', '1', '>1.2.3.4 <=2', '>=0.3.0']) assert.ok(isNativeVersionRange(range));
    for (const range of ['', '*', '^1.2', '>=latest', '>=1 || <2', '>=1 garbage', '>=1, <2']) {
        assert.equal(isNativeVersionRange(range), false);
        assert.equal(matchesNativeVersion('1.2', range), false);
    }
    const setting: WorldSettingDeclaration = { key: 'CoC7.phase', scope: 'world', systemVersion: '>=9.2 <9.3',
        schema: { type: 'boolean' }, exposure: 'authenticated', affectsPreparation: true,
        default: { value: false, source: 'native registration fixture', systemVersion: '=9.2' } };
    for (const version of ['1', 'V1.2', 'v0.3.0', '1.2.3.4.5', '9.2']) {
        assert.deepEqual(validateWorldSettings([{ ...setting, systemVersion: `=${version}`,
            default: { ...setting.default!, systemVersion: `=${version}` } }], ['CoC7']), []);
        const info = { id: 'integration', foundry: { systems: [{ id: 'CoC7', minimumVersion: version }] } };
        assert.deepEqual(validateNativeSystemRequirements(info.foundry), []);
        const snapshot: FoundryPackageSnapshot = { status: 'ready', worldId: 'w', revision: 1, modules: [],
            system: { id: 'CoC7', kind: 'system', title: 'Fixture', version, enabled: true, packs: [], capabilities: { compendiumArt: false } } };
        assert.equal(evaluateNativeRequirements(info, snapshot).status, 'ready');
        assert.equal(snapshot.system.version, version, 'comparison never rewrites native metadata');
    }
    for (const invalid of ['latest', '^9.2', '>=9.2 || =10']) {
        assert.ok(validateWorldSettings([{ ...setting, systemVersion: invalid }], ['CoC7']).length);
        assert.ok(validateWorldSettings([{ ...setting, default: { ...setting.default!, systemVersion: invalid } }], ['CoC7']).length);
    }
    assert.ok(validateNativeSystemRequirements({ systems: [{ id: 'CoC7', minimumVersion: 9.2 }] }).length,
        'manifest declaration stays a string even though native numeric observations can be compared');
    assert.equal(versionMatches('9.2', '>=9.2 <9.3'), true);
    assert.equal(versionMatches('V1.2', '>=1 <2'), true);
    assert.equal(versionMatches('9.2', '>=9.2.0'), false, 'Foundry treats additional parts as significant');
    assert.equal(resolveModuleCompatibility({ coreVersion: '1.2', requiredCoreVersion: '>=1.0.0', providedApiContracts: {} }).compatible, false,
        'native versions do not weaken application/API SemVer validation');
    console.log('native version compatibility: PASS');
}

if (import.meta.url === `file://${process.argv[1]}`) run();
