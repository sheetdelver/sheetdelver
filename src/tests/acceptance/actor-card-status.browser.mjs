/** Isolated actual ActorCard rendering. No Core/Foundry service or network access.
 * SD_PLAYWRIGHT_MODULE=<playwright> SD_CHROME=<chrome> node src/tests/acceptance/actor-card-status.browser.mjs
 */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync, mkdtempSync} from 'node:fs';
const root = process.cwd(), require = createRequire(root + '/package.json');
const {chromium} = await import(process.env.SD_PLAYWRIGHT_MODULE || 'playwright');
const output = mkdtempSync('/tmp/sd-adr81-card-status-');
const mocks = {
    'next/navigation': 'export const useRouter=()=>({push:path=>window.navigated=path});',
    '@client/ui/context/ActorCombatContext': 'export const useActorCombat=()=>({actorCards:window.cards});',
    '@client/ui/context/ConfigContext': 'export const useConfig=()=>({resolveImageUrl:()=>"data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'64\' height=\'64\'%3E%3Crect width=\'64\' height=\'64\' fill=\'%2364758b\'/%3E%3C/svg%3E"});',
};
const bundle = await require('esbuild').build({stdin:{resolveDir:root,loader:'tsx',contents:`
import React from 'react';import {createRoot} from 'react-dom/client';
import {ActorCard} from './src/client/ui/main/components/ActorCard';
const root=createRoot(document.getElementById('root'));
window.cards={};window.render=(statuses)=>{window.cards={hero:{subtext:'System-defined summary',blocks:[{title:'HP',value:0,subValue:'/ 20'},{title:'AC',value:16}],statuses}};
root.render(<main style={{maxWidth:480,padding:16,margin:'32px auto'}}><ActorCard actor={{id:'hero',name:'Example hero',type:'character'}} index={0} canDelete onDelete={()=>window.deleted=true}/></main>);};window.render();`},bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',plugins:[{name:'isolated-context',setup(build){
    build.onResolve({filter:/.*/},args=>Object.hasOwn(mocks,args.path)?{path:args.path,namespace:'fixture'}:undefined);
    build.onLoad({filter:/.*/,namespace:'fixture'},args=>({contents:mocks[args.path],loader:'js'}));
}}]});
const css = await require('postcss')([require('@tailwindcss/postcss')({base:root})]).process(readFileSync(root+'/src/app/globals.css','utf8'),{from:root+'/src/app/globals.css'});
const browser = await chromium.launch({executablePath:process.env.SD_CHROME,headless:true});
try {
    for (const [width,theme] of [[390,'dark'],[1280,'light']]) {
        const page = await browser.newPage({viewport:{width,height:500}}), errors=[];
        page.on('pageerror',e=>errors.push(e.message)); await page.route('**/*',r=>r.abort());
        await page.setContent(`<body data-sd-appearance="${theme}" style="font-family:Arial"><div id="root"></div></body>`);
        await page.addStyleTag({content:css.css}); await page.addScriptTag({content:bundle.outputFiles[0].text});
        await page.getByRole('heading',{name:'Example hero'}).waitFor();
        assert.equal(await page.getByRole('list',{name:'Character status'}).count(),0);
        await page.evaluate(()=>window.render([{id:'dying',label:'Dying',icon:'heart',tone:'danger'},
            {id:'concentration',label:'Concentrating',icon:'sparkles',display:'indicator'},
            {id:'example',label:'A longer system-defined status label wraps within the card',tone:'attention'}]));
        const list=page.getByRole('list',{name:'Character status'}); await list.waitFor();
        assert.equal(await list.getByRole('listitem').count(),3);
        assert.equal(await list.getByText('Concentrating',{exact:true}).getAttribute('class'),'sr-only');
        assert.equal(await page.getByRole('heading',{name:'Example hero'}).count(),1);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        await page.getByRole('button',{name:'Delete Character'}).click();
        assert.equal(await page.evaluate(()=>window.deleted),true);
        assert.equal(await page.evaluate(()=>window.navigated),undefined);
        await list.getByText('Dying',{exact:true}).click();
        assert.equal(await page.evaluate(()=>window.navigated),'/actors/hero');
        await page.screenshot({path:`${output}/${width}-${theme}.png`});
        await page.evaluate(()=>window.render([])); await list.waitFor({state:'detached'});
        assert.deepEqual(errors,[]); await page.close();
    }
    console.log('Actor card status: absent/updated/removed, accessible indicator, navigation and responsive themes passed; '+output);
} finally {await browser.close();}
