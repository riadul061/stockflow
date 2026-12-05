import { validateProduct, insertProduct } from './products.js';
import { AppError } from './utils.js';

export const PRODUCT_COLUMNS = ['name', 'sku', 'category', 'price', 'stock', 'threshold'];
const MAX_IMPORT_ROWS = 1000;

function escapeCell(value) {
  let text = String(value ?? '');
  // Stop spreadsheet apps from running user text as a formula (CSV injection).
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(header, rows) {
  return [header, ...rows].map((row) => row.map(escapeCell).join(',')).join('\r\n');
}

/** Parses CSV text, including quoted cells with commas, quotes and line breaks. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const source = text.replace(/^﻿/, '');

  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') { cell += '"'; i += 1; }
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"' && cell === '') quoted = true;
    else if (char === ',') { row.push(cell); cell = ''; }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') i += 1;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += char;
  }
  if (quoted) throw new AppError('The CSV file has an unclosed quote.');
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

/** Checks a file without saving anything, so the admin can preview the result. */
export function previewProductImport(text, products) {
  const [header, ...rows] = parseCsv(text);
  if (!header) throw new AppError('The file is empty.');
  const names = header.map((h) => h.trim().toLowerCase());
  const missing = PRODUCT_COLUMNS.filter((column) => !names.includes(column));
  if (missing.length) throw new AppError(`Missing column(s): ${missing.join(', ')}.`);
  if (!rows.length) throw new AppError('The file has a header but no product rows.');
  if (rows.length > MAX_IMPORT_ROWS) throw new AppError(`Import at most ${MAX_IMPORT_ROWS} rows at a time.`);

  const known = [...products]; // includes earlier rows, to catch duplicates inside the file
  const valid = [];
  const invalid = [];
  rows.forEach((row, index) => {
    const input = Object.fromEntries(PRODUCT_COLUMNS.map((column) => {
      const value = row[names.indexOf(column)] ?? '';
      return [column, value.replace(/^'(?=[=+\-@])/, '')]; // undo the export guard
    }));
    const { data, errors } = validateProduct(input, known);
    if (Object.keys(errors).length) {
      invalid.push({ line: index + 2, message: Object.values(errors).join(' ') });
    } else {
      valid.push(data);
      known.push(data);
    }
  });
  return { valid, invalid };
}

export function importProducts(store, text) {
  return store.commit((draft) => {
    const { valid, invalid } = previewProductImport(text, draft.products);
    if (!valid.length) throw new AppError('No valid rows to import.');
    const timestamp = store.now();
    valid.forEach((data) => insertProduct(draft, data, timestamp, 'import'));
    return { imported: valid.length, skipped: invalid.length };
  });
}

const money = (cents) => (cents / 100).toFixed(2);

export const reports = {
  products: ({ products }) => toCsv(PRODUCT_COLUMNS,
    products.map((p) => [p.name, p.sku, p.category, money(p.priceCents), p.stock, p.threshold])),
  orders: ({ orders }) => toCsv(
    ['order', 'created', 'customer', 'email', 'status', 'items', 'total'],
    orders.map((o) => [o.number, o.createdAt, o.customerName, o.customerEmail, o.status,
      o.items.map((i) => `${i.sku} x${i.quantity}`).join('; '), money(o.totalCents)])),
  stockHistory: ({ stockHistory }) => toCsv(
    ['timestamp', 'product', 'sku', 'change', 'before', 'after', 'source', 'reason'],
    stockHistory.map((h) => [h.timestamp, h.productName, h.sku, h.change, h.before, h.after, h.source, h.reason])),
  activity: ({ activities }) => toCsv(['timestamp', 'type', 'description'],
    activities.map((a) => [a.timestamp, a.type, a.description])),
};
