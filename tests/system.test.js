import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore, STORAGE_KEY } from '../js/core/store.js';
import { createProduct } from '../js/core/products.js';
import { createOrder, updateOrderStatus, cancelOrder } from '../js/core/orders.js';
import { dashboardStats, topSellingProducts, smartAlerts } from '../js/core/analytics.js';
import { toCsv, parseCsv, importProducts, previewProductImport, reports } from '../js/core/csv.js';
import { buildSeedData } from '../js/core/seed.js';
import { fakeStorage, newStore, sample, storeWithProduct, customer } from './helpers.js';

test('data persists and a second store on the same storage sees it', () => {
  const storage = fakeStorage();
  createProduct(newStore(storage), sample());
  assert.equal(newStore(storage).getState().products.length, 1);
});

test('a stale tab does not overwrite newer data', () => {
  const storage = fakeStorage();
  const tabA = newStore(storage);
  const tabB = newStore(storage);
  createProduct(tabA, sample());
  createProduct(tabB, sample({ sku: 'TW-2' }));
  assert.equal(newStore(storage).getState().products.length, 2);
});

test('corrupt storage is backed up and recovered', () => {
  const storage = fakeStorage();
  storage.setItem(STORAGE_KEY, '{not json');
  const store = createStore(storage);
  assert.equal(store.recoveredFromCorruption, true);
  assert.equal(storage.getItem(`${STORAGE_KEY}:backup`), '{not json');
});

test('a failed save leaves memory unchanged', () => {
  const storage = fakeStorage();
  const store = newStore(storage);
  storage.setItem = () => { throw new Error('quota'); };
  assert.throws(() => createProduct(store, sample()), /Could not save/);
  assert.equal(store.getState().products.length, 0);
});

test('dashboard figures follow the data', () => {
  const { store, product } = storeWithProduct();
  const items = (quantity) => customer([{ productId: product.id, quantity }]);
  const done = createOrder(store, items(2));
  const gone = createOrder(store, items(3));
  createOrder(store, items(5)); // leaves 3 units, exactly the threshold
  updateOrderStatus(store, done.id, 'Completed');
  cancelOrder(store, gone.id);
  const stats = dashboardStats(store.getState());
  assert.equal(stats.totalOrders, 3);
  assert.equal(stats.revenueCents, 2000);
  assert.equal(stats.openValueCents, 5000);
  assert.equal(topSellingProducts(store.getState().orders)[0].units, 7);
  assert.equal(smartAlerts(store.getState())[0].product.id, product.id);
});

test('CSV round trip handles quotes, commas, newlines and formula text', () => {
  const csv = toCsv(['a', 'b'], [['x, "y"\nz', '=SUM(A1)'], [-5, 'ok']]);
  assert.deepEqual(parseCsv(csv), [['a', 'b'], ['x, "y"\nz', "'=SUM(A1)"], ['-5', 'ok']]);
});

test('CSV import adds valid rows and reports invalid ones', () => {
  const { store } = storeWithProduct();
  const text = 'name,sku,category,price,stock,threshold\nGood,G-1,Tools,5,3,1\nDup,TW-1,Tools,5,3,1\nBad,B-1,Tools,-5,3,1\nAgain,g-1,Tools,5,3,1';
  assert.equal(previewProductImport(text, store.getState().products).invalid.length, 3);
  assert.deepEqual(importProducts(store, text), { imported: 1, skipped: 3 });
  assert.throws(() => previewProductImport('name,sku\nx,y', []), /Missing column/);
});

test('exported products can be imported into an empty system', () => {
  const data = buildSeedData();
  const result = importProducts(newStore(), reports.products(data));
  assert.deepEqual(result, { imported: data.products.length, skipped: 0 });
});

test('seed data is internally consistent', () => {
  const data = buildSeedData();
  for (const product of data.products) {
    const total = data.stockHistory.filter((h) => h.productId === product.id).reduce((s, h) => s + h.change, 0);
    assert.equal(total, product.stock);
    assert.ok(product.stock >= 0);
  }
});
