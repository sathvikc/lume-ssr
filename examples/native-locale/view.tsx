import { h, Fragment, type Child } from 'lume-ssr';

export const messages = {
    en: { dir: 'ltr', intl: 'en-US', title: 'Stock request', languages: 'Language',
        product: 'Item', stock: 'Available', date: 'Updated', titleLabel: 'Request title',
        noteLabel: 'Request note', submit: 'Preview request', waiting: 'Checking stock…',
        ready: 'Stock check complete.', receipt: 'Request preview — nothing saved' },
    ar: { dir: 'rtl', intl: 'ar-EG', title: 'طلب المخزون', languages: 'اللغة',
        product: 'الصنف', stock: 'المتوفر', date: 'آخر تحديث', titleLabel: 'عنوان الطلب',
        noteLabel: 'ملاحظة الطلب', submit: 'معاينة الطلب', waiting: 'جارٍ التحقق من المخزون…',
        ready: 'تم التحقق من المخزون.', receipt: 'معاينة الطلب — لم يتم حفظ شيء' }
} as const;
export type Locale = keyof typeof messages;
export type Direction = 'ltr' | 'rtl' | 'auto';
export type Variant = 'normal' | 'no-dirname' | 'fixed' | 'no-isolation';
export const initial = { title: 'Tea & <قهوة> 🍵', note: 'مرحبا & Tea' };
export const updated = '2027-01-02T15:30:00Z';
export function formatted(locale: Locale) {
    const options = { numberingSystem: locale === 'ar' ? 'arab' : 'latn' };
    return {
        stock: new Intl.NumberFormat(messages[locale].intl, { ...options, maximumFractionDigits: 2 }).format(1234.5),
        date: new Intl.DateTimeFormat(messages[locale].intl, { ...options, calendar: 'gregory',
            timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric' }).format(new Date(updated))
    };
}
export function Controls({ locale, variant = 'normal' }: { locale: Locale; variant?: Variant }) {
    const m = messages[locale], display = formatted(locale);
    const direction = variant === 'fixed' ? 'rtl' : 'auto';
    return <section>
        <h1>{m.title}</h1>
        <nav aria-label={m.languages}><a href="/en/sync" lang="en" dir="ltr">English</a>{' · '}
            <a href="/ar/sync" lang="ar" dir="rtl">العربية</a></nav>
        <p>{m.product}{': '}{variant === 'no-isolation'
            ? <span id="mixed">{initial.title}</span>
            : <bdi id="mixed">{initial.title}</bdi>}{' ('}<bdi id="sku" dir="ltr">A-42</bdi>{')'}</p>
        <p>{m.stock}{': '}<bdi id="stock">{display.stock}</bdi></p>
        <p>{m.date}{': '}<time id="updated" datetime={updated}>{display.date}</time></p>
        <form id="request" method="post" action={'/' + locale + '/receipt'}>
            <p><label for="title">{m.titleLabel}</label>{' '}
                <input id="title" name="title" type="text" required maxlength={120} value={initial.title}
                    dir={direction} dirname={variant === 'no-dirname' ? undefined : 'title.dir'} /></p>
            <p><label for="note">{m.noteLabel}</label>{' '}
                <textarea id="note" name="note" required maxlength={240} dir={direction}
                    dirname={variant === 'no-dirname' ? undefined : 'note.dir'}>{initial.note}</textarea></p>
            <button type="submit" id="submit" name="intent" value="preview">{m.submit}</button>
        </form>
    </section>;
}
export function Status({ locale }: { locale: Locale }) { return <p id="status">{messages[locale].ready}</p>; }
export function Page({ locale, status, variant }: { locale: Locale; status: Child; variant?: Variant }) {
    return <main><Controls locale={locale} variant={variant} />{status}</main>;
}
export function Receipt({ locale, title, note, titleDir, noteDir }: {
    locale: Locale; title: string; note: string; titleDir: Direction; noteDir: Direction
}) {
    const m = messages[locale];
    return <main><h1>{m.receipt}</h1>
        <p>{m.titleLabel}{': '}<bdi id="receipt-title" dir={titleDir}>{title}</bdi></p>
        <p>{m.noteLabel}</p><pre id="receipt-note" dir={noteDir}>{note}</pre>
        <a href={'/' + locale + '/sync'}>{m.title}</a>
    </main>;
}
