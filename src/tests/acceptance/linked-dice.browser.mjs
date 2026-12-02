/** Actual shared renderer + queue, isolated from Core/Foundry; local assets only. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync,mkdtempSync,writeFileSync} from 'node:fs';
import {resolve,sep} from 'node:path';
const root=process.cwd(),require=createRequire(root+'/package.json');
const {chromium}=await import(process.env.SD_PLAYWRIGHT_MODULE||'playwright');
const output=mkdtempSync('/tmp/sd-adr81-linked-dice-');
const bundle=await require('esbuild').build({stdin:{resolveDir:root,loader:'tsx',contents:`
import React from 'react';import {createRoot} from 'react-dom/client';
import {SharedDiceAnimation} from './src/client/ui/components/Dice/SharedDiceAnimation';
import {DicePresentationQueue} from './src/client/ui/components/Dice/presentationQueue';
import {defaultDiceBehavior} from './src/client/ui/components/Dice/behavior';
import {defaultDiceAppearance} from './src/client/ui/components/Dice/appearance';
const root=createRoot(document.getElementById('root')),queue=new DicePresentationQueue();
const behavior={...defaultDiceBehavior,lowEffects:true,displayDurationMs:5000};
window.trace=[];window.boxes=[];queue.configure(true,behavior,'player');
const publish=()=>{window.rows=queue.snapshot();root.render(<><h1>Linked dice verification</h1><p>Held: {window.rows.filter(r=>r.held).map(r=>r.id).join(', ')||'none'}</p>
<SharedDiceAnimation rolls={window.rows.filter(r=>!r.waiting)} behavior={behavior} appearance={defaultDiceAppearance} sound={{enabled:false,volume:0}}
onSettled={sequence=>{window.trace.push({kind:'settled',sequence,at:performance.now()});queue.settled(sequence);publish()}}
onDone={sequence=>{window.trace.push({kind:'done',sequence,at:performance.now()});queue.done(sequence);publish()}}
onError={error=>{window.failure=String(error);queue.configure(false,behavior,'player');publish()}}/></>)};
const roll=(faces,result)=>({evaluated:true,terms:[{class:'Die',faces,results:[{result}]}]});
window.start=()=>{for(const id of ['linked','independent'])queue.created(id,1);queue.read([
{_id:'linked',author:'player',isContentVisible:true,flags:{sheetDelver:{diceSequence:'linked'}},rolls:[roll(20,17),roll(6,4)]},
{_id:'independent',author:'player',isContentVisible:true,rolls:[roll(12,9)]}],2);publish()};
window.cancel=()=>{queue.reset();publish()};window.stop=()=>root.unmount();publish();`},bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',plugins:[{name:'observe-renderer',setup(build){
    build.onResolve({filter:/^@3d-dice\/dice-box-threejs$/},()=>({path:'renderer',namespace:'fixture'}));
    build.onLoad({filter:/.*/,namespace:'fixture'},()=>({resolveDir:root,contents:`import Renderer from ${JSON.stringify(require.resolve('@3d-dice/dice-box-threejs'))};
export default class Observed extends Renderer {constructor(...args){super(...args);window.boxes.push(this)}
startClickThrow(notation){window.trace.push({kind:'throw',notation,at:performance.now()});return super.startClickThrow(notation)}}`,loader:'js'}));
}}]});
const browser=await chromium.launch({headless:true,executablePath:process.env.SD_CHROME,args:['--enable-unsafe-swiftshader']});
try {
    const page=await browser.newPage({viewport:{width:1000,height:700}}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',route=>{
        const url=new URL(route.request().url());
        if(url.origin!=='http://fixture.invalid')return route.abort();
        if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<body style="margin:0;background:#183047;color:white;font:18px Arial"><main style="padding:24px" id="root"></main></body>'});
        const asset=resolve(root,'public','.'+decodeURIComponent(url.pathname));
        if(!asset.startsWith(resolve(root,'public/dice')+sep))return route.abort();
        try{return route.fulfill({body:readFileSync(asset),contentType:asset.endsWith('.mp3')?'audio/mpeg':'image/jpeg'})}catch{return route.abort()}
    });
    await page.goto('http://fixture.invalid/');await page.addScriptTag({content:bundle.outputFiles[0].text});
    await page.getByRole('heading',{name:'Linked dice verification'}).waitFor();await page.evaluate(()=>window.start());
    await page.waitForFunction(()=>window.failure||window.trace.filter(e=>e.kind==='settled').length===3,null,{timeout:25000});
    const result=await page.evaluate(()=>({trace:window.trace,failure:window.failure,rows:window.rows,
        boxes:window.boxes.length,faces:window.boxes[0].diceList.map(d=>d.getFaceValue().value)}));
    assert.equal(result.failure,undefined);assert.equal(result.boxes,1);assert.deepEqual(errors,[]);
    const attack=result.trace.find(e=>e.kind==='throw'&&e.notation==='1d20@17');
    const damage=result.trace.find(e=>e.kind==='throw'&&e.notation==='1d6@4');
    const independent=result.trace.find(e=>e.kind==='throw'&&e.notation==='1d12@9');
    const settled=result.trace.find(e=>e.kind==='settled'&&e.sequence===1);
    assert(attack&&damage&&independent&&settled);
    assert(independent.at<settled.at,'unrelated message starts before attack settles');
    assert(damage.at>=settled.at&&damage.at-settled.at<2000,'next stage follows settlement, not five-second linger');
    assert(!result.rows.some(row=>row.held),'all results released at settlement');
    assert.deepEqual(result.faces.sort((a,b)=>a-b),[4,9,17]);
    await page.screenshot({path:output+'/settled.png'});writeFileSync(output+'/evidence.json',JSON.stringify(result,null,2));
    await page.evaluate(()=>window.cancel());await page.waitForFunction(()=>window.boxes[0].diceList.length===0);
    await page.evaluate(()=>window.stop());console.log('Linked dice: real shared scene, concurrent peer, settlement staging, recorded faces and cancellation passed; '+output);
} finally {await browser.close();}
