import { html, setHtml, onAction } from '../dom.js';
import { table, emptyState, stockBadge, orderBadge, downloadCsv } from '../components.js';
import { dashboardStats, recentOrders, topSellingProducts, smartAlerts } from '../../core/analytics.js';
import { stockStatus } from '../../core/inventory.js';
import { reports } from '../../core/csv.js';
import { formatMoney, formatDate } from '../../core/utils.js';
import { openOrderDetails } from './orders.js';
import { openAdjustForm } from './inventory.js';

const card = (label, value, note, tone = '') => html`
  <article class="stat ${tone}"><span>${label}</span><strong>${value}</strong><small>${note}</small></article>`;

function topSellers(orders) {
  const top = topSellingProducts(orders);
  if (!top.length) return emptyState('No sales yet', 'Top sellers appear after the first order.');
  return html`<ol class="bars">${top.map((p) => html`
    <li>
      <div><span>${p.name}</span><b>${p.units} units · ${formatMoney(p.valueCents)}</b></div>
      <progress max="${top[0].units}" value="${p.units}" aria-label="${p.name}: ${p.units} units"></progress>
    </li>`)}</ol>`;
}

function alertList(state) {
  const alerts = smartAlerts(state);
  if (!alerts.length) return emptyState('Stock levels look healthy', 'No product needs restocking right now.');
  return html`<ul class="alerts">${alerts.map((a) => html`
    <li>
      <div>
        <strong>${a.product.name}</strong> ${stockBadge(a.product)}
        <small>${a.product.stock} left (threshold ${a.product.threshold}) · ${a.units} sold in 30 days${
          a.daysLeft !== null && a.product.stock > 0 ? ` · about ${a.daysLeft} days of stock` : ''}</small>
      </div>
      <button class="btn btn-small" data-action="restock" data-id="${a.product.id}">Restock${a.reorder ? ` (+${a.reorder})` : ''}</button>
    </li>`)}</ul>`;
}

export function dashboardView(root, store) {
  setHtml(root, html`<div id="dash"></div>`);
  const body = root.firstElementChild;

  onAction(body, {
    order: (id) => openOrderDetails(store, id),
    restock: (id) => {
      const alert = smartAlerts(store.getState()).find((a) => a.product.id === id);
      openAdjustForm(store, id, { quantity: alert?.reorder || '', reason: 'Restock' });
    },
    export: (id) => downloadCsv(`stockflow-${id}.csv`, reports[id](store.getState())),
  });

  return function update() {
    const state = store.getState();
    const stats = dashboardStats(state);
    const recent = recentOrders(state.orders);
    const lowProducts = state.products.filter((p) => stockStatus(p) !== 'ok').length;

    setHtml(body, html`
      <section class="stats" aria-label="Key figures">
        ${card('Total products', stats.totalProducts, 'in the catalogue')}
        ${card('Total orders', stats.totalOrders, `${stats.cancelledOrders} cancelled`)}
        ${card('Total revenue', formatMoney(stats.revenueCents), `completed orders · ${formatMoney(stats.openValueCents)} still open`)}
        ${card('Low-stock products', stats.lowStock, `${stats.outOfStock} out of stock`, lowProducts ? 'stat-warn' : '')}
      </section>
      <div class="grid-2">
        <section class="panel"><h2>Recent orders</h2>
          ${recent.length
            ? table(['Order', 'Customer', 'Date', 'Total', 'Status'], recent.map((o) => [
              html`<button class="link" data-action="order" data-id="${o.id}">${o.number}</button>`,
              o.customerName, formatDate(o.createdAt), formatMoney(o.totalCents), orderBadge(o.status)]))
            : emptyState('No orders yet', 'Create an order from the Orders page.', html`<a class="btn btn-primary" href="#orders">Go to orders</a>`)}
        </section>
        <section class="panel"><h2>Top-selling products</h2>${topSellers(state.orders)}</section>
      </div>
      <section class="panel"><h2>Smart stock alerts</h2>${alertList(state)}</section>
      <section class="panel"><h2>Reports</h2>
        <div class="button-row">
          <button class="btn" data-action="export" data-id="products">Export products CSV</button>
          <button class="btn" data-action="export" data-id="orders">Export orders CSV</button>
          <button class="btn" data-action="export" data-id="stockHistory">Export stock history CSV</button>
          <button class="btn" data-action="export" data-id="activity">Export activity CSV</button>
        </div>
      </section>`);
  };
}
