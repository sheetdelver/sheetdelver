/** Actual SDK dialogs + actual player boundary, mocked transports only. No services. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import postcss from 'postcss';
import tailwind from '@tailwindcss/postcss';

const output = fs.mkdtempSync(path.join(os.tmpdir(), 'sd-shared-dialogs-'));
const fixture = `
import React,{useState,StrictMode} from 'react';import{createRoot}from'react-dom/client';
import Dialog from './src/client/ui/components/Dialog';
import RollDialog from './src/client/ui/components/RollDialog';
import LoadingModal from './src/client/ui/components/LoadingModal';
import{ConfirmationModal}from'./src/client/ui/components/ConfirmationModal';
import{PlayerWorldBoundary}from'./src/client/ui/components/PlayerWorldBoundary';
import{SDKComponentsContext,useSDKComponents}from'./src/shared/sdk/react';
const paper={surface:'var(--paper)',foreground:'#30251c',muted:'#655442',border:'#8b7355',accent:'#764b24',accentForeground:'#fff8e7',control:'#fff8e7',focus:'#754c24',fontFamily:'Georgia, serif'};
const purple={surface:'#312342',foreground:'#f6f0ff',muted:'#c8b4da',border:'#aa77bb',accent:'#bb88dd',accentForeground:'#201629',control:'#201629',focus:'#ddbbff'};
function Sheet(){const[open,setOpen]=useState(false),[confirm,setConfirm]=useState(false),[roll,setRoll]=useState(false),[palette,setPalette]=useState('core'),[long,setLong]=useState(false);const{Dialog:D}=useSDKComponents();window.palette=setPalette;window.removeInvoker=()=>document.getElementById('opener')?.remove();
return <div className="sdk-module--fixture" style={{'--paper':'#f4ead8'}}>
<button id="opener" onClick={()=>setOpen(true)}>Open dialog</button><button onClick={()=>setConfirm(true)}>Open legacy confirmation</button><button>Outside</button>
<D isOpen={open} title="System check" description="Choose your system options." tokens={palette==='paper'?paper:palette==='purple'?purple:undefined} onClose={()=>setOpen(false)}
footer={<><button className="sd-ui-button" onClick={()=>setConfirm(true)}>Confirm choice</button><button className="sd-ui-button" onClick={()=>setRoll(true)}>Open roll</button><button className="sd-ui-button" onClick={()=>setOpen(false)}>Done</button></>}>
<div style={{display:"grid",gap:12}}><label htmlFor="difficulty">Difficulty</label><select id="difficulty" className="sd-ui-control"><option>Regular</option><option>Hard</option><option>Extreme</option></select>
<label htmlFor="draft">Draft</label><input id="draft" className="sd-ui-control"/>
<button className="sd-ui-button" disabled>Unavailable option</button><button className="sd-ui-button" onClick={()=>setLong(v=>!v)}>Long content</button>
{long&&<div style={{height:1500}}>Long content remains within the dialog.</div>}
</div><ConfirmationModal isOpen={confirm} title="Confirm choice" message="Apply this choice?" theme={{title:'legacy-title'}} onCancel={()=>setConfirm(false)} onConfirm={()=>{window.submits++;setConfirm(false)}}/>
<RollDialog isOpen={roll} title="Legacy roll" type="ability" tokens={palette==='paper'?paper:undefined} onClose={()=>setRoll(false)} onConfirm={()=>{window.submits++;setRoll(false)}}/>
</D>
{!open&&<ConfirmationModal isOpen={confirm} title="Confirm choice" message="Apply this choice?" theme={{title:'legacy-title'}} onCancel={()=>setConfirm(false)} onConfirm={()=>{window.submits++;setConfirm(false)}}/>}
</div>}
function App(){const[state,setState]=useState({step:'dashboard',linkState:'ready',token:'marker',worldId:'world-a',currentUserId:'player',sessionEpoch:1});window.state=state;window.transition=patch=>setState(s=>({...s,...patch}));return <SDKComponentsContext.Provider value={{Dialog,RollDialog,ConfirmationModal,LoadingModal}}><div className="sd-player-root" data-sd-appearance={window.appearance}><PlayerWorldBoundary><Sheet/></PlayerWorldBoundary></div></SDKComponentsContext.Provider>}
window.submits=0;const root=createRoot(document.getElementById('root'));window.unmount=()=>root.unmount();root.render(<StrictMode><App/></StrictMode>);`;
const bundle = await build({ stdin: { contents: fixture, sourcefile: 'shared-dialogs-fixture.tsx', resolveDir: process.cwd(), loader: 'tsx' }, bundle: true, write: false, platform: 'browser', format: 'iife', jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"development"' }, plugins: [{ name: 'controlled-boundary', setup(b) {
        b.onResolve({ filter: /context\/(FoundryContext|RealtimeContext|SessionContext|UIContext)$|next\/navigation$|main\/(components\/LoadingScreen|views\/(LoginView|SetupView|WorldClosedView))$/ }, args => ({ path: args.path, namespace: 'controlled-boundary' }));
        b.onLoad({ filter: /.*/, namespace: 'controlled-boundary' }, ({ path: p }) => ({ loader: 'js', contents:
            p.endsWith('FoundryContext') ? 'export const useFoundry=()=>({...window.state,users:[],handleLogin:async()=>{}});'
            : p.endsWith('RealtimeContext') ? 'export const useRealtime=()=>window.state;'
            : p.endsWith('SessionContext') ? 'export const useSession=()=>window.state;'
            : p.endsWith('UIContext') ? 'const resetUI=()=>{};export const useUI=()=>({resetUI});'
            : p==='next/navigation' ? 'const router={replace(){}};export const useRouter=()=>router;export const usePathname=()=>"/";'
            : 'export const LoadingScreen=()=>null,LoginView=()=>null,SetupView=()=>null,WorldClosedView=()=>null;' }));
    } }] });
const css = await postcss([tailwind({ base: process.cwd() })]).process(fs.readFileSync('src/app/globals.css', 'utf8').replace('@import "tailwindcss";', '@import "tailwindcss" source(none);\n@source "../client/ui/components";'), { from: path.resolve('src/app/globals.css') });
const { chromium } = await import(process.env.SD_PLAYWRIGHT_MODULE);
const browser = await chromium.launch({ executablePath: process.env.SD_BROWSER_EXECUTABLE || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--disable-background-networking'] });
const styles = {};
try {
    for (const width of [320,390,820,1440]) for (const appearance of ['light','dark']) {
        const page = await browser.newPage({ viewport: { width, height: 900 } });
        const errors=[]; page.on('pageerror',error=>errors.push(error.message));
        await page.route('**/*', route => {
            assert.equal(new URL(route.request().url()).hostname, '127.0.0.1');
            return route.fulfill({ contentType:'text/html', body:`<html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css.css}\n.sdk-module--fixture .legacy-title{color:rgb(123,45,67)} .sdk-module--fixture button.sd-ui-button{padding:.5rem .75rem;min-height:40px} .sdk-module--fixture .sd-ui-control{padding:.5rem;min-height:40px;width:100%}</style></head><body data-sd-appearance="${appearance}"><div id="root"></div><script>window.appearance=${JSON.stringify(appearance)}</script><script>${bundle.outputFiles[0].text}</script></body></html>` });
        });
        await page.goto('http://127.0.0.1:31997/');
        const opener=page.getByRole('button',{name:'Open dialog',exact:true});
        await opener.click(); const dialog=page.getByRole('dialog',{name:'System check',exact:true});await dialog.waitFor();
        styles[appearance]=await dialog.evaluate(e=>getComputedStyle(e).backgroundColor);
        for(const key of ['Tab','Shift+Tab']) for(let i=0;i<10;i++){
            await page.keyboard.press(key);assert.ok(await dialog.evaluate(e=>e.contains(document.activeElement)),key+' contained');
        }
        for(const palette of ['paper','purple']) {
            await page.evaluate(p=>window.palette(p),palette);
            const expected=palette==='paper'?'rgb(244, 234, 216)':'rgb(49, 35, 66)';
            await page.waitForFunction(({expected})=>getComputedStyle(document.querySelector('[aria-labelledby][role="dialog"]')).backgroundColor===expected,{expected});
            // Wait for the existing CSS color transition, not an arbitrary sleep.
            await page.waitForFunction(expected=>[...document.querySelectorAll('button')].some(e=>e.textContent==='Done'&&getComputedStyle(e).backgroundColor===expected),expected);
            const buttonStyle=await dialog.getByRole('button',{name:'Done',exact:true}).evaluate(e=>({background:getComputedStyle(e).backgroundColor,variable:getComputedStyle(e).getPropertyValue('--sd-ui-surface-raised')}));
            assert.equal(buttonStyle.background,expected,JSON.stringify(buttonStyle));
            const bounds=await dialog.boundingBox();assert.ok(bounds.x>=0&&bounds.x+bounds.width<=width+1);
            assert.equal(await dialog.getByLabel('Draft',{exact:true}).evaluate(e=>getComputedStyle(e).color),palette==='paper'?'rgb(48, 37, 28)':'rgb(246, 240, 255)');
            await page.screenshot({path:path.join(output,`${appearance}-${palette}-${width}.png`)});
        }
        await dialog.getByRole('button',{name:'Confirm choice',exact:true}).click();
        const confirm=page.getByRole('alertdialog',{name:'Confirm choice',exact:true});await confirm.waitFor();
        assert.equal(await confirm.getByRole('heading').evaluate(e=>getComputedStyle(e).color),'rgb(123, 45, 67)','module class survives top layer');
        assert.ok(await confirm.getByRole('button',{name:'Cancel',exact:true}).evaluate(e=>e===document.activeElement));
        for(let i=0;i<8;i++){await page.keyboard.press('Tab');assert.ok(await confirm.evaluate(e=>e.contains(document.activeElement)));}
        await page.keyboard.press('Escape');await confirm.waitFor({state:'detached'});assert.ok(await dialog.isVisible());
        assert.ok(await dialog.getByRole('button',{name:'Confirm choice',exact:true}).evaluate(e=>e===document.activeElement));
        assert.equal(await page.evaluate(()=>document.body.style.overflow),'hidden');
        await dialog.getByRole('button',{name:'Open roll',exact:true}).click();
        const roll=page.getByRole('dialog',{name:'Legacy roll',exact:true});await roll.waitFor();
        await page.keyboard.press('Escape');await roll.waitFor({state:'detached'});assert.ok(await dialog.isVisible());
        await dialog.getByRole('button',{name:'Long content',exact:true}).click();
        assert.ok(await dialog.evaluate(e=>e.scrollHeight>e.clientHeight&&e.clientHeight<=innerHeight*.91));
        await page.keyboard.press('Escape');await dialog.waitFor({state:'detached'});
        assert.ok(await opener.evaluate(e=>e===document.activeElement));assert.equal(await page.evaluate(()=>document.body.style.overflow),'');
        await opener.click();await dialog.waitFor();await dialog.getByLabel('Draft',{exact:true}).fill('old world');
        await page.evaluate(()=>window.transition({linkState:'disconnected'}));await dialog.waitFor({state:'detached'});
        assert.equal(await page.locator('dialog[open]').count(),0,'no native top-layer escape from blocked world');
        assert.equal(await page.evaluate(()=>document.body.style.overflow),'');
        await page.evaluate(()=>window.transition({linkState:'ready'}));await dialog.waitFor();
        assert.equal(await dialog.getByLabel('Draft',{exact:true}).inputValue(),'','unmounted dialog content resets on suspension');
        await page.evaluate(()=>window.transition({worldId:'world-b'}));await dialog.waitFor({state:'detached'});await opener.waitFor();
        await opener.click();await dialog.waitFor();
        await page.evaluate(()=>window.transition({sessionEpoch:2}));await dialog.waitFor({state:'detached'});await opener.waitFor();
        assert.equal(await page.evaluate(()=>window.submits),0,'no submission or replay during lifecycle changes');
        await page.getByRole('button',{name:'Open legacy confirmation',exact:true}).click();await confirm.waitFor();
        await page.keyboard.press('Escape');await confirm.waitFor({state:'detached'});
        await opener.click();await dialog.waitFor();await page.evaluate(()=>window.removeInvoker());await page.keyboard.press('Escape');
        await dialog.waitFor({state:'detached'});assert.equal(await page.evaluate(()=>document.body.style.overflow),'');
        await page.reload();await opener.click();await dialog.getByRole('button',{name:'Confirm choice',exact:true}).click();await confirm.waitFor();
        await page.evaluate(()=>window.unmount());assert.equal(await page.locator('dialog[open]').count(),0);assert.equal(await page.evaluate(()=>document.body.style.overflow),'');
        assert.deepEqual(errors,[]);await page.close();
    }
    assert.notEqual(styles.light,styles.dark,'Core appearance fallback differs');
    console.log('PASS: shared dialogs, scoped tokens, class compatibility, nested focus, overflow and real player-boundary retirement across eight sizes/themes. '+output);
} finally { await browser.close(); }
