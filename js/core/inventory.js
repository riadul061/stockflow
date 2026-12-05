import { AppError, createId, toWholeNumber } from './utils.js';
import { logActivity } from './activity.js';

export function stockStatus(product) {
  if (product.stock === 0) return 'out';
  return product.stock <= product.threshold ? 'low' : 'ok';
}

export function findProduct(state, productId) {
  const product = state.products.find((p) => p.id === productId);
  if (!product) throw new AppError('Product not found. It may have been deleted.');
  return product;
}

/**
 * The ONLY function that changes the stock of an existing product.
 * It enforces "stock never negative" and writes the stock history.
 * Must be called inside store.commit().
 */
export function applyStockChange(draft, productId, change, { reason, source, timestamp }) {
  const product = findProduct(draft, productId);
  const before = product.stock;
  const after = before + change;
  if (after < 0) {
    throw new AppError(`Insufficient stock for ${product.name}: ${before} available, ${-change} requested.`);
  }
  if (!Number.isSafeInteger(after)) throw new AppError('Resulting stock is too large.');

  product.stock = after;
  product.updatedAt = timestamp;
  recordStockHistory(draft, product, { change, before, after, reason, source, timestamp });
  return product;
}

export function recordStockHistory(draft, product, entry) {
  draft.stockHistory.unshift({
    id: createId('stk'),
    productId: product.id,
    productName: product.name,
    sku: product.sku,
    ...entry,
  });
}

/** Manual increase or decrease made by the admin. */
export function adjustStock(store, productId, { direction, quantity, reason }) {
  const amount = toWholeNumber(quantity);
  const note = String(reason ?? '').trim();
  const fields = {};
  if (!['increase', 'decrease'].includes(direction)) fields.direction = 'Choose increase or decrease.';
  if (!(amount > 0)) fields.quantity = 'Enter a whole number greater than 0.';
  if (!note) fields.reason = 'A reason is required for the history.';
  if (note.length > 200) fields.reason = 'Keep the reason under 200 characters.';
  if (Object.keys(fields).length) throw new AppError('Please fix the highlighted fields.', fields);

  return store.commit((draft) => {
    const timestamp = store.now();
    const change = direction === 'increase' ? amount : -amount;
    const product = applyStockChange(draft, productId, change, { reason: note, source: 'manual', timestamp });
    logActivity(draft, 'STOCK_ADJUSTED',
      `${product.name} (${product.sku}) stock ${direction}d by ${amount} to ${product.stock}. Reason: ${note}`, timestamp);
    return product;
  });
}

export function setThreshold(store, productId, value) {
  const threshold = toWholeNumber(value);
  if (Number.isNaN(threshold)) {
    throw new AppError('Threshold must be a whole number of 0 or more.', { threshold: 'Enter 0 or more.' });
  }
  return store.commit((draft) => {
    const timestamp = store.now();
    const product = findProduct(draft, productId);
    if (product.threshold === threshold) return product;
    const previous = product.threshold;
    product.threshold = threshold;
    product.updatedAt = timestamp;
    logActivity(draft, 'PRODUCT_UPDATED',
      `${product.name} (${product.sku}) low-stock threshold changed from ${previous} to ${threshold}.`, timestamp);
    return product;
  });
}
