import { createStore, STORAGE_KEY, emptyState as blankData } from './core/store.js';
import { buildSeedData } from './core/seed.js';
import { $, $$, setHtml, html } from './ui/dom.js';
import { confirmAction, attempt, toast, emptyState } from './ui/components.js';
import { dashboardView } from './ui/views/dashboard.js';
import { productsView } from './ui/views/products.js';
import { inventoryView } from './ui/views/inventory.js';
import { ordersView } from './ui/views/orders.js';
import { activityView } from './ui/views/activity.js';

const ROUTES = {
  dashboard: { title: 'Dashboard', view: dashboardView },
  products: { title: 'Products', view: productsView },
  inventory: { title: 'Inventory', view: inventoryView },
  orders: { title: 'Orders', view: ordersView },
  activity: { title: 'Activity log', view: activityView },
};
const THEME_KEY = 'stockflow:theme';

function setupTheme() {
  const button = $('#theme-toggle');
  const apply = (theme) => {
    document.documentElement.dataset.theme = theme;
    button.textContent = theme === 'dark' ? 'Light mode' : 'Dark mode';
  };
  let saved = null;
  try { saved = localStorage.getItem(THEME_KEY); } catch { /* storage blocked */ }
  apply(saved ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  button.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    apply(next);
    try { localStorage.setItem(THEME_KEY, next); } catch { /* theme just is not remembered */ }
  });
}

function start() {
  setupTheme();
  const main = $('#view');
  const store = createStore(localStorage, { seed: buildSeedData });
  let update = () => {};

  function route() {
    const name = location.hash.slice(1) in ROUTES ? location.hash.slice(1) : 'dashboard';
    $$('dialog').forEach((dialog) => dialog.close());
    $$('nav a').forEach((link) => link.toggleAttribute('aria-current', link.hash === `#${name}`));
    $('#page-title').textContent = ROUTES[name].title;
    document.title = `${ROUTES[name].title} · StockFlow`;
    main.replaceChildren();
    const container = document.createElement('div');
    main.append(container);
    update = ROUTES[name].view(container, store);
    update();
    window.scrollTo(0, 0);
  }

  store.subscribe(() => update());
  window.addEventListener('hashchange', route);
  window.addEventListener('storage', (event) => { if (event.key === STORAGE_KEY) store.refresh(); });

  $('#reset-data').addEventListener('click', async () => {
    const ok = await confirmAction({
      title: 'Load demo data?',
      message: 'All current products, orders and history will be replaced with fictional demo data.',
      confirmLabel: 'Replace my data',
    });
    if (ok) attempt(() => store.replace(buildSeedData()), 'Demo data loaded.');
  });
  $('#clear-data').addEventListener('click', async () => {
    const ok = await confirmAction({
      title: 'Delete all data?',
      message: 'Every product, order, history entry and activity will be permanently deleted.',
      confirmLabel: 'Delete everything',
    });
    if (ok) attempt(() => store.replace(blankData()), 'All data deleted.');
  });

  route();
  if (store.recoveredFromCorruption) toast('Saved data was unreadable. A backup was kept and demo data loaded.', 'error');
}

// Short loading state so the first paint is never a blank page.
setTimeout(() => {
  try {
    start();
  } catch (error) {
    console.error(error);
    setHtml($('#view'), emptyState('StockFlow could not start',
      'Check that this browser allows local storage, then reload the page.',
      html`<button class="btn btn-primary" onclick="location.reload()">Reload</button>`));
  }
}, 250);
