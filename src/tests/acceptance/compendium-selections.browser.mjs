/** Actual Admin components, isolated from all services/network.
 * SD_PLAYWRIGHT_MODULE=<playwright> SD_CHROME=<chrome> node src/tests/acceptance/compendium-selections.browser.mjs
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, mkdtempSync } from 'node:fs';
const root = process.cwd(), require = createRequire(root + '/package.json');
const { chromium } = await import(process.env.SD_PLAYWRIGHT_MODULE || 'playwright');
const output = mkdtempSync('/tmp/sd-adr81-content-ui-');
const bundle = await require('esbuild').build({ stdin: { resolveDir: root, loader: 'tsx', contents: `
import React from 'react'; import {createRoot} from 'react-dom/client';
import Panel from './src/app/(admin)/components/CompendiumSelectionPanel';
const root=createRoot(document.getElementById('root'));
const review={revision:'first',issues:['Equipment contains a removed candidate. Its content is excluded until reviewed.'],categories:[
 {id:'gear',label:'Equipment',mode:'alternative',defaults:['rules.gear'],packIds:[],needsReview:true,candidates:[
  {id:'rules.gear',label:'Core equipment',state:'not-selected'},
  {id:'community-expanded-equipment.long-compendium-name',label:'Community equipment',state:'present'},
  {id:'optional.equipment',label:'Optional equipment',state:'provider-missing'}]},
 {id:'tables',label:'Treasure tables',mode:'additional',defaults:['rules.tables'],packIds:['rules.tables'],needsReview:false,candidates:[
  {id:'rules.tables',label:'Core treasure',state:'present'},{id:'community.tables',label:'Community treasure',state:'not-selected'}]}
]};
window.render=(revision='first')=>root.render(<Panel key={revision} review={{...review,revision}} onSave={choices=>{
 window.saved=choices;return new Promise((resolve,reject)=>{window.finish=resolve;window.fail=()=>reject(new Error('World changed. Refresh Systems before saving.'));});}}/>);
window.render();` }, bundle: true, write: false, platform: 'browser', format: 'iife', jsx: 'automatic' });
const css = await require('postcss')([require('@tailwindcss/postcss')({ base: root })]).process(readFileSync(root + '/src/app/globals.css', 'utf8'), { from: root + '/src/app/globals.css' });
const browser = await chromium.launch({ executablePath: process.env.SD_CHROME, headless: true });
try {
    for (const [width, theme] of [[390, 'dark'], [1280, 'light']]) {
        const page = await browser.newPage({ viewport: { width, height: 850 } }), errors = [];
        page.on('pageerror', error => errors.push(error.message)); await page.route('**/*', route => route.abort());
        await page.setContent(`<main class="admin-shell" data-admin-theme="${theme}" style="min-height:100vh;padding:16px;font-family:Arial;background:var(--admin-bg);color:var(--admin-text-primary)"><div id="root" style="max-width:900px;margin:auto;background:var(--admin-surface)"></div></main>`);
        await page.addStyleTag({ content: css.css }); await page.addScriptTag({ content: bundle.outputFiles[0].text });
        const extra = page.getByRole('checkbox', { name: /Community equipment/ });
        await extra.check();
        assert.equal(await page.getByRole('checkbox', { name: /Core treasure/ }).isDisabled(), true);
        await page.getByRole('button', { name: 'Save and recheck content' }).click();
        assert.equal(await extra.isDisabled(), true);
        assert.equal(await page.getByRole('button', { name: 'Applying…' }).isDisabled(), true);
        await page.evaluate(() => window.fail()); await page.getByRole('alert').waitFor();
        assert.equal(await extra.isChecked(), true, 'failed save retains draft');
        assert.equal(await extra.isDisabled(), false);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no horizontal overflow');
        await page.screenshot({ path: `${output}/${width}-${theme}.png` });
        await page.getByRole('button', { name: 'Save and recheck content' }).click();
        assert.deepEqual(await page.evaluate(() => window.saved), [
            { categoryId: 'gear', packIds: ['community-expanded-equipment.long-compendium-name'] },
            { categoryId: 'tables', packIds: ['rules.tables'] },
        ]);
        await page.evaluate(() => window.finish());
        await page.getByRole('button', { name: 'Use defaults' }).click();
        assert.equal(await extra.isChecked(), false);
        assert.equal(await page.getByRole('checkbox', { name: /Core equipment/ }).isChecked(), true);
        await page.evaluate(() => window.render('new-revision'));
        await page.waitForFunction(() => !document.querySelector('input[type=checkbox]').checked);
        assert.deepEqual(errors, []); await page.close();
    }
    console.log('Content choices: scoped payload, defaults, pending/error/retry, revision reset and responsive themes passed; ' + output);
} finally { await browser.close(); }
