import assert from 'node:assert/strict';
import { get } from 'node:http';
import { connect } from 'node:net';
import { createGunzip } from 'node:zlib';
import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';
import { startServer, shell, tail, modes, rowText } from './server.mjs';

const chrome=process.argv[2];
if(!chrome)throw Error('Pass Chrome for Testing executable');
const fixture=await startServer();
const {origin,tasks}=fixture;
const escape=text=>text.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));
const expected=(count,size)=>shell+Array.from({length:count},(_,n)=>'<tr><td>'+escape(rowText(n,size))+'</td></tr>').join('')+tail;
const hash=buffer=>createHash('sha256').update(buffer).digest('hex');
async function until(condition,label) {
    for(let n=0;n<500;n++){if(condition())return;await delay(10);}
    assert.fail('Timed out: '+label);
}
async function open(mode,id,query='',paused=false) {
    let response,wire=0,decoded=[],complete=false,settled=false,decoder;
    let resolve;
    const done=new Promise(yes=>{resolve=yes;});
    const finish=success=>{if(!settled){settled=true;complete=success;resolve();}};
    const request=get(origin+'/'+mode+'?id='+id+query,{headers:{'accept-encoding':'gzip'}},res=>{
        response=res;
        if(paused){res.pause();return;}
        attach();
    });
    request.on('error',()=>finish(false));
    function attach() {
        const res=response;
        res.on('data',chunk=>wire+=chunk.length);
        res.on('error',()=>{decoder?.destroy();finish(false);});
        res.on('aborted',()=>{decoder?.destroy();finish(false);});
        const output=res.headers['content-encoding']==='gzip'?(decoder=createGunzip(),res.pipe(decoder)):res;
        output.on('data',chunk=>decoded.push(chunk));
        output.on('error',()=>finish(false));
        output.on('end',()=>finish(res.complete));
        res.resume();
    }
    return {get response(){return response;},get wire(){return wire;},get body(){return Buffer.concat(decoded);},get complete(){return complete;},done,resume:attach,drop(){response?.destroy();request.destroy();finish(false);}};
}
let browser;
const evidence={node:process.version,small:[],browser:[],paused:[],disconnect:[],late:[]};
try {
    for(const mode of modes){
        const id='small-'+mode, client=await open(mode,id,'&hold=1');
        await until(()=>client.response&&tasks.get(id)?.stats.next===1,'held cursor and HTTP response');
        assert.equal(client.response.statusCode,200);
        assert.equal(client.response.headers['content-encoding'],mode==='identity'?undefined:'gzip');
        assert.match(client.response.headers['content-security-policy'],/script-src 'none'/);
        if(mode==='gzip-default') await delay(200);
        else await until(()=>client.body.toString().includes(shell),'decoded shell');
        const early={wire:client.wire,decoded:client.body.length,rows:tasks.get(id).stats.yielded};
        assert.equal(early.rows,0);
        assert.equal(client.body.toString(),mode==='gzip-default'?'':shell);
        tasks.get(id).release();
        await client.done;
        assert.equal(client.complete,true);
        assert.equal(client.body.toString(),expected(32,0));
        assert.equal(tasks.get(id).stats.released,1);
        evidence.small.push({mode,early,wire:client.wire,decoded:client.body.length,sha256:hash(client.body)});
    }

    browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    for(const mode of ['identity','gzip-flush']){
        const context=await browser.newContext({javaScriptEnabled:false});
        const page=await context.newPage();
        const id='browser-'+mode;
        const navigating=page.goto(origin+'/'+mode+'?id='+id+'&hold=1',{waitUntil:'commit'});
        try{
            const response=await navigating;
            assert.equal(response.headers()['content-encoding'],mode==='gzip-flush'?'gzip':undefined);
            await page.locator('h1').waitFor({state:'visible'});
            assert.equal(await page.locator('tbody tr').count(),0);
            assert.equal(await page.locator('#complete').count(),0);
            assert.equal(tasks.get(id).stats.yielded,0);
            tasks.get(id).release();
            await page.locator('#complete').waitFor({state:'visible'});
            assert.deepEqual(await page.locator('tbody td').allTextContents(),Array.from({length:32},(_,n)=>rowText(n)));
            assert.equal(await page.locator('img,script,[onerror]').count(),0);
            evidence.browser.push({mode,visibleWhileHeld:true,rows:32,js:false,browser:browser.version()});
        }finally{await context.close();}
    }

    // Large encodings contain enough poorly compressible data to exercise
    // native transport read-ahead. No timing or memory-bound claim.
    for(const mode of modes){
        const id='paused-'+mode,client=await open(mode,id,'&large=1',true);
        await until(()=>client.response&&tasks.get(id)?.stats.yielded>0,'paused response');
        // Require observed plateau over 200 ms, not merely a slow producer.
        let previous=-1,stable=0;
        for(let n=0;n<100 && stable<4;n++){
            await delay(50);
            const now=tasks.get(id).stats.yielded;
            stable=now===previous?stable+1:0;
            previous=now;
        }
        assert.ok(stable>=4&&previous>0&&previous<256,'paused transport did not exhaust producer');
        client.resume();
        await client.done;
        assert.equal(client.complete,true);
        assert.equal(hash(client.body),hash(expected(256,65536)));
        assert.equal(tasks.get(id).stats.released,1);
        assert.ok(tasks.get(id).stats.drains>0);
        evidence.paused.push({mode,pulledWhilePaused:previous,rows:256,drains:tasks.get(id).stats.drains,wire:client.wire,decoded:client.body.length,sha256:hash(client.body)});
    }
    for(const mode of modes){
        const id='drop-'+mode,client=await open(mode,id,'&hold=1');
        await until(()=>client.response&&tasks.get(id)?.stats.next===1&&client.wire>0,'disconnect held cursor');
        client.drop();
        await until(()=>tasks.get(id).stats.released===1,'released');
        const {opened,next,yielded,returned,released,aborted,finished}=tasks.get(id).stats;
        assert.deepEqual({opened,next,yielded,returned,released,aborted,finished},{opened:1,next:1,yielded:0,returned:1,released:1,aborted:1,finished:false});
        evidence.disconnect.push({mode,opened,next,yielded,returned,released,aborted,finished});
    }
    for(const mode of ['identity','gzip-flush']){
        const id='late-'+mode,client=await open(mode,id,'&hold=1&fail=1');
        await until(()=>client.body.toString().includes(shell),'committed shell');
        tasks.get(id).release();
        await client.done;
        await until(()=>tasks.get(id).stats.released===1,'late failure release');
        assert.equal(client.response.statusCode,200);
        assert.equal(client.complete,false);
        assert.ok(!client.body.toString().includes('id="complete"'));
        evidence.late.push({mode,status:200,complete:false,footer:false,returned:tasks.get(id).stats.returned});
    }
    // Verify real HTTP method/status parity, including at capacity.
    // Snapshot task keys and acquisitions, not mutable transport counters.
    const snapshot=()=>({tasks:[...tasks.keys()],opened:[...tasks.values()].reduce((n,t)=>n+t.stats.opened,0)});
    const metadata=response=>Object.fromEntries(['content-type','content-encoding','content-security-policy','cache-control','vary'].map(name=>[name,response.headers.get(name)]));
    // Fetch discards HEAD response bodies by definition. Independently
    // inspect actual HTTP/1.1 bytes to prove there is no payload on the wire.
    async function wireHead(path, coding='gzip') {
        const endpoint=new URL(origin+path);
        const bytes=await new Promise((resolve,reject)=>{
            const socket=connect(Number(endpoint.port),'127.0.0.1');
            const chunks=[];
            socket.setTimeout(5000,()=>socket.destroy(Error('HEAD wire timeout')));
            socket.once('error',reject);
            socket.on('data',chunk=>chunks.push(chunk));
            socket.once('end',()=>resolve(Buffer.concat(chunks)));
            socket.once('connect',()=>socket.write('HEAD '+endpoint.pathname+endpoint.search+' HTTP/1.1\r\nHost: '+endpoint.host+'\r\nAccept-Encoding: '+coding+'\r\nConnection: close\r\n\r\n'));
        });
        const split=bytes.indexOf('\r\n\r\n');
        assert.ok(split>=0);
        assert.equal(bytes.length,split+4,'HEAD wire payload must be empty');
        const [line,...fields]=bytes.subarray(0,split).toString('latin1').split('\r\n');
        const match=/^HTTP\/1\.1 (\d{3}) /.exec(line);
        assert.ok(match);
        return {status:Number(match[1]),headers:new Headers(fields.map(field=>{
            const colon=field.indexOf(':');
            return [field.slice(0,colon),field.slice(colon+1).trim()];
        }))};
    }
    async function parity(mode,query,status,expectedBody) {
        const before=snapshot();
        const headers={'accept-encoding':'gzip'};
        const head=await fetch(origin+'/'+mode+'?'+query,{method:'HEAD',headers});
        assert.equal(head.status,status);
        assert.equal(await head.text(),'');
        const wire=await wireHead('/'+mode+'?'+query);
        assert.equal(wire.status,status);
        assert.deepEqual(metadata(wire),metadata(head));
        const afterHead=snapshot();
        assert.deepEqual(afterHead,before);
        const get=await fetch(origin+'/'+mode+'?'+query,{headers});
        const text=await get.text();
        assert.equal(get.status,status);
        assert.deepEqual(metadata(head),metadata(get));
        if(status===200)assert.equal(text,expected(32,0));
        else assert.equal(text,expectedBody);
        const afterGet=snapshot();
        if(status===200){
            assert.equal(afterGet.tasks.length,before.tasks.length+1);
            assert.equal(afterGet.opened,before.opened+1);
        }else assert.deepEqual(afterGet,before);
        return {mode,status,metadata:metadata(head),headBytes:0,wireHeadBytes:0,headNewTasks:0,headNewOpens:0,getNewTasks:afterGet.tasks.length-before.tasks.length,getNewOpens:afterGet.opened-before.opened};
    }
    evidence.methods={success:[],preflight:[],full:[],fullPreflight:[],unsupported:[],invalidMethod:[]};
    for(const mode of modes){
        evidence.methods.success.push(await parity(mode,'id=head-'+mode,200));
        evidence.methods.preflight.push(await parity(mode,'id=preflight-'+mode+'&preflight=1',503,'Report unavailable'));
        const before=snapshot();
        const post=await fetch(origin+'/'+mode+'?id=post-'+mode+'&preflight=1',{method:'POST',headers:{'accept-encoding':'gzip;q=0'}});
        assert.equal(post.status,405);assert.equal(post.headers.get('allow'),'GET, HEAD');
        assert.equal(await post.text(),'');assert.deepEqual(snapshot(),before);
        evidence.methods.invalidMethod.push({mode,status:405,newTasks:0,newOpens:0});
        if(mode!=='identity'){
            const get=await fetch(origin+'/'+mode+'?id=rejected-'+mode,{headers:{'accept-encoding':'gzip;q=0'}});
            const head=await fetch(origin+'/'+mode+'?id=rejected-'+mode,{method:'HEAD',headers:{'accept-encoding':'gzip;q=0'}});
            assert.equal(get.status,406);assert.equal(head.status,406);
            assert.deepEqual(metadata(head),metadata(get));
            const wire=await wireHead('/'+mode+'?id=rejected-'+mode,'gzip;q=0');
            assert.equal(wire.status,406);assert.deepEqual(metadata(wire),metadata(head));
            assert.equal(await get.text(),'');assert.equal(await head.text(),'');
            assert.deepEqual(snapshot(),before);
            evidence.methods.unsupported.push({mode,status:406,headBytes:0,wireHeadBytes:0,newTasks:0,newOpens:0});
        }
    }
    for(let n=tasks.size;n<128;n++){
        const response=await fetch(origin+'/identity?id=capacity-'+n);
        assert.equal(response.status,200);assert.equal(await response.text(),expected(32,0));
    }
    assert.equal(tasks.size,128);
    for(const mode of modes){
        evidence.methods.full.push(await parity(mode,'id=full-'+mode,503,'Fixture full'));
        // Preflight failure remains the same even with a full fixture.
        evidence.methods.fullPreflight.push(await parity(mode,'id=full-preflight-'+mode+'&preflight=1',503,'Report unavailable'));
    }
    evidence.methods.capacity=tasks.size;
    console.log(JSON.stringify(evidence,null,2));
}finally{
    await browser?.close();
    await fixture.close();
}
