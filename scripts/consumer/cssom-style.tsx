import { h, renderToString, htmlResponse, sequenceResponse, formatStyle } from 'lume-ssr';
import { camelToKebab } from 'lume-ssr/utils';

type Side = 'left' | 'right';
type Style = Record<string, string | number>;

const frame: Style = { width: '240px', display: 'flow-root' };
const badge: Style = { width: '60px', height: '30px', backgroundColor: 'navy' };
function Tile({ id, style }: { id: string; style: Style | string }) {
    return <article id={id} style={frame}><div class="badge" style={style}>Badge</div><p style={{ margin: 0 }}>Inventory report</p></article>;
}
function sharedStyle(side: Side): Style {
    // Same CSSOM-style naming used by a browser-side component.
    return { ...badge, cssFloat: side };
}
export function View() {
    return <main>
        <Tile id="alias-right" style={sharedStyle('right')} />
        <Tile id="literal-right" style={{ ...badge, float: 'right' }} />
        <Tile id="native-right" style={badge} />
        <Tile id="string-right" style="width: 60px; height: 30px; background-color: navy; float: right" />
        <Tile id="alias-left" style={sharedStyle('left')} />
        <Tile id="literal-left" style={{ ...badge, float: 'left' }} />
        {h('article', { id: 'factory', style: frame }, h('div', { class: 'badge', style: sharedStyle('right') }, 'Badge'), h('p', { style: { margin: 0 } }, 'Inventory report'))}
        <Tile id="ordered-aliases" style={{ ...badge, cssFloat: 'left', float: 'right' }} />
        <Tile id="ordered-literal" style={{ ...badge, float: 'left', cssFloat: 'right' }} />
        <div id="theme" style={{ '--AccentColor': 'red', '--accentColor': 'blue', color: 'var(--AccentColor)', opacity: 0.5, marginTop: 0, width: '60px' }}>Theme</div>
        <div id="numeric" style={{ width: 60, opacity: 0.5 }}>Numeric width</div>
        <div id="clamp" style={{ display: '-webkit-box', WebkitLineClamp: 2, webkitBoxOrient: 'vertical', lineHeight: '20px', overflow: 'hidden' }}>one<br />two<br />three<br />four</div>
        <div id="escape" style={{ '--label': '"<marker> &copy;' }}>Literal</div>
    </main>;
}
function typedNegativeControls() {
    // @ts-expect-error Style object values are strings or numbers, not null.
    const nullValue = <div style={{ color: null }} />;
    // @ts-expect-error Undefined values should be omitted from the object.
    const undefinedValue = <div style={{ color: undefined }} />;
    return [nullValue, undefinedValue];
}
export const html = await renderToString(View);
if (await htmlResponse(View, { progressive: false }).text() !== html) throw Error('Resolved parity failure');
if (await sequenceResponse(async function* () { yield View(); }).text() !== html) throw Error('Ordered parity failure');
export const format = {
    alias: formatStyle({ cssFloat: 'right' }),
    literal: formatStyle({ float: 'right' }),
    custom: formatStyle({ '--cssFloat': 'left', '--CssFloat': 'right' }),
    invalidName: formatStyle({ 'cssFloat" data-extra="x': 'right"&' }),
    // @ts-expect-error Deliberate JavaScript-only compatibility control.
    invalidValues: formatStyle({ color: null, width: undefined }),
    helper: camelToKebab('cssFloat')
};
