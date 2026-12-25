export const count=3072;
export const text='x'.repeat(4096)+' <&" café';
export const item=(tenant,i)=>({id:tenant+'-'+i,name:text,available:i%17});
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;");
export const expectedRow=({id,name,available})=>'<tr data-row="'+esc(id)+'"><th scope="row">'+esc(id)+'</th><td>'+esc(name)+'</td><td>'+available+'</td></tr>';
// Independent literal document contract, identical to the existing report's documented output.
export const expectedShell='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Inventory report</title></head><body><main><h1>Inventory report</h1><p>Rows arrive in order. Wait for the completion note before treating this report as complete.</p><table><caption>Workshop supplies</caption><thead><tr><th scope="col">ID</th><th scope="col">Supply</th><th scope="col">Available</th></tr></thead><tbody>';
export const expectedTail='</tbody></table><p id="report-complete">Report complete.</p></main></body></html>';
