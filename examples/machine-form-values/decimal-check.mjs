import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {startServer} from './server.mjs';

const phase=process.argv[2];
assert.ok(['baseline','corrected'].includes(phase));
const accepted=['0.25','0.2500','0.5','00.750','1','1.50','01.5000','2.000','2.50000000000000000000000','3.75','4.50','5','5.000'];
const rounded=['0.2499999999999999999999','5.00000000000000000000001',
    '1.5000000000000000000001','1.49999999999999999999999999','0.2500000000000000000001'];
const rejected=['0','0.00','0.24','5.25','1.60','6','0006','0,25','+1.50','1e0','.25','1.','1.50\n','NaN','Infinity'];
const cases=[...accepted.map(value=>({value,expected:200})),
    ...[...rounded,...rejected].map(value=>({value,expected:422}))];
const app=await startServer();
const report={host:process.version,phase,modes:{}};
try{
    for(const mode of ['native','sync','resolved','ordered']){
        const results=[];
        for(const {value,expected} of cases){
            const response=await fetch(app.origin+'/'+mode,{method:'POST',body:new URLSearchParams({
                slot:'2027-01-11T10:00',quantity:value,note:'Tea & <b>safe</b>',intent:'request'
            })});
            const text=await response.text();
            if(phase==='corrected')assert.equal(response.status,expected,JSON.stringify({mode,value}));
            if(phase==='baseline'&&rounded.includes(value))assert.equal(response.status,200,JSON.stringify({mode,value}));
            if(expected===200){
                assert.equal(response.status,200);
                assert.ok(text.includes(' — '+value+' — '));
            }
            results.push({value,expected,status:response.status,sha256:createHash('sha256').update(text).digest('hex')});
        }
        report.modes[mode]=results;
    }
    console.log(JSON.stringify(report,null,2));
}finally{await app.close();}
