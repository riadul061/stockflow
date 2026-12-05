import { createId } from './utils.js';

export const ACTIVITY_TYPES = {
  PRODUCT_CREATED: 'Product created',
  PRODUCT_UPDATED: 'Product updated',
  PRODUCT_DELETED: 'Product deleted',
  STOCK_ADJUSTED: 'Inventory adjustment',
  ORDER_CREATED: 'Order created',
  ORDER_STATUS: 'Order status change',
  ORDER_CANCELLED: 'Order cancelled',
};

const MAX_ACTIVITIES = 2000; // keeps localStorage from growing without limit

/** Adds an entry (newest first). Must be called inside store.commit(). */
export function logActivity(draft, type, description, timestamp) {
  draft.activities.unshift({ id: createId('act'), type, description, timestamp });
  draft.activities.length = Math.min(draft.activities.length, MAX_ACTIVITIES);
}
