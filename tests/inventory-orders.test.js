import test from 'node:test';
import assert from 'node:assert/strict';
import { adjustStock, setThreshold, stockStatus } from '../js/core/inventory.js';
import { createProduct } from '../js/core/products.js';
import { createOrder, updateOrderStatus, cancelOrder, filterOrders } from '../js/core/orders.js';
import { storeWithProduct, sample, customer, stockOf } from './helpers.js';

const line = (product, quantity) => ({ productId: product.id, quantity });

test('stock can be increased and decreased but never below zero', () => {
  const { store, product } = storeWithProduct();
  adjustStock(store, product.id, { direction: 'increase', quantity: '5', reason: 'Restock' });
  adjustStock(store, product.id, { direction: 'decrease', quantity: '15', reason: 'Audit' });
  assert.equal(stockOf(store, product.id), 0);
  assert.throws(() => adjustStock(store, product.id, { direction: 'decrease', quantity: 1, reason: 'x' }), /Insufficient/);
  assert.equal(stockOf(store, product.id), 0);
  assert.equal(store.getState().stockHistory.length, 3);
});

test('adjustment needs a positive whole quantity and a reason', () => {
  const { store, product } = storeWithProduct();
  for (const quantity of ['0', '-2', '1.5', '']) {
    assert.throws(() => adjustStock(store, product.id, { direction: 'increase', quantity, reason: 'r' }));
  }
  assert.throws(() => adjustStock(store, product.id, { direction: 'increase', quantity: 1, reason: '  ' }));
  assert.equal(stockOf(store, product.id), 10);
});

test('thresholds drive low and out-of-stock status', () => {
  const { store, product } = storeWithProduct();
  assert.equal(stockStatus(store.getState().products[0]), 'ok');
  setThreshold(store, product.id, '10');
  assert.equal(stockStatus(store.getState().products[0]), 'low');
  adjustStock(store, product.id, { direction: 'decrease', quantity: 10, reason: 'r' });
  assert.equal(stockStatus(store.getState().products[0]), 'out');
});

test('creating an order reduces stock', () => {
  const { store, product } = storeWithProduct();
  const order = createOrder(store, customer([line(product, 4)]));
  assert.equal(stockOf(store, product.id), 6);
  assert.equal(order.totalCents, 4000);
  assert.equal(order.status, 'Pending');
});

test('an order with insufficient stock changes nothing at all', () => {
  const { store, product } = storeWithProduct();
  const scarce = createProduct(store, sample({ sku: 'S-1', stock: '1' }));
  const before = JSON.stringify(store.getState());
  assert.throws(() => createOrder(store, customer([line(product, 2), line(scarce, 2)])), /Insufficient/);
  assert.equal(JSON.stringify(store.getState()), before);
});

test('repeated lines for one product are added together', () => {
  const { store, product } = storeWithProduct();
  assert.throws(() => createOrder(store, customer([line(product, 6), line(product, 6)])), /Insufficient/);
  const order = createOrder(store, customer([line(product, 3), line(product, 2)]));
  assert.equal(order.items.length, 1);
  assert.equal(stockOf(store, product.id), 5);
});

test('cancelling restores stock exactly once', () => {
  const { store, product } = storeWithProduct();
  const order = createOrder(store, customer([line(product, 4)]));
  cancelOrder(store, order.id);
  assert.equal(stockOf(store, product.id), 10);
  assert.throws(() => cancelOrder(store, order.id));
  assert.throws(() => updateOrderStatus(store, order.id, 'Cancelled'));
  assert.throws(() => updateOrderStatus(store, order.id, 'Pending'));
  assert.equal(stockOf(store, product.id), 10);
});

test('choosing Cancelled as a status also restores stock', () => {
  const { store, product } = storeWithProduct();
  const order = createOrder(store, customer([line(product, 4)]));
  updateOrderStatus(store, order.id, 'Cancelled');
  assert.equal(stockOf(store, product.id), 10);
});

test('a completed order is final', () => {
  const { store, product } = storeWithProduct();
  const order = createOrder(store, customer([line(product, 1)]));
  updateOrderStatus(store, order.id, 'Processing');
  updateOrderStatus(store, order.id, 'Completed');
  for (const next of ['Pending', 'Processing', 'Cancelled']) {
    assert.throws(() => updateOrderStatus(store, order.id, next), /cannot be moved/);
  }
  assert.equal(stockOf(store, product.id), 9);
});

test('rejects bad customers, empty orders and bad quantities', () => {
  const { store, product } = storeWithProduct();
  assert.throws(() => createOrder(store, { customerName: '', customerEmail: 'x', items: [line(product, 1)] }));
  assert.throws(() => createOrder(store, customer([])));
  for (const q of [0, -1, 1.5, 'two']) assert.throws(() => createOrder(store, customer([line(product, q)])));
  assert.equal(stockOf(store, product.id), 10);
});

test('orders can be searched and filtered', () => {
  const { store, product } = storeWithProduct();
  const first = createOrder(store, customer([line(product, 1)]));
  createOrder(store, { ...customer([line(product, 1)]), customerName: 'Zed Zulu' });
  updateOrderStatus(store, first.id, 'Completed');
  const { orders } = store.getState();
  assert.equal(filterOrders(orders, { search: 'zulu' }).length, 1);
  assert.equal(filterOrders(orders, { status: 'Completed' })[0].number, first.number);
  assert.equal(filterOrders(orders, { from: '2999-01-01' }).length, 0);
});
