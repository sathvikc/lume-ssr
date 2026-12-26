import { h, renderToString, htmlResponse, sequenceResponse } from 'lume-ssr';

// A native form copied from HTML: both WHATWG boolean-attribute spellings are valid.
export function LiteralForm() {
    return <form method="get" action="/receipt">
        <input name="required" required="" />
        <input name="disabled" value="omit" disabled="disabled" />
        <input type="checkbox" name="checked" value="yes" checked="checked" />
        <input name="readonly" value={'"<marker> &copy;'} readonly="" />
        <select name="choice"><option value="a">A</option><option value="b" selected="selected">B</option></select>
        <input name="optional" value="ok" required={false} disabled={false} readonly={false} />
        <input type="checkbox" name="unchecked" value="omit" checked={false} />
        <select name="other"><option value="a" selected={false}>A</option><option value="b" selected={true}>B</option></select>
        <textarea name="note">{'\n<marker> &copy;'}</textarea>
        <button type="submit">Send</button>
    </form>;
}

export function BooleanForm() {
    return <form method="get" action="/receipt">
        <input name="required" required />
        <input name="disabled" value="omit" disabled />
        <input type="checkbox" name="checked" value="yes" checked />
        <input name="readonly" value={'"<marker> &copy;'} readonly />
        <select name="choice"><option value="a">A</option><option value="b" selected>B</option></select>
        <input name="optional" value="ok" required={false} disabled={false} readonly={false} />
        <input type="checkbox" name="unchecked" value="omit" checked={false} />
        <select name="other"><option value="a" selected={false}>A</option><option value="b" selected={true}>B</option></select>
        <textarea name="note">{'\n<marker> &copy;'}</textarea>
        <button type="submit">Send</button>
    </form>;
}

function otherSpellings() {
    return <div>
        <input required="required" disabled="" checked="" readonly="readonly" />
        <option selected="">Option</option>
    </div>;
}
// Never render the invalid controls; literal "false" would make an attribute present.
function invalidSpellings() {
    // @ts-expect-error Boolean attribute strings cannot be "false".
    const badChecked = <input checked="false" />;
    // @ts-expect-error Boolean attribute strings cannot be "true".
    const badRequired = <input required="true" />;
    // @ts-expect-error Only its own canonical name is allowed.
    const badDisabled = <input disabled="checked" />;
    // @ts-expect-error Whitespace is not allowed in canonical keyword values.
    const badReadonly = <input readonly=" readonly" />;
    // @ts-expect-error Numeric values are not boolean attribute syntax.
    const badSelected = <option selected={1} />;
    return [badChecked, badRequired, badDisabled, badReadonly, badSelected];
}

export const literal = await renderToString(LiteralForm);
export const booleans = await renderToString(BooleanForm);
if (literal.replace(/ required=""| readonly=""| disabled="disabled"| checked="checked"| selected="selected"/g,
    attr => attr.split('=')[0]) !== booleans) throw new Error('Literal and shorthand markup differ beyond attribute spelling');
if (!literal.includes('<textarea name="note">\n\n&lt;marker&gt; &amp;copy;</textarea>')) throw new Error('Leading LF or escaping changed');
if (await htmlResponse(LiteralForm, { progressive: false }).text() !== literal) throw new Error('Resolved response mismatch');
if (await sequenceResponse(async function* () { yield LiteralForm(); }).text() !== literal) throw new Error('Ordered response mismatch');
if (await renderToString(otherSpellings()) !== '<div><input required="required" disabled="" checked="" readonly="readonly" /><option selected="">Option</option></div>') {
    throw new Error('Other literal spellings changed');
}
