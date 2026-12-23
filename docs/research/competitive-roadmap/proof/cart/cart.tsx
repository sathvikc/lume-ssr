export interface Item {
  id: string;
  name: string;
  quantity: number;
}
export interface CartProps { items: Item[] }

export function CartBody({ items }: CartProps) {
  return items.length === 0 ? (
    <p>Your cart is empty. <a href="/shop">Start shopping</a>.</p>
  ) : (
    <>
      <p>{items.length} item types in your cart.</p>
      <ul>{items.map(item => <li data-item={item.id}>{item.name} × {item.quantity}</li>)}</ul>
      <a href="/cart">Go to cart</a>
    </>
  );
}
