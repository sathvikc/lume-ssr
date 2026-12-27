import { h, Fragment, type Child } from 'lume-ssr';

export type Variant = 'modal' | 'bad-cancel' | 'review' | 'outside';
export const item = 'Tea & <coffee>';

export function ReviewForm({ variant }: { variant: Variant }) {
    const dialog = variant === 'modal' || variant === 'bad-cancel';
    return <form id="request" method="post" action="/receipt">
        <input type="hidden" name="item" value={item} />
        <p><label for="quantity">Quantity</label>{' '}
            <input id="quantity" name="quantity" type="number" min={1} max={9} value={2} required autofocus={dialog} /></p>
        <p><label for="delivery">Delivery</label>{' '}
            <select id="delivery" name="delivery"><option value="pickup" selected>Pickup</option><option value="ship">Ship</option></select></p>
        <p><label><input id="notify" name="notify" type="checkbox" value="yes" checked /> Notify me</label></p>
        <p><label for="note">Request note</label>{' '}
            <textarea id="note" name="note" required maxlength={160}></textarea></p>
        <button id="reset" type="reset">Reset fields</button>{' '}
        <button id="confirm" type="submit" name="intent" value="confirm">Confirm request</button>{' '}
        {variant === 'review'
            ? <a id="cancel" href="/sync">Cancel and return</a>
            : <button id="cancel" type="submit" name="intent" value="cancel"
                formmethod="dialog" formnovalidate={variant !== 'bad-cancel'}>Cancel</button>}
    </form>;
}

export function Controls({ variant }: { variant: Variant }) {
    const modal = variant === 'modal' || variant === 'bad-cancel';
    return <section>
        <h1>Workshop request: {item}</h1>
        {modal ? <>
            <button id="open" type="button" commandfor="review" command="show-modal">Review request</button>{' '}
            <a id="fallback" href="/review">Open review page instead</a>
            <dialog id="review" aria-labelledby="review-title">
                <h2 id="review-title">Review supply request</h2>
                <ReviewForm variant={variant} />
            </dialog>
        </> : <ReviewForm variant={variant} />}
    </section>;
}

export function Status() { return <p id="status">Stock check complete.</p>; }
export function Page({ variant, status }: { variant: Variant; status: Child }) {
    return <main><Controls variant={variant} />{status}</main>;
}
