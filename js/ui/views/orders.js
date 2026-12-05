import { html, setHtml, onAction, $, $$ } from '../dom.js';
import {
  table, emptyState, orderBadge, openModal, confirmAction, field, handleForm, formFooter,
  options, attempt, toast, downloadCsv,
} from '../components.js';
import {
  createOrder, updateOrderStatus, cancelOrder, filterOrders, findOrder, allowedTransitions, STATUSES,
} from '../../core/orders.js';
import { stockStatus } from '../../core/inventory.js';
import { reports } from '../../core/csv.js';
import { formatMoney, formatDate, toWholeNumber } from '../../core/utils.js';

function openOrderForm(store) {
  const { products } = store.getState();
  const available = products.filter((p) => p.stock > 0).sort((a, b) => a.name.localeCompare(b.name));
  if (!available.length) {
    toast('No product has stock available. Add or restock a product first.', 'error');
    return;
  }
  const productOptions = options([['', 'Choose a product…'],
    ...available.map((p) => [p.id, `${p.name} — ${formatMoney(p.priceCents)} (${p.stock} available)`])], '');
  const line = () => html`
    <div class="order-line">
      <select data-product aria-label="Product">${productOptions}</select>
      <input data-quantity value="1" inputmode="numeric" aria-label="Quantity">
      <button type="button" class="icon-btn" data-remove aria-label="Remove line">✕</button>
    </div>`;

  const dialog = openModal({
    title: 'Create order',
    wide: true,
    body: html`
      <form novalidate>
        <div class="form-grid">
          ${field('Customer name', 'customerName', { attrs: html`autofocus maxlength="80"` })}
          ${field('Customer email', 'customerEmail', { type: 'email', attrs: html`placeholder="name@example.com"` })}
        </div>
        <h3>Items</h3>
        <div id="lines">${line()}</div>
        <button type="button" class="btn btn-small" data-add>+ Add another product</button>
        <p class="total">Order total: <strong id="total">${formatMoney(0)}</strong></p>
        ${formFooter('Place order')}
      </form>`,
  });
  const lines = $('#lines', dialog);
  const readLines = () => $$('.order-line', lines).map((row) => ({
    productId: $('[data-product]', row).value,
    quantity: $('[data-quantity]', row).value,
  }));
  const updateTotal = () => {
    const cents = readLines().reduce((sum, { productId, quantity }) => {
      const product = available.find((p) => p.id === productId);
      return sum + (product ? product.priceCents * (toWholeNumber(quantity) || 0) : 0);
    }, 0);
    $('#total', dialog).textContent = formatMoney(cents);
  };

  dialog.addEventListener('input', updateTotal);
  dialog.addEventListener('click', (event) => {
    if (event.target.closest('[data-add]')) {
      const holder = document.createElement('div');
      setHtml(holder, line());
      lines.append(holder.firstElementChild);
    }
    const remove = event.target.closest('[data-remove]');
    if (remove) {
      if (lines.children.length > 1) remove.closest('.order-line').remove();
      else toast('An order needs at least one line.', 'error');
      updateTotal();
    }
  });

  handleForm(dialog, (values) => {
    const order = createOrder(store, { ...values, items: readLines() });
    const running = store.getState().products.filter(
      (p) => order.items.some((i) => i.productId === p.id) && stockStatus(p) !== 'ok');
    if (running.length) setTimeout(() => toast(`Restock soon: ${running.map((p) => `${p.name} (${p.stock} left)`).join(', ')}`, 'warning'));
    return `Order ${order.number} created and stock updated.`;
  });
}

async function changeStatus(store, orderId, next) {
  const order = findOrder(store.getState(), orderId);
  if (next === 'Cancelled') {
    const ok = await confirmAction({
      title: `Cancel ${order.number}?`,
      message: 'The order will be cancelled and its items returned to stock. This cannot be undone.',
      confirmLabel: 'Cancel order',
    });
    return ok && attempt(() => cancelOrder(store, orderId), `${order.number} cancelled. Stock restored.`);
  }
  if (next === 'Completed') {
    const ok = await confirmAction({
      title: `Complete ${order.number}?`,
      message: 'A completed order is final and cannot be changed again.',
      confirmLabel: 'Mark completed',
    });
    if (!ok) return false;
  }
  return attempt(() => updateOrderStatus(store, orderId, next), `${order.number} is now ${next}.`);
}

const statusButtons = (order) => allowedTransitions(order.status).map((next) => html`
  <button type="button" class="btn btn-small ${next === 'Cancelled' ? 'btn-danger-outline' : ''}" data-status="${next}">
    ${next === 'Cancelled' ? 'Cancel order' : `Mark ${next}`}
  </button>`);

export function openOrderDetails(store, orderId) {
  const dialog = openModal({ title: 'Order details', wide: true, body: html`<div id="details"></div>` });
  const render = () => attempt(() => {
    const order = findOrder(store.getState(), orderId);
    setHtml($('#details', dialog), html`
      <div class="panel-head"><h3>${order.number}</h3>${orderBadge(order.status)}</div>
      <p><strong>${order.customerName}</strong><br>${order.customerEmail}<br>Placed ${formatDate(order.createdAt)}</p>
      ${table(['Product', 'SKU', 'Unit price', 'Quantity', 'Subtotal'], order.items.map((i) => [
        i.name, i.sku, formatMoney(i.priceCents), i.quantity, formatMoney(i.priceCents * i.quantity)]))}
      <p class="total">Total: <strong>${formatMoney(order.totalCents)}</strong></p>
      <h3>Status history</h3>
      <ul>${order.statusHistory.map((s) => html`<li>${s.status} — ${formatDate(s.timestamp)}</li>`)}</ul>
      <div class="form-actions">
        ${allowedTransitions(order.status).length ? statusButtons(order) : html`<small class="hint">This order is final.</small>`}
        <button type="button" class="btn" data-close>Close</button>
      </div>`);
  });
  dialog.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-status]');
    if (button && await changeStatus(store, orderId, button.dataset.status)) render();
  });
  render();
}

export function ordersView(root, store) {
  const filters = { search: '', status: '', from: '', to: '' };
  const page = document.createElement('div');
  setHtml(page, html`
    <div class="toolbar">
      <input type="search" name="search" placeholder="Search number, customer, product" aria-label="Search orders">
      <select name="status" aria-label="Filter by status">${options([['', 'All statuses'], ...STATUSES.map((s) => [s, s])], '')}</select>
      <label class="inline">From <input type="date" name="from"></label>
      <label class="inline">To <input type="date" name="to"></label>
      <span class="spacer"></span>
      <button class="btn" data-action="export">Export CSV</button>
      <button class="btn btn-primary" data-action="create">Create order</button>
    </div>
    <section class="panel" id="results"></section>`);
  root.append(page);

  onAction(page, {
    create: () => openOrderForm(store),
    view: (id) => openOrderDetails(store, id),
    cancel: (id) => changeStatus(store, id, 'Cancelled'),
    export: () => downloadCsv('stockflow-orders.csv', reports.orders(store.getState())),
  });

  function update() {
    const { orders } = store.getState();
    const list = filterOrders(orders, filters);
    let content;
    if (!orders.length) content = emptyState('No orders yet', 'Create the first customer order.');
    else if (!list.length) content = emptyState('No matching orders', 'Try changing the search or filters.');
    else {
      content = table(['Order', 'Customer', 'Date', 'Items', 'Total', 'Status', 'Actions'], list.map((o) => {
        const next = allowedTransitions(o.status);
        return [
          html`<strong>${o.number}</strong>`, o.customerName, formatDate(o.createdAt),
          o.items.reduce((s, i) => s + i.quantity, 0), formatMoney(o.totalCents), orderBadge(o.status),
          html`<div class="row-actions">
            <button class="btn btn-small" data-action="view" data-id="${o.id}">View</button>
            ${next.length > 0 && html`
              <select data-order="${o.id}" aria-label="Change status of ${o.number}">
                ${options([['', 'Change status…'], ...next.filter((s) => s !== 'Cancelled').map((s) => [s, s])], '')}
              </select>
              <button class="btn btn-small btn-danger-outline" data-action="cancel" data-id="${o.id}">Cancel</button>`}
          </div>`];
      }));
    }
    setHtml($('#results', page), content);
  }

  page.addEventListener('input', (event) => {
    if (event.target.name in filters) {
      filters[event.target.name] = event.target.value;
      update();
    }
  });
  page.addEventListener('change', async (event) => {
    const select = event.target.closest('[data-order]');
    if (select?.value && !(await changeStatus(store, select.dataset.order, select.value))) select.value = '';
  });
  return update;
}
