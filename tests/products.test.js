import test from 'node:test';
import assert from 'node:assert/strict';
import { createProduct, updateProduct, deleteProduct, filterProducts } from '../js/core/products.js';
import { createOrder, updateOrderStatus } from '../js/core/orders.js';
import { newStore, sample, storeWithProduct, customer } from './helpers.js';

test('creates a product with a unique id, opening history and activity', () => {
  const { store, product } = storeWithProduct();
  const second = createProduct(store, sample({ sku: 'TW-2' }));
  assert.notEqual(product.id, second.id);
  assert.equal(product.priceCents, 1000);
  assert.equal(store.getState().stockHistory.length, 2);
  assert.equal(store.getState().activities[0].type, 'PRODUCT_CREATED');
  assert.ok(store.getState().activities[0].timestamp);
});

test('rejects invalid input and duplicate SKUs (case-insensitive)', () => {
  const { store } = storeWithProduct();
  assert.throws(() => createProduct(store, sample({ sku: 'tw-1' })), (e) => Boolean(e.fields.sku));
  for (const bad of [{ price: '-1' }, { price: '0' }, { price: '1.999' }, { price: 'abc' }, { stock: '-5' },
    { stock: '1.5' }, { threshold: '' }, { name: ' ' }, { category: '' }, { sku: 'a b' }]) {
    assert.throws(() => createProduct(store, sample({ sku: 'NEW-1', ...bad })), undefined, JSON.stringify(bad));
  }
  assert.equal(store.getState().products.length, 1);
});

test('update logs changes and cannot silently change stock', () => {
  const { store, product } = storeWithProduct();
  updateProduct(store, product.id, sample({ price: '12.50', stock: '999' }));
  const saved = store.getState().products[0];
  assert.equal(saved.priceCents, 1250);
  assert.equal(saved.stock, 10);
  assert.match(store.getState().activities[0].description, /price/);
});

test('cannot delete a product that is in an open order', () => {
  const { store, product } = storeWithProduct();
  const order = createOrder(store, customer([{ productId: product.id, quantity: 1 }]));
  assert.throws(() => deleteProduct(store, product.id), /open order/);
  updateOrderStatus(store, order.id, 'Completed');
  deleteProduct(store, product.id);
  assert.equal(store.getState().products.length, 0);
  assert.equal(store.getState().orders[0].items[0].name, 'Test Widget');
});

test('category spelling is reused, but a lone category can be re-capitalised', () => {
  const { store, product } = storeWithProduct({ category: 'tools' });
  updateProduct(store, product.id, sample({ category: 'Tools' }));
  assert.equal(store.getState().products[0].category, 'Tools');
  const second = createProduct(store, sample({ sku: 'TW-2', category: 'TOOLS' }));
  assert.equal(second.category, 'Tools');
});

test('search, category filter and sorting', () => {
  const store = newStore();
  createProduct(store, sample({ name: 'Alpha', sku: 'AA-1', price: '30', stock: '1' }));
  createProduct(store, sample({ name: 'Beta', sku: 'BB-1', price: '10', stock: '9', category: 'Other' }));
  const { products } = store.getState();
  assert.deepEqual(filterProducts(products, { search: 'bb-' }).map((p) => p.name), ['Beta']);
  assert.deepEqual(filterProducts(products, { category: 'Tools' }).map((p) => p.name), ['Alpha']);
  assert.deepEqual(filterProducts(products, { sort: 'price-asc' }).map((p) => p.name), ['Beta', 'Alpha']);
  assert.deepEqual(filterProducts(products, { sort: 'stock-desc' }).map((p) => p.name), ['Beta', 'Alpha']);
});
