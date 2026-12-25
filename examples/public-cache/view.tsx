import { renderDocument } from 'lume-ssr';

export type Locale = 'en' | 'fr';
export function Catalog({ locale, revision }: { locale: Locale; revision: number }) {
    const title = locale === 'fr' ? 'Catalogue public' : 'Public catalog';
    const label = locale === 'fr' ? 'Stocks de thé & café' : 'Tea & coffee stock';
    return renderDocument({
        lang: locale,
        head: <title>{title}</title>,
        body: <main>
            <h1>{title}</h1>
            <p data-revision={revision}>{label}: {revision === 1 ? 12 : 15}</p>
            <p id="label">{'<sample> & café'}</p>
        </main>
    });
}
export function PrivatePage({ viewer }: { viewer: string }) {
    return renderDocument({
        head: <title>Personal example</title>,
        body: <main><h1>Personal example</h1><p id="viewer">{viewer}</p></main>
    });
}
