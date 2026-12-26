import { h, raw, Suspense, htmlResponse, sequenceResponse } from 'lume-ssr';

export type Tenant = Readonly<{ id: 'alpha' | 'beta'; locale: 'en' | 'fr'; theme: 'light' | 'dark'; assets: string }>;
export const tenants = Object.freeze({
    alpha: Object.freeze({ id: 'alpha', locale: 'en', theme: 'light', assets: '/assets/alpha/' }),
    beta: Object.freeze({ id: 'beta', locale: 'fr', theme: 'dark', assets: '/assets/beta/' })
} satisfies Record<string, Tenant>);

type Load = (tenant: Tenant, signal: AbortSignal) => Promise<string>;
type Mode = 'progressive' | 'resolved' | 'ordered' | 'recover';
const opening = raw('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Tenant preview</title></head><body><main>');
const closing = raw('</main></body></html>');

export function TenantImage({ tenant, asset, alt, unsafe = false }: {
    tenant: Tenant; asset: 'logo.svg' | 'detail.svg'; alt: string; unsafe?: boolean
}) {
    // Only the isolated negative control delegates the prefix to a global plugin.
    return <img src={(unsafe ? '/assets/' : tenant.assets) + asset} alt={alt} />;
}
function Header({ tenant, unsafe }: { tenant: Tenant; unsafe: boolean }) {
    return <header lang={tenant.locale} data-theme={tenant.theme} data-tenant={tenant.id}>
        <h1>{tenant.id + ' preview'}</h1><TenantImage tenant={tenant} asset="logo.svg" alt={tenant.id + ' logo'} unsafe={unsafe} />
    </header>;
}
function Detail({ tenant, text, unsafe }: { tenant: Tenant; text: string; unsafe: boolean }) {
    return <section id="detail" lang={tenant.locale} data-theme={tenant.theme} data-tenant={tenant.id}>
        <p>{text}</p><TenantImage tenant={tenant} asset="detail.svg" alt={tenant.id + ' detail'} unsafe={unsafe} />
    </section>;
}

export function responseHeaders(mode: Mode, nonce: string) {
    const progressive = mode === 'progressive' || mode === 'recover';
    return {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'content-security-policy': "default-src 'none'; img-src 'self'; script-src " + (progressive ? "'nonce-" + nonce + "'" : "'none'")
    };
}
export function response(tenant: Tenant, mode: Mode, load: Load, signal: AbortSignal, nonce: string, unsafe = false) {
    const progressive = mode === 'progressive' || mode === 'recover';
    const headers = responseHeaders(mode, nonce);
    const header = () => <Header tenant={tenant} unsafe={unsafe} />;
    const detail = (text: string) => <Detail tenant={tenant} text={text} unsafe={unsafe} />;
    if (mode === 'ordered') {
        return sequenceResponse(async function* (workSignal) {
            yield await load(tenant, workSignal);
        }, {
            signal, headers, before: () => [opening, header()], render: detail, after: () => closing
        });
    }
    const Delayed = async () => detail(await load(tenant, signal));
    return htmlResponse(() => [opening, header(),
        <Suspense fallback={<p id="pending">Waiting for data</p>} onError={() => detail(tenant.id + ' recovery')}>
            <Delayed />
        </Suspense>, closing
    ], { signal, headers, progressive, nonce });
}
