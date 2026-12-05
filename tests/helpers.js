import { createStore } from '../js/core/store.js';
import { createProduct } from '../js/core/products.js';

export function fakeStorage() {
  const map = new Map();
  return {
    map,
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
  };
}

export const newStore = (storage = fakeStorage()) => createStore(storage);

export const sample = (overrides = {}) => ({
  name: 'Test Widget', sku: 'TW-1', category: 'Tools', price: '10.00', stock: '10', threshold: '3', ...overrides,
});

export function storeWithProduct(overrides) {
  const store = newStore();
  const product = createProduct(store, sample(overrides));
  return { store, product };
}

export const customer = (items) => ({ customerName: 'Test Person', customerEmail: 'test@example.com', items });
export const stockOf = (store, id) => store.getState().products.find((p) => p.id === id).stock;
