import { Fragment, h, raw, renderDocument } from 'lume-ssr';

type Page = { title: string; description: string; route: string };
type Site = {
    page: Page;
    pages: Page[];
    base: string;
    html: string; // Only the sanitized Markdown pipeline may supply this.
};

function Navigation({ page, pages, base }: Pick<Site, 'page' | 'pages' | 'base'>) {
    return <nav aria-label="Documentation">
        <ul>{pages.map(item =>
            <li><a href={base + item.route} aria-current={item.route === page.route ? 'page' : undefined}>
                {item.title}
            </a></li>
        )}</ul>
    </nav>;
}

export async function renderPage({ page, pages, base, html }: Site) {
    return renderDocument({
        htmlAttrs: { dir: "ltr", "data-theme": "light" },
        bodyAttrs: { class: "docs" },
        head: Fragment({ children: [
            h('title', null, page.title + ' | Field notes'),
            h('meta', { name: 'description', content: page.description }),
            h('link', { rel: 'stylesheet', href: base + '/assets/site.css' })
        ] }),
        body: <>
            <a class="skip" href="#content">Skip to content</a>
            <header><a href={base + '/'}>Field notes</a></header>
            <div class="layout">
                <Navigation {...{ page, pages, base }} />
                <main id="content">
                    <h1>{page.title}</h1>
                    {raw(html)}
                </main>
            </div>
        </>
    });
}
