import {h,Fragment} from 'lume-ssr';
export type Values={slot:string;quantity:string;note:string};
export const initial:Values={
    slot:'2027-01-11 09:30:00',quantity:'1.50',
    note:'\r\nTea & <script id="unexpected">bad</script> 🍵'
};
export const malformed:Values={
    slot:'2027-01-11T10:00Z',quantity:'1,50',
    note:initial.note
};
export const hostile:Values={...initial,quantity:'1.50" autofocus onfocus="bad'};
export const open='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Workshop booking</title></head><body>';
export const close='</body></html>';
export const display=(quantity:number)=>new Intl.NumberFormat('de-DE',{minimumFractionDigits:2}).format(quantity);
export function Page({action,values,error='',success=false}:{action:string;values:Values;error?:string;success?:boolean}){
    return <main><h1>Workshop booking</h1>
        <p>Choose local facility time (America/Chicago), not your browser time zone.</p>
        <p>Example German display: <span id="display">{display(1.5)}</span></p>
        {success?<p id="receipt">Requested {values.slot} — {values.quantity} — {values.note}</p>:<>
            {error?<><p id="error">{error}</p><p id="attempt">Submitted: {values.slot} / {values.quantity}</p></>:null}
            <form method="post" action={action}>
                <p><label htmlFor="slot">Local slot</label> <input id="slot" name="slot" type="datetime-local" min="2027-01-11T09:00" max="2027-01-11T11:00" step={1800} value={values.slot} required /></p>
                <p><label htmlFor="quantity">Quantity</label> <input id="quantity" name="quantity" type="number" min="0.25" max="5" step="0.25" value={values.quantity} required /></p>
                <p><label htmlFor="note">Note</label> <textarea id="note" name="note">{values.note}</textarea></p>
                <button type="submit" name="intent" value="request">Request slot</button>
            </form>
        </>}
    </main>;
}
