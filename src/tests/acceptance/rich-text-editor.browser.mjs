/** Actual shared editor, isolated from Core/Foundry and all network requests.
 * SD_PLAYWRIGHT_MODULE=<playwright> SD_CHROME=<chrome> node src/tests/acceptance/rich-text-editor.browser.mjs
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(process.cwd() + '/package.json');
const { build } = require('esbuild');
const { chromium } = await import(process.env.SD_PLAYWRIGHT_MODULE || 'playwright');
const source = '<p class="preserve-source">Original</p><section class="secret" data-note="private"><p>Secret text</p></section>';
const bundle = await build({ stdin: { resolveDir: process.cwd(), loader: 'tsx', contents: `
import React from 'react'; import {createRoot} from 'react-dom/client';
import Editor from './src/client/ui/components/RichTextEditor';
const root=createRoot(document.getElementById('root'));
window.calls=[];window.cancelled=0;window.props={content:${JSON.stringify(source)},initialEditing:true};
window.save=html=>{window.calls.push(html);return new Promise((resolve,reject)=>{window.finish=resolve;window.fail=reject})};
window.show=(props={},remount=false)=>{window.props={...window.props,...props};if(remount)window.key=(window.key??0)+1;root.render(<Editor key={window.key??0} {...window.props} onSave={window.props.legacy?undefined:window.save} onChange={window.props.legacy?window.save:undefined} onCancel={()=>window.cancelled++}/>)};
window.show();` }, bundle: true, write: false, platform: 'browser', format: 'iife', jsx: 'automatic' });
const browser = await chromium.launch({ executablePath: process.env.SD_CHROME, headless: true });
try {
    const page = await browser.newPage({ viewport: { width: 800, height: 650 } });
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.route('**/*', r => r.abort()); await page.setContent('<div id="root"></div>');
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    const save = page.getByRole('button', { name: 'Save', exact: true });
    await save.waitFor();
    assert.equal(await page.getByRole('button', { name: 'Edit Note' }).count(), 0, 'direct editing needs no second click');
    await save.evaluate(button => { button.click(); button.click(); });
    await page.getByRole('button', { name: 'Saving…' }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Cancel' }).isDisabled(), true);
    assert.equal(await page.locator('.tiptap').getAttribute('contenteditable'), 'false');
    assert.deepEqual(await page.evaluate(() => window.calls), [source], 'one save, original unmodified HTML retained');
    await page.evaluate(() => window.fail(new Error('Synthetic persistence failure')));
    await page.getByRole('alert').waitFor();
    assert.equal(await page.locator('section.secret').textContent(), 'Secret text');
    await save.click(); await page.evaluate(() => window.finish());
    await page.getByRole('button', { name: 'Edit Note' }).waitFor();
    await page.getByRole('button', { name: 'Edit Note' }).click();
    await page.locator('.tiptap p').first().click(); await page.keyboard.press('End'); await page.keyboard.type(' revised');
    await save.click();
    assert.ok((await page.evaluate(() => window.calls.at(-1))).includes('class="secret"'));
    await page.evaluate(() => window.fail(new Error('Try again'))); await page.getByRole('alert').waitFor();
    assert.match(await page.locator('.tiptap').textContent(), /revised/);
    await page.evaluate(() => window.show({content:'<p>Updated elsewhere</p>'}));
    await save.click(); await page.getByText('This content changed elsewhere.', {exact:false}).waitFor();
    assert.match(await page.locator('.tiptap').textContent(), /revised/, 'external changes do not overwrite a draft');
    await page.getByRole('button', { name: 'Cancel' }).click();
    await page.getByRole('button', { name: 'Edit Note' }).waitFor();
    assert.equal(await page.locator('.tiptap').textContent(), 'Updated elsewhere');
    assert.equal(await page.evaluate(() => window.cancelled), 1);
    await page.evaluate(() => window.show({initialEditing:false,content:'',placeholder:'Enter notes',minHeight:120}, true));
    await page.getByRole('button', { name: 'Edit Note' }).click();
    await page.getByText('Enter notes', {exact:true}).waitFor();
    assert.equal(await page.locator('.tiptap').evaluate(el => getComputedStyle(el).minHeight), '120px');
    await page.evaluate(() => window.show({legacy:true,initialEditing:true,content:'<p>Legacy callback</p>'}, true));
    await page.getByText('Legacy callback', {exact:true}).waitFor(); await save.click();
    assert.equal(await page.evaluate(() => window.calls.at(-1)), '<p>Legacy callback</p>');
    await page.evaluate(() => window.finish());
    await page.getByRole('button', {name:'Edit Note'}).waitFor();
    assert.deepEqual(errors, []);
    console.log('Rich text editor: direct mode, awaited save, retry, secrets, conflict and cancel passed');
} finally { await browser.close(); }
