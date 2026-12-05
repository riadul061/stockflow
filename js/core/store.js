// Single source of truth. All writes go through commit(), which is atomic:
// if a business rule throws half way, nothing is saved.

import { AppError } from './utils.js';

export const STORAGE_KEY = 'stockflow:data';
export const SCHEMA_VERSION = 1;

export function emptyState() {
  return {
    version: SCHEMA_VERSION,
    products: [],
    orders: [],
    stockHistory: [],
    activities: [],
    nextOrderNumber: 1001,
  };
}

function isValidState(data) {
  return Boolean(data)
    && data.version === SCHEMA_VERSION
    && Array.isArray(data.products)
    && Array.isArray(data.orders)
    && Array.isArray(data.stockHistory)
    && Array.isArray(data.activities)
    && Number.isInteger(data.nextOrderNumber);
}

/**
 * @param storage  anything with getItem/setItem (localStorage, or a fake in tests)
 * @param options  seed: builds the first-run data. clock: returns the current Date.
 */
export function createStore(storage, { seed = emptyState, clock = () => new Date() } = {}) {
  const listeners = new Set();
  let recoveredFromCorruption = false;
  let state = load();

  function read() {
    const raw = storage.getItem(STORAGE_KEY);
    if (raw === null) return null;
    try {
      const data = JSON.parse(raw);
      return isValidState(data) ? data : undefined;
    } catch {
      return undefined; // unreadable JSON
    }
  }

  function write(data) {
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      throw new AppError('Could not save data. Browser storage may be full or blocked.');
    }
  }

  function load() {
    const saved = read();
    if (saved) return saved;
    if (saved === undefined) {
      // Keep a copy of the damaged data instead of silently destroying it.
      recoveredFromCorruption = true;
      storage.setItem(`${STORAGE_KEY}:backup`, storage.getItem(STORAGE_KEY));
    }
    const fresh = seed();
    write(fresh);
    return fresh;
  }

  const notify = () => listeners.forEach((listener) => listener(state));

  return {
    get recoveredFromCorruption() { return recoveredFromCorruption; },
    getState: () => state,
    now: () => clock().toISOString(),

    /** Runs mutator on a private copy of the latest data; saves only if it succeeds. */
    commit(mutator) {
      const draft = structuredClone(read() ?? state); // re-read: another tab may have written
      const result = mutator(draft);
      write(draft);
      state = draft;
      notify();
      return result;
    },

    /** Picks up changes made by another browser tab. */
    refresh() {
      const saved = read();
      if (saved) {
        state = saved;
        notify();
      }
    },

    replace(data) {
      write(data);
      state = data;
      notify();
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
