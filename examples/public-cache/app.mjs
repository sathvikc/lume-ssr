import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { renderToString } from 'lume-ssr';
import { Catalog, PrivatePage } from './build/view.js';

const vary = 'Accept-Language, Accept-Encoding';
const security = {
    'content-security-policy': "default-src 'none'; script-src 'none'; base-uri 'none'",
    'x-content-type-options': 'nosniff'
};
const contentType = 'text/html; charset=utf-8';
const trim = value=>value.replace(/^[ \t]+|[ \t]+$/g,'');
class InvalidHeader extends RangeError {}
const invalid = () => { throw new InvalidHeader('Malformed request header'); };

// RFC 9110 entity-tag list, including commas in a quoted opaque tag.
// Empty list members are ignored; a wildcard must stand alone.
export function entityTags(value) {
    if (value===null) return null;
    if (trim(value)==='*') return '*';
    const expression=/(?:W\/)?"[\x21\x23-\x7e\x80-\xff]*"/y;
    const tags=[];
    let i=0;
    while(i<value.length){
        while(i<value.length && /[ \t,]/.test(value[i])) i++;
        if(i===value.length)break;
        expression.lastIndex=i;
        const result=expression.exec(value);
        if(!result)invalid();
        tags.push(result[0]);
        i=expression.lastIndex;
        while(i<value.length&&/[ \t]/.test(value[i]))i++;
        if(i<value.length&&value[i]!==',')invalid();
    }
    return tags;
}
const weak = tag=>tag.replace(/^W\//,'');
function preconditions(req,etag) {
    const match=entityTags(req.headers.get('if-match'));
    if(match!==null&&match!=='*'&&(!etag||!match.includes(etag)))return 412;
    const none=entityTags(req.headers.get('if-none-match'));
    if(none==='*'||(none!==null&&etag&&none.some(tag=>weak(tag)===etag)))return 304;
    // No Last-Modified is asserted, so date-based preconditions are ignored.
    return 200;
}

// Deliberately bounded fixture selection, not a general negotiation library.
function preferences(value) {
    const list=new Map();
    if(value===null||trim(value)==='')return list;
    for(const part of value.split(',')){
        if(trim(part)==='')continue;
        const match=/^([!#$%&'*+.^_\x60|~0-9A-Za-z-]+)(?:[ \t]*;[ \t]*q=(0(?:\.\d{0,3})?|1(?:\.0{0,3})?))?$/i.exec(trim(part));
        if(!match)invalid();
        const key=match[1].toLowerCase(),q=match[2]===undefined?1:Number(match[2]);
        if(list.has(key))invalid();
        list.set(key,q);
    }
    return list;
}
function selected(req) {
    const languages=preferences(req.headers.get('accept-language'));
    const quality=locale=>languages.get(locale)??languages.get('*')??(languages.size===0?1:0);
    const en=quality('en'),fr=quality('fr');
    if(en===0&&fr===0)return null;
    const locale=fr>en?'fr':'en';
    const encodings=preferences(req.headers.get('accept-encoding'));
    const gzip=encodings.get('gzip')??encodings.get('*')??0;
    const identity=encodings.get('identity')??(encodings.get('*')===0?0:1);
    if(gzip===0&&identity===0)return null;
    return {locale,encoding:gzip>0&&gzip>=identity?'gzip':'identity'};
}
function digest(bytes) {
    return '"'+createHash('sha256').update(bytes).digest('hex')+'"';
}

export function createCatalog() {
    const revisions=new Map();
    let current=0, publishing=false;
    const counts={publicRenders:0,privateRenders:0};
    // Build finite immutable representations outside requests; swap the
    // current pointer only after every variant is ready.
    async function publish(revision) {
        if(publishing||revision!==current+1||![1,2].includes(revision))throw Error('Invalid publication');
        publishing=true;
        try {
            const artifacts=new Map();
            for(const locale of ['en','fr']){
                counts.publicRenders++;
                const bytes=Buffer.from(await renderToString(Catalog,{locale,revision}));
                for(const [encoding,body] of [['identity',bytes],['gzip',gzipSync(bytes)]]){
                    artifacts.set(locale+':'+encoding,{body,etag:digest(body),locale,encoding});
                }
            }
            revisions.set(revision,artifacts);
            current=revision;
        } finally {publishing=false;}
    }
    function failure(status) {
        return new Response(null,{status,headers:{...security,'cache-control':'no-store'}});
    }
    async function fetch(req) {
        const path=new URL(req.url).pathname;
        const version=/^\/catalog\/v([12])$/.exec(path);
        if(path!=='/catalog'&&!version&&path!=='/private')return failure(404);
        if(req.method!=='GET'&&req.method!=='HEAD')return new Response(null,{status:405,headers:{...security,'cache-control':'no-store',allow:'GET, HEAD'}});
        const head=req.method==='HEAD';
        try {
            if(path==='/private'){
                // Synthetic label only, not authentication or a session API.
                const viewer=req.headers.get('cookie')?.split(';').some(part=>trim(part)==='viewer=bob')?'bob':'alice';
                const metadata={...security,'cache-control':'private, no-store',vary:'Cookie'};
                const status=preconditions(req,null);
                if(status!==200)return new Response(null,{status,headers:metadata});
                if(head)return new Response(null,{headers:{...metadata,'content-type':contentType}});
                counts.privateRenders++;
                const body=await renderToString(PrivatePage,{viewer});
                return new Response(body,{headers:{...metadata,'content-type':contentType}});
            }
            const revision=version?Number(version[1]):current;
            const artifacts=revisions.get(revision);
            if(!artifacts)return failure(404);
            const choice=selected(req);
            if(!choice)return new Response(null,{status:406,headers:{...security,'cache-control':'no-store',vary}});
            const artifact=artifacts.get(choice.locale+':'+choice.encoding);
            const metadata={...security,'etag':artifact.etag,vary,'cache-control':version
                ?'public, max-age=31536000, immutable, no-transform':'public, no-cache, no-transform'};
            const status=preconditions(req,artifact.etag);
            if(status!==200)return new Response(null,{status,headers:status===304?metadata:{...security,'cache-control':'no-store',vary}});
            const responseHeaders={...metadata,'content-type':contentType,'content-language':artifact.locale,
                'content-length':String(artifact.body.length),...(artifact.encoding==='gzip'?{'content-encoding':'gzip'}:{})};
            return new Response(head?null:artifact.body,{headers:responseHeaders});
        } catch(error) {
            if(error instanceof InvalidHeader)return failure(400);
            throw error;
        }
    }
    return {publish,fetch,counts};
}
