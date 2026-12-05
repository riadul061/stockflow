import { html, setHtml, onAction, $ } from '../dom.js';
import {
  table, emptyState, stockBadge, openModal, confirmAction, field, handleForm, formFooter,
  options, attempt, reportError, toast, downloadCsv,
} from '../components.js';
import { createProduct, updateProduct, deleteProduct, filterProducts, categoriesOf } from '../../core/products.js';
import { findProduct } from '../../core/inventory.js';
import { previewProductImport, importProducts, reports, PRODUCT_COLUMNS, toCsv } from '../../core/csv.js';
import { AppError, formatMoney } from '../../core/utils.js';

const MAX_FILE_BYTES = 1_000_000;

function openProductForm(store, productId) {
  const { products } = store.getState();
  const product = productId ? findProduct(store.getState(), productId) : null;
  const dialog = openModal({
    title: product ? 'Edit product' : 'Add product',
    body: html`
      <form novalidate>
        <div class="form-grid">
          ${field('Product name', 'name', { value: product?.name, attrs: html`autofocus maxlength="80"` })}
          ${field('SKU', 'sku', { value: product?.sku, attrs: html`maxlength="30" placeholder="ACC-004"` })}
          ${field('Category', 'category', { value: product?.category, attrs: html`list="categories" maxlength="40"` })}
          ${field('Price (USD)', 'price', { value: product ? (product.priceCents / 100).toFixed(2) : '', attrs: html`inputmode="decimal"` })}
          ${product
            ? field('Stock quantity', 'stockView', { value: product.stock, attrs: html`disabled`, hint: 'Change stock on the Inventory page so it is recorded.' })
            : field('Stock quantity', 'stock', { value: 0, attrs: html`inputmode="numeric"` })}
          ${field('Low-stock threshold', 'threshold', { value: product?.threshold ?? 5, attrs: html`inputmode="numeric"` })}
        </div>
        <datalist id="categories">${categoriesOf(products).map((c) => html`<option value="${c}"></option>`)}</datalist>
        ${formFooter(product ? 'Save changes' : 'Add product')}
      </form>`,
  });
  handleForm(dialog, (values) => {
    if (product) {
      updateProduct(store, product.id, values);
      return 'Product saved.';
    }
    createProduct(store, values);
    return 'Product added.';
  });
}

async function removeProduct(store, productId) {
  const product = store.getState().products.find((p) => p.id === productId);
  if (!product) return;
  const ok = await confirmAction({
    title: 'Delete product?',
    message: `${product.name} (${product.sku}) will be removed permanently. Past orders keep their copy of it.`,
    confirmLabel: 'Delete product',
  });
  if (ok) attempt(() => deleteProduct(store, productId), 'Product deleted.');
}

function openImport(store) {
  const dialog = openModal({
    title: 'Import products from CSV',
    wide: true,
    body: html`
      <p>Required columns: <code>${PRODUCT_COLUMNS.join(', ')}</code>. Existing SKUs are skipped, never overwritten.</p>
      <div class="button-row">
        <input type="file" accept=".csv,text/csv" aria-label="CSV file">
        <button type="button" class="btn" data-template>Download template</button>
      </div>
      <div id="preview" aria-live="polite"></div>`,
  });
  const preview = $('#preview', dialog);
  let text = '';

  $('[data-template]', dialog).addEventListener('click', () => downloadCsv('product-template.csv',
    toCsv(PRODUCT_COLUMNS, [['Sample Product', 'SMP-001', 'Accessories', '19.99', 25, 5]])));

  $('input[type=file]', dialog).addEventListener('change', async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    setHtml(preview, html`<p class="loading"><span class="spinner"></span> Reading file…</p>`);
    try {
      if (file.size > MAX_FILE_BYTES) throw new AppError('The file is larger than 1 MB.');
      text = await file.text();
      const { valid, invalid } = previewProductImport(text, store.getState().products);
      setHtml(preview, html`
        <p><strong>${valid.length}</strong> row(s) ready to import, <strong>${invalid.length}</strong> will be skipped.</p>
        ${invalid.length > 0 && html`<ul class="import-errors">${invalid.slice(0, 20).map((r) => html`<li>Line ${r.line}: ${r.message}</li>`)}</ul>`}
        <div class="form-actions">
          <button type="button" class="btn btn-primary" data-import ${valid.length ? '' : html`disabled`}>Import ${valid.length} product(s)</button>
        </div>`);
    } catch (error) {
      const message = error instanceof AppError ? error.message : 'The file could not be read.';
      setHtml(preview, html`<p class="form-error">${message}</p>`);
    }
  });

  preview.addEventListener('click', (event) => {
    if (!event.target.closest('[data-import]')) return;
    try {
      const result = importProducts(store, text);
      dialog.close();
      toast(`Imported ${result.imported} product(s), skipped ${result.skipped}.`);
    } catch (error) {
      reportError(error);
    }
  });
}

export function productsView(root, store) {
  const filters = { search: '', category: '', sort: 'name' };
  setHtml(root, html`
    <div class="toolbar">
      <input type="search" name="search" placeholder="Search name or SKU" aria-label="Search products">
      <select name="category" aria-label="Filter by category"></select>
      <select name="sort" aria-label="Sort products">${options([
        ['name', 'Sort: Name'], ['price-asc', 'Price: low to high'], ['price-desc', 'Price: high to low'],
        ['stock-asc', 'Stock: low to high'], ['stock-desc', 'Stock: high to low']], 'name')}</select>
      <span class="spacer"></span>
      <button class="btn" data-action="import">Import CSV</button>
      <button class="btn" data-action="export">Export CSV</button>
      <button class="btn btn-primary" data-action="add">Add product</button>
    </div>
    <section class="panel" id="results"></section>`);
  const page = document.createElement('div');
  page.append(...root.childNodes);
  root.append(page);

  onAction(page, {
    add: () => openProductForm(store),
    edit: (id) => attempt(() => openProductForm(store, id)),
    delete: (id) => removeProduct(store, id),
    import: () => openImport(store),
    export: () => downloadCsv('stockflow-products.csv', reports.products(store.getState())),
  });

  function update() {
    const { products } = store.getState();
    const categories = categoriesOf(products);
    if (!categories.includes(filters.category)) filters.category = '';
    setHtml($('[name=category]', page), options([['', 'All categories'], ...categories.map((c) => [c, c])], filters.category));
    const list = filterProducts(products, filters);
    let content;
    if (!products.length) content = emptyState('No products yet', 'Add your first product or import a CSV file.');
    else if (!list.length) content = emptyState('No matching products', 'Try a different search or category.');
    else {
      content = table(['Product', 'SKU', 'Category', 'Price', 'Stock', 'Status', 'Actions'], list.map((p) => [
        html`<strong>${p.name}</strong>`, html`<code>${p.sku}</code>`, p.category, formatMoney(p.priceCents), p.stock, stockBadge(p),
        html`<div class="row-actions">
          <button class="btn btn-small" data-action="edit" data-id="${p.id}">Edit</button>
          <button class="btn btn-small btn-danger-outline" data-action="delete" data-id="${p.id}">Delete</button>
        </div>`]));
    }
    setHtml($('#results', page), content);
  }

  page.addEventListener('input', (event) => {
    if (event.target.name in filters) {
      filters[event.target.name] = event.target.value;
      update();
    }
  });
  return update;
}
