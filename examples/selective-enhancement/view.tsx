export interface CartItem {
    id: string;
    name: string;
    quantity: number;
}

export interface CartView {
    query: string;
    items: CartItem[];
}

// Only display markup belongs here. Controls that must survive an update live
// outside this component, in the server's native form/disclosure.
export function CartResults({ query, items }: CartView) {
    return (
        <>
            <p>{items.length} {items.length === 1 ? 'item' : 'items'}{query ? [' for “', query, '”'] : ''}</p>
            <ul>{items.map(item => <li data-item={item.id}>{item.name} × {item.quantity}</li>)}</ul>
        </>
    );
}
