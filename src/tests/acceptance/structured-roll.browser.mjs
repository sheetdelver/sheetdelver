/** Isolated Core components and real dice renderer. No Foundry, sockets or user sessions. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import postcss from 'postcss';
import tailwind from '@tailwindcss/postcss';
const root = process.cwd(), require = createRequire(root + '/package.json');
const { chromium } = await import(process.env.SD_PLAYWRIGHT_MODULE || 'playwright');
const output = mkdtempSync('/tmp/sd-structured-roll-');
// A system's isolated route fixture may supply its actual serialized message.
// The default fixture remains independent of any installed system module.
const suppliedMessage = process.env.SD_STRUCTURED_ROLL_MESSAGE
    ? JSON.parse(readFileSync(process.env.SD_STRUCTURED_ROLL_MESSAGE, 'utf8')) : null;
const css = await postcss([tailwind({ base: root })]).process(readFileSync('src/app/globals.css', 'utf8'), { from: resolve('src/app/globals.css') });
const bundle = await require('esbuild').build({ stdin: { resolveDir: root, loader: 'tsx', contents: `
import React,{useState} from 'react';import {createRoot} from 'react-dom/client';
import {ChatMessageCard} from './src/client/ui/components/Chat/ChatMessageCard';
import ConfiguredRollDialog from './src/client/ui/components/ConfiguredRollDialog';
import {SharedDiceAnimation} from './src/client/ui/components/Dice/SharedDiceAnimation';
import {DicePresentationQueue} from './src/client/ui/components/Dice/presentationQueue';
import {defaultDiceBehavior} from './src/client/ui/components/Dice/behavior';
import {defaultDiceAppearance} from './src/client/ui/components/Dice/appearance';
const queue=new DicePresentationQueue(),behavior={...defaultDiceBehavior,lowEffects:true,displayDurationMs:5000};
queue.configure(true,behavior,'player');window.boxes=[];window.trace=[];
const suppliedMessage=${JSON.stringify(suppliedMessage)};
const message=suppliedMessage??{_id:'percentile',author:'player',user:'Investigator',isRoll:true,isContentVisible:true,
rolls:[{evaluated:true,terms:[{class:'Die',faces:10,results:[7,5,8,6].map(result=>({result}))}],formula:'4d10',total:26}],
flags:{sheetDelver:{chatCard:{result:{label:'Spot Hidden',total:46,outcome:{label:'Regular success',tone:'success'},breakdown:[
{label:'Units',value:'6'},{label:'Candidate 1',value:'40 + 6 = 46',state:'kept'},{label:'Candidate 2',value:'70 + 6 = 76',state:'dropped'},{label:'Candidate 3',value:'50 + 6 = 56',state:'dropped'}]}},
diceAppearance:[0,1,2,3].map(dieIndex=>({rollIndex:0,dieIndex,kind:dieIndex===0?'percentile-units':'percentile-tens',zeroFace:1}))}}};
function App(){const[rows,setRows]=useState([]),[open,setOpen]=useState(false);const publish=()=>setRows(queue.snapshot());
window.start=()=>{queue.created('percentile',1);queue.read([message],2);publish()};window.cancel=()=>{queue.reset();publish()};
return <main className="p-4 max-w-lg mx-auto"><h1>Structured roll review</h1><ChatMessageCard message={message}/>
<button className="sd-ui-button p-2 mt-4" onClick={()=>setOpen(true)}>Roll options</button>
<ConfiguredRollDialog isOpen={open} title="Percentile check" fields={[{kind:'markers',id:'bonus',label:'Bonus dice',max:2,defaultValue:1},{kind:'markers',id:'penalty',label:'Penalty dice',max:2,defaultValue:0}]} manual={{kind:'disabled'}} onClose={()=>setOpen(false)} onConfirm={input=>{window.input=input}}/>
<SharedDiceAnimation rolls={rows.filter(r=>!r.waiting)} behavior={behavior} appearance={defaultDiceAppearance} sound={{enabled:false,volume:0}}
onSettled={sequence=>{window.trace.push('settled');queue.settled(sequence);publish()}} onDone={sequence=>{queue.done(sequence);publish()}} onError={error=>{window.failure=String(error)}}/></main>}
const root=createRoot(document.getElementById('root'));root.render(<App/>);window.stop=()=>root.unmount();` },
    bundle: true, write: false, platform: 'browser', format: 'iife', jsx: 'automatic', plugins: [{ name: 'observe-renderer', setup(build) {
        build.onResolve({ filter: /^@3d-dice\/dice-box-threejs$/ }, () => ({ path: 'renderer', namespace: 'fixture' }));
        build.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ resolveDir: root, contents: `import Renderer from ${JSON.stringify(require.resolve('@3d-dice/dice-box-threejs'))};
export default class Observed extends Renderer {constructor(...args){super(...args);window.boxes.push(this)}}`, loader: 'js' }));
    } }] });
const browser = await chromium.launch({ headless: true, executablePath: process.env.SD_CHROME, args: ['--enable-unsafe-swiftshader'] });
try {
    for (const appearance of ['light', 'dark']) for (const width of [390, 1000]) {
        const page = await browser.newPage({ viewport: { width, height: 850 } }), errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.route('**/*', route => {
            const url = new URL(route.request().url());
            if (url.origin !== 'http://fixture.invalid') return route.abort();
            if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: `<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css.css}</style></head><body data-sd-appearance="${appearance}" class="sd-ui-surface"><div id="root"></div></body></html>` });
            const asset = resolve(root, 'public', '.' + decodeURIComponent(url.pathname));
            if (!asset.startsWith(resolve(root, 'public/dice') + sep)) return route.abort();
            try { return route.fulfill({ body: readFileSync(asset), contentType: asset.endsWith('.mp3') ? 'audio/mpeg' : 'image/jpeg' }); } catch { return route.abort(); }
        });
        await page.goto('http://fixture.invalid/'); await page.addScriptTag({ content: bundle.outputFiles[0].text });
        await page.getByText('Regular success', { exact: true }).waitFor();
        assert.equal(await page.getByText('46', { exact: true }).count(), 1);
        assert.equal(await page.getByText('4d10', { exact: true }).count(), 0);
        await page.getByText('Roll breakdown', { exact: true }).click();
        assert.equal(await page.getByText(/Dropped/).count(), 2);
        assert.equal(await page.locator('article').evaluate(el => el.scrollWidth <= el.clientWidth), true);
        await page.screenshot({ path: `${output}/${appearance}-${width}-card.png` });
        await page.getByRole('button', { name: 'Roll options', exact: true }).click();
        const dialog = page.getByRole('dialog', { name: 'Percentile check', exact: true }); await dialog.waitFor();
        const group = dialog.getByRole('group', { name: 'Bonus dice', exact: true });
        await group.getByRole('radio', { name: '1', exact: true }).focus();
        await page.keyboard.press('ArrowRight'); assert.ok(await group.getByRole('radio', { name: '2', exact: true }).isChecked());
        await dialog.getByRole('button', { name: 'Roll', exact: true }).click();
        await page.waitForFunction(() => window.input?.values.bonus === 2);
        await page.screenshot({ path: `${output}/${appearance}-${width}-markers.png` });
        await dialog.getByRole('button', { name: 'Close', exact: true }).click();
        if (width === 1000 && appearance === 'dark') {
            await page.evaluate(() => window.start());
            await page.waitForFunction(() => window.failure || window.trace.includes('settled'), null, { timeout: 25000 });
            const actual = await page.evaluate(() => ({ failure: window.failure, faces: window.boxes[0].diceList.map(die => die.getFaceValue().value) }));
            assert.equal(actual.failure, undefined);
            assert.deepEqual(actual.faces.sort((a, b) => a - b), [6, 40, 50, 70]);
            writeFileSync(output + '/physical-dice.json', JSON.stringify(actual));
            await page.screenshot({ path: output + '/recorded-percentile-dice.png' });
            await page.evaluate(() => window.cancel());
        }
        assert.deepEqual(errors, []);
        await page.evaluate(() => window.stop()); await page.close();
    }
    console.log('Structured roll cards, markers and actual percentile faces passed: ' + output);
} finally { await browser.close(); }
