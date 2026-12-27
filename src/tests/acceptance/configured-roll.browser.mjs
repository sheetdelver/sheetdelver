/** Shared configured input presentation only; no Core service, Foundry or system rules. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import postcss from 'postcss';
import tailwind from '@tailwindcss/postcss';

const output = fs.mkdtempSync(path.join(os.tmpdir(), 'sd-configured-roll-'));
const fixture = `
import React,{useState}from'react';import{createRoot}from'react-dom/client';
import ConfiguredRollDialog from './src/client/ui/components/ConfiguredRollDialog';
import RollDialog from './src/client/ui/components/RollDialog';
import {ConfirmationModal}from './src/client/ui/components/ConfirmationModal';
import {DialogInteractionContext}from './src/client/ui/components/dialogEnvironment';
import {SDKComponentsContext,useSDKComponents}from './src/shared/sdk/react';
const number=(id,label,min,max,defaultValue)=>({kind:'number',id,label,min,max,integer:true,defaultValue});
const presets={
 d20:{fields:[number('modifier','Modifier',-20,20,3),{kind:'choice',id:'advantage',label:'Circumstance',defaultValue:'normal',options:[{value:'normal',label:'Normal'},{value:'advantage',label:'Advantage'},{value:'disadvantage',label:'Disadvantage'}]}],manual:{kind:'total',min:-100,max:100,integer:true}},
 percentile:{fields:[number('target','Skill target',1,100,50),{kind:'select',id:'difficulty',label:'Difficulty',help:'The system interprets the selected threshold.',defaultValue:'regular',options:[{value:'regular',label:'Regular'},{value:'hard',label:'Hard'},{value:'extreme',label:'Extreme'}]},number('bonus','Bonus dice',0,2,0),number('penalty','Penalty dice',0,2,0)],manual:{kind:'total',min:1,max:100,integer:true}},
 pool:{fields:[number('pool','Pool size',1,20,5),number('target','Success threshold',2,6,5),{kind:'checkbox',id:'explode',label:'Exploding dice',defaultValue:false}],manual:{kind:'disabled'}},
 under:{fields:[number('target','Roll under target',1,20,12),number('modifier','Difficulty modifier',-5,5,0)],manual:{kind:'total',min:3,max:18,integer:true}},
 markers:{fields:[{kind:'markers',id:'bonus',label:'Bonus dice',max:2,defaultValue:0}],manual:{kind:'disabled'}},
 invalid:{fields:[number('constructor','Invalid',0,1,0)],manual:{kind:'disabled'}}
};
window.inputs=[];window.calls=0;window.fail=false;window.pending=false;
function App(){const[open,setOpen]=useState(false),[family,setFamily]=useState('percentile'),[active,setActive]=useState(true),[legacy,setLegacy]=useState(false),[confirm,setConfirm]=useState(false),[tick,setTick]=useState(0);
window.openFamily=f=>{setFamily(f);setOpen(true)};window.close=()=>setOpen(false);window.active=setActive;window.rerender=()=>setTick(v=>v+1);window.legacy=setLegacy;window.confirm=setConfirm;
const{ConfiguredRollDialog:D}=useSDKComponents();const submit=input=>{window.inputs.push(input);window.calls++;if(window.fail)throw Error('SECRET backend trace');if(window.pending)return new Promise((resolve,reject)=>{window.resolve=resolve;window.reject=()=>reject(Error('SECRET backend trace'))})};
return <DialogInteractionContext.Provider value={active}><div data-tick={tick} style={{'--paper':'#f4ead8'}}><button onClick={()=>setOpen(true)}>Open roll</button>
<D isOpen={open} title={family+' check'} fields={presets[family].fields.map(f=>({...f}))} manual={presets[family].manual} onClose={()=>setOpen(false)} onConfirm={submit}
 tokens={{surface:'var(--paper)',foreground:'#30251c',muted:'#67523e',border:'#94734d',accent:'#764b24',accentForeground:'#fff8e8',control:'#fff8e8',focus:'#764b24'}}/>
<RollDialog isOpen={legacy} title="Legacy check" type="ability" onClose={()=>setLegacy(false)} onConfirm={submit}/>
<ConfirmationModal isOpen={confirm} title="Confirm action" message="Continue?" onCancel={()=>setConfirm(false)} onConfirm={()=>submit('confirmed')}/>
</div></DialogInteractionContext.Provider>}
createRoot(document.getElementById('root')).render(<React.StrictMode><SDKComponentsContext.Provider value={{ConfiguredRollDialog}}><App/></SDKComponentsContext.Provider></React.StrictMode>);
`;
const css = await postcss([tailwind({ base: process.cwd() })]).process(fs.readFileSync('src/app/globals.css','utf8'),{from:path.resolve('src/app/globals.css')});
const bundle = await build({stdin:{contents:fixture,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic'});
const {chromium} = await import(process.env.SD_PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({headless:true,executablePath:process.env.CHROME || '/usr/bin/google-chrome',args:['--no-sandbox','--disable-background-networking']});
try {
 for(const appearance of ['light','dark']) for(const width of [320,390,820,1440]){
  const page=await browser.newPage({viewport:{width,height:900}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{assert.equal(new URL(route.request().url()).hostname,'127.0.0.1');return route.fulfill({contentType:'text/html',body:`<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css.css}</style></head><body data-sd-appearance="${appearance}"><div id="root"></div><script>${bundle.outputFiles[0].text}</script></body></html>`})});
  await page.goto('http://127.0.0.1:31998/');await page.getByRole('button',{name:'Open roll',exact:true}).waitFor();
  await page.evaluate(()=>{localStorage.setItem('sheetdelver_roll_mode','blindroll');window.openFamily('percentile')});
  const dialog=page.getByRole('dialog',{name:'percentile check',exact:true});await dialog.waitFor();
  assert.equal(await dialog.getByLabel('Roll mode',{exact:true}).inputValue(),'blindroll');
  assert.equal(await dialog.getByText('Ability Bonus',{exact:true}).count(),0);
  await dialog.getByLabel('Difficulty',{exact:true}).selectOption('extreme');await dialog.getByLabel('Bonus dice',{exact:true}).fill('2');
  await page.evaluate(()=>window.rerender());assert.equal(await dialog.getByLabel('Bonus dice',{exact:true}).inputValue(),'2','inline schema does not reset draft');
  const bounds=await dialog.boundingBox();assert.ok(bounds.x>=0&&bounds.x+bounds.width<=width+1);
  assert.equal(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth),true,'no horizontal overflow');
  await page.screenshot({path:path.join(output,`${appearance}-percentile-${width}.png`)});
  await dialog.getByRole('button',{name:'Roll',exact:true}).click();
  await page.waitForFunction(()=>window.inputs.length===1);
  assert.deepEqual(await page.evaluate(()=>window.inputs[0]),{kind:'roll',values:{target:50,difficulty:'extreme',bonus:2,penalty:0},rollingMode:'blindroll'});
  await dialog.getByLabel('Bonus dice',{exact:true}).fill('3');await dialog.getByRole('button',{name:'Roll',exact:true}).click();
  assert.equal(await page.evaluate(()=>window.calls),1);assert.equal(await dialog.getByLabel('Bonus dice',{exact:true}).getAttribute('aria-invalid'),'true');
  await dialog.getByLabel('Bonus dice',{exact:true}).fill('0');await dialog.getByLabel('Enter result manually',{exact:true}).check();
  for(const value of ['', '101','1.5']){await dialog.getByLabel('Result',{exact:true}).fill(value);await dialog.getByRole('button',{name:'Send result',exact:true}).click();assert.equal(await page.evaluate(()=>window.calls),1)}
  await dialog.getByLabel('Result',{exact:true}).fill('42');await dialog.getByRole('button',{name:'Send result',exact:true}).click();
  await page.waitForFunction(()=>window.calls===2);assert.equal(await page.evaluate(()=>window.inputs[1].total),42);
  await dialog.getByRole('button',{name:'Close',exact:true}).click();await dialog.waitFor({state:'detached'});
  await page.getByRole('button',{name:'Open roll',exact:true}).click();await dialog.waitFor();
  assert.equal(await dialog.getByLabel('Enter result manually',{exact:true}).isChecked(),false);assert.equal(await dialog.getByLabel('Bonus dice',{exact:true}).inputValue(),'0');
  await dialog.getByRole('button',{name:'Close',exact:true}).click();
  if(width===390&&appearance==='light'){
   for(const family of ['d20','pool','under']){
    await page.evaluate(f=>window.openFamily(f),family);const d=page.getByRole('dialog',{name:family+' check',exact:true});await d.waitFor();
    if(family==='pool'){assert.equal(await d.getByLabel('Enter result manually',{exact:true}).count(),0);await d.getByLabel('Exploding dice',{exact:true}).check()}
    if(family==='d20')await d.getByLabel('Advantage',{exact:true}).check();
    await page.screenshot({path:path.join(output,`${family}-390.png`)});await d.getByRole('button',{name:'Roll',exact:true}).click();
    await page.waitForFunction(f=>window.inputs.at(-1)?.values[f]===(f==='pool'?5:f==='advantage'?'advantage':12),family==='pool'?'pool':family==='d20'?'advantage':'target');
    await d.getByRole('button',{name:'Close',exact:true}).click();
   }
   // Native radio semantics provide keyboard count selection, including zero/reset.
   await page.evaluate(()=>window.openFamily('markers'));const markers=page.getByRole('dialog',{name:'markers check',exact:true});await markers.waitFor();
   const zero=markers.getByRole('radio',{name:'0',exact:true});assert.ok(await zero.isChecked());await zero.focus();
   await page.keyboard.press('ArrowRight');assert.ok(await markers.getByRole('radio',{name:'1',exact:true}).isChecked());
   await page.keyboard.press('ArrowRight');assert.ok(await markers.getByRole('radio',{name:'2',exact:true}).isChecked());
   await markers.getByRole('button',{name:'Roll',exact:true}).click();await page.waitForFunction(()=>window.inputs.at(-1)?.values.bonus===2);
   await zero.check();await markers.getByRole('button',{name:'Roll',exact:true}).click();await page.waitForFunction(()=>window.inputs.at(-1)?.values.bonus===0);
   await page.evaluate(()=>window.pending=true);await markers.getByRole('button',{name:'Roll',exact:true}).click();await markers.getByRole('status').waitFor();
   assert.ok(await zero.isDisabled());await page.evaluate(()=>{window.resolve();window.pending=false});await markers.getByRole('status').waitFor({state:'detached'});
   await markers.getByRole('button',{name:'Close',exact:true}).click();
   // Duplicate events are rejected synchronously, not only after React rerenders.
   await page.evaluate(()=>{window.pending=true;window.openFamily('percentile')});await dialog.waitFor();
   const before=await page.evaluate(()=>window.calls);
   await dialog.locator('form').evaluate(form=>{form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}))});
   await dialog.getByRole('status').waitFor();assert.equal(await page.evaluate(()=>window.calls),before+1);
   assert.ok(await dialog.getByRole('button',{name:'Close',exact:true}).isDisabled());await page.keyboard.press('Escape');assert.ok(await dialog.isVisible());
   await page.evaluate(()=>window.reject());await dialog.getByRole('alert').waitFor();assert.equal(await dialog.getByText(/SECRET/).count(),0);
   await page.evaluate(()=>{window.pending=false;window.fail=true});await dialog.getByRole('button',{name:'Roll',exact:true}).click();await dialog.getByRole('alert').waitFor();
   await page.evaluate(()=>{window.fail=false;window.pending=true});await dialog.getByRole('button',{name:'Roll',exact:true}).click();await dialog.getByRole('status').waitFor();
   await page.evaluate(()=>{window.oldReject=window.reject;window.active(false)});await dialog.waitFor({state:'detached'});
   await page.evaluate(()=>window.active(true));await dialog.waitFor();await page.evaluate(()=>window.oldReject());
   assert.equal(await dialog.getByRole('alert').count(),0);assert.equal(await dialog.getByRole('status').count(),0);
   await dialog.getByRole('button',{name:'Close',exact:true}).click();
   // Confirmation uses the same async guard but remains caller-owned after success.
   await page.evaluate(()=>window.confirm(true));const confirmation=page.getByRole('alertdialog',{name:'Confirm action',exact:true});await confirmation.waitFor();
   await confirmation.getByRole('button',{name:'Confirm',exact:true}).click();await confirmation.getByRole('status').waitFor();
   assert.ok(await confirmation.getByRole('button',{name:'Cancel',exact:true}).isDisabled());await page.keyboard.press('Escape');assert.ok(await confirmation.isVisible());
   await page.evaluate(()=>window.resolve());await confirmation.getByRole('status').waitFor({state:'detached'});assert.ok(await confirmation.isVisible());
   await confirmation.getByRole('button',{name:'Cancel',exact:true}).click();
   // Invalid schemas are visible and inert, never a silently altered roll.
   await page.evaluate(()=>window.openFamily('invalid'));const invalid=page.getByRole('dialog',{name:'invalid check'});await invalid.getByRole('alert').waitFor();assert.equal(await invalid.getByRole('button',{name:'Roll',exact:true}).count(),0);
   await invalid.getByRole('button',{name:'Close',exact:true}).click();
   // Legacy storage denial and manual reopening must work without changing payloads.
   await page.evaluate(()=>{window.pending=false;Object.defineProperty(window,'localStorage',{configurable:true,get(){throw Error('denied')}});window.legacy(true)});
   const legacy=page.getByRole('dialog',{name:'Legacy check',exact:true});await legacy.waitFor();assert.equal(await legacy.getByLabel('Mode',{exact:true}).inputValue(),'publicroll');
   await legacy.getByLabel('Mode',{exact:true}).selectOption('gmroll');await legacy.getByRole('button',{name:'Manual Input',exact:true}).click();await legacy.getByLabel('Result',{exact:true}).fill('20');
   await legacy.getByRole('button',{name:'Send Result',exact:true}).click();await page.waitForFunction(()=>window.inputs.at(-1)?.manualValue===20);
   await legacy.getByRole('button',{name:'Close',exact:true}).click();await page.evaluate(()=>window.legacy(true));await legacy.waitFor();assert.equal(await legacy.getByLabel('Result',{exact:true}).count(),0);
   await legacy.getByRole('button',{name:'Close',exact:true}).click();
   await page.evaluate(()=>window.openFamily('pool'));const d=page.getByRole('dialog',{name:'pool check'});await d.waitFor();assert.equal(await d.getByLabel('Roll mode',{exact:true}).inputValue(),'publicroll');await d.getByLabel('Roll mode',{exact:true}).selectOption('selfroll');await d.getByRole('button',{name:'Close',exact:true}).click();
  }
  assert.deepEqual(errors,[]);await page.close();
 }
 console.log('PASS: four mechanic families, eight sizes/themes, validation, manual policy, storage denial, async duplicate/rejection/retirement and legacy payloads.',output);
}finally{await browser.close()}
