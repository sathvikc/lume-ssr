import { h, Fragment, Suspense, type Child } from 'lume-ssr';

export function BrokenBoundary({ fallback, primary }: { fallback: Child; primary: Error }) {
    // A promise-like value whose adapter fails during synchronous inspection.
    const child: PromiseLike<string> = {
        get then(): PromiseLike<string>['then'] { throw primary; }
    };
    return <Suspense fallback={fallback} onError={() => { throw Error('unexpected recovery'); }}>
        {child}
    </Suspense>;
}

export function GoodBoundary() {
    return <main><Suspense fallback={<p>Waiting</p>}>{Promise.resolve('Tea & <coffee> 🍵')}</Suspense></main>;
}
