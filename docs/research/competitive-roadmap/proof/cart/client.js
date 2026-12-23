import { CartBody } from './cart.js';
import { renderToString } from 'lume-ssr/render';

const body = document.querySelector('#cart-body');
const status = document.querySelector('#cart-status');
const refresh = document.querySelector('#cart-refresh');
const scenario = new URL(location.href).searchParams.get('scenario') || 'success';
let sequence = 0;
let pending;

function parseItems(input) {
  if (!Array.isArray(input) || !input.every(item => item &&
      typeof item.id === 'string' && typeof item.name === 'string' &&
      Number.isSafeInteger(item.quantity) && item.quantity > 0)) {
    throw new TypeError('Invalid cart response');
  }
  // Build the narrow prop shape, not arbitrary caller-selected attributes.
  return input.map(({id, name, quantity}) => ({id, name, quantity}));
}

async function update() {
  const current = ++sequence;
  pending?.abort();
  const controller = new AbortController();
  pending = controller;
  status.textContent = 'Checking cart…';
  body.setAttribute('aria-busy', 'true');
  try {
    const response = await fetch('/api/cart?' + new URLSearchParams({scenario, attempt: String(current)}), {
      credentials: 'same-origin',
      signal: controller.signal,
      headers: {Accept: 'application/json'}
    });
    if (!response.ok) throw new Error('Cart unavailable');
    const items = parseItems(await response.json());
    const html = await renderToString(CartBody, {items});
    if (current !== sequence) return;
    // App-owned HTML sink. Only this local, audited component receives narrow
    // validated props. Not a sanitizer, no arbitrary markup or Trusted Types bypass.
    body.innerHTML = html;
    status.textContent = 'Cart up to date.';
  } catch (error) {
    if (current !== sequence || error.name === 'AbortError') return;
    status.textContent = 'Could not load cart. Retry or use the full cart page.';
  } finally {
    if (current === sequence) body.removeAttribute('aria-busy');
  }
}

refresh.hidden = false;
refresh.addEventListener('click', update);
update();
