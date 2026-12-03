/** Actual status renderer: safe native image, load failure, labels and fallback. */
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {readFileSync,mkdtempSync} from 'node:fs';
const {chromium}=await import(process.env.SD_PLAYWRIGHT_MODULE);
const out=mkdtempSync('/tmp/sd-status-artwork-');
const bundle=await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
import React from 'react';import {createRoot} from 'react-dom/client';
import {ActorCardStatuses} from './src/client/ui/main/components/ActorCardStatuses';
createRoot(document.getElementById('root')).render(<ActorCardStatuses resolveImageUrl={path=>'https://native.invalid/foundry/'+path} statuses={[
{id:'grappled',label:'Grappled',img:'systems/dnd5e/icons/svg/statuses/grappled.svg'},
{id:'missing',label:'Missing artwork',img:'systems/dnd5e/missing.svg',icon:'heart'},
{id:'unsafe',label:'External rejected',img:'https://external.invalid/a.svg'},
{id:'plain',label:'Named icon',icon:'skull',display:'indicator'}]}/>);
`},bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic'});
const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome'});
try{
 const page=await browser.newPage(),requests=[],errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>{
  const url=route.request().url();requests.push(url);
  if(url==='https://native.invalid/foundry/systems/dnd5e/icons/svg/statuses/grappled.svg')return route.fulfill({contentType:'image/svg+xml',body:process.env.SD_NATIVE_CONDITION_ICON?readFileSync(process.env.SD_NATIVE_CONDITION_ICON):'<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14"><rect width="14" height="14" fill="gray"/></svg>'});
  if(url==='https://native.invalid/foundry/systems/dnd5e/missing.svg')return route.fulfill({status:404,body:'missing'});
  return route.abort();
 });
 await page.setContent('<div id="root"></div>');
 if(process.env.SD_CORE_CSS) await page.addStyleTag({content:readFileSync(process.env.SD_CORE_CSS,'utf8')});
 await page.addScriptTag({content:bundle.outputFiles[0].text});
 await page.waitForFunction(()=>document.querySelector('li[title="Grappled"] img')?.naturalWidth>0);
 await page.locator('li[title="Missing artwork"] svg').waitFor();
 assert.equal(await page.locator('li[title="Missing artwork"] img').count(),0);
 assert.equal(await page.locator('li[title="External rejected"] svg').count(),1);
 assert.equal(await page.locator('li[title="Named icon"] span').innerText(),'Named icon');
 assert.equal(await page.locator('li[title="Grappled"] img').getAttribute('alt'),'');
 assert.equal(requests.length,2);assert(requests.every(url=>url.startsWith('https://native.invalid/foundry/systems/')));
 assert.deepEqual(errors,[]);
 for(const theme of ['light','dark']){
 await page.evaluate(theme=>{document.documentElement.dataset.theme=theme;document.documentElement.style.colorScheme=theme;document.body.style.background=theme==='light'?'#f1f5f9':'#0f172a';document.body.style.color=theme==='light'?'#0f172a':'#f1f5f9';document.body.style.padding='24px'},theme);
 await page.screenshot({path:out+'/'+theme+'.png'});
 }
 console.log('PASS: native-path resolution, invalid URL rejected, missing-image icon fallback and accessible labels. '+out);
}finally{await browser.close();}
