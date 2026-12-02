import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { compendiumDocumentMatchesCategory, parseCompendiumSelections, resolveCompendiumSelections, validateCompendiumCategories,
    type CompendiumCategory } from '@shared/contracts/compendiumSelections';
import type { CompendiumPackConfig } from '@shared/sdk/interfaces';

export async function run() {
    const config: CompendiumPackConfig = { packs: [
        { id: 'rules.migrations', type: 'Item', hydrate: true, provider: { kind: 'system', id: 'rules' }, availability: 'essential' },
        { id: 'rules.legacy', type: 'Actor', hydrate: false },
        ...['rules.gear', 'extra.gear', 'other.gear'].map(id => ({ id, type: 'Item' as const, hydrate: true,
            provider: { kind: id.startsWith('rules.') ? 'system' as const : 'module' as const, id: id.split('.')[0] }, availability: 'supplemental' as const })),
    ] };
    const category: CompendiumCategory = { id: 'gear', label: 'Equipment', type: 'Item', mode: 'alternative',
        packs: ['rules.gear', 'extra.gear', 'other.gear'], defaults: ['rules.gear'],
        schema: { documentTypes: ['weapon', 'equipment'], requiredFields: [
            { path: 'name', type: 'string' }, { path: 'system.price.value', type: 'number' }, { path: 'effects', type: 'array' },
        ] } };
    assert.deepEqual(validateCompendiumCategories([category], config), []);
    assert.deepEqual(validateCompendiumCategories([{ ...category, schema: { ...category.schema, documentTypes: ['custom.weapon'] } }], config), []);
    const original = structuredClone(config), originalCategory = structuredClone(category);
    const defaults = resolveCompendiumSelections(config, [category], []);
    assert.deepEqual(defaults.config.packs.map(pack => pack.id), ['rules.migrations', 'rules.legacy', 'rules.gear']);
    assert.deepEqual(defaults.excludedPackIds, ['extra.gear', 'other.gear']);
    const selected = resolveCompendiumSelections(config, [category], [{ categoryId: 'gear', packIds: ['extra.gear'] }]);
    assert.deepEqual(selected.config.packs.map(pack => pack.id), ['rules.migrations', 'rules.legacy', 'extra.gear']);
    assert.deepEqual(selected.categories, [{ categoryId: 'gear', packIds: ['extra.gear'] }]);
    const empty = resolveCompendiumSelections(config, [category], [{ categoryId: 'gear', packIds: [] }]);
    assert.deepEqual(empty.config.packs.map(pack => pack.id), ['rules.migrations', 'rules.legacy'], 'empty choice cannot waive canonical inputs');
    const additional = resolveCompendiumSelections(config, [{ ...category, mode: 'additional' }], [{ categoryId: 'gear', packIds: ['extra.gear'] }]);
    assert.deepEqual(additional.categories[0].packIds, ['rules.gear', 'extra.gear']);
    const canonicalOrder = resolveCompendiumSelections(config, [category], [{ categoryId: 'gear', packIds: ['other.gear', 'extra.gear'] }]);
    assert.deepEqual(canonicalOrder.categories[0].packIds, ['extra.gear', 'other.gear']);
    assert.deepEqual(config, original); assert.deepEqual(category, originalCategory);
    assert.deepEqual(resolveCompendiumSelections(config, [], []).config, config, 'legacy manifests are unaffected');

    for (const invalid of [null, {}, [{ categoryId: 'missing', packIds: [] }],
        [{ categoryId: 'gear', packIds: ['unlisted.gear'] }], [{ categoryId: 'gear', packIds: ['rules.migrations'] }],
        [{ categoryId: 'gear', packIds: ['extra.gear', 'extra.gear'] }],
        [{ categoryId: 'gear', packIds: [] }, { categoryId: 'gear', packIds: [] }],
        [{ categoryId: 'gear', packIds: [], extra: true }], Array(33).fill({ categoryId: 'gear', packIds: [] })]) {
        assert.throws(() => parseCompendiumSelections(invalid, [category]), 'malformed/stale submissions fail without silently changing scope');
    }
    for (const override of [
        { packs: ['rules.migrations'] }, { packs: ['rules.legacy'] }, { packs: ['missing.gear'] },
        { defaults: ['missing.gear'] }, { type: 'Actor' }, { packs: ['extra.gear', 'extra.gear'] },
        { label: '\nBad' }, { id: '../escape' }, { mode: 'replaceEverything' }, { unknown: true },
        { schema: { requiredFields: [] } }, { schema: { requiredFields: [{ path: '__proto__.x', type: 'string' }] } },
        { schema: { documentTypes: [], requiredFields: [{ path: 'name', type: 'string' }] } },
        { schema: { requiredFields: [{ path: 'name', type: 'function' }] } },
        { schema: { requiredFields: [{ path: 'name', type: 'string' }, { path: 'name', type: 'string' }] } },
    ]) assert(validateCompendiumCategories([{ ...category, ...override }], config).length);
    assert(validateCompendiumCategories([category, { ...category, id: 'second' }], config).some(error => error.includes('more than one')));
    assert(validateCompendiumCategories([category, category], config).some(error => error.includes('unique safe ID')));
    assert(validateCompendiumCategories([category], { packs: config.packs.map(pack => ({ ...pack, hydrate: false })) }).length);
    assert(validateCompendiumCategories([category], { packs: config.packs.map(({ provider: _provider, ...pack }) => pack) }).length);

    const document = { _id: 'fixture', name: 'Blade', type: 'weapon', system: { price: { value: 0 } }, effects: [] };
    assert(compendiumDocumentMatchesCategory(document, category));
    for (const bad of [null, {}, { ...document, _id: '' }, { ...document, type: 'spell' },
        { ...document, effects: {} }, { ...document, system: { price: { value: '1' } } },
        { ...document, system: { price: { value: NaN } } }, { ...document, system: { price: { value: Infinity } } },
        { ...document, system: Object.create({ price: { value: 1 } }) }, { ...document, system: {} }]) {
        assert.equal(compendiumDocumentMatchesCategory(bad, category), false);
    }
    assert(compendiumDocumentMatchesCategory({ ...document, system: {}, enabled: false }, { ...category,
        schema: { requiredFields: [{ path: 'system', type: 'object' }, { path: 'enabled', type: 'boolean' }] } }));
    console.log('compendium-selections tests passed');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) void run();
