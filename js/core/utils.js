// Small pure helpers shared by the business logic and the UI.

/** Error raised when a business rule or validation fails. */
export class AppError extends Error {
  constructor(message, fields = {}) {
    super(message);
    this.name = 'AppError';
    this.fields = fields; // { fieldName: message } for inline form errors
  }
}

export function createId(prefix) {
  const random = globalThis.crypto?.randomUUID
    ? globalThis.crypto.randomUUID().slice(0, 8)
    : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}${random}`;
}

/** Converts "12.50" to 1250. Returns NaN for anything that is not a valid money amount. */
export function toCents(value) {
  const text = String(value ?? '').trim();
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return NaN;
  return Math.round(Number(text) * 100);
}

/** Converts a form value to a non-negative whole number, or NaN. */
export function toWholeNumber(value) {
  const text = String(value ?? '').trim();
  if (!/^\d+$/.test(text)) return NaN;
  const number = Number(text);
  return Number.isSafeInteger(number) ? number : NaN;
}

export function formatMoney(cents) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);
}

export function formatDate(iso) {
  return new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
}
