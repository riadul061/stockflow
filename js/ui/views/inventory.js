import { html, setHtml, onAction, $ } from '../dom.js';
import {
  table, emptyState, stockBadge, openModal, confirmAction, field, handleForm, formFooter, options, attempt, toast,
} from '../components.js';
import { adjustStock, setThreshold, findProduct, stockStatus } from '../../core/inventory.js';
import { filterProducts } from '../../core/products.js';
import { formatDate, toWholeNumber } from '../../core/utils.js';

const HISTORY_PAGE = 25;

export function openAdjustForm(store, productId, { direction = 'increase', quantity = '', reason = '' } = {}) {
  const product = findProduct(store.getState(), productId);
  const dialog = openModal({
    title: `Adjust stock: ${product.name}`,
    body: html`
      <form novalidate>
        <p>Current stock: <strong>${product.stock}</strong></p>
        <label class="field"><span>Action</span>
          <select name="direction">${options([['increase', 'Increase stock'], ['decrease', 'Decrease stock']], direction)}</select>
          <small class="error" data-error="direction"></small>
        </label>
        ${field('Quantity', 'quantity', { value: quantity, attrs: html`inputmode="numeric" autofocus` })}
        ${field('Reason', 'reason', { value: reason, attrs: html`maxlength="200" placeholder="Supplier delivery, damaged, recount…"` })}
        ${formFooter('Apply adjustment')}
      </form>`,
  });
  handleForm(dialog, (values) => {
    const updated = adjustStock(store, productId, values);
    if (stockStatus(updated) !== 'ok') {
      setTimeout(() => toast(`${updated.name} is ${updated.stock === 0 ? 'out of stock' : 'low on stock'}.`, 'warning'));
    }
    return 'Stock updated.';
  });
}

function openThresholdForm(store, productId) {
  const product = findProduct(store.getState(), productId);
  const dialog = openModal({
    title: `Low-stock threshold: ${product.name}`,
    body: html`
      <form novalidate>
        ${field('Alert when stock is at or below', 'threshold', { value: product.threshold, attrs: html`inputmode="numeric" autofocus` })}
        ${formFooter('Save threshold')}
      </form>`,
  });
  handleForm(dialog, ({ threshold }) => {
    setThreshold(store, productId, threshold);
    return 'Threshold saved.';
  });
}

/** Writing stock off is destructive, so decreases are confirmed first. */
function openDecreaseForm(store, productId) {
  const product = findProduct(store.getState(), productId);
  const dialog = openModal({
    title: `Decrease stock: ${product.name}`,
    body: html`
      <form novalidate>
        <p>Current stock: <strong>${product.stock}</strong></p>
        ${field('Quantity to remove', 'quantity', { attrs: html`inputmode="numeric" autofocus` })}
        ${field('Reason', 'reason', { attrs: html`maxlength="200" placeholder="Damaged, lost, recount…"` })}
        ${formFooter('Review decrease')}
      </form>`,
  });
  const form = $('form', dialog);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(form));
    const amount = toWholeNumber(values.quantity);
    const errors = {
      quantity: !(amount > 0) ? 'Enter a whole number greater than 0.'
        : amount > product.stock ? `Only ${product.stock} in stock. Stock cannot go below 0.` : '',
      reason: values.reason.trim() ? '' : 'A reason is required for the history.',
    };
    for (const [name, message] of Object.entries(errors)) $(`[data-error=${name}]`, form).textContent = message;
    if (errors.quantity || errors.reason) return;
    const ok = await confirmAction({
      title: 'Remove stock?',
      message: `Remove ${amount} unit(s) of ${product.name}?`,
      confirmLabel: 'Remove stock',
    });
    if (ok && attempt(() => adjustStock(store, productId, { ...values, direction: 'decrease' }))) {
      dialog.close(); // close first: a message shown inside this dialog would vanish with it
      toast('Stock updated.');
    }
  });
}

export function inventoryView(root, store) {
  const filters = { search: '', status: '', sort: 'stock-asc' };
  let historyProduct = '';
  let historyLimit = HISTORY_PAGE;

  const page = document.createElement('div');
  setHtml(page, html`
    <div class="chips" id="summary"></div>
    <div class="toolbar">
      <input type="search" name="search" placeholder="Search name or SKU" aria-label="Search inventory">
      <select name="status" aria-label="Filter by stock status">${options([
        ['', 'All stock levels'], ['ok', 'In stock'], ['low', 'Low stock'], ['out', 'Out of stock']], '')}</select>
      <select name="sort" aria-label="Sort inventory">${options([
        ['stock-asc', 'Stock: low to high'], ['stock-desc', 'Stock: high to low'], ['name', 'Sort: Name']], 'stock-asc')}</select>
    </div>
    <section class="panel" id="levels"></section>
    <section class="panel">
      <div class="panel-head">
        <h2>Stock adjustment history</h2>
        <select name="historyProduct" aria-label="Filter history by product"></select>
      </div>
      <div id="history"></div>
    </section>`);
  root.append(page);

  onAction(page, {
    increase: (id) => attempt(() => openAdjustForm(store, id)),
    decrease: (id) => attempt(() => openDecreaseForm(store, id)),
    threshold: (id) => attempt(() => openThresholdForm(store, id)),
    more: () => { historyLimit += HISTORY_PAGE; update(); },
  });

  function update() {
    const { products, stockHistory } = store.getState();
    const count = (status) => products.filter((p) => stockStatus(p) === status).length;
    setHtml($('#summary', page), html`
      <span class="badge badge-ok">${count('ok')} in stock</span>
      <span class="badge badge-low">${count('low')} low stock</span>
      <span class="badge badge-out">${count('out')} out of stock</span>
      <span class="badge">${products.reduce((s, p) => s + p.stock, 0)} units on hand</span>`);

    const list = filterProducts(products, filters);
    setHtml($('#levels', page), list.length
      ? table(['Product', 'SKU', 'Current stock', 'Threshold', 'Status', 'Actions'], list.map((p) => [
        html`<strong>${p.name}</strong>`, html`<code>${p.sku}</code>`, p.stock, p.threshold, stockBadge(p),
        html`<div class="row-actions">
          <button class="btn btn-small" data-action="increase" data-id="${p.id}">+ Increase</button>
          <button class="btn btn-small" data-action="decrease" data-id="${p.id}" ${p.stock === 0 ? html`disabled` : ''}>− Decrease</button>
          <button class="btn btn-small" data-action="threshold" data-id="${p.id}">Threshold</button>
        </div>`]))
      : emptyState(products.length ? 'No matching products' : 'No inventory yet',
        products.length ? 'Try a different filter.' : 'Add products on the Products page.'));

    // History can include deleted products, so build the filter from the history itself.
    const names = new Map(stockHistory.map((h) => [h.productId, `${h.productName} (${h.sku})`]));
    if (!names.has(historyProduct)) historyProduct = '';
    setHtml($('[name=historyProduct]', page), options([['', 'All products'], ...names], historyProduct));

    const entries = stockHistory.filter((h) => !historyProduct || h.productId === historyProduct);
    setHtml($('#history', page), entries.length
      ? html`${table(['When', 'Product', 'Change', 'Stock', 'Source', 'Reason'], entries.slice(0, historyLimit).map((h) => [
        formatDate(h.timestamp), h.productName,
        html`<b class="${h.change > 0 ? 'up' : 'down'}">${h.change > 0 ? '+' : ''}${h.change}</b>`,
        `${h.before} → ${h.after}`, h.source, h.reason]))}
        ${entries.length > historyLimit && html`<button class="btn" data-action="more">Show more</button>`}`
      : emptyState('No stock movements', 'Adjustments and orders will be listed here.'));
  }

  page.addEventListener('input', (event) => {
    const { name, value } = event.target;
    if (name in filters) filters[name] = value;
    else if (name === 'historyProduct') { historyProduct = value; historyLimit = HISTORY_PAGE; }
    else return;
    update();
  });
  return update;
}
