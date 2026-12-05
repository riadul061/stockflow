// Fictional demo data. It is built with the real business functions, so stock,
// history and activity are always consistent with each other.

import { createStore, emptyState } from './store.js';
import { createProduct } from './products.js';
import { createOrder, updateOrderStatus, cancelOrder } from './orders.js';
import { adjustStock } from './inventory.js';

const PRODUCTS = [
  ['Aurora Wireless Headphones', 'AUD-001', 'Audio', '89.99', 42, 10],
  ['Pebble Bluetooth Speaker', 'AUD-002', 'Audio', '45.50', 18, 8],
  ['Nimbus Mechanical Keyboard', 'ACC-001', 'Accessories', '74.00', 25, 6],
  ['Glide Ergonomic Mouse', 'ACC-002', 'Accessories', '32.25', 14, 10],
  ['Braided USB-C Cable', 'ACC-003', 'Accessories', '9.99', 120, 30],
  ['Lumen Desk Lamp', 'HOM-001', 'Home Office', '38.00', 9, 5],
  ['Summit Laptop Stand', 'HOM-002', 'Home Office', '52.75', 7, 5],
  ['Vista 27-inch Monitor', 'DSP-001', 'Displays', '219.00', 11, 4],
  ['Orbit Webcam 1080p', 'CAM-001', 'Cameras', '59.90', 6, 5],
  ['Trail Power Bank 20000', 'PWR-001', 'Power', '41.00', 3, 8],
  ['Volt 65W Charger', 'PWR-002', 'Power', '29.99', 5, 10],
];

// [days ago, customer, [[sku, quantity]], final status]
const ORDERS = [
  [21, 'Demo Customer Ava', [['AUD-001', 4], ['ACC-003', 10]], 'Completed'],
  [18, 'Demo Customer Ben', [['DSP-001', 2]], 'Completed'],
  [14, 'Demo Customer Chloe', [['ACC-001', 3], ['ACC-002', 3]], 'Completed'],
  [11, 'Demo Customer Dev', [['AUD-002', 5]], 'Cancelled'],
  [9, 'Demo Customer Esha', [['CAM-001', 2], ['HOM-001', 1]], 'Completed'],
  [6, 'Demo Customer Farid', [['PWR-002', 5]], 'Completed'],
  [4, 'Demo Customer Gina', [['AUD-001', 3], ['HOM-002', 2]], 'Processing'],
  [2, 'Demo Customer Hasan', [['ACC-003', 25]], 'Completed'],
  [1, 'Demo Customer Ines', [['DSP-001', 1], ['ACC-001', 1]], 'Pending'],
  [0, 'Demo Customer Jon', [['AUD-002', 2]], 'Pending'],
];

export function buildSeedData(now = new Date()) {
  const memory = new Map();
  let current = now;
  const store = createStore(
    { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v) },
    { seed: emptyState, clock: () => current },
  );
  const at = (daysAgo) => { current = new Date(now.getTime() - daysAgo * 86_400_000); };

  at(30);
  const ids = new Map(PRODUCTS.map(([name, sku, category, price, stock, threshold]) =>
    [sku, createProduct(store, { name, sku, category, price, stock, threshold }).id]));

  for (const [daysAgo, customerName, lines, status] of ORDERS) {
    at(daysAgo);
    const order = createOrder(store, {
      customerName,
      customerEmail: `${customerName.split(' ').at(-1).toLowerCase()}@example.com`,
      items: lines.map(([sku, quantity]) => ({ productId: ids.get(sku), quantity })),
    });
    if (status === 'Cancelled') cancelOrder(store, order.id);
    else if (status !== 'Pending') updateOrderStatus(store, order.id, status);
  }

  at(0);
  adjustStock(store, ids.get('PWR-001'), { direction: 'decrease', quantity: 3, reason: 'Damaged units written off' });
  return store.getState();
}
