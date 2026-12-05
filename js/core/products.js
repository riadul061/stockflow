import { AppError, createId, toCents, toWholeNumber, formatMoney } from './utils.js';
import { logActivity } from './activity.js';
import { findProduct, recordStockHistory } from './inventory.js';
import { isOpenStatus } from './orders.js';

const SKU_PATTERN = /^[A-Z0-9][A-Z0-9-]{1,29}$/;

/**
 * Validates raw form/CSV input.
 * @returns {{ data: object, errors: object }} errors is empty when the input is valid.
 */
export function validateProduct(input, products, { existingId = null } = {}) {
  const name = String(input.name ?? '').trim();
  const sku = String(input.sku ?? '').trim().toUpperCase();
  const category = String(input.category ?? '').trim();
  const priceCents = toCents(input.price);
  const threshold = toWholeNumber(input.threshold);
  const data = { name, sku, category, priceCents, threshold };
  const errors = {};

  if (name.length < 2 || name.length > 80) errors.name = 'Name must be 2–80 characters.';
  if (!SKU_PATTERN.test(sku)) {
    errors.sku = 'SKU must be 2–30 characters: letters, numbers and hyphens.';
  } else if (products.some((p) => p.sku === sku && p.id !== existingId)) {
    errors.sku = `SKU ${sku} is already used by another product.`;
  }
  if (!category || category.length > 40) errors.category = 'Category is required (max 40 characters).';
  if (!(priceCents > 0) || priceCents > 100_000_000) errors.price = 'Price must be from 0.01 to 1,000,000 (max 2 decimals).';
  if (Number.isNaN(threshold)) errors.threshold = 'Threshold must be a whole number of 0 or more.';

  // Stock is only entered when a product is created. Later changes go through Inventory.
  if (!existingId) {
    data.stock = toWholeNumber(input.stock);
    if (Number.isNaN(data.stock)) errors.stock = 'Stock must be a whole number of 0 or more.';
  }

  // Reuse the existing spelling so "audio" and "Audio" do not become two categories.
  // The product being edited is ignored, so its own capitalisation can still be corrected.
  const match = products.find((p) => p.id !== existingId && p.category.toLowerCase() === category.toLowerCase());
  if (match) data.category = match.category;

  return { data, errors };
}

function assertValid(result) {
  if (Object.keys(result.errors).length) {
    throw new AppError('Please fix the highlighted fields.', result.errors);
  }
  return result.data;
}

/** Inserts an already validated product. Must be called inside store.commit(). */
export function insertProduct(draft, data, timestamp, source = 'initial') {
  const product = { id: createId('prd'), ...data, createdAt: timestamp, updatedAt: timestamp };
  draft.products.push(product);
  if (product.stock > 0) {
    recordStockHistory(draft, product, {
      change: product.stock, before: 0, after: product.stock,
      reason: source === 'import' ? 'CSV import' : 'Opening stock', source, timestamp,
    });
  }
  logActivity(draft, 'PRODUCT_CREATED',
    `Product ${product.name} (${product.sku}) created with ${product.stock} units.`, timestamp);
  return product;
}

export function createProduct(store, input) {
  return store.commit((draft) => {
    const data = assertValid(validateProduct(input, draft.products));
    return insertProduct(draft, data, store.now());
  });
}

export function updateProduct(store, productId, input) {
  return store.commit((draft) => {
    const product = findProduct(draft, productId);
    const data = assertValid(validateProduct(input, draft.products, { existingId: productId }));
    const labels = { name: 'name', sku: 'SKU', category: 'category', priceCents: 'price', threshold: 'threshold' };
    const show = (key, value) => (key === 'priceCents' ? formatMoney(value) : value);
    const changes = Object.keys(labels)
      .filter((key) => product[key] !== data[key])
      .map((key) => `${labels[key]}: ${show(key, product[key])} → ${show(key, data[key])}`);
    if (!changes.length) return product;

    const timestamp = store.now();
    Object.assign(product, data, { updatedAt: timestamp });
    logActivity(draft, 'PRODUCT_UPDATED', `Product ${product.name} updated (${changes.join('; ')}).`, timestamp);
    return product;
  });
}

export function deleteProduct(store, productId) {
  return store.commit((draft) => {
    const product = findProduct(draft, productId);
    // An open order may still be cancelled, and its stock needs somewhere to go back to.
    const blocking = draft.orders.filter(
      (o) => isOpenStatus(o.status) && o.items.some((i) => i.productId === productId),
    );
    if (blocking.length) {
      throw new AppError(`Cannot delete ${product.name}: it is in open order(s) ${blocking.map((o) => o.number).join(', ')}.`);
    }
    draft.products = draft.products.filter((p) => p.id !== productId);
    logActivity(draft, 'PRODUCT_DELETED', `Product ${product.name} (${product.sku}) deleted.`, store.now());
    return product;
  });
}

export function categoriesOf(products) {
  return [...new Set(products.map((p) => p.category))].sort((a, b) => a.localeCompare(b));
}

export function filterProducts(products, { search = '', category = '', status = '', sort = 'name' } = {}) {
  const term = search.trim().toLowerCase();
  const sorters = {
    name: (a, b) => a.name.localeCompare(b.name),
    'price-asc': (a, b) => a.priceCents - b.priceCents,
    'price-desc': (a, b) => b.priceCents - a.priceCents,
    'stock-asc': (a, b) => a.stock - b.stock,
    'stock-desc': (a, b) => b.stock - a.stock,
  };
  const matchesStatus = (p) => {
    if (!status) return true;
    if (status === 'out') return p.stock === 0;
    if (status === 'low') return p.stock > 0 && p.stock <= p.threshold;
    return p.stock > p.threshold;
  };
  return products
    .filter((p) => !term || `${p.name} ${p.sku}`.toLowerCase().includes(term))
    .filter((p) => !category || p.category === category)
    .filter(matchesStatus)
    .sort(sorters[sort] ?? sorters.name);
}
