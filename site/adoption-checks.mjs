// Targeted follow-up for the real mobile Axe incomplete cells and optional
// search runtime. This is called by adoption.mjs, not site production code.
import assert from 'node:assert/strict';

export async function auditExtras(browser,roots,serve){
    const contrast=[],fallback=[],native=[];
    const targets={
        'docs/extending/':['tr:nth-child(1) > td:nth-child(3)','tr:nth-child(2) > td:nth-child(3)','tr:nth-child(3) > td:nth-child(3)'],
        'examples/':['tr:nth-child(5) > td:nth-child(2) > a','tr:nth-child(22) > td:nth-child(2) > a']
    };
    for(const {base,variant,root} of roots){
        const server=await serve(root,base);
        try{
            const context=await browser.newContext({viewport:{width:320,height:850},colorScheme:'light'});
            try{
                const page=await context.newPage();
                for(const [path,selectors] of Object.entries(targets)){
                    await page.goto(server.origin+base+path);
                    for(const selector of selectors){
                        const sample=await page.locator(selector).evaluate(el=>{
                            el.scrollIntoView({block:'center',inline:'center'});
                            const parse=s=>{const n=s.match(/[\d.]+/g).map(Number);return [n[0],n[1],n[2],n[3]??1];};
                            const layers=[];for(let n=el;n;n=n.parentElement){
                                const st=getComputedStyle(n);if(st.backgroundImage!=='none'||Number(st.opacity)!==1)throw Error('Non-flat background');
                                layers.push(parse(st.backgroundColor));
                            }
                            let bg=[255,255,255];
                            for(const c of layers.reverse())bg=bg.map((v,i)=>c[i]*c[3]+v*(1-c[3]));
                            const fg=parse(getComputedStyle(el).color);if(fg[3]!==1)throw Error('Translucent foreground');
                            const lum=c=>c.slice(0,3).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
                            const l1=lum(fg),l2=lum(bg),ratio=(Math.max(l1,l2)+.05)/(Math.min(l1,l2)+.05);
                            const range=document.createRange();range.selectNodeContents(el);
                            const visible=[...range.getClientRects()].some(rect=>{
                                const left=Math.max(0,rect.left),right=Math.min(innerWidth,rect.right),top=Math.max(0,rect.top),bottom=Math.min(innerHeight,rect.bottom);
                                if(right<=left||bottom<=top)return false;
                                return [.2,.5,.8].some(f=>{const hit=document.elementFromPoint(left+(right-left)*f,(top+bottom)/2);return !!hit&&el.contains(hit);});
                            });
                            return {foreground:fg.slice(0,3),background:bg,ratio:Number(ratio.toFixed(2)),visible};
                        });
                        assert.ok(sample.ratio>=4.5&&sample.visible,JSON.stringify({base,variant,selector,sample}));
                        contrast.push({base,variant,path,selector,...sample});
                    }
                }
                if(variant==='new'){
                    const search=server.origin+base+'_search/';
                    await page.goto(search);await page.waitForFunction(()=>!document.querySelector('#search-controls').hidden);
                    await page.locator('#search-query').fill('sequenceResponse');await page.locator('#search-clear').press('Space');
                    const focus=await page.evaluate(()=>({id:document.activeElement.id,value:document.activeElement.value,
                        visible:document.querySelectorAll('#search-results li:not([hidden])').length}));
                    assert.deepEqual(focus,{id:'search-query',value:'',visible:156});
                    const inlineBlocked=await page.evaluate(()=>{
                        const s=document.createElement('script');s.textContent='window.__adoptionInlineRan=true';document.body.append(s);
                        return window.__adoptionInlineRan!==true;
                    });
                    assert.equal(inlineBlocked,true);
                    native.push({base,focus,inlineBlocked});
                }
            }finally{await context.close();}
            if(variant==='new'){
                const context=await browser.newContext();
                try{
                    const page=await context.newPage(),errors=[];
                    page.on('pageerror',e=>errors.push(e.message));
                    await page.route('**/lume.global.js',route=>route.abort());
                    await page.goto(server.origin+base+'_search/');
                    const state=await page.evaluate(()=>({runtimeMissing:typeof Lume==='undefined',controlsHidden:document.querySelector('#search-controls').hidden,
                        rows:document.querySelectorAll('#search-results li').length,visible:document.querySelectorAll('#search-results li:not([hidden])').length}));
                    assert.deepEqual(state,{runtimeMissing:true,controlsHidden:true,rows:156,visible:156});
                    assert.deepEqual(errors,[]);fallback.push({base,...state});
                }finally{await context.close();}
            }
        }finally{await server.close();}
    }
    return {contrast,fallback,native};
}
