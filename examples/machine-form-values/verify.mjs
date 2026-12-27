import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {once} from 'node:events';
import {createHash} from 'node:crypto';
import {gzipSync,brotliCompressSync} from 'node:zlib';
import {pathToFileURL} from 'node:url';
import {initial,malformed,hostile} from './view.js';
const [playwright,executablePath,serverNode=process.execPath]=process.argv.slice(2);
const {chromium}=await import(pathToFileURL(playwright));
const worker=fork(new URL('worker.mjs',import.meta.url),[],{execPath:serverNode,execArgv:['--unhandled-rejections=strict']});
const [{origin,node}]=await once(worker,'message');
const browser=await chromium.launch({executablePath,chromiumSandbox:true});
const receipt={serverNode:node,browser:browser.version(),cases:{},http:{}};
const size=s=>{const b=Buffer.from(s);return {bytes:b.length,gzip:gzipSync(b).length,brotli:brotliCompressSync(b).length,sha256:createHash('sha256').update(b).digest('hex')};};
const snapshot=page=>page.evaluate(()=>{
    const form=document.querySelector('form'),slot=form.elements.slot,quantity=form.elements.quantity,note=form.elements.note;
    const submit=form.querySelector('button');
    return {slot:{attribute:slot.getAttribute('value'),value:slot.value,numeric:slot.valueAsNumber,valid:slot.validity.valid,stepMismatch:slot.validity.stepMismatch},
        quantity:{attribute:quantity.getAttribute('value'),value:quantity.value,numeric:quantity.valueAsNumber,valid:quantity.validity.valid,stepMismatch:quantity.validity.stepMismatch},
        note:note.value,entries:[...new FormData(form,submit)],display:document.querySelector('#display').textContent,
        injected:document.querySelectorAll('#unexpected,script,[onfocus],[autofocus]').length,valid:form.checkValidity()};
});
let reference,invalidReference;
try{
    for(const mode of ['native','sync','resolved','ordered']){
        for(const [locale,timezoneId] of [['en-US','America/Los_Angeles'],['de-DE','Asia/Kolkata']]){
            const context=await browser.newContext({javaScriptEnabled:false,locale,timezoneId,viewport:{width:390,height:844}});
            try{
                const page=await context.newPage(),posts=[];
                page.on('request',r=>{if(r.method()==='POST')posts.push(r.postData());});
                const response=await page.goto(origin+'/'+mode);
                assert.equal(response.status(),200);assert.match(response.headers()['content-security-policy'],/script-src 'none'/);
                const before=await snapshot(page);
                assert.equal(before.slot.attribute,initial.slot);assert.equal(before.slot.value,'2027-01-11T09:30');
                assert.equal(before.slot.numeric,Date.UTC(2027,0,11,9,30));
                assert.equal(before.quantity.attribute,'1.50');assert.equal(before.quantity.value,'1.50');
                assert.equal(before.quantity.numeric,1.5);assert.equal(before.display,'1,50');assert.equal(before.valid,true);
                assert.equal(before.note,initial.note.replace(/\r\n/g,'\n'));assert.equal(before.injected,0);
                assert.deepEqual(before.entries,[['slot','2027-01-11T09:30'],['quantity','1.50'],['note',before.note],['intent','request']]);
                await page.locator('#slot').fill('2027-01-11T09:45');
                const badSlot=await snapshot(page);assert.equal(badSlot.valid,false);assert.equal(badSlot.slot.stepMismatch,true);
                await page.getByRole('button',{name:'Request slot'}).click();assert.equal(posts.length,0);
                await page.locator('#slot').fill('2027-01-11T09:30');
                await page.locator('#quantity').fill('1.60');
                const invalid=await snapshot(page);assert.equal(invalid.valid,false);assert.equal(invalid.quantity.stepMismatch,true);
                assert.equal(invalid.entries[1][1],'1.60');
                await page.getByRole('button',{name:'Request slot'}).click();
                assert.equal(posts.length,0);assert.equal(page.url(),origin+'/'+mode);
                await page.locator('#quantity').fill('1.50');
                const [unavailable]=await Promise.all([page.waitForNavigation(),page.getByRole('button',{name:'Request slot'}).click()]);
                assert.equal(unavailable.status(),422);assert.match(await page.locator('#error').textContent(),/no longer available/);
                const retry=await snapshot(page);assert.equal(retry.slot.value,before.slot.value);assert.equal(retry.quantity.value,before.quantity.value);
                assert.equal(retry.note,before.note);assert.equal(retry.valid,true);assert.equal(retry.injected,0);
                const edit='\nExtra & <img id="unexpected" src=x> 🍵';
                await page.locator('#slot').fill('2027-01-11T10:00');await page.locator('#quantity').fill('2.25');await page.locator('#note').fill(edit);
                const [success]=await Promise.all([page.waitForNavigation(),page.getByRole('button',{name:'Request slot'}).click()]);
                assert.equal(success.status(),200);const text=await page.locator('#receipt').textContent();
                assert.ok(text.includes('2027-01-11T10:00'));assert.ok(text.includes('2.25'));assert.ok(text.includes(edit));
                assert.equal(await page.locator('#unexpected,script').count(),0);assert.equal(posts.length,2);
                const wire=posts.map(body=>[...new URLSearchParams(body)]);
                assert.deepEqual(wire[0],[['slot','2027-01-11T09:30'],['quantity','1.50'],['note',before.note.replace(/\n/g,'\r\n')],['intent','request']]);
                assert.deepEqual(wire[1],[['slot','2027-01-11T10:00'],['quantity','2.25'],['note',edit.replace(/\n/g,'\r\n')],['intent','request']]);
                const result={before,slotStepMismatch:badSlot.slot.stepMismatch,stepMismatch:invalid.quantity.stepMismatch,blockedPost:true,retry,wire,text};
                reference??=result;assert.deepEqual(result,reference);
                receipt.cases[mode+'-'+locale]=result;
                const broken=await page.goto(origin+'/'+mode+'/invalid');assert.equal(broken.status(),200);
                const bad=await snapshot(page);assert.equal(bad.slot.attribute,malformed.slot);assert.equal(bad.quantity.attribute,malformed.quantity);
                assert.equal(bad.slot.value,'');assert.equal(bad.quantity.value,'');assert.equal(bad.valid,false);assert.equal(bad.injected,0);
                assert.deepEqual(bad.entries,[['slot',''],['quantity',''],['note',before.note],['intent','request']]);
                invalidReference??=bad;assert.deepEqual(bad,invalidReference);receipt.cases[mode+'-'+locale+'-invalid']=bad;
                const attack=await page.goto(origin+'/'+mode+'/hostile');assert.equal(attack.status(),200);
                const hostileState=await snapshot(page);assert.equal(hostileState.quantity.attribute,hostile.quantity);
                assert.equal(hostileState.quantity.value,'');assert.equal(hostileState.injected,0);assert.equal(hostileState.valid,false);
                receipt.cases[mode+'-'+locale+'-hostile']={literalAttribute:hostileState.quantity.attribute,emptyValue:true,injected:0};
            }finally{await context.close();}
        }
        const root=origin+'/'+mode;
        const head=await fetch(root,{method:'HEAD'});assert.equal(head.status,200);assert.equal(await head.text(),'');
        const method=await fetch(root,{method:'PUT'});assert.equal(method.status,405);assert.equal(method.headers.get('allow'),'GET, HEAD, POST');
        const invalidMethod=await fetch(root+'/invalid',{method:'PUT'});assert.equal(invalidMethod.status,405);assert.equal(invalidMethod.headers.get('allow'),'GET, HEAD');
        const get=await fetch(root);const html=await get.text();assert.match(html,/&lt;script id=/);assert.ok(!html.includes('<script'));
        const post=fields=>fetch(root,{method:'POST',body:new URLSearchParams(fields)});
        const good={slot:'2027-01-11T10:00',quantity:'1.50',note:'Tea & <b>safe</b>',intent:'request'};
        const badStep=await post({...good,quantity:'1.60'});assert.equal(badStep.status,422);
        const badDate=await post({...good,slot:'2027-01-11T10:00Z'});assert.equal(badDate.status,422);
        const malicious='1,50" autofocus onfocus="bad';const badMarkup=await post({...good,quantity:malicious});
        assert.equal(badMarkup.status,422);const badText=await badMarkup.text();
        assert.match(badText,/1,50&quot; autofocus onfocus=&quot;bad/);assert.ok(!badText.includes(' onfocus="bad'));
        const duplicate=await post([...Object.entries(good),['slot','2027-01-11T11:00']]);assert.equal(duplicate.status,400);
        const unknown=await post({...good,extra:'x'});assert.equal(unknown.status,400);
        const wrong=await fetch(root,{method:'POST',body:'not a form'});assert.equal(wrong.status,415);
        const oversized=await post({...good,note:'x'.repeat(4097)});assert.equal(oversized.status,413);
        const ok=await post(good);assert.equal(ok.status,200);const result=await ok.text();assert.match(result,/Tea &amp; &lt;b&gt;safe&lt;\/b&gt;/);assert.ok(!result.includes('<b>safe'));
        receipt.http[mode]={head:200,step:422,date:422,malicious:422,duplicate:400,unknown:400,media:415,declaredOversize:413,method:405,invalidMethod:405,success:200,initial:size(html),receipt:size(result)};
    }
    console.log(JSON.stringify(receipt,null,2));
}finally{
    await browser.close();worker.send('close');await once(worker,'exit');
}
