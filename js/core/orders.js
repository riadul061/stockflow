import { AppError, createId, toWholeNumber, formatMoney } from './utils.js';
import { logActivity } from './activity.js';
import { applyStockChange, findProduct } from './inventory.js';

export const STATUSES = ['Pending', 'Processing', 'Completed', 'Cancelled'];

// Allowed moves. Completed and Cancelled are final.
const TRANSITIONS = {
  Pending: ['Processing', 'Completed', 'Cancelled'],
  Processing: ['Pending', 'Completed', 'Cancelled'],
  Completed: [],
  Cancelled: [],
};

export const allowedTransitions = (status) => TRANSITIONS[status] ?? [];
export const isOpenStatus = (status) => status === 'Pending' || status === 'Processing';

export function findOrder(state, orderId) {
  const order = state.orders.find((o) => o.id === orderId);
  if (!order) throw new AppError('Order not found.');
  return order;
}

function validateCustomer({ customerName, customerEmail }) {
  const name = String(customerName ?? '').trim();
  const email = String(customerEmail ?? '').trim().toLowerCase();
  const errors = {};
  if (name.length < 2 || name.length > 80) errors.customerName = 'Customer name must be 2–80 characters.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.customerEmail = 'Enter a valid email address.';
  return { data: { customerName: name, customerEmail: email }, errors };
}

/** Validates order lines and adds together repeated lines for the same product. */
function mergeLines(lines) {
  if (!Array.isArray(lines) || !lines.length) throw new AppError('Add at least one product to the order.');
  const totals = new Map();
  for (const { productId, quantity } of lines) {
    const amount = toWholeNumber(quantity);
    if (!productId) throw new AppError('Choose a product on every order line.');
    if (!(amount > 0)) throw new AppError('Every quantity must be a whole number greater than 0.');
    totals.set(productId, (totals.get(productId) ?? 0) + amount);
  }
  return totals;
}

export function createOrder(store, input) {
  const customer = validateCustomer(input);
  if (Object.keys(customer.errors).length) {
    throw new AppError('Please fix the highlighted fields.', customer.errors);
  }
  const lines = mergeLines(input.items);

  // commit() is all-or-nothing: if any line lacks stock, no stock is deducted at all.
  return store.commit((draft) => {
    const timestamp = store.now();
    const number = `ORD-${draft.nextOrderNumber}`;
    const items = [...lines].map(([productId, quantity]) => {
      const product = findProduct(draft, productId);
      applyStockChange(draft, productId, -quantity, { reason: `Order ${number}`, source: 'order', timestamp });
      // Snapshot name and price so later product edits do not rewrite old orders.
      return { productId, name: product.name, sku: product.sku, priceCents: product.priceCents, quantity };
    });
    const order = {
      id: createId('ord'),
      number,
      ...customer.data,
      items,
      totalCents: items.reduce((sum, i) => sum + i.priceCents * i.quantity, 0),
      status: 'Pending',
      stockRestored: false,
      createdAt: timestamp,
      updatedAt: timestamp,
      statusHistory: [{ status: 'Pending', timestamp }],
    };
    draft.orders.unshift(order);
    draft.nextOrderNumber += 1;
    logActivity(draft, 'ORDER_CREATED',
      `Order ${number} created for ${order.customerName}, total ${formatMoney(order.totalCents)}.`, timestamp);
    return order;
  });
}

function assertTransition(order, next) {
  if (order.status === next) throw new AppError(`Order ${order.number} is already ${next}.`);
  if (!allowedTransitions(order.status).includes(next)) {
    throw new AppError(`A ${order.status} order cannot be moved to ${next}.`);
  }
}

function setStatus(order, status, timestamp) {
  order.status = status;
  order.updatedAt = timestamp;
  order.statusHistory.push({ status, timestamp });
}

export function updateOrderStatus(store, orderId, next) {
  if (next === 'Cancelled') return cancelOrder(store, orderId); // cancelling must restore stock
  return store.commit((draft) => {
    const order = findOrder(draft, orderId);
    assertTransition(order, next);
    const timestamp = store.now();
    const previous = order.status;
    setStatus(order, next, timestamp);
    logActivity(draft, 'ORDER_STATUS', `Order ${order.number} moved from ${previous} to ${next}.`, timestamp);
    return order;
  });
}

export function cancelOrder(store, orderId) {
  return store.commit((draft) => {
    const order = findOrder(draft, orderId);
    // Two independent guards against restoring stock twice.
    assertTransition(order, 'Cancelled');
    if (order.stockRestored) throw new AppError(`Stock for ${order.number} was already restored.`);

    const timestamp = store.now();
    for (const item of order.items) {
      applyStockChange(draft, item.productId, item.quantity,
        { reason: `Cancelled ${order.number}`, source: 'cancel', timestamp });
    }
    order.stockRestored = true;
    setStatus(order, 'Cancelled', timestamp);
    logActivity(draft, 'ORDER_CANCELLED', `Order ${order.number} cancelled and its stock restored.`, timestamp);
    return order;
  });
}

export function filterOrders(orders, { search = '', status = '', from = '', to = '' } = {}) {
  const term = search.trim().toLowerCase();
  // from/to are "YYYY-MM-DD" from date inputs, compared in the user's local time zone.
  const start = from ? new Date(`${from}T00:00:00`) : null;
  const end = to ? new Date(`${to}T23:59:59.999`) : null;
  return orders
    .filter((o) => !status || o.status === status)
    .filter((o) => !term || [o.number, o.customerName, o.customerEmail, ...o.items.map((i) => i.name)]
      .join(' ').toLowerCase().includes(term))
    .filter((o) => !start || new Date(o.createdAt) >= start)
    .filter((o) => !end || new Date(o.createdAt) <= end)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
