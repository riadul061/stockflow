import { html, setHtml, $, $$ } from './dom.js';
import { AppError } from '../core/utils.js';
import { stockStatus } from '../core/inventory.js';

export function toast(message, type = 'success') {
  const item = document.createElement('div');
  item.className = `toast toast-${type}`;
  item.setAttribute('role', type === 'error' ? 'alert' : 'status');
  item.textContent = message;
  // An open modal dialog covers the page, so toasts must be placed inside it to stay visible.
  const host = $$('dialog[open]').at(-1) ?? document.body;
  let stack = $(':scope > .toasts', host);
  if (!stack) {
    stack = document.createElement('div');
    stack.className = 'toasts';
    host.append(stack);
  }
  stack.append(item);
  setTimeout(() => item.remove(), type === 'error' ? 6000 : 3500);
}

/** Runs a business action and shows a success or error message. Returns true on success. */
export function attempt(action, successMessage) {
  try {
    action();
    if (successMessage) toast(successMessage);
    return true;
  } catch (error) {
    reportError(error);
    return false;
  }
}

export function reportError(error) {
  if (!(error instanceof AppError)) console.error(error);
  toast(error instanceof AppError ? error.message : 'Something went wrong. Please try again.', 'error');
}

export function openModal({ title, body, wide = false }) {
  const dialog = document.createElement('dialog');
  dialog.className = wide ? 'modal modal-wide' : 'modal';
  dialog.setAttribute('aria-label', title);
  setHtml(dialog, html`
    <header class="modal-head">
      <h2>${title}</h2>
      <button type="button" class="icon-btn" data-close aria-label="Close">✕</button>
    </header>
    <div class="modal-body">${body}</div>`);
  dialog.addEventListener('click', (event) => {
    if (event.target.closest('[data-close]')) dialog.close();
  });
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

/** Confirmation before destructive actions. Resolves true only if the user confirms. */
export function confirmAction({ title, message, confirmLabel }) {
  return new Promise((resolve) => {
    const dialog = openModal({
      title,
      body: html`
        <p>${message}</p>
        <div class="form-actions">
          <button type="button" class="btn" data-close autofocus>Keep as is</button>
          <button type="button" class="btn btn-danger" data-confirm>${confirmLabel}</button>
        </div>`,
    });
    let confirmed = false;
    $('[data-confirm]', dialog).addEventListener('click', () => { confirmed = true; dialog.close(); });
    dialog.addEventListener('close', () => resolve(confirmed));
  });
}

/** A labelled form control with a slot for its error message. */
export function field(label, name, { value = '', type = 'text', hint = '', attrs = html`` } = {}) {
  return html`
    <label class="field">
      <span>${label}</span>
      <input name="${name}" type="${type}" value="${value}" ${attrs}>
      ${hint && html`<small class="hint">${hint}</small>`}
      <small class="error" data-error="${name}"></small>
    </label>`;
}

export function showFieldErrors(form, errors = {}) {
  $$('[data-error]', form).forEach((slot) => {
    const message = errors[slot.dataset.error] ?? '';
    slot.textContent = message;
    const control = form.elements.namedItem(slot.dataset.error);
    if (control instanceof HTMLElement) control.setAttribute('aria-invalid', String(Boolean(message)));
  });
}

/** Wires a form inside a modal: runs submit(values), shows errors inline, closes on success. */
export function handleForm(dialog, submit) {
  const form = $('form', dialog);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const summary = $('.form-error', form);
    showFieldErrors(form);
    summary.textContent = '';
    try {
      const message = submit(Object.fromEntries(new FormData(form)));
      dialog.close();
      if (message) toast(message);
    } catch (error) {
      if (!(error instanceof AppError)) console.error(error);
      showFieldErrors(form, error.fields);
      summary.textContent = error instanceof AppError ? error.message : 'Something went wrong.';
      $('[aria-invalid="true"]', form)?.focus();
    }
  });
}

export const formFooter = (label) => html`
  <p class="form-error" role="alert"></p>
  <div class="form-actions">
    <button type="button" class="btn" data-close>Close</button>
    <button type="submit" class="btn btn-primary">${label}</button>
  </div>`;

export const emptyState = (title, text, action = '') => html`
  <div class="empty">
    <strong>${title}</strong>
    <p>${text}</p>
    ${action}
  </div>`;

const STOCK_LABELS = { ok: 'In stock', low: 'Low stock', out: 'Out of stock' };

export function stockBadge(product) {
  const status = stockStatus(product);
  return html`<span class="badge badge-${status}">${STOCK_LABELS[status]}</span>`;
}

export const orderBadge = (status) => html`<span class="badge badge-${status.toLowerCase()}">${status}</span>`;

/** Table that turns into stacked cards on small screens (see data-label in the CSS). */
export function table(columns, rows) {
  return html`
    <div class="table-wrap">
      <table>
        <thead><tr>${columns.map((c) => html`<th scope="col">${c}</th>`)}</tr></thead>
        <tbody>${rows.map((cells) => html`<tr>${cells.map((cell, i) => html`<td data-label="${columns[i]}">${cell}</td>`)}</tr>`)}</tbody>
      </table>
    </div>`;
}

export function options(list, selected) {
  return list.map(([value, label]) => html`<option value="${value}" ${value === selected ? html`selected` : ''}>${label}</option>`);
}

export function downloadCsv(filename, content) {
  const url = URL.createObjectURL(new Blob([`﻿${content}`], { type: 'text/csv;charset=utf-8' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: filename });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast(`${filename} downloaded.`);
}
