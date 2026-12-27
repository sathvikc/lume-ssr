import { chromium } from './tools/node_modules/playwright-core/index.mjs';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import assert from 'node:assert/strict';
const servers=await Promise.all(['old','new'].map(async version=>{
 const server=createServer(async(req,res)=>{try{
  const path=new URL(req.url,'http://localhost').pathname;
  const file=resolve(version+'-site', '.'+path+(path.endsWith('/')?'index.html':''));
  const mime={'.html':'text/html; charset=utf-8','.css':'text/css','.png':'image/png','.js':'text/javascript','.svg':'image/svg+xml'}[extname(file)]||'application/octet-stream';
  res.setHeader('Content-Type',mime);res.end(await readFile(file));
 }catch{res.writeHead(404).end();}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 return server;
}));
const browser=await chromium.launch({executablePath:resolve('chrome-headless-shell-linux64/chrome-headless-shell'),chromiumSandbox:true});
console.log('Browser',browser.version());
const contexts=[]; const pages=[];
try {
 for(const [i,version] of ['old','new'].entries()){
  const ctx=await browser.newContext({viewport:{width:320,height:850},deviceScaleFactor:1,colorScheme:'light',javaScriptEnabled:false,recordVideo:{dir:resolve('raw-video'),size:{width:320,height:850}}});
  contexts.push(ctx);
  const origin='http://127.0.0.1:'+servers[i].address().port;
  await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  const page=await ctx.newPage();pages.push(page);
  assert.equal((await page.goto(origin+'/examples/')).status(),200);
 }
 const get=page=>page.evaluate(()=>{
   const a=document.activeElement;if(!a.matches('article table td a'))return null;
   const table=a.closest('table'), bounds=table.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(a);
   const left=Math.max(0,bounds.left+table.clientLeft),right=Math.min(innerWidth,bounds.left+table.clientLeft+table.clientWidth);
   return {text:a.textContent,full:[...range.getClientRects()].filter(r=>r.width>0).every(r=>r.left>=left-1&&r.right<=right+1),tableScroll:table.scrollWidth,tableClient:table.clientWidth,y:scrollY,scripts:document.scripts.length};
 });
 const tab=()=>Promise.all(pages.map(p=>p.keyboard.press('Tab')));
 // Set equivalent initial scroll position via native Tab traversal (no page mutation).
 let state;for(let i=0;i<250;i++){await tab();state=await Promise.all(pages.map(get));if(state.every(x=>x?.text==='Standalone JavaScript'))break;}
 assert.ok(state.every(x=>x?.text==='Standalone JavaScript'));
 await Promise.all(pages.map((p,i)=>p.screenshot({path:(i?'new':'old')+'-first.png'})));
 for(let j=0;j<8;j++){
  state=await Promise.all(pages.map(get));console.log(j,state);
  assert.equal(state[0].text,state[1].text);
  if([2,3,4,6].includes(j))await Promise.all(pages.map((p,i)=>p.screenshot({path:(i?'new':'old')+'-'+j+'.png'})));
  await new Promise(r=>setTimeout(r,1050));
  if(j<7)await tab();
 }
 await new Promise(r=>setTimeout(r,700));
} finally {
 for(const [i,ctx] of contexts.entries()){const video=pages[i].video();await ctx.close();await video.saveAs((i?'new':'old')+'.webm');}
 await browser.close(); for(const s of servers)s.close();
}
