/** Actual player boundary, delayed router transitions, no Foundry or network access. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
if (!process.env.SD_PLAYWRIGHT_MODULE) throw Error('Existing isolated SD_PLAYWRIGHT_MODULE required');
const { chromium } = await import(process.env.SD_PLAYWRIGHT_MODULE);
const output = fs.mkdtempSync(path.join(os.tmpdir(), 'sd-world-navigation-'));
const hook = `import {useSyncExternalStore} from 'react';`;
const stubs = new Map([
    ['next/navigation', `${hook} const router={replace(path){window.fixture.replacements.push(path)}};export const useRouter=()=>router;export const usePathname=()=>useSyncExternalStore(window.fixture.subscribe,()=>window.fixture.path);`],
    ['@client/ui/context/FoundryContext', `${hook} export const useFoundry=()=>useSyncExternalStore(window.fixture.subscribe,()=>window.fixture.world);`],
    ['@client/ui/context/SessionContext', `export const useSession=()=>({token:'marker',currentUserId:'same-user-id',sessionEpoch:1});`],
    ['@client/ui/context/RealtimeContext', `${hook} export const useRealtime=()=>useSyncExternalStore(window.fixture.subscribe,()=>window.fixture.link);`],
    ['@client/ui/context/UIContext', `const resetUI=()=>{window.fixture.resets++};export const useUI=()=>({resetUI});`],
    ['@client/ui/main/components/LoadingScreen', 'export const LoadingScreen=()=>null;'],
    ['@client/ui/main/views/LoginView', 'export const LoginView=()=>null;'],
    ['@client/ui/main/views/SetupView', 'export const SetupView=()=>null;'],
    ['@client/ui/main/views/WorldClosedView', 'export const WorldClosedView=()=>null;'],
    ['@client/ui/components/LoadingModal', 'export default ()=>null;'],
]);
const bundle = await build({stdin:{contents:`
import React,{useEffect} from 'react';import {createRoot} from 'react-dom/client';
import {usePathname} from 'next/navigation';import {useFoundry} from '@client/ui/context/FoundryContext';
import {PlayerWorldBoundary} from './src/client/ui/components/PlayerWorldBoundary';
function Actor({world,path}){useEffect(()=>{window.fixture.actorRequests.push({world,path})},[world,path]);return <div id="actor">{world}</div>}
function App(){const path=usePathname();const {worldId}=useFoundry();return <PlayerWorldBoundary>{path==='/'?<div id="dashboard">Dashboard</div>:<Actor world={worldId} path={path}/>}</PlayerWorldBoundary>}
createRoot(document.getElementById('root')).render(<App/>);
`,resolveDir:process.cwd(),loader:'tsx',sourcefile:'world-navigation-fixture.tsx'},bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',plugins:[{name:'controlled-host',setup(b){b.onResolve({filter:/.*/},a=>stubs.has(a.path)?{path:a.path,namespace:'fixture'}:undefined);b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:stubs.get(a.path),loader:'js',resolveDir:process.cwd()}));}}]});
const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',headless:true});
const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
let initialWorld='world-a';
try {
    await page.route('**/*',route=>{
        const url=new URL(route.request().url());
        if(url.origin!=='http://127.0.0.1:31998')return route.abort();
        return route.fulfill({contentType:'text/html',body:`<div id="root"></div><script>
const listeners=new Set();window.fixture={path:'/actors/same-actor-id',world:{worldId:${JSON.stringify(initialWorld)},step:'dashboard',system:{},users:[]},link:{linkState:'ready',maintenance:null},actorRequests:[],replacements:[],resets:0,subscribe(fn){listeners.add(fn);return()=>listeners.delete(fn)},set(value){Object.assign(this,value);listeners.forEach(fn=>fn())}};
</script><script>${bundle.outputFiles[0].text}</script>`});
    });
    await page.goto('http://127.0.0.1:31998/actors/same-actor-id');await page.locator('#actor').waitFor();
    await page.waitForFunction(()=>window.fixture.actorRequests.length===1);
    const transition=async(worldId,step,linkState)=>page.evaluate(({worldId,step,linkState})=>window.fixture.set({world:{worldId,step,system:{},users:[]},link:{linkState,maintenance:null}}),{worldId,step,linkState});
    await transition('world-a','startup','disconnected');
    assert.equal(await page.locator('#actor').evaluate(e=>!!e.closest('[inert]')),true);
    await transition(null,'world-closed','guest');await page.locator('#actor').waitFor({state:'detached'});
    await transition('world-b','login','guest');await page.waitForFunction(()=>window.fixture.replacements.includes('/'));
    await transition('world-b','dashboard','ready');
    // Router navigation deliberately remains unacknowledged while login completes.
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    assert.equal(await page.locator('#actor').count(),0);
    assert.deepEqual(await page.evaluate(()=>window.fixture.actorRequests),[{world:'world-a',path:'/actors/same-actor-id'}]);
    await page.evaluate(()=>window.fixture.set({path:'/'}));await page.locator('#dashboard').waitFor();
    await page.evaluate(()=>window.fixture.set({path:'/actors/same-actor-id'}));await page.locator('#actor').waitFor();
    await page.waitForFunction(()=>window.fixture.actorRequests.length===2);
    await transition(null,'world-closed','guest');await page.locator('#actor').waitFor({state:'detached'});
    await transition('world-b','login','guest');await transition('world-b','dashboard','ready');
    await page.locator('#actor').waitFor();assert.equal(await page.evaluate(()=>window.fixture.path),'/actors/same-actor-id');
    initialWorld='world-b';await page.reload();await page.locator('#actor').waitFor();
    assert.deepEqual(await page.evaluate(()=>window.fixture.replacements),[],'same-world reload retains sheet');
    initialWorld='world-c';await page.reload();await page.waitForFunction(()=>window.fixture.replacements.includes('/'));
    assert.deepEqual(await page.evaluate(()=>window.fixture.actorRequests),[],'cross-world full reload never fetches the old actor');
    await page.evaluate(()=>window.fixture.set({path:'/'}));await page.locator('#dashboard').waitFor();
    await page.screenshot({path:path.join(output,'new-world-dashboard.png')});
    await page.evaluate(()=>sessionStorage.clear());await page.reload();await page.locator('#actor').waitFor();
    assert.deepEqual(await page.evaluate(()=>window.fixture.replacements),[],'fresh shared deep links remain supported');
    assert.deepEqual(errors,[]);console.log('PASS: world switch, delayed navigation/login race, same-world recovery/reload, cross-world reload and fresh deep link. '+output);
}finally{await browser.close();}
