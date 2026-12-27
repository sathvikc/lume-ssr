import {h,Fragment,raw} from 'lume-ssr';

export const symbols='<symbol id="ready" viewBox="0 0 16 16"><rect x="2" y="3" width="12" height="6" fill="#198754"/></symbol>'+
    '<symbol id="waiting" viewBox="0 0 16 16"><rect x="6" y="2" width="4" height="12" fill="#c2671b"/></symbol>'+
    '<symbol id="next" viewBox="0 0 16 16"><path d="M2 4 H10 L14 8 L10 12 H2 Z" fill="#2457d6"/></symbol>';
export const asset='/icons-v1.svg';
export const sprite='<svg xmlns="http://www.w3.org/2000/svg">'+symbols+'</svg>';
export type Strategy='inline'|'external';
export const label='Ready & <review> 🍵';
export function iconHref(name:string,strategy:Strategy){
    if(name!=='ready'&&name!=='waiting'&&name!=='next')throw Error('Unknown icon');
    return (strategy==='external'?asset:'')+'#'+name;
}
const svgProps={width:24,height:24,viewBox:'0 0 16 16',preserveAspectRatio:'xMidYMid meet'};
export const open='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Stock status</title></head><body>';
export const close='</body></html>';
export function Icon({name,strategy}:{name:string;strategy:Strategy}){
    return <svg {...svgProps} aria-hidden="true"><use href={iconHref(name,strategy)} width={16} height={16} /></svg>;
}
export function Page({strategy,next}:{strategy:Strategy;next:string}){
    return <main><h1>Stock status</h1>
        {strategy==='inline'?<svg width={0} height={0} aria-hidden="true"><defs>{raw(symbols)}</defs></svg>:null}
        <ul>{Array.from({length:6},(_,i)=><li><Icon strategy={strategy} name={i%2?'waiting':'ready'} /> {i%2?'Waiting':label}</li>)}</ul>
        <a id="next-report" href={next}><Icon strategy={strategy} name="next" /> Next report</a>
    </main>;
}
export function Migration(){
    const ready=iconHref('ready','external'), waiting=iconHref('waiting','external');
    return <main><h1>Native SVG references</h1>
        <svg {...svgProps} role="img" aria-labelledby="title" xmlns:xlink="http://www.w3.org/1999/xlink"><title id="title">{label}</title>
            <use id="modern" href={ready} width={16} height={16} /></svg>
        <svg {...svgProps} aria-hidden="true" xmlns:xlink="http://www.w3.org/1999/xlink"><use id="legacy" xlink:href={waiting} width={16} height={16} /></svg>
        <svg {...svgProps} aria-hidden="true" xmlns:xlink="http://www.w3.org/1999/xlink"><use id="both" href={ready} xlink:href={waiting} width={16} height={16} /></svg>
        <svg {...svgProps} aria-hidden="true"><use id="wrong" xlinkHref={ready} width={16} height={16} /></svg>
        <p>Text remains readable without the artwork.</p></main>;
}
