// Every figure is derived from application data on demand; nothing is stored or hard-coded.

import { stockStatus } from './inventory.js';
import { isOpenStatus } from './orders.js';

const DAY = 24 * 60 * 60 * 1000;

const sumTotals = (orders) => orders.reduce((sum, o) => sum + o.totalCents, 0);

export function dashboardStats({ products, orders }) {
  const completed = orders.filter((o) => o.status === 'Completed');
  return {
    totalProducts: products.length,
    totalOrders: orders.length,
    cancelledOrders: orders.filter((o) => o.status === 'Cancelled').length,
    revenueCents: sumTotals(completed), // revenue is counted only once an order is Completed
    openValueCents: sumTotals(orders.filter((o) => isOpenStatus(o.status))),
    lowStock: products.filter((p) => stockStatus(p) === 'low').length,
    outOfStock: products.filter((p) => stockStatus(p) === 'out').length,
  };
}

export function recentOrders(orders, limit = 5) {
  return [...orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
}

/** Ranked by units sold across all orders that were not cancelled. */
export function topSellingProducts(orders, limit = 5) {
  const sales = new Map();
  for (const order of orders) {
    if (order.status === 'Cancelled') continue;
    for (const item of order.items) {
      const entry = sales.get(item.productId)
        ?? { productId: item.productId, name: item.name, units: 0, valueCents: 0 };
      entry.units += item.quantity;
      entry.valueCents += item.quantity * item.priceCents;
      sales.set(item.productId, entry);
    }
  }
  return [...sales.values()]
    .sort((a, b) => b.units - a.units || b.valueCents - a.valueCents)
    .slice(0, limit);
}

/**
 * Smart low-stock alerts: combines the threshold with recent sales speed.
 * A product is listed if it is at/below its threshold, or will run out within 7 days.
 */
export function smartAlerts({ products, orders }, now = new Date(), windowDays = 30) {
  const since = now.getTime() - windowDays * DAY;
  const sold = new Map();
  for (const order of orders) {
    if (order.status === 'Cancelled' || new Date(order.createdAt).getTime() < since) continue;
    for (const item of order.items) sold.set(item.productId, (sold.get(item.productId) ?? 0) + item.quantity);
  }
  return products
    .map((product) => {
      const units = sold.get(product.id) ?? 0;
      const perDay = units / windowDays;
      const daysLeft = perDay > 0 ? Math.floor(product.stock / perDay) : null;
      // Enough for another window of sales, and back above the threshold.
      const reorder = Math.max(units + product.threshold + 1 - product.stock, 0);
      return { product, status: stockStatus(product), units, daysLeft, reorder };
    })
    .filter((a) => a.status !== 'ok' || (a.daysLeft !== null && a.daysLeft <= 7))
    .sort((a, b) => a.product.stock - b.product.stock || b.units - a.units);
}
