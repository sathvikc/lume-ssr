import { Suspense, renderDocument } from 'lume-ssr';

export type Reading = {
    title: string;
    width: number;
    fill: string;
    filter: string;
};

export const east: Reading = { title: 'East & ready <review>', width: 30, fill: '#d11f32', filter: '#198747' };
export const west: Reading = { title: 'West "ready" &copy;', width: 80, fill: '#2359d4', filter: '#8626a6' };

// The caller chooses a unique stable prefix per occurrence, not per data item.
// Restrict it to plain identifier characters before using it in CSS URLs.
function Chart({ scope, reading }: { scope: string; reading: Reading }) {
    if (!/^[a-z][a-z0-9-]*$/.test(scope)) throw Error('Expected a simple SVG ID prefix');
    const id = (name: string) => scope + '-' + name;
    const url = (name: string) => 'url(#' + id(name) + ')';
    return <figure>
        <svg width={160} height={100} viewBox="0 0 160 100" preserveAspectRatio="xMidYMid meet"
            role="img" aria-labelledby={id('title')} aria-describedby={id('desc')}>
            <title id={id('title')}>{reading.title}</title>
            <desc id={id('desc')}>Bar width: {reading.width}</desc>
            <defs>
                <linearGradient id={id('paint')} x1="0%" x2="100%" y1="0%" y2="0%">
                    <stop offset="0%" stop-color={reading.fill} /><stop offset="100%" stop-color={reading.fill} />
                </linearGradient>
                <clipPath id={id('clip')}><rect x={5} y={5} width={reading.width} height={20} /></clipPath>
                <filter id={id('filter')} color-interpolation-filters="sRGB">
                    <feFlood flood-color={reading.filter} />
                    <feComposite in2="SourceGraphic" operator="in" />
                </filter>
                <rect id={id('shape')} width={reading.width} height={16} fill="#222222" />
            </defs>
            <rect width={160} height={100} fill="#ffffff" />
            <rect x={5} y={5} width={150} height={20} fill={url('paint')} clip-path={url('clip')} />
            <rect x={5} y={35} width={50} height={18} fill="#ffffff" filter={url('filter')} />
            <use x={5} y={65} href={'#' + id('shape')} />
            <foreignObject x={5} y={84} width={150} height={16}><div>{reading.width} units</div></foreignObject>
        </svg>
        <figcaption>{reading.title}: {reading.width} units</figcaption>
    </figure>;
}

type Data = { first: Reading | Promise<Reading>; second: Reading | Promise<Reading>; duplicate?: boolean };

export function Dashboard({ first, second, duplicate = false }: Data) {
    const chart = (scope: string, reading: Reading | Promise<Reading>) =>
        reading instanceof Promise ? reading.then(value => <Chart scope={scope} reading={value} />) :
            <Chart scope={scope} reading={reading} />;
    return renderDocument({
        head: <title>Workshop chart references</title>,
        body: <main>
            <h1>Workshop chart references</h1>
            <section id="east-slot"><h2>East</h2>
                <Suspense fallback={<p>Waiting for east</p>}>{chart(duplicate ? 'shared' : 'east-report', first)}</Suspense>
            </section>
            <section id="west-slot"><h2>West</h2>
                <Suspense fallback={<p>Waiting for west</p>}>{chart(duplicate ? 'shared' : 'west-report', second)}</Suspense>
            </section>
        </main>
    });
}
