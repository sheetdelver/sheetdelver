import { strict as assert } from 'node:assert';
import { evaluateModuleCompatibility, validateModuleInfoShape } from '@modules/registry/validation';
import { getCoreContractRegistry } from '@modules/registry/security/contractRegistry';
import { API_CONTRACT_VERSIONS } from '@shared/sdk';
import type { SystemModuleInfo } from '@modules/registry/types';

export function run() {
    const fixtureCoreVersion = '1.2.3';

    // Lifecycle validation and the public SDK must advertise one canonical map.
    assert.deepEqual(getCoreContractRegistry(), API_CONTRACT_VERSIONS);

    const validManifest: SystemModuleInfo = {
        id: 'shadowdark',
        title: 'Shadowdark RPG',
        manifest: {
            ui: 'src/ui/index.tsx',
            logic: 'src/server/ShadowdarkAdapter.ts',
            server: 'module/server'
        }
    };

    const validResult = validateModuleInfoShape(validManifest);
    assert.equal(validResult.valid, true);
    assert.equal(validResult.errors.length, 0);
    for (const dashboardStatus of [undefined, false, true]) assert.equal(validateModuleInfoShape({ ...validManifest, dashboardStatus }).valid, true);
    for (const dashboardStatus of ['true', {}, null]) assert.equal(validateModuleInfoShape({ ...validManifest, dashboardStatus }).valid, false);

    const explicitSystem: SystemModuleInfo = { ...validManifest, id: 'sd-shadowdark', kind: 'system',
        foundry: { systems: [{ id: 'shadowdark', minimumVersion: '4.0.0' }], modules: { optional: [{ id: 'art' }] } },
        compatibility: { apiContracts: { 'module-api': '>=1.8.0 <2.0.0' } } };
    assert.deepEqual(validateModuleInfoShape(explicitSystem), { valid: true, errors: [] });
    // Native namespaces are not SheetDelver's lowercase package IDs.
    for (const nativeId of ['CoC7', 'Mixed_System-2', 'dnd5e']) {
        const nativeSettings = { ...explicitSystem, id: 'sd-fixture',
            foundry: { systems: [{ id: nativeId }] }, worldSettings: [{
                key: `${nativeId}.developmentEnabled`, scope: 'world', systemVersion: '>=1.0.0 <2.0.0',
                schema: { type: 'boolean' }, affectsPreparation: true, exposure: 'authenticated',
            }] };
        assert.deepEqual(validateModuleInfoShape(nativeSettings), { valid: true, errors: [] });
        for (const key of ['sd-fixture.developmentEnabled', 'other.developmentEnabled', `${nativeId}/bad.flag`,
            ...(nativeId !== nativeId.toLowerCase() ? [`${nativeId.toLowerCase()}.developmentEnabled`] : [])]) {
            assert.equal(validateModuleInfoShape({ ...nativeSettings,
                worldSettings: [{ ...nativeSettings.worldSettings[0], key }] }).valid, false, key);
        }
        assert.equal(validateModuleInfoShape({ ...nativeSettings,
            worldSettings: [...nativeSettings.worldSettings, ...nativeSettings.worldSettings] }).valid, false);
    }
    for (const invalid of [
        { ...explicitSystem, kind: 'plugin' }, { ...explicitSystem, kind: undefined },
        { ...explicitSystem, foundry: undefined }, { ...explicitSystem, dependencies: ['another-system'] },
        { ...explicitSystem, compatibility: undefined },
        { ...explicitSystem, compatibility: { apiContracts: { 'module-api': '>=1.7.0 <2.0.0' } } },
        { ...explicitSystem, aliases: 23 }, { ...explicitSystem, foundry: { systems: [] } },
    ]) assert.equal(validateModuleInfoShape(invalid).valid, false);

    const invalidResult = validateModuleInfoShape({
        id: 'broken',
        title: 'Broken Module',
        manifest: {
            ui: 'module/ui'
        }
    });
    assert.equal(invalidResult.valid, false);
    assert.equal(invalidResult.errors.some((error) => error.includes('manifest.logic')), true);

    const compatible = evaluateModuleCompatibility({
        ...validManifest,
        compatibility: { coreVersion: '>=1.2.0 <2.0.0' }
    }, fixtureCoreVersion);
    assert.equal(compatible.compatible, true);

    const incompatible = evaluateModuleCompatibility({
        ...validManifest,
        compatibility: { coreVersion: '>=1.3.0 <2.0.0' }
    }, fixtureCoreVersion);
    assert.equal(incompatible.compatible, false);
    assert.equal(incompatible.reason?.includes('does not satisfy constraint'), true);

    const malformedConstraint = evaluateModuleCompatibility({
        ...validManifest,
        compatibility: { coreVersion: '^1.2.3' }
    }, fixtureCoreVersion);
    assert.equal(malformedConstraint.compatible, false);
    assert.equal(malformedConstraint.reason?.includes('Unsupported version constraint token'), true);

    const trustManifest: SystemModuleInfo = {
        ...validManifest,
        trust: { tier: 'verified-third-party' },
    };
    const trustResult = validateModuleInfoShape(trustManifest);
    assert.equal(trustResult.valid, true);

    const invalidTrustResult = validateModuleInfoShape({
        ...validManifest,
        trust: { tier: 'unknown-tier' }
    });
    assert.equal(invalidTrustResult.valid, false);
    assert.equal(
        invalidTrustResult.errors.some((error) => error.includes('trust.tier')),
        true
    );

    const permissionsResult = validateModuleInfoShape({
        ...validManifest,
        permissions: {
            network: {
                outbound: true,
                allowHosts: ['api.example.com'],
            },
            filesystem: {
                read: ['moduleData'],
                write: ['moduleData'],
            },
            adminRoutes: false,
            sensitiveData: ['actor'],
        },
    });
    assert.equal(permissionsResult.valid, true);

    const invalidPermissionsResult = validateModuleInfoShape({
        ...validManifest,
        permissions: {
            network: {
                outbound: 'yes',
            },
        },
    });
    assert.equal(invalidPermissionsResult.valid, false);
    assert.equal(
        invalidPermissionsResult.errors.some((error) => error.includes('permissions.network.outbound')),
        true
    );

    const invalidApiContractsResult = validateModuleInfoShape({
        ...validManifest,
        compatibility: {
            apiContracts: {
                'module-api': '',
            },
        },
    });
    assert.equal(invalidApiContractsResult.valid, false);
    assert.equal(
        invalidApiContractsResult.errors.some((error) => error.includes('compatibility.apiContracts')),
        true
    );

    const compatibleContracts = evaluateModuleCompatibility({
        ...validManifest,
        compatibility: {
            apiContracts: {
                'module-api': '>=1.0.0 <2.0.0',
                'ui-extension-api': '>=3.0.0 <4.0.0',
            },
        },
    }, fixtureCoreVersion);
    assert.equal(compatibleContracts.compatible, true);
    assert.equal(compatibleContracts.contractDiagnostics?.length, 2);

    const missingContract = evaluateModuleCompatibility({
        ...validManifest,
        compatibility: {
            apiContracts: {
                'non-existent-contract': '>=1.0.0',
            },
        },
    }, fixtureCoreVersion);
    assert.equal(missingContract.compatible, false);
    assert.equal(missingContract.reason?.includes('not provided by core'), true);

    const invalidContractRange = evaluateModuleCompatibility({
        ...validManifest,
        compatibility: {
            apiContracts: {
                'module-api': '^1.0.0',
            },
        },
    }, fixtureCoreVersion);
    assert.equal(invalidContractRange.compatible, false);
    assert.equal(invalidContractRange.reason?.includes('invalid constraint'), true);
}

if (import.meta.url === `file://${process.argv[1]}`) {
    try {
        run();
        console.log('module-manifest-validation.test.ts passed');
    } catch (error) {
        console.error(error);
        process.exit(1);
    }
}
